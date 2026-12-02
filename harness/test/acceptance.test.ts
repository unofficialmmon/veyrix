import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { fixture, testGate } from './helpers.ts';
import { terminal } from './terminal-fixture.ts';
import { digest } from '../src/config.ts';
import { validateTaskInput, TaskStore } from '../src/task-store.ts';
import { validateAcceptancePolicy, parseAcceptancePolicy, bindAcceptance } from '../src/acceptance.ts';
import type { AcceptancePolicy } from '../src/acceptance.ts';
import { createTask, approveTask, runTask, taskStatus, taskReview, listTasks, stopTask } from '../src/tasks.ts';
import { createTaskVerifier } from '../src/task-verifier.ts';
import { formatTask } from '../src/task-cli.ts';

const cli = fileURLToPath(new URL('../dist/src/cli.js', import.meta.url)), exec = promisify(execFile);
const policy = (): AcceptancePolicy => ({ profile: 'test-gate-claims-v1', criteria: [{ id: 'regression', claim: '기존 동작 회귀 검사', gateIds: ['unit'] }] });
const input = (extra = {}) => ({ id: 'claims', title: '고정 주장', goal: '주장과 검사 기록 연결', declaredModifyPaths: [], gateIds: ['unit'], maxAttempts: 5, acceptancePolicy: policy(), ...extra });
async function using(name: string, fn: (f: Awaited<ReturnType<typeof fixture>>) => Promise<void>) {
  const f = await fixture();
  try { f.config.gates.unit.testExpectations = { profile: 'node-required-leaves-v1', requiredPaths: [['works']] }; await f.save(); await fn(f); }
  finally {
    if (process.env.VH_LOCAL_ARTIFACTS) { const dir = path.join(process.env.VH_LOCAL_ARTIFACTS, 'acceptance-' + name); await fs.mkdir(path.dirname(dir), { recursive: true }); await fs.cp(f.root, dir, { recursive: true }); }
    await f.clean();
  }
}
const context = (f: Awaited<ReturnType<typeof fixture>>) => ({ workspace: f.workspace, stateRoot: f.state, configPath: f.configPath });
const rejects = (code: string) => (e: unknown) => (e as { code?: string }).code === code;

for (const [name, bad] of Object.entries({
  profile: { ...policy(), profile: 'auto-finish' }, empty: { ...policy(), criteria: [] }, extra: { ...policy(), approved: true },
  duplicate: { ...policy(), criteria: [...policy().criteria, ...policy().criteria] },
  gates: { ...policy(), criteria: [{ id: 'r', claim: 'claim', gateIds: ['absent'] }] },
  duplicateGate: { ...policy(), criteria: [{ id: 'r', claim: 'claim', gateIds: ['unit', 'unit'] }] },
  noGate: { ...policy(), criteria: [{ id: 'r', claim: 'claim', gateIds: [] }] },
  control: { ...policy(), criteria: [{ id: 'r', claim: 'claim\nnew', gateIds: ['unit'] }] },
  whitespace: { ...policy(), criteria: [{ id: 'r', claim: ' claim', gateIds: ['unit'] }] },
  status: { ...policy(), criteria: [{ ...policy().criteria[0], status: 'VERIFIED' }] },
  count: { ...policy(), criteria: Array.from({ length: 17 }, (_, n) => ({ id: 'r' + n, claim: 'claim', gateIds: ['unit'] })) },
  length: { ...policy(), criteria: [{ id: 'r', claim: 'x'.repeat(513), gateIds: ['unit'] }] },
})) test(`acceptance policy rejects ${name} without task storage`, () => {
  assert.throws(() => validateTaskInput(input({ acceptancePolicy: bad })));
});

test('acceptance inline JSON rejects decoded duplicates/oversize/file references; valid whitespace and Unicode are literal', () => {
  assert.deepEqual(parseAcceptancePolicy(JSON.stringify(policy(), null, 2), ['unit']), policy());
  for (const text of ['@policy.json', '{', ' '.repeat(16385), JSON.stringify(policy()).replace('"profile":', '"profile":"wrong","profi\\u006ce":'),
    JSON.stringify(policy()).replace('"claim":', '"claim":"hidden","cla\\u0069m":')]) assert.throws(() => parseAcceptancePolicy(text, ['unit']), rejects('INVALID_ACCEPTANCE_POLICY'));
  const p = policy(); p.criteria[0].claim = '한글 "literal", {keys}: ✅'; validateAcceptancePolicy(p, ['unit']);
  assert.deepEqual(parseAcceptancePolicy(JSON.stringify(p), ['unit']), p);
  const huge: AcceptancePolicy = { profile: p.profile, criteria: Array.from({ length: 16 }, (_, i) => ({ id: 'r' + i, claim: '한'.repeat(512), gateIds: ['unit'] })) };
  assert.throws(() => validateAcceptancePolicy(huge, ['unit']), rejects('INVALID_ACCEPTANCE_POLICY'));
});

