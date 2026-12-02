import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';
import mutableFs from 'node:fs/promises';
import { syncBuiltinESMExports } from 'node:module';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fixture } from './helpers.ts';
import { digest, loadPlan, validateConfig } from '../src/config.ts';
import type { SnapshotPolicy } from '../src/config.ts';
import { observeInputs, compareInputs, domainReady } from '../src/observation.ts';
import { parseIndex, observeIndex } from '../src/git-index.ts';
import { createTask, approveTask, runTask, taskStatus, listTasks, stopTask } from '../src/tasks.ts';
import { TaskStore } from '../src/task-store.ts';
const exec = promisify(execFile);
const policy = (): SnapshotPolicy => ({ profile: 'workspace-inputs-v2', readPaths: ['.'], excludePaths: [], dependencyRoots: [], outputPaths: [] });
const draft = { id: 'domain', title: '입력 domain', goal: '입력 변화와 최초 기준 기록', declaredModifyPaths: [], gateIds: ['unit'], maxAttempts: 5 };
async function setup() {
  const f = await fixture(); f.config.snapshot = policy();
  const git = (...args: string[]) => exec('git', ['-c', 'core.hooksPath=/dev/null', '-c', 'core.fsmonitor=false', ...args], { cwd: f.workspace,
    env: { PATH: process.env.PATH, HOME: f.root, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null' } });
  await f.put('src/lib.txt', 'initial'); await f.put('.gitignore', 'coverage/\n*.ignored\nnode_modules/\n');
  await git('init', '--quiet', '--object-format=sha1'); await git('add', '--', 'src', 'test', '.gitignore'); await git('update-index', '--index-version=2'); await f.save();
  const ctx = { workspace: f.workspace, configPath: f.configPath, stateRoot: f.state };
  const capture = async () => { const p = await loadPlan(f.workspace, f.configPath); return observeInputs(f.workspace, f.configPath, f.config.snapshot!, undefined, p.configDigest); };
  return { ...f, git, ctx, capture };
}
const fails = (code: string) => (e: unknown) => (e as { code: string }).code === code;
function signed(payload: Buffer) { return Buffer.concat([payload, createHash('sha1').update(payload).digest()]); }
function index(name = 'src/a', mode = 0o100644, flags = 0) {
  const n = Buffer.from(name); const entry = Buffer.alloc(Math.ceil((62 + n.length + 1) / 8) * 8);
  entry.writeUInt32BE(mode, 24); entry.writeUInt16BE(n.length | flags, 60); n.copy(entry, 62);
  const header = Buffer.alloc(12); header.write('DIRC'); header.writeUInt32BE(2, 4); header.writeUInt32BE(1, 8);
  return signed(Buffer.concat([header, entry]));
}

test('Git 2.43 fixtures: SHA-1 v2/v3 flags are metadata; actual file bytes still determine changes', async () => {
  const f = await setup();
  try {
    assert.ok(parseIndex(await fs.readFile(path.join(f.workspace, '.git/index'))).some(e => e.path === 'src/lib.txt'));
    await f.git('update-index', '--assume-unchanged', '--', 'src/lib.txt');
    await f.git('update-index', '--skip-worktree', '--', 'test/pass.test.mjs');
    const before = await f.capture(); const entries = before.domain!.index.entries;
    assert.equal(entries.find(e => e.path === 'src/lib.txt')?.assumeValid, true);
    assert.equal(entries.find(e => e.path === 'test/pass.test.mjs')?.skipWorktree, true);
    assert.equal(domainReady(before), true);
    const target = path.join(f.workspace, 'src/lib.txt'), st = await fs.stat(target);
    await fs.writeFile(target, 'changed'); await fs.utimes(target, st.atime, st.mtime);
    assert.equal((await f.git('diff', '--', 'src/lib.txt')).stdout, '');
    assert.ok(compareInputs(before, await f.capture()).changed.includes('src/lib.txt'));
  } finally { await f.clean(); }
});

test('index parser rejects corruption, traversal, merge stages, gitlinks, sparse/split and unsupported formats', () => {
  assert.equal(parseIndex(index())[0].path, 'src/a');
  const corrupt = index(); corrupt[20] ^= 1;
  const v4 = Buffer.from(index().subarray(0, -20)); v4.writeUInt32BE(4, 4);
  const split = Buffer.concat([index().subarray(0, -20), Buffer.from('link'), Buffer.alloc(4)]);
  const sha256 = Buffer.concat([index().subarray(0, -20), createHash('sha256').update(index().subarray(0, -20)).digest()]);
  for (const bytes of [corrupt, signed(v4), signed(split), sha256, index('../xx'), index('.git/x'), index('src/a', 0o160000), index('src/a', 0o040000), index('src/a', 0o100644, 0x1000), index('src/a', 0o100644, 0x4000)]) {
    assert.throws(() => parseIndex(bytes), fails('UNSUPPORTED_GIT_INDEX'));
  }
});

test('index-only changes invalidate comparisons even when worktree bytes match', async () => {
  const f = await setup();
  try {
    const before = await f.capture(); await f.git('update-index', '--assume-unchanged', '--', 'src/lib.txt');
    const after = await f.capture(); assert.ok(compareInputs(before, after).changed.includes('<git-index>'));
    assert.equal(before.entries.find(e => e.path === 'src/lib.txt')?.contentDigest, after.entries.find(e => e.path === 'src/lib.txt')?.contentDigest);
  } finally { await f.clean(); }
});

test('untracked and ignored inputs remain observed; output declarations are inventory, never input exclusions', async () => {
  const f = await setup();
  try {
    if (f.config.snapshot?.profile !== 'workspace-inputs-v2') throw Error();
    f.config.snapshot.outputPaths = ['coverage']; await f.save();
    await f.put('scratch.ignored', 'ignored input'); await f.put('coverage/result.txt', 'old');
    const before = await f.capture(); assert.ok(before.domain!.untrackedEntries.includes('scratch.ignored'));
    assert.ok(before.domain!.outputEntries.includes('coverage/result.txt')); assert.ok(before.entries.find(e => e.path === 'coverage/result.txt')?.contentDigest);
    await f.put('coverage/result.txt', 'new'); assert.ok(compareInputs(before, await f.capture()).changed.includes('coverage/result.txt'));
  } finally { await f.clean(); }
});

test('Git metadata reader never opens local Git config/includes or runs configured hooks', async () => {
  const f = await setup(); const open = mutableFs.open; const seen: string[] = [];
  try {
    const privateFile = path.join(f.root, 'synthetic-private'); await fs.writeFile(privateFile, 'synthetic');
    await fs.writeFile(path.join(f.workspace, '.git/config'), `[include]\n path = ${privateFile}\n[core]\n fsmonitor = ./hook\n`);
    await f.put('hook', '#!/bin/sh\ntouch hooked\n'); await fs.chmod(path.join(f.workspace, 'hook'), 0o700);
    mutableFs.open = async (p, flags, mode) => { seen.push(String(p)); return open(p, flags, mode); }; syncBuiltinESMExports();
    const o = await f.capture(); assert.equal(domainReady(o), true);
    assert.ok(seen.includes(path.join(f.workspace, '.git/index'))); assert.ok(!seen.includes(privateFile)); assert.ok(!seen.includes(path.join(f.workspace, '.git/config')));
    await assert.rejects(fs.stat(path.join(f.workspace, 'hooked')), { code: 'ENOENT' });
  } finally { mutableFs.open = open; syncBuiltinESMExports(); await f.clean(); }
});

test('dependency reads require explicit package roots and retain protected-name exclusions', async () => {
  const f = await setup(); const open = mutableFs.open; const seen: string[] = [];
  try {
    if (f.config.snapshot?.profile !== 'workspace-inputs-v2') throw Error();
    f.config.snapshot.dependencyRoots = ['node_modules/demo']; f.config.snapshot.requiredFiles = ['node_modules/demo/index.js']; await f.save();
    await f.put('node_modules/demo/package.json', '{"name":"demo","version":"1.0.0"}');
    await f.put('node_modules/demo/index.js', 'export default 1;'); await f.put('node_modules/demo/.env', 'synthetic secret'); await f.put('node_modules/other/index.js', 'unselected');
    mutableFs.open = async (p, flags, mode) => { seen.push(String(p)); return open(p, flags, mode); }; syncBuiltinESMExports();
    const before = await f.capture(); assert.equal(domainReady(before), true);
    assert.ok(seen.includes(path.join(f.workspace, 'node_modules/demo/index.js')));
    assert.ok(!seen.some(p => p.endsWith('/demo/.env') || p.endsWith('/other/index.js')));
    assert.equal((await (await f.prepare()).verify({ gateId: 'unit' })).status, 'ACTUAL_PASS');
    await f.put('node_modules/demo/index.js', 'export default 2;');
    assert.ok(compareInputs(before, await f.capture()).changed.includes('<declared-dependencies>'));
    await fs.unlink(path.join(f.workspace, 'node_modules/demo/index.js'));
    assert.equal((await (await f.prepare()).verify({ gateId: 'unit' })).reasonCodes[0], 'REQUIRED_INPUTS_UNOBSERVED');
  } finally { mutableFs.open = open; syncBuiltinESMExports(); await f.clean(); }
});

test('unobserved Git domain blocks all core gates without spawning, unlike an implicit no-Git fallback', async () => {
  const f = await setup();
  try {
    const verifier = await f.prepare(); await fs.unlink(path.join(f.workspace, '.git/index'));
    const r = await verifier.verify({ gateId: 'unit' }); assert.deepEqual(r.reasonCodes, ['INPUT_DOMAIN_UNOBSERVED']); assert.equal(r.execution, null);
    assert.equal((await observeIndex(f.workspace)).state, 'UNKNOWN');
  } finally { await f.clean(); }
});

test('tracked outside-scope and protected files block without broadening file read authority', async () => {
  for (const denied of ['private/data', '.env']) {
    const f = await setup(); const open = mutableFs.open; let opened = false;
    try {
      await f.put(denied, 'synthetic only'); await f.git('add', '--', denied);
      f.config.snapshot!.readPaths = ['src', 'test', '.gitignore', '.env']; await f.save(); const v = await f.prepare();
      mutableFs.open = async (p, flags, mode) => { if (String(p) === path.join(f.workspace, denied)) opened = true; return open(p, flags, mode); }; syncBuiltinESMExports();
      const r = await v.verify({ gateId: 'unit' }); assert.deepEqual(r.reasonCodes, ['INPUT_DOMAIN_UNOBSERVED']); assert.equal(opened, false);
    } finally { mutableFs.open = open; syncBuiltinESMExports(); await f.clean(); }
  }
});

test('tracked output disguise and explicit test/config output declarations are rejected', async () => {
  const f = await setup();
  try {
    if (f.config.snapshot?.profile !== 'workspace-inputs-v2') throw Error();
    f.config.snapshot.outputPaths = ['src']; await f.save();
    const r = await (await f.prepare()).verify({ gateId: 'unit' }); assert.deepEqual(r.reasonCodes, ['INPUT_DOMAIN_UNOBSERVED']); assert.match(r.failureExcerpt, /OUTPUT_INPUT_CONFLICT/);
    for (const output of ['test', '.veyrix-harness']) {
      f.config.snapshot.outputPaths = [output]; await f.save(); await assert.rejects(loadPlan(f.workspace, f.configPath), fails('INVALID_OUTPUT_DECLARATION'));
    }
  } finally { await f.clean(); }
});

test('fixed runner environment changes are visible without persisting environment values or reading edited commands', async () => {
  const f = await setup();
  try {
    f.config.gates.unit.env.FIXTURE_TOKEN = 'synthetic-secret-123'; await f.save(); const before = await f.capture();
    assert.ok(!JSON.stringify(before).includes('synthetic-secret-123'));
    const old = await loadPlan(f.workspace, f.configPath);
    f.config.gates.unit.env.EXTRA = 'changed'; await f.save(); const after = await f.capture();
    assert.ok(compareInputs(before, after).changed.includes('<runner-environment>'));
    f.config.gates.unit.argv = ['--test', '--test-reporter=tap', '../forbidden.test.mjs']; await f.save();
    const frozen = await observeInputs(f.workspace, f.configPath, f.config.snapshot!, undefined, old.configDigest);
    assert.equal(frozen.domain?.environmentDigest, null); assert.ok(frozen.issues.includes('ENVIRONMENT_IDENTITY_UNKNOWN'));
  } finally { await f.clean(); }
});

test('v2 first-confirmation baseline preserves initial dirty/untracked inputs and never resets on reapproval', async () => {
  const f = await setup();
  try {
    await f.put('src/lib.txt', 'dirty at start'); await f.put('initial.txt', 'untracked at start');
    const c = await createTask(f.ctx, draft); assert.equal((await taskStatus(f.ctx, c.id)).baseline, null);
    await approveTask(f.ctx, c.id, c.integrityDigest); const store = new TaskStore(f.state, f.workspace);
    const { state } = await store.read(c.id); const id = state.approval!.baselineId!;
    const file = path.join(store.location(c.id), 'baselines', id + '.json'); const original = await fs.readFile(file);
    const record = await store.baseline(c, id); assert.ok(record!.observation.domain!.untrackedEntries.includes('initial.txt'));
    assert.equal((await runTask(f.ctx, c.id)).result.status, 'ACTUAL_PASS');
    await f.put('src/lib.txt', 'later edit'); const status = await taskStatus(f.ctx, c.id);
    assert.equal(status.baseline?.comparison, 'CHANGED'); assert.equal(status.gates[0].current.freshness, 'STALE');
    await approveTask(f.ctx, c.id, c.integrityDigest); assert.deepEqual(await fs.readFile(file), original);
    assert.equal((await store.read(c.id)).state.approval!.baselineId, id);
    assert.equal((await listTasks(f.ctx)).tasks[0].baseline?.comparison, 'NOT_OBSERVED');
    assert.equal((await stopTask(f.ctx, c.id)).baseline?.comparison, 'NOT_OBSERVED');
  } finally { await f.clean(); }
});

test('baseline missing reference, missing bytes and mismatched binding are not silently rebuilt', async () => {
  const f = await setup();
  try {
    const c = await createTask(f.ctx, draft); await approveTask(f.ctx, c.id, c.integrityDigest); const store = new TaskStore(f.state, f.workspace);
    const stateFile = path.join(store.location(c.id), 'state.json'); const bytes = await fs.readFile(stateFile); const s = JSON.parse(bytes.toString());
    const id = s.approval.baselineId; delete s.approval.baselineId; const { integrityDigest: _, ...body } = s;
    await fs.writeFile(stateFile, JSON.stringify({ ...body, integrityDigest: digest(body) }));
    await assert.rejects(taskStatus(f.ctx, c.id), fails('TASK_BASELINE_MISSING')); await fs.writeFile(stateFile, bytes);
    const baselineFile = path.join(store.location(c.id), 'baselines', id + '.json'); const baselineBytes = await fs.readFile(baselineFile);
    const b = JSON.parse(baselineBytes.toString()); b.taskId = 'other'; const { integrityDigest: __, ...bb } = b;
    await fs.writeFile(baselineFile, JSON.stringify({ ...bb, integrityDigest: digest(bb) })); await assert.rejects(taskStatus(f.ctx, c.id), fails('TASK_BASELINE_MISMATCH'));
    await fs.unlink(baselineFile); await assert.rejects(runTask(f.ctx, c.id));
  } finally { await f.clean(); }
});

test('baseline publication failure retains operation lock and never adopts the orphan', async () => {
  const f = await setup(); const save = TaskStore.prototype.saveBaseline;
  try {
    const c = await createTask(f.ctx, draft);
    TaskStore.prototype.saveBaseline = async function(contract, observation) { await save.call(this, contract, observation); throw Error('injected after publication'); };
    await assert.rejects(approveTask(f.ctx, c.id, c.integrityDigest), fails('TASK_NEEDS_RECONCILIATION'));
    TaskStore.prototype.saveBaseline = save;
    const status = await taskStatus(f.ctx, c.id); assert.equal(status.phase, 'OPERATION_PENDING'); assert.equal(status.approved, false); assert.equal(status.baseline, null);
    await assert.rejects(approveTask(f.ctx, c.id, c.integrityDigest), fails('TASK_BUSY_OR_UNRECONCILED'));
  } finally { TaskStore.prototype.saveBaseline = save; await f.clean(); }
});

test('stop control corruption after baseline publication cannot commit approval', async () => {
  const f = await setup(); const save = TaskStore.prototype.saveBaseline;
  try {
    const c = await createTask(f.ctx, draft);
    TaskStore.prototype.saveBaseline = async function(contract, observation) {
      const id = await save.call(this, contract, observation); await fs.writeFile(path.join(this.location(contract.id), 'stop.json'), 'broken', { mode: 0o600 }); return id;
    };
    await assert.rejects(approveTask(f.ctx, c.id, c.integrityDigest), fails('TASK_NEEDS_RECONCILIATION'));
    const store = new TaskStore(f.state, f.workspace); assert.equal((await store.read(c.id)).state.approval, null); assert.equal(await store.locked(c.id), true);
  } finally { TaskStore.prototype.saveBaseline = save; await f.clean(); }
});

test('cancellation and missing mandatory controls never acquire new Git metadata authority', async () => {
  const f = await setup(); const open = mutableFs.open; let read = false;
  try {
    const c = await createTask(f.ctx, draft); const abort = new AbortController(); abort.abort();
    mutableFs.open = async (p, flags, mode) => { if (String(p).endsWith('/.git/index')) read = true; return open(p, flags, mode); }; syncBuiltinESMExports();
    await assert.rejects(approveTask(f.ctx, c.id, c.integrityDigest, abort.signal), fails('APPROVAL_CANCELLED'));
    f.config.execution.requiredControls = ['secret-isolation']; const r = await (await f.prepare()).verify({ gateId: 'unit' });
    assert.deepEqual(r.reasonCodes, ['REQUIRED_CONTROLS_UNSUPPORTED']); assert.equal(read, false);
  } finally { mutableFs.open = open; syncBuiltinESMExports(); await f.clean(); }
});

test('explicit metadata exclusion overrides the v2 metadata grant without opening index bytes', async () => {
  const f = await setup(); const open = mutableFs.open; let opened = false;
  try {
    f.config.snapshot!.excludePaths = ['.git']; await f.save();
    mutableFs.open = async (p, flags, mode) => { if (String(p).endsWith('/.git/index')) opened = true; return open(p, flags, mode); }; syncBuiltinESMExports();
    const observed = await f.capture(); assert.equal(observed.domain?.index.reason, 'GIT_METADATA_EXCLUDED'); assert.equal(domainReady(observed), false); assert.equal(opened, false);
  } finally { mutableFs.open = open; syncBuiltinESMExports(); await f.clean(); }
});

test('state transition cannot replace or remove a previously committed baseline reference', async () => {
  const f = await setup();
  try {
    const c = await createTask(f.ctx, draft); await approveTask(f.ctx, c.id, c.integrityDigest); const store = new TaskStore(f.state, f.workspace);
    const { state } = await store.read(c.id); const replacement = await store.saveBaseline(c, await f.capture());
    await assert.rejects(store.writeState(c.id, { ...state, revision: state.revision + 1, approval: { ...state.approval!, baselineId: replacement } }, state.revision), fails('TASK_BASELINE_CHANGED'));
    assert.equal((await store.read(c.id)).state.approval!.baselineId, state.approval!.baselineId);
  } finally { await f.clean(); }
});

test('index mutation during capture is recorded as unstable metadata and blocks dispatch readiness', async () => {
  const f = await setup(); const open = mutableFs.open; let changed = false;
  try {
    mutableFs.open = async (p, flags, mode) => {
      if (!changed && String(p) === path.join(f.workspace, 'src/lib.txt')) { changed = true; await f.git('update-index', '--assume-unchanged', '--', 'src/lib.txt'); }
      return open(p, flags, mode);
    }; syncBuiltinESMExports();
    const observed = await f.capture(); assert.ok(changed); assert.ok(observed.issues.includes('GIT_INDEX_CHANGED')); assert.equal(domainReady(observed), false);
    assert.ok(compareInputs(observed, observed).changed.includes('<git-index>'));
  } finally { mutableFs.open = open; syncBuiltinESMExports(); await f.clean(); }
});

test('missing and aliased declared dependency roots remain unknown rather than an empty successful inventory', async () => {
  const f = await setup();
  try {
    if (f.config.snapshot?.profile !== 'workspace-inputs-v2') throw Error();
    f.config.snapshot.dependencyRoots = ['node_modules/demo']; await f.save();
    assert.equal((await (await f.prepare()).verify({ gateId: 'unit' })).reasonCodes[0], 'INPUT_DOMAIN_UNOBSERVED');
    await fs.mkdir(path.join(f.workspace, 'node_modules/demo'), { recursive: true });
    assert.equal(domainReady(await f.capture()), false, 'empty directory is not an observed package tree');
    await fs.rmdir(path.join(f.workspace, 'node_modules/demo')); await fs.mkdir(path.join(f.root, 'outside-package'));
    await fs.symlink(path.join(f.root, 'outside-package'), path.join(f.workspace, 'node_modules/demo'));
    const observed = await f.capture(); assert.equal(observed.domain?.dependencyDigest, null); assert.equal(domainReady(observed), false);
  } finally { await f.clean(); }
});

test('linked worktree metadata pointers are not followed outside the workspace', async () => {
  const f = await fixture();
  try {
    await f.put('.git', `gitdir: ${path.join(f.root, 'outside-admin')}\n`);
    const observed = await observeIndex(f.workspace); assert.equal(observed.state, 'UNKNOWN'); assert.equal(observed.digest, null);
  } finally { await f.clean(); }
});

test('untracked command inputs outside the read scope block without implicit authority expansion', async () => {
  const f = await setup(); const open = mutableFs.open; let opened = false;
  try {
    await f.git('read-tree', '--empty'); f.config.snapshot!.readPaths = ['src']; await f.save();
    const v = await f.prepare();
    mutableFs.open = async (p, flags, mode) => { if (String(p) === path.join(f.workspace, 'test/pass.test.mjs')) opened = true; return open(p, flags, mode); }; syncBuiltinESMExports();
    const r = await v.verify({ gateId: 'unit' }); assert.deepEqual(r.reasonCodes, ['INPUT_DOMAIN_UNOBSERVED']); assert.equal(r.execution, null); assert.equal(opened, false);
    const observed = await f.capture(); assert.ok(observed.domain!.planInputsUnobserved.includes('test/pass.test.mjs'));
  } finally { mutableFs.open = open; syncBuiltinESMExports(); await f.clean(); }
});

test('v2 schema requires explicit fields; v1 does not acquire dependency/output/baseline features', async () => {
  const f = await setup();
  try {
    for (const snapshot of [
      { profile: 'workspace-inputs-v2', readPaths: ['.'], excludePaths: [] },
      { profile: 'workspace-observation-v1', readPaths: ['.'], excludePaths: [], dependencyRoots: [] },
      { ...policy(), dependencyRoots: ['node_modules'] }, { ...policy(), outputPaths: ['.'] },
      { ...policy(), requiredFiles: ['coverage/data'], outputPaths: ['coverage'] },
    ]) assert.throws(() => validateConfig({ ...f.config, snapshot }));
    f.config.snapshot = { profile: 'workspace-observation-v1', readPaths: ['.'], excludePaths: [] }; await f.save();
    const c = await createTask(f.ctx, draft); await approveTask(f.ctx, c.id, c.integrityDigest);
    assert.equal((await taskStatus(f.ctx, c.id)).baseline, null);
    await assert.rejects(fs.stat(path.join(new TaskStore(f.state, f.workspace).location(c.id), 'baselines')), { code: 'ENOENT' });
  } finally { await f.clean(); }
});
