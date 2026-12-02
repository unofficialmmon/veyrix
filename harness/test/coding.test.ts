import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dockerFixture } from './docker-fixture.ts';
import { createTask, approveTask, runTask, taskStatus, stopTask } from '../src/tasks.ts';
import { openLocalSession, closeLocalSession } from '../src/local-session.ts';
import { localProfileDigest } from '../src/local-profile.ts';
import { digest } from '../src/config.ts';
import { runCodingFile, fileRequest } from '../src/coding.ts';
import type { CodingContext, FileKind, FileRequest } from '../src/coding.ts';
import type { FileOperations, NativeResult } from '../pi/native-tools.ts';
import type { HostBinding } from '../src/local-policy.ts';
import { TaskStore } from '../src/task-store.ts';
import type { TaskState } from '../src/task-store.ts';
import { createTaskVerifier } from '../src/task-verifier.ts';
import { piLaunchPlan } from '../src/launch-pi.ts';
const policy = { profile: 'pi-coding-v1' as const, writePaths: ['src'], maxMutations: 5 };
async function fixture(max = 5) {
  const f = await dockerFixture(); await f.put('src/value.mjs', 'export const value = 1;\n'); await f.put('other.txt', 'PREEXISTING');
  f.config.snapshot = { profile: 'workspace-inputs-v2', readPaths: ['src', 'test', 'other.txt'], excludePaths: [], dependencyRoots: [], outputPaths: [] }; await f.save();
  const context = { workspace: f.workspace, stateRoot: f.state }, input = { id: 'coding', title: 'coding', goal: 'fix value',
    declaredModifyPaths: ['src'], gateIds: ['unit'], maxAttempts: 5, codingPolicy: { ...policy, maxMutations: max },
    localPolicy: { profile: 'local-operator-v1' as const, maxVerificationMs: 30000, attemptWindowMs: 10000 } };
  const contract = await createTask({ ...context, configPath: f.configPath }, input);
  await approveTask(context, contract.id, contract.integrityDigest, undefined, { channel: 'operator-cli', processNonce: randomUUID() });
  const host: HostBinding = { host: 'pi-cli', frontend: 'rpc', version: '1.4.0', sessionId: randomUUID(), processId: process.pid,
    processNonce: randomUUID(), profileDigest: await localProfileDigest('pi-cli'), coding: { profile: 'pi-coding-v1', nativeDigest: digest('trusted-unit-invoker-not-Pi-runtime') } };
  const handle = await openLocalSession(context, contract.id, contract.integrityDigest, host);
  const coding: CodingContext = { ...context, taskId: contract.id, contractDigest: contract.integrityDigest, handle, host };
  const store = new TaskStore(f.state, f.workspace);
  const call = (kind: FileKind, p: unknown, invoke = write, signal?: AbortSignal) => runCodingFile(coding, kind, p, signal, invoke);
  const archive = async (name: string) => { if (process.env.VH_LOCAL_ARTIFACTS) { const dir = path.join(process.env.VH_LOCAL_ARTIFACTS, 'coding-' + name); await fs.mkdir(path.dirname(dir), { recursive: true }); await fs.cp(f.root, dir, { recursive: true }); } await f.clean(); };
  return { ...f, context, input, contract, coding, call, store, archive };
}
const ok = (): NativeResult => ({ content: [{ type: 'text', text: 'native simulation' }] });
async function write(p: FileRequest, ops: FileOperations): Promise<NativeResult> { await ops.mkdir(path.dirname(p.path)); await ops.writeFile(p.path, p.content!); return ok(); }