test('mapping requires explicitly selected named-leaf test Gates; does not add a Gate or infer coverage', () => using('invalid-gates', async f => {
  const ctx = context(f); delete f.config.gates.unit.testExpectations; await f.save();
  await assert.rejects(createTask(ctx, input()), rejects('ACCEPTANCE_REQUIRES_NAMED_TEST_GATE')); await assert.rejects(fs.stat(f.state));
  f.config.gates.unit = await f.program('check.mjs', '// exit zero'); await f.save();
  await assert.rejects(createTask(ctx, input()), rejects('ACCEPTANCE_REQUIRES_NAMED_TEST_GATE')); await assert.rejects(fs.stat(f.state));
}));

test('new contract binds exact Gate/required-test digests, clones caller policy and denies injected bindings', () => using('binding', async f => {
  const ctx = context(f), caller = input(), pending = createTask(ctx, caller); caller.acceptancePolicy.criteria[0].claim = 'later';
  const c = await pending; assert.equal(c.acceptancePolicy!.criteria[0].claim, policy().criteria[0].claim);
  assert.deepEqual(c.acceptanceBinding, bindAcceptance(policy(), f.config));
  assert.equal((await taskReview(ctx, c.id)).contract.integrityDigest, c.integrityDigest);
  await assert.rejects(createTask(ctx, input({ id: 'injection', acceptanceBinding: c.acceptanceBinding })), rejects('INVALID_TASK_INPUT'));
  const state = await fs.readFile(path.join(new TaskStore(f.state, f.workspace).location(c.id), 'state.json'));
  await taskStatus(ctx, c.id, false); await listTasks(ctx); assert.deepEqual(await fs.readFile(path.join(new TaskStore(f.state, f.workspace).location(c.id), 'state.json')), state);
}));

test('multi-criterion all-of latest records: no-run -> partial -> pass -> failure never falls back to prior PASS', () => using('multi', async f => {
  f.config.gates.other = { ...testGate('test/other.test.mjs'), testExpectations: { profile: 'node-required-leaves-v1', requiredPaths: [['other']] } };
  await f.put('test/other.test.mjs', "import{test}from'node:test';test('other',()=>{});"); await f.save();
  const ctx = context(f), p = policy(); p.criteria[0].gateIds.push('other'); p.criteria.push({ id: 'small', claim: '단일 검사', gateIds: ['unit'] });
  const c = await createTask(ctx, input({ gateIds: ['unit', 'other'], acceptancePolicy: p }));
  assert.ok((await taskStatus(ctx, c.id, false)).acceptance!.criteria.every(c => c.recordedGateCoverage === 'INCOMPLETE'));
  await approveTask(ctx, c.id, c.integrityDigest); const first = await runTask(ctx, c.id, 'unit');
  assert.deepEqual(first.task.acceptance!.criteria.map(c => c.recordedGateCoverage), ['INCOMPLETE', 'ALL_LATEST_PASS']);
  const second = await runTask(ctx, c.id, 'other'); assert.ok(second.task.acceptance!.criteria.every(c => c.recordedGateCoverage === 'ALL_LATEST_PASS'));
  const refs = second.task.acceptance!.criteria[0].gates; assert.equal(refs[0].evidenceId, first.result.evidenceId); assert.equal(refs[1].evidenceId, second.result.evidenceId);
  await f.put('test/pass.test.mjs', "import{test}from'node:test';test('works',()=>{throw Error('red')});");
  const red = await runTask(ctx, c.id, 'unit'); assert.ok(red.task.acceptance!.criteria.every(c => c.recordedGateCoverage === 'INCOMPLETE'));
  assert.equal(red.task.acceptance!.criteria[0].gates[0].evidenceId, red.result.evidenceId); assert.equal(red.task.history[0].status, 'ACTUAL_PASS');
  assert.equal(red.task.acceptance!.claimTruth, 'NOT_ESTABLISHED'); assert.equal(red.task.completion, 'UNAVAILABLE');
}));

