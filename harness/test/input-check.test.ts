import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';
import mutableFs from 'node:fs/promises';
import { syncBuiltinESMExports } from 'node:module';
import path from 'node:path';
import { fixture, testGate } from './helpers.ts';
import { validateConfig } from '../src/config.ts';
import type { SnapshotPolicy } from '../src/config.ts';
import { observeInputs, compareInputs, OBSERVATION_LIMITS } from '../src/observation.ts';
import { requiredFilesView, observationCoverage } from '../src/input-check.ts';
import { createTask, approveTask, runTask, taskStatus, listTasks } from '../src/tasks.ts';
import { Store } from '../src/store.ts';
import { TaskStore } from '../src/task-store.ts';

const policy = (requiredFiles = ['data/input.json']): SnapshotPolicy => ({ profile: 'workspace-observation-v1', readPaths: ['data', 'test'], excludePaths: [], requiredFiles });
const draft = { id: 'inputs', title: '필수 파일', goal: '필수 입력 누락 시 미실행', declaredModifyPaths: [], gateIds: ['unit'], maxAttempts: 5 };
async function setup(requiredFiles = ['data/input.json']) {
  const f = await fixture(); f.config.snapshot = policy(requiredFiles);
  await f.put('test/pass.test.mjs', "import{test}from'node:test';import fs from'node:fs';test('marker',()=>fs.writeFileSync('ran','yes'));");
  return f;
}
async function absent(file: string) { await assert.rejects(fs.stat(file), { code: 'ENOENT' }); }

test('core blocks missing required files before dispatch, persists reasons and retries only on explicit invocation', async () => {
  const f = await setup();
  try {
    const v = await f.prepare(); const blocked = await v.verify({ gateId: 'unit' });
    assert.deepEqual(blocked.reasonCodes, ['REQUIRED_INPUTS_UNOBSERVED']); assert.equal(blocked.execution, null);
    assert.match(blocked.failureExcerpt, /data\/input.json/); assert.match(blocked.failureExcerpt, /MISSING_INPUT/); await absent(path.join(f.workspace, 'ran'));
    const evidenceFile = path.join(f.state, 'runs', blocked.evidenceId!, 'evidence.json'); const bytes = await fs.readFile(evidenceFile);
    await f.put('data/input.json', '{}'); const pass = await v.verify({ gateId: 'unit' });
    assert.equal(pass.status, 'ACTUAL_PASS'); assert.equal(pass.freshness, 'UNKNOWN'); assert.equal(pass.completion, 'UNAVAILABLE');
    assert.deepEqual(await fs.readFile(evidenceFile), bytes); assert.equal((await new Store(f.state).read(blocked.evidenceId!)).status, 'BLOCKED');
    assert.deepEqual(await fs.readdir(path.join(f.state, 'locks')), []);
  } finally { await f.clean(); }
});

test('required declarations do not expand read roots or override exclusions, including protected names and config', async () => {
  for (const [required, reason, exclude] of [
    ['private/data', 'OUTSIDE_READ_SCOPE', []], ['data/private', 'INPUT_NOT_READ', ['data/private']],
    ['data/.env.local', 'INPUT_NOT_READ', []], ['.veyrix-harness/config.json', 'INPUT_NOT_READ', []],
  ] as [string, string, string[]][]) {
    const f = await setup([required]); const open = mutableFs.open; let requestedOpen = false;
    try {
      f.config.snapshot!.excludePaths = exclude;
      if (required !== '.veyrix-harness/config.json') await f.put(required, 'synthetic-private-content');
      const v = await f.prepare();
      mutableFs.open = async (target, flags, mode) => {
        if (String(target) === path.join(f.workspace, required)) requestedOpen = true;
        return open(target, flags, mode);
      }; syncBuiltinESMExports();
      const result = await v.verify({ gateId: 'unit' });
      assert.deepEqual(result.reasonCodes, ['REQUIRED_INPUTS_UNOBSERVED']); assert.match(result.failureExcerpt, new RegExp(reason));
      assert.equal(requestedOpen, false, 'additional observer must not open the denied required input');
      await absent(path.join(f.workspace, 'ran'));
    } finally { mutableFs.open = open; syncBuiltinESMExports(); await f.clean(); }
  }
});