test('coding request is bounded, strict and cloned before asynchronous work', () => {
  const original = { path: 'src/a', edits: [{ oldText: 'OLD', newText: 'NEW' }] }, copy = fileRequest('edit', original);
  original.edits[0].newText = 'INJECTED'; assert.equal(copy.edits![0].newText, 'NEW');
  for (const p of [{ path: 'src/a', content: 'x', command: 'id' }, { path: 'src/a', content: 'x', taskId: 'other' }, { path: 'src/a', content: '\0' }, { path: 'src/a', content: 'x'.repeat(131072) }]) assert.throws(() => fileRequest('write', p));
  assert.throws(() => fileRequest('edit', { path: 'a', oldText: 'x', newText: 'y' }));
  assert.throws(() => fileRequest('read', { path: 'a', limit: 0 }));
  assert.doesNotThrow(() => fileRequest('write', { path: 'a', content: 'literal \\u0000' }));
});
test('new coding policy cannot be silently granted to legacy/non-local/native-backend tasks', async () => {
  const f = await fixture(); try {
    const { codingPolicy: _c, ...legacy } = f.input; assert.ok(_c);
    await assert.rejects(createTask({ ...f.context, configPath: f.configPath }, { ...legacy, id: 'no-local', localPolicy: undefined, codingPolicy: policy }));
    await assert.rejects(createTask({ ...f.context, configPath: f.configPath }, { ...f.input, id: 'contradiction', declaredModifyPaths: ['test'] }), /CODING_SCOPE_OUTSIDE_DECLARED/);
    delete f.config.execution.backend; await f.save();
    await assert.rejects(createTask({ ...f.context, configPath: f.configPath }, { ...f.input, id: 'native' }), /CODING_REQUIRES_DOCKER/);
    const r = await f.store.read('coding'); assert.equal(r.state.coding!.operations.length, 0);
  } finally { await f.archive('policy'); }
});
test('write uses a fixed target; record identity/reference and cumulative mutation count survive session close', async () => {
  const f = await fixture(); try {
    await f.call('write', { path: 'src/value.mjs', content: 'export const value = 2;\n' });
    const s = (await f.store.read('coding')).state, record = await f.store.fileOperation(f.contract, s.coding!.operations[0].id);
    assert.equal(record.outcome, 'written'); assert.equal(record.before.bytes, Buffer.byteLength('export const value = 1;\n')); assert.notEqual(record.before.contentDigest, record.after!.contentDigest);
    assert.equal(record.path, 'src/value.mjs'); assert.equal(record.admissionId, f.coding.handle.admissionId); assert.equal(s.local!.chargedMs, 0);
    assert.equal((await taskStatus(f.context, 'coding', false)).local!.hostMutationAuthority, 'GUARDED_PI_TOOLS');
    await closeLocalSession(f.context, 'coding', f.coding.handle);
    assert.equal((await f.store.read('coding')).state.coding!.operations.length, 1);
    assert.equal((await taskStatus(f.context, 'coding', false)).local!.hostMutationAuthority, 'UNAVAILABLE');
  } finally { await f.archive('write'); }
});
test('new files require an existing exact parent; no implicit directories or replace/rename path', async () => {
  const f = await fixture(); try {
    await f.call('write', { path: 'src/new.txt', content: 'NEW' }); assert.equal(await fs.readFile(path.join(f.workspace, 'src/new.txt'), 'utf8'), 'NEW');
    await assert.rejects(f.call('write', { path: 'src/missing/new.txt', content: 'x' }));
    await assert.rejects(fs.lstat(path.join(f.workspace, 'src/missing')));
    assert.equal((await f.store.read('coding')).state.coding!.operations.length, 1);
  } finally { await f.archive('new'); }
});
test('scope/protected/ambiguous paths reject before any mutation reservation', async () => {
  const f = await fixture(); try {
    for (const p of ['other.txt', '.env', '.git/index', '.agents/skills/owned.txt', '.pi/settings.json', '.veyrix-harness/config.json', 'src/package.json', 'src/tsconfig.app.json', '../escape', '~/escape', '@src/value.mjs', 'src/../other.txt', 'src/white space.txt', 'src/é.txt']) await assert.rejects(f.call('write', { path: p, content: 'BAD' }));
    assert.equal(await fs.readFile(path.join(f.workspace, 'other.txt'), 'utf8'), 'PREEXISTING');
    assert.equal((await f.store.read('coding')).state.coding!.operations.length, 0);
  } finally { await f.archive('paths'); }
});
test('read is separately scoped, excludes secrets and rejects binary, aliases, directories and large files', async () => {
  const f = await fixture(); try {
    const read = async (p: FileRequest, ops: FileOperations) => ({ content: [{ type: 'text' as const, text: (await ops.readFile(p.path)).toString() }] });
    assert.match((await f.call('read', { path: 'other.txt' }, read)).content[0].text, /PREEXISTING/);
    const denied = await f.call('read', { path: 'other.txt' }, async (p, ops) => { await ops.writeFile(p.path, 'BAD'); return ok(); });
    assert.equal(denied.isError, true); assert.equal(denied.content[0].text, 'NATIVE_OPERATION_DENIED');
    assert.equal(await fs.readFile(path.join(f.workspace, 'other.txt'), 'utf8'), 'PREEXISTING');
    await f.put('src/binary', '\0BINARY'); await f.put('src/big.txt', 'x'.repeat(1048577)); await f.put('outside/secret', 'SECRET');
    await fs.symlink(path.join(f.workspace, 'outside/secret'), path.join(f.workspace, 'src/link'));
    await fs.link(path.join(f.workspace, 'outside/secret'), path.join(f.workspace, 'src/hard'));
    for (const p of ['src/binary', 'src/big.txt', 'src/link', 'src/hard', 'src', 'outside/secret', '.env']) await assert.rejects(f.call('read', { path: p }, read));
    assert.equal((await f.store.read('coding')).state.coding!.operations.length, 0);
  } finally { await f.archive('read'); }
});
test('alias writes cannot alter the external fixture target', async () => {
  const f = await fixture(); try {
    await f.put('outside/secret', 'SECRET'); await fs.symlink('../outside/secret', path.join(f.workspace, 'src/link'));
    await fs.link(path.join(f.workspace, 'outside/secret'), path.join(f.workspace, 'src/hard'));
    for (const p of ['src/link', 'src/hard']) await assert.rejects(f.call('write', { path: p, content: 'BAD' }));
    assert.equal(await fs.readFile(path.join(f.workspace, 'outside/secret'), 'utf8'), 'SECRET');
  } finally { await f.archive('aliases'); }
});
test('native operation callbacks cannot redirect the bound target', async () => {
  const f = await fixture(); try {
    const result = await f.call('write', { path: 'src/value.mjs', content: 'NEW' }, async (_p, ops) => { await ops.writeFile(path.join(f.workspace, 'other.txt'), 'BAD'); return ok(); });
    assert.equal(result.isError, true); assert.match(result.content[0].text, /NATIVE_TARGET_CHANGED/);
    const content = await f.call('write', { path: 'src/value.mjs', content: 'APPROVED' }, async (p, ops) => { await ops.writeFile(p.path, 'DIFFERENT'); return ok(); });
    assert.equal(content.isError, true); assert.equal(content.content[0].text, 'NATIVE_CONTENT_CHANGED');
    assert.equal(await fs.readFile(path.join(f.workspace, 'src/value.mjs'), 'utf8'), 'export const value = 1;\n');
    assert.equal(await fs.readFile(path.join(f.workspace, 'other.txt'), 'utf8'), 'PREEXISTING');
    const s = (await f.store.read('coding')).state; assert.equal((await f.store.fileOperation(f.contract, s.coding!.operations[0].id)).outcome, 'not-written');
  } finally { await f.archive('native-target'); }
});
test('late caller mutation cannot change the frozen input passed to native operations', async () => {
  const f = await fixture(); try {
    const p = { path: 'src/value.mjs', content: 'GOOD' };
    await f.call('write', p, async (bound, ops) => { assert.ok(Object.isFrozen(bound)); p.path = 'other.txt'; p.content = 'BAD'; return write(bound, ops); });
    assert.equal(await fs.readFile(path.join(f.workspace, 'src/value.mjs'), 'utf8'), 'GOOD'); assert.equal(await fs.readFile(path.join(f.workspace, 'other.txt'), 'utf8'), 'PREEXISTING');
  } finally { await f.archive('late'); }
});
test('verification and mutation share a durable cooperative workspace/task barrier', async () => {
  const f = await fixture(); try {
    let started!: () => void, finish!: () => void; const entered = new Promise<void>(r => { started = r; }), release = new Promise<void>(r => { finish = r; });
    const call = f.call('write', { path: 'src/value.mjs', content: 'GOOD' }, async (p, ops) => { started(); await release; return write(p, ops); });
    await entered;
    await assert.rejects(runTask(f.context, 'coding', 'unit', undefined, f.contract.integrityDigest, f.coding.handle), /TASK_BUSY_OR_UNRECONCILED/);
    await assert.rejects(f.call('read', { path: 'src/value.mjs' }), /TASK_BUSY_OR_UNRECONCILED/);
    assert.ok((await f.store.read('coding')).state.coding!.active); finish(); await call;
    assert.equal((await f.store.read('coding')).state.attempts.length, 0);
  } finally { await f.archive('barrier'); }
});
test('mutation budget is cumulative; failed native matching consumes one attempt and approval cannot reset it', async () => {
  const f = await fixture(1); try {
    await f.call('edit', { path: 'src/value.mjs', edits: [{ oldText: 'MISSING', newText: 'NEW' }] }, async () => { throw Error('native matching failure'); });
    await assert.rejects(f.call('write', { path: 'src/value.mjs', content: 'NEW' }), /CODING_MUTATION_LIMIT/);
    await approveTask(f.context, 'coding', f.contract.integrityDigest, undefined, { channel: 'operator-cli', processNonce: randomUUID() });
    assert.equal((await f.store.read('coding')).state.coding!.operations.length, 1);
  } finally { await f.archive('budget'); }
});
test('stop and cancellation are checked again immediately before the bound effect', async () => {
  const f = await fixture(); try {
    const result = await f.call('write', { path: 'src/value.mjs', content: 'NEW' }, async (p, ops) => { await stopTask(f.context, 'coding'); return write(p, ops); });
    assert.equal(result.isError, true); assert.equal(await fs.readFile(path.join(f.workspace, 'src/value.mjs'), 'utf8'), 'export const value = 1;\n');
    const s = (await f.store.read('coding')).state; assert.equal((await f.store.fileOperation(f.contract, s.coding!.operations[0].id)).outcome, 'not-written');
  } finally { await f.archive('stop'); }
});
test('abort after a known completed write retains a written/cancelled immutable record', async () => {
  const f = await fixture(); try {
    const abort = new AbortController();
    await f.call('write', { path: 'src/value.mjs', content: 'NEW' }, async (p, ops) => { await write(p, ops); abort.abort(); throw Error('native cancelled after write'); }, abort.signal);
    const s = (await f.store.read('coding')).state, record = await f.store.fileOperation(f.contract, s.coding!.operations[0].id);
    assert.equal(record.outcome, 'written'); assert.equal(record.cancelled, true); assert.equal(s.coding!.active, null);
  } finally { await f.archive('abort'); }
});
test('detected source change between native read and effect rejects without overwriting external edits', async () => {
  const f = await fixture(); try {
    const result = await f.call('write', { path: 'src/value.mjs', content: 'NEW' }, async (p, ops) => { await fs.writeFile(p.path, 'EXTERNAL'); return write(p, ops); });
    assert.equal(result.isError, true); assert.equal(await fs.readFile(path.join(f.workspace, 'src/value.mjs'), 'utf8'), 'EXTERNAL');
  } finally { await f.archive('drift'); }
});
test('known Veyrix metadata presence blocks mutation without reading its contents', async () => {
  const f = await fixture(); try {
    await f.put('veyrix.yml', 'DO-NOT-READ'); await assert.rejects(f.call('write', { path: 'src/value.mjs', content: 'NEW' }), /CODING_MANAGED_OWNERSHIP_UNSUPPORTED/);
    assert.equal((await f.store.read('coding')).state.coding!.operations.length, 0);
  } finally { await f.archive('ownership'); }
});
test('source change view is baseline-relative, does not attribute prior/outside edits or hide them', async () => {
  const f = await fixture(); try {
    let status = await taskStatus(f.context, 'coding'); assert.equal(status.coding!.outsideObservedChanges.length, 0);
    await fs.writeFile(path.join(f.workspace, 'other.txt'), 'EXTERNAL'); status = await taskStatus(f.context, 'coding');
    assert.ok(status.coding!.outsideObservedChanges.includes('other.txt')); assert.equal(status.coding!.mutationsUsed, 0);
  } finally { await f.archive('baseline'); }
});
test('failed mutation record publication retains active reservation, workspace barrier and session', async t => {
  const f = await fixture(); try {
    t.mock.method(TaskStore.prototype, 'saveFileOperation', async () => { throw Error('fixture publication failure'); });
    await assert.rejects(f.call('write', { path: 'src/value.mjs', content: 'WRITTEN' }), /TASK_NEEDS_RECONCILIATION/);
    assert.equal(await fs.readFile(path.join(f.workspace, 'src/value.mjs'), 'utf8'), 'WRITTEN');
    assert.ok((await f.store.read('coding')).state.coding!.active); await assert.rejects(closeLocalSession(f.context, 'coding', f.coding.handle));
    assert.equal((await taskStatus(f.context, 'coding', false)).phase, 'OPERATION_PENDING');
  } finally { await f.archive('publish-fault'); }
});
test('failed operation reference commit keeps immutable orphan evidence and no automatic replay', async t => {
  const f = await fixture(); try {
    const original = TaskStore.prototype.writeState;
    t.mock.method(TaskStore.prototype, 'writeState', async function (this: TaskStore, id: string, state: TaskState, revision: number) { if (state.coding?.operations.length) throw Error('fixture reference failure'); return original.call(this, id, state, revision); });
    await assert.rejects(f.call('write', { path: 'src/value.mjs', content: 'WRITTEN' }), /TASK_NEEDS_RECONCILIATION/);
    const s = (await f.store.read('coding')).state; assert.ok(s.coding!.active); assert.equal(s.coding!.operations.length, 0);
    assert.equal((await f.store.fileOperation(f.contract, s.coding!.active!.id)).outcome, 'written'); await assert.rejects(f.call('write', { path: 'src/value.mjs', content: 'REPLAY' }));
  } finally { await f.archive('reference-fault'); }
});
test('session/profile mismatch and caller policy injection cannot invoke native operations', async () => {
  const f = await fixture(); try {
    const ctx = structuredClone(f.coding); ctx.host.sessionId = randomUUID();
    await assert.rejects(runCodingFile(ctx, 'write', { path: 'src/value.mjs', content: 'BAD' }, undefined, write), /LOCAL_SESSION_CHANGED/);
    ctx.host = { ...f.coding.host, profileDigest: digest('changed-profile') };
    await assert.rejects(runCodingFile(ctx, 'write', { path: 'src/value.mjs', content: 'BAD' }, undefined, write), /LOCAL_PROFILE_CHANGED/);
    const bound = await createTaskVerifier({ ...f.context, configPath: f.configPath, taskId: 'coding', contractDigest: f.contract.integrityDigest,
      approvedPlanDigest: f.contract.planDigest, allowedGateIds: ['unit'] }).catch(() => null); assert.equal(bound, null);
    await assert.rejects(f.call('write', { path: 'src/value.mjs', content: 'BAD', codingPolicy: { writePaths: ['.'] } }));
    assert.equal((await f.store.read('coding')).state.coding!.operations.length, 0);
  } finally { await f.archive('binding'); }
});
test('review: bound native callbacks expire after invocation settles, before reservation/locks are released', async () => {
  const f = await fixture(); try {
    let retained: FileOperations | undefined, target = '';
    const result = await f.call('write', { path: 'src/value.mjs', content: 'LATE' }, async (p, ops) => { retained = ops; target = p.path; return ok(); });
    assert.equal(result.isError, true); const state = (await f.store.read('coding')).state;
    assert.equal((await f.store.fileOperation(f.contract, state.coding!.operations[0].id)).outcome, 'not-written');
    await assert.rejects(retained!.writeFile(target, 'LATE'), /NATIVE_OPERATION_CLOSED/);
    await assert.rejects(retained!.readFile(target), /NATIVE_OPERATION_CLOSED/);
    assert.equal(await fs.readFile(target, 'utf8'), 'export const value = 1;\n');
    assert.deepEqual((await f.store.read('coding')).state, state);
  } finally { await f.archive('expired-callback'); }
});

