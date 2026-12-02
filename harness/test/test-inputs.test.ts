import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { dockerFixture } from './docker-fixture.ts';
import { byteDigest, digest, loadPlan, validateConfig } from '../src/config.ts';
import { materialize } from '../src/materialize.ts';
import { validTestInputs, testInputMismatch } from '../src/test-inputs.ts';
import { createTask, approveTask, taskReview, taskStatus } from '../src/tasks.ts';
import { openLocalSession, closeLocalSession } from '../src/local-session.ts';
import { localProfileDigest } from '../src/local-profile.ts';
import { runCodingFile } from '../src/coding.ts';
import { formatPlan } from '../src/terminal.ts';

const source = "import{test}from'node:test';import assert from'node:assert/strict';test('required',()=>assert.equal(1,1));";
const fixed = () => ({ profile: 'fixed-test-inputs-v1' as const, files: [{ path: 'test/pass.test.mjs', digest: byteDigest(Buffer.from(source)) }] });
async function using(name: string, fn: (f: Awaited<ReturnType<typeof dockerFixture>>) => Promise<void>) {
  const f = await dockerFixture();
  try { await f.put('test/pass.test.mjs', source); f.config.gates.unit.testExpectations = { profile: 'node-required-leaves-v1', requiredPaths: [['required']] }; f.config.gates.unit.testInputs = fixed(); await f.save(); await fn(f); }
  finally { if (process.env.VH_LOCAL_ARTIFACTS) { const p = path.join(process.env.VH_LOCAL_ARTIFACTS, 'fixed-tests-' + name); await fs.mkdir(path.dirname(p), { recursive: true }); await fs.cp(f.root, p, { recursive: true }); } await f.clean(); }
}

test('fixed test input policy is explicit, bounded, unique and rejects unknown fields', () => {
  assert.ok(validTestInputs(fixed()));
  for (const p of [{ ...fixed(), profile: 'infer' }, { ...fixed(), files: [] }, { ...fixed(), rebind: true },
    { ...fixed(), files: [fixed().files[0], fixed().files[0]] }, { ...fixed(), files: [{ path: 'test/x', digest: 'sha256:' + 'a'.repeat(64) + '\n' }] },
    { ...fixed(), files: Array.from({ length: 65 }, (_, i) => ({ path: 'test/' + i, digest: fixed().files[0].digest })) },
    { ...fixed(), files: Array.from({ length: 64 }, (_, i) => ({ path: i + 'x'.repeat(4090), digest: fixed().files[0].digest })) }]) assert.equal(validTestInputs(p), false);
});

test('container watchdog is opt-in and plan-bound; unknown values cannot select a custom supervisor', () => using('watchdog-policy', async f => {
  const old = await loadPlan(f.workspace, f.configPath);
  assert.equal(old.config.execution.backend!.watchdog, undefined);
  for (const value of ['custom', true, { argv: ['kill'] }]) assert.throws(() => validateConfig({ ...f.config, execution: { ...f.config.execution, backend: { ...f.config.execution.backend, watchdog: value } } }));
  f.config.execution.backend!.watchdog = 'container-gate-timeout-v1'; await f.save();
  assert.notEqual((await loadPlan(f.workspace, f.configPath)).planDigest, old.planDigest);
  await assert.rejects(loadPlan(f.workspace, f.configPath, old.configDigest), /PLAN_DRIFT/);
}));

test('fixed test buffers distinguish missing/empty/changed; no path reading is performed', () => {
  assert.equal(testInputMismatch([fixed()], new Map()), 'TEST_INPUTS_UNOBSERVED');
  assert.equal(testInputMismatch([fixed()], new Map([['test/pass.test.mjs', Buffer.alloc(0)]])), 'TEST_INPUTS_CHANGED');
  assert.equal(testInputMismatch([fixed()], new Map([['test/pass.test.mjs', Buffer.from(source)]])), null);
});

for (const [name, mutate] of Object.entries({
  native: (c: any) => { delete c.execution.backend; },
  unnamed: (c: any) => { delete c.gates.unit.testExpectations; },
  incomplete: (c: any) => { c.gates.unit.testInputs.files[0].path = 'test/different.mjs'; },
  traversal: (c: any) => { c.gates.unit.testInputs.files.push({ path: '../secret', digest: fixed().files[0].digest }); },
  glob: (c: any) => { c.gates.unit.testInputs.files.push({ path: 'data/*', digest: fixed().files[0].digest }); },
  conflicting: (c: any) => { c.gates.other = structuredClone(c.gates.unit); c.gates.other.testInputs.files[0].digest = 'sha256:' + '0'.repeat(64); },
})) test(`fixed test config rejects ${name}`, () => using(name, async f => { mutate(f.config); assert.throws(() => validateConfig(f.config)); }));