test('required inputs must be ordinary readable files: directory, symlink, hardlink and oversized negatives', async () => {
  for (const kind of ['directory', 'symlink', 'hardlink', 'large']) {
    const f = await setup();
    try {
      const target = path.join(f.workspace, 'data/input.json'); await fs.mkdir(path.dirname(target));
      if (kind === 'directory') await fs.mkdir(target);
      else if (kind === 'large') { const file = await fs.open(target, 'w'); await file.truncate(OBSERVATION_LIMITS.fileBytes + 1); await file.close(); }
      else {
        const outside = path.join(f.root, 'synthetic-input'); await fs.writeFile(outside, '{}');
        if (kind === 'symlink') await fs.symlink(outside, target); else await fs.link(outside, target);
      }
      const r = await (await f.prepare()).verify({ gateId: 'unit' }); assert.equal(r.status, 'BLOCKED');
      assert.match(r.failureExcerpt, new RegExp(kind === 'directory' ? 'REQUIRED_INPUT_NOT_FILE' : kind === 'large' ? 'OBSERVATION_BYTE_LIMIT' : 'INPUT_ALIAS'));
      await absent(path.join(f.workspace, 'ran'));
    } finally { await f.clean(); }
  }
});

test('injected EACCES yields per-path diagnostics, not a generic completeness or PASS claim', async () => {
  const f = await setup(); const open = mutableFs.open;
  try {
    const target = await f.put('data/input.json', '{}'); const v = await f.prepare();
    mutableFs.open = async (p, flags, mode) => { if (String(p) === target) throw Object.assign(Error('private raw error'), { code: 'EACCES' }); return open(p, flags, mode); };
    syncBuiltinESMExports(); const r = await v.verify({ gateId: 'unit' });
    assert.equal(r.execution, null); assert.match(r.failureExcerpt, /UNREADABLE_INPUT/); assert.ok(!JSON.stringify(r).includes('private raw error'));
    const o = await observeInputs(f.workspace, f.configPath, f.config.snapshot!);
    assert.equal(o.entries.find(e => e.path === 'data/input.json')?.issue, 'UNREADABLE_INPUT');
    const coverage = observationCoverage(o); assert.ok(coverage.hashedFiles > 0); assert.equal(coverage.scope, 'recorded-entries-only');
    assert.ok(coverage.samples.some(p => p.path === 'data/input.json' && p.reason === 'UNREADABLE_INPUT'));
    await absent(path.join(f.workspace, 'ran'));
  } finally { mutableFs.open = open; syncBuiltinESMExports(); await f.clean(); }
});

test('visible mutation while hashing a required file prevents dispatch', async () => {
  const f = await setup(); const open = mutableFs.open; let changed = false;
  try {
    const target = await f.put('data/input.json', '{}'); const v = await f.prepare();
    mutableFs.open = async (p, flags, mode) => {
      const h = await open(p, flags, mode);
      if (String(p) === target) {
        const read = h.read.bind(h);
        Object.defineProperty(h, 'read', { value: async (...args: unknown[]) => {
          const result = await Reflect.apply(read, h, args);
          if (!changed && result.bytesRead) { changed = true; await fs.writeFile(target, '{"changed":true}'); }
          return result;
        } });
      }
      return h;
    }; syncBuiltinESMExports();
    const r = await v.verify({ gateId: 'unit' }); assert.ok(changed); assert.equal(r.status, 'BLOCKED'); assert.match(r.failureExcerpt, /VOLATILE_INPUT/);
    await absent(path.join(f.workspace, 'ran'));
  } finally { mutableFs.open = open; syncBuiltinESMExports(); await f.clean(); }
});

test('config drift during required capture is rechecked before command dispatch', async () => {
  const f = await setup(); const open = mutableFs.open; let changed = false;
  try {
    const target = await f.put('data/input.json', '{}'); const v = await f.prepare();
    mutableFs.open = async (p, flags, mode) => {
      if (String(p) === target && !changed) { changed = true; f.config.gates.unit.timeoutMs++; await f.save(); }
      return open(p, flags, mode);
    }; syncBuiltinESMExports();
    const r = await v.verify({ gateId: 'unit' }); assert.ok(changed); assert.deepEqual(r.reasonCodes, ['PLAN_DRIFT']); assert.equal(r.execution, null);
    await absent(path.join(f.workspace, 'ran'));
  } finally { mutableFs.open = open; syncBuiltinESMExports(); await f.clean(); }
});

test('cancellation during required capture does not dispatch or leave a workspace lock', async () => {
  const f = await setup(); const open = mutableFs.open; const abort = new AbortController();
  try {
    const target = await f.put('data/input.json', '{}'); const v = await f.prepare();
    mutableFs.open = async (p, flags, mode) => { if (String(p) === target) abort.abort(); return open(p, flags, mode); }; syncBuiltinESMExports();
    const r = await v.verify({ gateId: 'unit' }, abort.signal); assert.deepEqual(r.reasonCodes, ['CANCELLED_BEFORE_DISPATCH']); assert.equal(r.execution, null);
    await absent(path.join(f.workspace, 'ran')); assert.deepEqual(await fs.readdir(path.join(f.state, 'locks')), []);
  } finally { mutableFs.open = open; syncBuiltinESMExports(); await f.clean(); }
});