test('passing replacement loses claim record coverage; satisfied names alone cannot hide numeric failure', () => using('substitute', async f => {
  const ctx = context(f), c = await createTask(ctx, input()); await approveTask(ctx, c.id, c.integrityDigest);
  const a = await runTask(ctx, c.id); assert.equal(a.task.acceptance!.criteria[0].recordedGateCoverage, 'ALL_LATEST_PASS');
  await f.put('test/pass.test.mjs', "import{test}from'node:test';test('replacement',()=>{});");
  const b = await runTask(ctx, c.id); assert.equal(b.result.tests!.passed, 1); assert.equal(b.result.status, 'BLOCKED'); assert.equal(b.task.acceptance!.criteria[0].recordedGateCoverage, 'INCOMPLETE');
  f.config.gates.unit.minimumTests = 2; await f.save();
  await f.put('test/pass.test.mjs', "import{test}from'node:test';test('works',()=>{});");
  const d = await createTask(ctx, input({ id: 'minimum' })); await approveTask(ctx, d.id, d.integrityDigest); const r = await runTask(ctx, d.id);
  assert.equal(r.result.testExpectations!.state, 'SATISFIED'); assert.equal(r.result.status, 'BLOCKED'); assert.equal(r.task.acceptance!.criteria[0].recordedGateCoverage, 'INCOMPLETE');
}));

test('current observed drift/stop keep historical coverage but never establish claim truth or FRESH', () => using('stale', async f => {
  f.config.snapshot = { profile: 'workspace-observation-v1', readPaths: ['test'], excludePaths: [] }; await f.save();
  const ctx = context(f), c = await createTask(ctx, input()); await approveTask(ctx, c.id, c.integrityDigest); await runTask(ctx, c.id);
  await f.put('test/extra.txt', 'later input'); const status = await taskStatus(ctx, c.id);
  assert.equal(status.acceptance!.criteria[0].recordedGateCoverage, 'ALL_LATEST_PASS'); assert.equal(status.acceptance!.criteria[0].gates[0].current.freshness, 'STALE');
  assert.equal(status.acceptance!.claimTruth, 'NOT_ESTABLISHED'); assert.equal(status.freshness, 'STALE');
  assert.deepEqual(Object.keys(status.acceptance!.criteria[0].gates[0].current), ['freshness']); // no duplicated path/log inventory
  const stopped = await stopTask(ctx, c.id); assert.equal(stopped.phase, 'STOPPED'); assert.equal(stopped.acceptance!.assessment, 'historical-latest-gate-records');
  assert.match(formatTask(status), /ALL_LATEST_PASS도 주장 충족/); assert.equal(stopped.completion, 'UNAVAILABLE');
}));

test('same-name empty assertions still cannot establish claim meaning even with full recorded coverage', () => using('meaning', async f => {
  const ctx = context(f), p = policy(); p.criteria[0].claim = '이 테스트가 검사하지 않는 전체 제품 요구사항';
  const c = await createTask(ctx, input({ acceptancePolicy: p })); await approveTask(ctx, c.id, c.integrityDigest);
  const r = await runTask(ctx, c.id); assert.equal(r.result.status, 'ACTUAL_PASS'); assert.equal(r.task.acceptance!.criteria[0].recordedGateCoverage, 'ALL_LATEST_PASS');
  assert.equal(r.task.acceptance!.claimTruth, 'NOT_ESTABLISHED'); assert.equal(r.task.completion, 'UNAVAILABLE');
}));