test('review: ignored callback rejection cannot become a successful read or escape as an unhandled rejection', async () => {
  const f = await fixture(); try {
    const r = await f.call('read', { path: 'src/value.mjs' }, async (p, ops) => { void ops.writeFile(p.path, 'BAD'); return ok(); });
    assert.equal(r.isError, true); assert.equal(r.content[0].text, 'NATIVE_OPERATION_DENIED');
    assert.equal((await f.store.read('coding')).state.coding!.operations.length, 0);
  } finally { await f.archive('dropped-callback'); }
});

test('code launcher requires explicit provider/model and CLI arguments do not grant authority', async () => {
  await assert.rejects(piLaunchPlan({ workspace: '/absent', stateRoot: '/absent-state', taskId: 'x', piCli: '/absent-cli', agentDir: '/absent-agent', model: 'implicit' }), (e:any)=>e.code==='EXPLICIT_PI_MODEL_REQUIRED' && e.diagnostic.message.includes('provider/model-id') && !e.diagnostic.message.includes('implicit'));
});
test('compiled task CLI requires explicit coding opt-in and shows its distinct bounded policy', async () => {
  const f = await fixture(); try {
    const cli = fileURLToPath(new URL('../dist/src/cli.js', import.meta.url));
    const run = (args: string[]) => new Promise<{ code: number | string; stdout: string }>(resolve => execFile(process.execPath, [cli, ...args, '--workspace', f.workspace, '--state-dir', f.state],
      { cwd: f.workspace, env: { PATH: process.env.PATH, HOME: f.root }, encoding: 'utf8' }, (error, stdout) => resolve({ code: (error as any)?.code ?? 0, stdout })));
    const base = ['task', 'create', '--id', 'cli-draft', '--goal', 'coded task', '--coding-scope', 'src', '--max-mutations', '2', '--json'];
    const denied = await run(base); assert.equal(denied.code, 2); assert.deepEqual(JSON.parse(denied.stdout).reasonCodes, ['CODING_REQUIRES_LOCAL_POLICY']);
    const created = await run([...base, '--trust-profile', 'local-operator-v1']); assert.equal(created.code, 0, created.stdout);
    const view = JSON.parse(created.stdout); assert.equal(view.phase, 'DRAFT'); assert.equal(view.coding.maxMutations, 2); assert.equal(view.coding.mutationsUsed, 0);
    const record = await f.store.read('cli-draft'); assert.deepEqual(record.contract.declaredModifyPaths, ['src']); assert.equal(record.state.approval, null);
    const invalid = await run(['task', 'create', '--id', 'invalid', '--goal', 'x', '--max-mutations', '10', '--json']); assert.equal(invalid.code, 2);
    const code = await run(['code', '--id', 'coding', '--pi', '/absent', '--agent-dir', '/absent', '--model', 'fixture/fixture']); assert.equal(code.code, 2); assert.deepEqual(JSON.parse(code.stdout).reasonCodes, ['INTERACTIVE_TTY_REQUIRED']);assert.match(JSON.parse(code.stdout).diagnostic.message,/일반 터미널/);
    const missing=await run(['code','--id','coding']);assert.equal(missing.code,2);assert.match(JSON.parse(missing.stdout).diagnostic.message,/--agent-dir/);
  } finally { await f.archive('cli'); }
});
test('launcher refuses a resource-bearing/shared agent before any Pi import, model call or state/session change', async () => {
  const f = await fixture(); try {
    const agentDir = path.join(f.root, 'shared-agent'); await fs.mkdir(agentDir, { mode: 0o700 }); await fs.writeFile(path.join(agentDir, 'settings.json'), JSON.stringify({ packages: ['unapproved-extension'] }));
    await assert.rejects(piLaunchPlan({ ...f.context, taskId: 'coding', piCli: '/absent', agentDir, model: 'fixture/fixture' }), /DEDICATED_MINIMAL_PI_AGENT_REQUIRED/);
    assert.equal((await f.store.read('coding')).state.local!.epoch, 1); assert.equal((await f.store.read('coding')).state.coding!.operations.length, 0);
  } finally { await f.archive('agent'); }
});