test('trust, mandatory controls, unapproved Gate and model argument rejection precede required reads', async () => {
  for (const choice of ['trust', 'controls', 'gate', 'request'] as const) {
    const f = await setup(); const open = mutableFs.open; let opened = false;
    try {
      const target = await f.put('data/input.json', '{}');
      if (choice === 'trust') f.config.execution.trustedProjectCode = false;
      if (choice === 'controls') f.config.execution.requiredControls = ['secret-isolation'];
      const v = await f.prepare();
      mutableFs.open = async (p, flags, mode) => { if (String(p) === target) opened = true; return open(p, flags, mode); }; syncBuiltinESMExports();
      const r = await v.verify(choice === 'request' ? { gateId: 'unit', requiredFiles: [], allowMissing: true } : { gateId: choice === 'gate' ? 'not-approved' : 'unit' });
      const expected = { trust: 'PROJECT_CODE_NOT_TRUSTED', controls: 'REQUIRED_CONTROLS_UNSUPPORTED', gate: 'GATE_NOT_APPROVED', request: 'INVALID_REQUEST' }[choice];
      assert.deepEqual(r.reasonCodes, [expected]); assert.equal(opened, false); await absent(path.join(f.workspace, 'ran'));
    } finally { mutableFs.open = open; syncBuiltinESMExports(); await f.clean(); }
  }
});

test('task blocked attempts consume budget and current coverage can recover without rewriting old observations', async () => {
  const f = await setup();
  try {
    f.config.gates.second = testGate(); await f.save();
    const ctx = { workspace: f.workspace, stateRoot: f.state, configPath: f.configPath };
    const c = await createTask(ctx, { ...draft, gateIds: ['unit', 'second'], maxAttempts: 3 }); await approveTask(ctx, c.id, c.integrityDigest);
    assert.equal((await taskStatus(ctx, c.id)).inputObservation.required.state, 'NOT_OBSERVED');
    for (const gate of ['unit', 'second']) {
      const r = await runTask(ctx, c.id, gate); assert.equal(r.result.status, 'BLOCKED');
      assert.equal(r.task.inputObservation.required.state, 'INCOMPLETE'); assert.equal(r.task.gates.find(g => g.gateId === gate)?.current.reasons[0], 'NOT_EXECUTED');
    }
    const store = new TaskStore(f.state, f.workspace); const { state } = await store.read(c.id);
    const recordFile = path.join(store.location(c.id), 'observations', state.attempts[0].observationId! + '.json'); const before = await fs.readFile(recordFile);
    await f.put('data/input.json', '{}'); const status = await taskStatus(ctx, c.id);
    assert.equal(status.inputObservation.required.state, 'OBSERVED'); assert.deepEqual(status.gates.map(g => g.latestStatus), ['BLOCKED', 'BLOCKED']);
    assert.ok(status.history[0].current.observationIssues!.before.includes('MISSING_INPUT'));
    assert.deepEqual(await fs.readFile(recordFile), before); assert.equal((await listTasks(ctx)).tasks[0].inputObservation.required.state, 'NOT_OBSERVED');
    const pass = await runTask(ctx, c.id, 'unit'); assert.equal(pass.result.status, 'ACTUAL_PASS'); assert.equal(pass.task.attemptsUsed, 3); assert.equal(pass.task.freshness, 'UNKNOWN');
    await assert.rejects(runTask(ctx, c.id, 'unit'), (e: unknown) => (e as { code: string }).code === 'TASK_ATTEMPT_LIMIT');
  } finally { await f.clean(); }
});

test('required reads are prioritized but do not shrink the shared domain or claim complete dependency coverage', async () => {
  const f = await setup();
  try {
    await f.put('data/input.json', '{}'); const big = await fs.open(await f.put('data/optional-large', ''), 'r+'); await big.truncate(OBSERVATION_LIMITS.fileBytes + 1); await big.close();
    const observed = await observeInputs(f.workspace, f.configPath, f.config.snapshot!);
    assert.ok(observed.entries.some(e => e.path === 'test/pass.test.mjs')); assert.ok(observed.issues.includes('OBSERVATION_BYTE_LIMIT'));
    assert.equal(requiredFilesView(f.config.snapshot, observed).state, 'OBSERVED'); assert.equal(observed.completeness, 'partial');
    assert.equal((await (await f.prepare()).verify({ gateId: 'unit' })).status, 'ACTUAL_PASS');
    assert.equal(compareInputs(observed, observed).matched, false);
  } finally { await f.clean(); }
});