test('unreferenced passing result is not adopted into criterion records and pending reservation stays pending', () => using('pending', async f => {
  const ctx = context(f), c = await createTask(ctx, input()); await approveTask(ctx, c.id, c.integrityDigest);
  const original = TaskStore.prototype.writeState;
  try {
    TaskStore.prototype.writeState = async function(id, state, revision) {
      if (state.attempts.length) throw Error('test-owned reference publication failure');
      return original.call(this, id, state, revision);
    };
    await assert.rejects(runTask(ctx, c.id));
  } finally { TaskStore.prototype.writeState = original; }
  const store = new TaskStore(f.state, f.workspace), file = path.join(store.location(c.id), 'state.json'), bytes = await fs.readFile(file);
  const s = await taskStatus(ctx, c.id, false); assert.equal(s.phase, 'OPERATION_PENDING'); assert.equal(s.acceptance!.criteria[0].recordedGateCoverage, 'INCOMPLETE');
  assert.equal(s.acceptance!.criteria[0].gates[0].evidenceId, null); assert.equal(s.attemptsUsed, 1); assert.equal(s.history.length, 0);
  await assert.rejects(runTask(ctx, c.id), rejects('TASK_BUSY_OR_UNRECONCILED')); assert.deepEqual(await fs.readFile(file), bytes);
}));

test('record-only mapping projection never loads changed config or source and never resets counters', () => using('record-only', async f => {
  const ctx = context(f), c = await createTask(ctx, input()); await approveTask(ctx, c.id, c.integrityDigest); await runTask(ctx, c.id);
  await fs.rename(f.configPath, f.configPath + '.saved'); await fs.rename(path.join(f.workspace, 'test'), path.join(f.workspace, 'removed-tests'));
  const s = await taskStatus(ctx, c.id, false); assert.equal(s.acceptance!.criteria[0].recordedGateCoverage, 'ALL_LATEST_PASS');
  assert.equal(s.acceptance!.criteria[0].gates[0].current.freshness, 'UNKNOWN'); assert.equal((await listTasks(ctx)).tasks[0].attemptsUsed, 1);
}));

test('acceptance policy never waives mandatory controls or project-code trust before dispatch', () => using('controls', async f => {
  for (const controls of [false, true]) {
    f.config.execution.trustedProjectCode = controls;
    f.config.execution.requiredControls = controls ? ['network-denial'] : []; await f.save();
    const ctx = context(f), c = await createTask(ctx, input({ id: controls ? 'controls' : 'trust' }));
    await assert.rejects(approveTask(ctx, c.id, c.integrityDigest), rejects(controls ? 'REQUIRED_CONTROLS_UNSUPPORTED' : 'PROJECT_CODE_NOT_TRUSTED'));
    const s = await taskStatus(ctx, c.id, false); assert.equal(s.attemptsUsed, 0); assert.equal(s.approved, false); assert.equal(s.acceptance!.criteria[0].recordedGateCoverage, 'INCOMPLETE');
    assert.deepEqual(await fs.readdir(path.join(f.state, 'runs')), []);
  }
}));

test('old task omission stays omitted; neither missing policy nor acceptance fields are inferred from goals/tests', () => using('legacy', async f => {
  const ctx = context(f), old = input(); delete (old as Partial<typeof old>).acceptancePolicy;
  const c = await createTask(ctx, old); await approveTask(ctx, c.id, c.integrityDigest); const r = await runTask(ctx, c.id);
  assert.equal('acceptancePolicy' in c, false); assert.equal('acceptanceBinding' in c, false); assert.equal('acceptance' in r.task, false);
  assert.equal('acceptance' in (await listTasks(ctx)).tasks[0], false);
}));

for (const kind of ['missing-binding', 'orphan-binding', 'gate-binding', 'duplicate-binding', 'test-binding', 'evidence-binding'] as const) test(`acceptance ${kind} corruption fails closed with recomputed checksum`, () => using(kind, async f => {
  const ctx = context(f), c = await createTask(ctx, input()); await approveTask(ctx, c.id, c.integrityDigest); const r = await runTask(ctx, c.id);
  if (kind === 'evidence-binding' || kind === 'test-binding') {
    const file = path.join(f.state, 'runs', r.result.evidenceId!, 'evidence.json'), e = JSON.parse(await fs.readFile(file, 'utf8')); delete e.integrityDigest;
    if (kind === 'test-binding') e.testExpectations.policyDigest = 'sha256:' + '0'.repeat(64); else e.gateSpecDigest = 'sha256:' + '0'.repeat(64);
    await fs.writeFile(file, JSON.stringify({ ...e, integrityDigest: digest(e) }));
    await assert.rejects(taskStatus(ctx, c.id, false), rejects('TASK_ACCEPTANCE_EVIDENCE_MISMATCH'));
  } else {
    const store = new TaskStore(f.state, f.workspace), file = path.join(store.location(c.id), 'contract.json'), value = JSON.parse(await fs.readFile(file, 'utf8')); delete value.integrityDigest;
    if (kind === 'missing-binding') delete value.acceptanceBinding;
    if (kind === 'orphan-binding') delete value.acceptancePolicy;
    if (kind === 'gate-binding') value.acceptanceBinding[0].gateId = 'absent';
    if (kind === 'duplicate-binding') value.acceptanceBinding.push(value.acceptanceBinding[0]);
    await fs.writeFile(file, JSON.stringify({ ...value, integrityDigest: digest(value) }));
    await assert.rejects(store.read(c.id), rejects('ACCEPTANCE_BINDING_MISMATCH'));
  }
}));