test('same-name empty test is blocked by exact execution bytes before any Docker client call', () => using('assertion-removal', async f => {
  const v = await f.prepare(); await f.put('test/pass.test.mjs', "import{test}from'node:test';test('required',()=>{});");
  const r = await v.verify({ gateId: 'unit' }); assert.equal(r.status, 'BLOCKED'); assert.deepEqual(r.reasonCodes, ['TEST_INPUTS_CHANGED']); assert.equal(r.execution, null);
  assert.equal(r.testExpectations?.state, 'NOT_OBSERVED');
  await assert.rejects(fs.stat(path.join(f.state, 'runs', r.evidenceId!, 'docker-client')));
}));

test('expected file digests match manifest/execution buffers and changed imports are explicit extra pins', () => using('buffers', async f => {
  const helper = 'export const expected=42;'; await f.put('test/expected.mjs', helper);
  f.config.gates.unit.testInputs!.files.push({ path: 'test/expected.mjs', digest: byteDigest(Buffer.from(helper)) }); await f.save();
  const plan = await loadPlan(f.workspace, f.configPath), image = await materialize(plan);
  for (const file of f.config.gates.unit.testInputs!.files) assert.equal(image.manifest.entries.find(e => e.path === file.path)?.digest, file.digest);
  assert.match(formatPlan(plan, 'unit', f.state), /고정 테스트 입력/);
  await f.put('test/expected.mjs', 'export const expected=0;'); await assert.rejects(materialize(plan), /TEST_INPUTS_CHANGED/);
}));

for (const kind of ['excluded', 'secret', 'outside-read', 'missing'] as const) test(`fixed reference ${kind} never expands read authority`, () => using(kind, async f => {
  const file = kind === 'secret' ? 'data/.env' : 'data/reference.json';
  if (kind !== 'missing') await f.put(file, 'synthetic-private');
  f.config.gates.unit.testInputs!.files.push({ path: file, digest: byteDigest(Buffer.from('synthetic-private')) });
  if (kind === 'excluded') f.config.snapshot!.excludePaths.push('data');
  if (kind === 'outside-read') f.config.snapshot!.readPaths = ['test'];
  await f.save(); const plan = await loadPlan(f.workspace, f.configPath);
  await assert.rejects(materialize(plan), /TEST_INPUTS_UNOBSERVED/);
}));

test('new coding task cannot edit pinned reference inside broad test write scope; reservation remains unused', () => using('write-denied', async f => {
  const context = { workspace: f.workspace, stateRoot: f.state, configPath: f.configPath };
  const c = await createTask(context, { id: 'fixed', title: 'fixed', goal: 'preserve reference', declaredModifyPaths: ['test'], gateIds: ['unit'], maxAttempts: 3,
    localPolicy: { profile: 'local-operator-v1', maxVerificationMs: 30000, attemptWindowMs: 10000 }, codingPolicy: { profile: 'pi-coding-v1', writePaths: ['test'], maxMutations: 3 } });
  await approveTask(context, c.id, c.integrityDigest, undefined, { channel: 'operator-cli', processNonce: randomUUID() });
  const host = { host: 'pi-cli' as const, frontend: 'rpc' as const, version: '1.4.0', sessionId: randomUUID(), processId: process.pid, processNonce: randomUUID(), profileDigest: await localProfileDigest('pi-cli'), coding: { profile: 'pi-coding-v1' as const, nativeDigest: digest('unit fixture') } };
  const handle = await openLocalSession(context, c.id, c.integrityDigest, host);
  for (const kind of ['write', 'edit'] as const) {
    const request = kind === 'write' ? { path: 'test/pass.test.mjs', content: 'EMPTY' } : { path: 'test/pass.test.mjs', edits: [{ oldText: 'assert.equal(1,1)', newText: '' }] };
    await assert.rejects(runCodingFile({ ...context, taskId: c.id, contractDigest: c.integrityDigest, host, handle }, kind, request, undefined, async () => { assert.fail('must not reach native'); }), /CODING_FIXED_TEST_INPUT/);
  }
  assert.equal(await fs.readFile(path.join(f.workspace, 'test/pass.test.mjs'), 'utf8'), source);
  assert.equal((await taskStatus(context, c.id, false)).coding!.mutationsUsed, 0);
  await closeLocalSession(context, c.id, handle);
}));

test('reference digest change needs a new reviewed plan/task, not reapproval or model injection', () => using('plan', async f => {
  const context = { workspace: f.workspace, stateRoot: f.state, configPath: f.configPath };
  const c = await createTask(context, { id: 'fixed', title: 'fixed', goal: 'fixed reference', declaredModifyPaths: [], gateIds: ['unit'], maxAttempts: 3 });
  await approveTask(context, c.id, c.integrityDigest); const v = await f.prepare();
  assert.deepEqual((await v.verify({ gateId: 'unit', testInputs: {} })).reasonCodes, ['INVALID_REQUEST']);
  f.config.gates.unit.testInputs!.files[0].digest = 'sha256:' + '0'.repeat(64); await f.save();
  await assert.rejects(taskReview(context, c.id), /PLAN_DRIFT/); await assert.rejects(approveTask(context, c.id, c.integrityDigest), /PLAN_DRIFT/);
}));