test('diagnostic samples are bounded and required failure excerpts scrub configured secret values', async () => {
  const f = await setup(Array.from({ length: 64 }, (_, i) => `data/${i}-` + '가'.repeat(70)));
  try {
    f.config.gates.unit.env.SECRET = 'configured-secret'; f.config.snapshot!.requiredFiles![0] = 'data/configured-secret';
    const r = await (await f.prepare()).verify({ gateId: 'unit' }); assert.equal(r.status, 'BLOCKED');
    assert.ok(Buffer.byteLength(r.failureExcerpt) <= 4096); assert.ok(!r.failureExcerpt.includes('configured-secret'));
    const observed = await observeInputs(f.workspace, f.configPath, f.config.snapshot!); const view = requiredFilesView(f.config.snapshot, observed);
    assert.equal(view.unobserved, 64); assert.equal(view.samplesTruncated, true); assert.ok(view.samples.length <= 16);
    assert.ok(view.samples.reduce((n, s) => n + Buffer.byteLength(JSON.stringify(s)), 0) <= 4096);
  } finally { await f.clean(); }
});

test('legacy observations without per-path issue fields retain their domain and content identity', async () => {
  const f = await fixture();
  try {
    const p: SnapshotPolicy = { profile: 'workspace-observation-v1', readPaths: ['test', '.env'], excludePaths: [] };
    const current = await observeInputs(f.workspace, f.configPath, p); const legacy = structuredClone(current);
    legacy.entries.forEach(entry => { delete entry.issue; });
    assert.equal(compareInputs(legacy, current).matched, true); assert.deepEqual(compareInputs(legacy, current).changed, []);
    assert.equal(requiredFilesView(p, current).state, 'NOT_CONFIGURED');
    const r = await (await f.prepare()).verify({ gateId: 'unit' }); assert.equal(r.status, 'ACTUAL_PASS');
  } finally { await f.clean(); }
});

test('preflight reads are not immutable execution inputs: a later fixture writer remains outside this control', async () => {
  const f = await setup(); const state = Store.prototype.state; let removed = false;
  try {
    const target = await f.put('data/input.json', '{}'); const v = await f.prepare();
    Store.prototype.state = async function(id, phase, planDigest) {
      if (phase === 'dispatching') { await fs.unlink(target); removed = true; }
      return state.call(this, id, phase, planDigest);
    };
    const r = await v.verify({ gateId: 'unit' }); assert.ok(removed); assert.equal(r.status, 'ACTUAL_PASS');
    assert.equal(r.freshness, 'UNKNOWN'); assert.equal(r.completion, 'UNAVAILABLE'); assert.equal(r.isolation, 'none');
    await absent(target); assert.equal(await fs.readFile(path.join(f.workspace, 'ran'), 'utf8'), 'yes');
  } finally { Store.prototype.state = state; await f.clean(); }
});

test('time-limit truncation is distinct from entry limits and leaves required files unobserved', async t => {
  const f = await setup(); let clock = 0;
  try {
    await f.put('data/input.json', '{}');
    t.mock.method(performance, 'now', () => clock++ === 0 ? 0 : OBSERVATION_LIMITS.elapsedMs + 1);
    const observed = await observeInputs(f.workspace, f.configPath, f.config.snapshot!); t.mock.restoreAll();
    assert.ok(observed.issues.includes('OBSERVATION_TIME_LIMIT')); assert.ok(!observed.issues.includes('OBSERVATION_ENTRY_LIMIT'));
    const required = requiredFilesView(f.config.snapshot, observed); assert.equal(required.state, 'INCOMPLETE');
    assert.equal(required.samples[0].reason, 'OBSERVATION_TIME_LIMIT'); assert.equal(observed.bytesRead, 0);
  } finally { t.mock.restoreAll(); await f.clean(); }
});

test('requiredFiles accepts only a nonempty exact file list, without policy or waiver injection', async () => {
  const f = await fixture();
  try {
    for (const requiredFiles of [[], ['../outside'], ['data/*'], ['/tmp/elsewhere'], ['data/a', 'data/a'], [42]]) {
      assert.throws(() => validateConfig({ ...f.config, snapshot: { ...policy(), requiredFiles } }));
    }
    assert.throws(() => validateConfig({ ...f.config, snapshot: { ...policy(), allowMissing: true } }));
    assert.equal(requiredFilesView(policy(), null).state, 'NOT_OBSERVED');
  } finally { await f.clean(); }
});