test('bound verifier returns fixed mapping but model cannot replace/waive it; no approval or counter reset', () => using('model', async f => {
  const ctx = context(f), c = await createTask(ctx, input()); await approveTask(ctx, c.id, c.integrityDigest);
  const verifier = await createTaskVerifier({ ...ctx, taskId: c.id, contractDigest: c.integrityDigest, approvedPlanDigest: c.planDigest, allowedGateIds: c.gateIds });
  for (const key of ['acceptancePolicy', 'acceptanceBinding', 'claimTruth', 'waiver']) {
    const r = await verifier.verify({ gateId: 'unit', [key]: {} }); assert.equal(r.status, 'BLOCKED'); assert.deepEqual(r.reasonCodes, ['INVALID_REQUEST']);
  }
  assert.equal((await taskStatus(ctx, c.id, false)).attemptsUsed, 0);
  const r = await verifier.verify({ gateId: 'unit' }); assert.equal(r.task!.acceptance!.criteria[0].recordedGateCoverage, 'ALL_LATEST_PASS');
  await approveTask(ctx, c.id, c.integrityDigest); assert.equal((await taskStatus(ctx, c.id, false)).attemptsUsed, 1); await verifier.close();
}));

test('fixed Gate policy drift is PLAN_DRIFT, not a changed acceptance mapping or reset', () => using('drift', async f => {
  const ctx = context(f), c = await createTask(ctx, input()); await approveTask(ctx, c.id, c.integrityDigest); await runTask(ctx, c.id);
  f.config.gates.unit.testExpectations!.requiredPaths = [['replacement']]; await f.save();
  await assert.rejects(taskReview(ctx, c.id), rejects('PLAN_DRIFT')); await assert.rejects(runTask(ctx, c.id), rejects('PLAN_DRIFT'));
  const s = await taskStatus(ctx, c.id, false); assert.equal(s.attemptsUsed, 1); assert.equal(s.acceptance!.policyDigest, digest(policy()));
}));

test('compiled CLI inline mapping is reviewed before TTY approval; no file read or run-time replacement flag', () => using('cli', async f => {
  const p = policy(), common = ['--workspace', f.workspace, '--state-dir', f.state, '--id', 'claims'];
  const args = ['task', 'start', ...common, '--goal', '고정 주장 검사', '--acceptance-json', JSON.stringify(p)];
  const terminalProcess = terminal(f.workspace, args);
  try {
    const text = await terminalProcess.until('[y/N]:'); assert.match(text, /고정 acceptance 매핑/); assert.ok(text.includes(p.criteria[0].claim)); assert.match(text, /regression/);
    terminalProcess.send({ input: 'y\n' }); const approved = await terminalProcess.closed; assert.equal(approved.code, 0, approved.output);
    const env = { PATH: process.env.PATH, HOME: f.root, TMPDIR: process.env.TMPDIR };
    const run = JSON.parse((await exec(process.execPath, [cli, 'task', 'run', ...common, '--json'], { env })).stdout);
    assert.equal(run.task.acceptance.criteria[0].recordedGateCoverage, 'ALL_LATEST_PASS');
    const denied = await exec(process.execPath, [cli, 'task', 'run', ...common, '--acceptance-json', '{}', '--json'], { env }).then(() => null, (e: { stdout: string }) => JSON.parse(e.stdout));
    assert.deepEqual(denied.reasonCodes, ['INVALID_CLI_ARGUMENTS']);
    const c = (await taskReview(context(f), 'claims')).contract;
    assert.equal(c.acceptancePolicy!.criteria[0].claim, p.criteria[0].claim); assert.equal((await taskStatus(context(f), c.id, false)).attemptsUsed, 1);
  } finally { await terminalProcess.stop(); }
}));
