import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { localFixture } from './local-fixture.ts';
import { fixture } from './helpers.ts';
import { createTask, approveTask, taskStatus, runTask, stopTask, listTasks } from '../src/tasks.ts';
import { openLocalSession, closeLocalSession } from '../src/local-session.ts';
import { TaskStore, validateTaskInput } from '../src/task-store.ts';
import { Store } from '../src/store.ts';
import { digest } from '../src/config.ts';
import { SessionLeases } from '../src/session-lease.ts';
import { createTaskVerifier } from '../src/task-verifier.ts';
import { diagnose } from '../src/diagnose.ts';
const fails = (code: string) => (e: unknown) => (e as { code: string }).code === code;
const base = { id: 'local', title: 'local', goal: 'goal', declaredModifyPaths: [], gateIds: ['unit'], maxAttempts: 5 };

test('local policy is explicit and bounded; legacy task records do not acquire authority or new budgets', async () => {
  for (const policy of [{ profile: 'other', maxVerificationMs: 1000, attemptWindowMs: 100 }, { profile: 'local-operator-v1', maxVerificationMs: 99, attemptWindowMs: 50 },
    { profile: 'local-operator-v1', maxVerificationMs: 1000, attemptWindowMs: 1001 }, { profile: 'local-operator-v1', maxVerificationMs: 1000, attemptWindowMs: 100, human: true }]) assert.throws(() => validateTaskInput({ ...base, localPolicy: policy }));
  const f = await fixture(); try {
    await f.save(); const context = { workspace: f.workspace, configPath: f.configPath, stateRoot: f.state };
    await assert.rejects(createTask(context, { ...base, localPolicy: { profile: 'local-operator-v1', maxVerificationMs: 1000, attemptWindowMs: 100 } }), fails('LOCAL_REQUIRES_INPUTS_V2'));
    const c = await createTask(context, { ...base }); await approveTask(context, c.id, c.integrityDigest);
    const status = await taskStatus(context, c.id); assert.equal(status.local, undefined);
    const record = await new TaskStore(f.state, f.workspace).read(c.id); assert.equal(record.state.local, undefined); assert.equal(record.contract.localPolicy, undefined);
  } finally { await f.clean(); }
});

test('new local approval is a separate immutable operator-assumed record, not human authentication or reapproval reset', async () => {
  const f = await localFixture(); try {
    const c = await f.create(); await assert.rejects(approveTask(f.context, c.id, c.integrityDigest), fails('LOCAL_OPERATOR_DECLARATION_REQUIRED'));
    assert.equal((await taskStatus(f.context, c.id)).approved, false); await f.approve(c);
    const store = new TaskStore(f.state, f.workspace), a = await store.read(c.id); const approval = await store.localApproval(c, a.state.local!.approvalId!);
    assert.equal(approval.trust, 'local-operator-assumed'); assert.equal(approval.authentication, 'not-established'); assert.equal(approval.channel, 'operator-cli'); assert.equal(approval.actorUid, process.getuid!());
    const bytes = await fs.readFile(path.join(store.location(c.id), 'local-approvals', approval.id + '.json'));
    await f.approve(c); const b = await store.read(c.id); assert.deepEqual(b.state, a.state);
    assert.deepEqual(await fs.readFile(path.join(store.location(c.id), 'local-approvals', approval.id + '.json')), bytes);
  } finally { await f.archive('approval'); }
});

test('local session binds approval, baseline, host session/profile and epoch; orderly close and reopen preserve baseline/budget', async () => {
  const f = await localFixture(); try {
    const c = await f.create(); await f.approve(c); const store = new TaskStore(f.state, f.workspace), before = await store.read(c.id), host = await f.host();
    const handle = await openLocalSession(f.context, c.id, c.integrityDigest, host); const a = await store.localAdmission(c, handle.admissionId);
    assert.equal(a.baselineId, before.state.approval?.baselineId); assert.equal(a.approvalId, before.state.local?.approvalId); assert.equal(a.host.sessionId, host.sessionId); assert.equal(a.hostBindingDigest, digest(host)); assert.equal(a.epoch, 1);
    const r = await runTask(f.context, c.id, 'unit', undefined, c.integrityDigest, handle); assert.equal(r.result.status, 'ACTUAL_PASS', JSON.stringify(r)); assert.equal(r.result.session?.admissionId, handle.admissionId); assert.ok(r.task.local!.budget.chargedMs > 0);
    const charged = r.task.local!.budget.chargedMs; await closeLocalSession(f.context, c.id, handle);
    const closed = await taskStatus(f.context, c.id); assert.equal(closed.local?.admission, null); assert.equal(closed.freshness, 'STALE'); assert.ok(closed.history[0].current.reasons.includes('LOCAL_ADMISSION_NOT_CURRENT'));
    const second = await openLocalSession(f.context, c.id, c.integrityDigest, await f.host()); assert.equal(second.epoch, 2); assert.notEqual(second.admissionId, handle.admissionId);
    const state = await store.read(c.id); assert.equal(state.state.local?.chargedMs, charged); assert.equal(state.state.approval?.baselineId, before.state.approval?.baselineId);
    await closeLocalSession(f.context, c.id, second);
  } finally { await f.archive('sessions'); }
});

test('persistent workspace session excludes other tasks and standalone verifier in the same state root', async () => {
  const f = await localFixture(); try {
    const a = await f.create('first'), b = await f.create('second'); await f.approve(a); await f.approve(b);
    const handle = await openLocalSession(f.context, a.id, a.integrityDigest, await f.host());
    await assert.rejects(openLocalSession(f.context, b.id, b.integrityDigest, await f.host()), fails('TASK_SESSION_OWNED'));
    await assert.rejects(runTask(f.context, a.id), fails('LOCAL_SESSION_REQUIRED'));
    const v = await f.prepare(); const r = await v.verify({ gateId: 'unit' }); assert.deepEqual(r.reasonCodes, ['TASK_SESSION_OWNED']); assert.equal(r.execution, null);
    await closeLocalSession(f.context, a.id, handle); assert.equal((await v.verify({ gateId: 'unit' })).status, 'ACTUAL_PASS');
  } finally { await f.archive('exclusion'); }
});

test('model cannot inject session, epoch, approval or time budget into Gate-only tool requests', async () => {
  const f = await localFixture(); try {
    const c = await f.create(); await f.approve(c); const host = await f.host('pi-cli');
    const v = await createTaskVerifier({ ...f.context, taskId: c.id, contractDigest: c.integrityDigest, approvedPlanDigest: c.planDigest, allowedGateIds: ['unit'], hostBinding: host });
    for (const key of ['admissionId', 'epoch', 'ownerNonce', 'localPolicy', 'maxVerificationMs', 'approved']) assert.deepEqual((await v.verify({ gateId: 'unit', [key]: true }, undefined, host)).reasonCodes, ['INVALID_REQUEST']);
    assert.equal((await taskStatus(f.context, c.id)).attemptsUsed, 0); await v.close();
  } finally { await f.archive('model-injection'); }
});

test('fresh host context is required per task verifier invocation; stale host/session/frontend/profile bindings fail closed', async () => {
  const f = await localFixture(); try {
    const c = await f.create(); await f.approve(c); const host = await f.host('pi-cli');
    const v = await createTaskVerifier({ ...f.context, taskId: c.id, contractDigest: c.integrityDigest, approvedPlanDigest: c.planDigest, allowedGateIds: ['unit'], hostBinding: host });
    assert.deepEqual((await v.verify({ gateId: 'unit' })).reasonCodes, ['LOCAL_SESSION_CHANGED']);
    for (const patch of [{ sessionId: randomUUID() }, { frontend: 'tui' }, { processNonce: randomUUID() }, { profileDigest: digest('other') }]) assert.deepEqual((await v.verify({ gateId: 'unit' }, undefined, { ...host, ...patch } as any)).reasonCodes, ['LOCAL_SESSION_CHANGED']);
    const r = await v.verify({ gateId: 'unit' }, undefined, host); assert.equal(r.status, 'ACTUAL_PASS'); assert.ok(r.task?.verificationBudget?.chargedMs);
    assert.ok(!JSON.stringify(r).includes(host.processNonce)); assert.ok(!JSON.stringify(await taskStatus(f.context, c.id)).includes(host.processNonce));
    await v.close(); assert.deepEqual((await v.verify({ gateId: 'unit' }, undefined, host)).reasonCodes, ['LOCAL_SESSION_CHANGED']);
  } finally { await f.archive('fresh-context'); }
});

test('unsupported host runtime/frontend/PID/profile are rejected before persistent authority publication', async () => {
  const f = await localFixture(); try {
    const c = await f.create(); await f.approve(c); const host = await f.host();
    for (const patch of [{ frontend: 'rpc' }, { version: 'v24.22.1' }, { processId: process.pid + 1 }]) await assert.rejects(openLocalSession(f.context, c.id, c.integrityDigest, { ...host, ...patch } as any), fails('UNSUPPORTED_LOCAL_SESSION'));
    await assert.rejects(openLocalSession(f.context, c.id, c.integrityDigest, { ...host, profileDigest: digest('other') }), fails('LOCAL_PROFILE_CHANGED'));
    assert.equal((await taskStatus(f.context, c.id)).local?.epoch, 0);
  } finally { await f.archive('unsupported-host'); }
});

test('cumulative verification window reserves first, cancels on exhaustion, charges elapsed cleanup and blocks a new session/run', async () => {
  const f = await localFixture({ profile: 'local-operator-v1', maxVerificationMs: 1500, attemptWindowMs: 1500 }); try {
    await f.put('test/pass.test.mjs', "import{test}from'node:test';test('hang',()=>new Promise(()=>{}));setInterval(()=>{},1000);");
    const c = await f.create(); await f.approve(c); const handle = await openLocalSession(f.context, c.id, c.integrityDigest, await f.host());
    const r = await runTask(f.context, c.id, 'unit', undefined, c.integrityDigest, handle);
    assert.notEqual(r.result.status, 'ACTUAL_PASS', JSON.stringify(r)); assert.ok(r.task.local!.budget.chargedMs >= 1500); assert.equal(r.task.phase, 'VERIFICATION_LIMIT');
    const record = await new TaskStore(f.state, f.workspace).read(c.id); assert.equal(record.state.attempts[0].local?.deadlineExceeded, true);
    await assert.rejects(runTask(f.context, c.id, 'unit', undefined, c.integrityDigest, handle), fails('TASK_VERIFICATION_BUDGET'));
    await closeLocalSession(f.context, c.id, handle); await assert.rejects(openLocalSession(f.context, c.id, c.integrityDigest, await f.host()), fails('TASK_VERIFICATION_BUDGET'));
    await f.approve(c); assert.equal((await taskStatus(f.context, c.id)).local?.budget.remainingMs, 0);
  } finally { await f.archive('budget-exhaustion'); }
});

test('successful attempt settles its reservation to measured window; accumulated charges survive normal re-admission', async () => {
  const f = await localFixture(); try {
    const c = await f.create(); await f.approve(c); let used = 0;
    for (let i = 1; i <= 2; i++) {
      const handle = await openLocalSession(f.context, c.id, c.integrityDigest, await f.host()); const r = await runTask(f.context, c.id, 'unit', undefined, c.integrityDigest, handle);
      assert.equal(r.result.status, 'ACTUAL_PASS'); assert.ok(r.task.local!.budget.chargedMs > used); assert.ok(r.task.local!.budget.chargedMs < i * 10000);
      used = r.task.local!.budget.chargedMs; await closeLocalSession(f.context, c.id, handle);
    }
    const state = (await new TaskStore(f.state, f.workspace).read(c.id)).state;
    assert.equal(state.local?.chargedMs, state.attempts.reduce((n, a) => n + a.local!.chargedMs, 0)); assert.equal(state.local?.epoch, 2);
  } finally { await f.archive('settlement'); }
});

test('uncertain task result commit retains full reserved budget and session; no refund, close or repeat', async t => {
  const f = await localFixture(); const original = TaskStore.prototype.writeState;
  try {
    const c = await f.create(); await f.approve(c); const handle = await openLocalSession(f.context, c.id, c.integrityDigest, await f.host());
    t.mock.method(TaskStore.prototype, 'writeState', async function(this: TaskStore, id: string, state: any, revision: number) {
      if (state.attempts.length) throw Error('synthetic final reference failure'); return original.call(this, id, state, revision);
    });
    await assert.rejects(runTask(f.context, c.id, 'unit', undefined, c.integrityDigest, handle), fails('TASK_NEEDS_RECONCILIATION'));
    const status = await taskStatus(f.context, c.id); assert.equal(status.phase, 'OPERATION_PENDING'); assert.equal(status.local?.budget.reservedMs, 10000); assert.equal(status.local?.budget.chargedMs, 10000); assert.equal(status.history.length, 0);
    await assert.rejects(closeLocalSession(f.context, c.id, handle), fails('TASK_BUSY_OR_UNRECONCILED'));
    assert.equal((await new SessionLeases(f.state).read(digest(f.workspace)))?.admissionId, handle.admissionId);
  } finally { t.mock.restoreAll(); await f.archive('result-commit-unknown'); }
});

test('admission publication/reference failure retains orphan and both reservations, never auto-adopts it', async t => {
  const f = await localFixture(); const original = SessionLeases.prototype.create;
  try {
    const c = await f.create(); await f.approve(c);
    t.mock.method(SessionLeases.prototype, 'create', async function(this: SessionLeases, body: any) { await original.call(this, body); throw Error('synthetic lost lease acknowledgement'); });
    await assert.rejects(openLocalSession(f.context, c.id, c.integrityDigest, await f.host()), fails('TASK_NEEDS_RECONCILIATION'));
    const store = new TaskStore(f.state, f.workspace); assert.equal((await store.read(c.id)).state.local?.admissionId, null);
    assert.equal((await fs.readdir(path.join(store.location(c.id), 'admissions'))).length, 1); assert.ok(await new SessionLeases(f.state).read(digest(f.workspace)));
    await assert.rejects(openLocalSession(f.context, c.id, c.integrityDigest, await f.host()), fails('TASK_BUSY_OR_UNRECONCILED'));
    assert.deepEqual((await (await f.prepare()).verify({ gateId: 'unit' })).reasonCodes, ['BUSY']);
  } finally { t.mock.restoreAll(); await f.archive('admission-publish-unknown'); }
});

test('uncertain session close keeps workspace lease and task/workspace reservations after state reference removal', async t => {
  const f = await localFixture(); try {
    const c = await f.create(); await f.approve(c); const handle = await openLocalSession(f.context, c.id, c.integrityDigest, await f.host());
    t.mock.method(SessionLeases.prototype, 'remove', async () => { throw Error('synthetic close failure'); });
    await assert.rejects(closeLocalSession(f.context, c.id, handle), fails('TASK_NEEDS_RECONCILIATION'));
    assert.equal((await taskStatus(f.context, c.id)).local?.admission, null); assert.equal((await taskStatus(f.context, c.id)).operationPending, true);
    assert.ok(await new SessionLeases(f.state).read(digest(f.workspace))); assert.deepEqual((await (await f.prepare()).verify({ gateId: 'unit' })).reasonCodes, ['BUSY']);
  } finally { t.mock.restoreAll(); await f.archive('close-unknown'); }
});

test('corrupt local approvals/admissions/lease cannot be read as optional empty authority or auto-fixed', async () => {
  for (const kind of ['approval', 'admission', 'lease']) {
    const f = await localFixture(); try {
      const c = await f.create(); await f.approve(c); const handle = await openLocalSession(f.context, c.id, c.integrityDigest, await f.host()); const store = new TaskStore(f.state, f.workspace), state = (await store.read(c.id)).state;
      const file = kind === 'lease' ? path.join(new SessionLeases(f.state).location(digest(f.workspace)), 'owner.json') : path.join(store.location(c.id), kind === 'approval' ? 'local-approvals' : 'admissions', (kind === 'approval' ? state.local!.approvalId : handle.admissionId) + '.json');
      await fs.writeFile(file, '{}');
      if (kind === 'lease') assert.deepEqual((await (await f.prepare()).verify({ gateId: 'unit' })).reasonCodes, ['CORRUPT_SESSION_LEASE']);
      else await assert.rejects(taskStatus(f.context, c.id));
      assert.equal(await fs.readFile(file, 'utf8'), '{}');
    } finally { await f.archive('corrupt-' + kind); }
  }
});

test('local state writes reject approval/epoch/history/budget resets before publication', async () => {
  const f = await localFixture(); try {
    const c = await f.create(); await f.approve(c); const handle = await openLocalSession(f.context, c.id, c.integrityDigest, await f.host()); await runTask(f.context, c.id, 'unit', undefined, c.integrityDigest, handle);
    const store = new TaskStore(f.state, f.workspace), { state } = await store.read(c.id); const saved = await fs.readFile(path.join(store.location(c.id), 'state.json'));
    for (const change of [(s: any) => s.local.approvalId = randomUUID(), (s: any) => s.local.epoch = 0, (s: any) => s.local.chargedMs = 0, (s: any) => s.attempts = []]) {
      const next = structuredClone(state); change(next); next.revision++; await assert.rejects(store.writeState(c.id, next, state.revision)); assert.deepEqual(await fs.readFile(path.join(store.location(c.id), 'state.json')), saved);
    }
    await closeLocalSession(f.context, c.id, handle);
  } finally { await f.archive('reset-rejection'); }
});

test('local evidence is tied to historical admission; re-signed wrong session metadata still fails task binding', async () => {
  const f = await localFixture(); try {
    const c = await f.create(); await f.approve(c); const handle = await openLocalSession(f.context, c.id, c.integrityDigest, await f.host()); const r = await runTask(f.context, c.id, 'unit', undefined, c.integrityDigest, handle); await closeLocalSession(f.context, c.id, handle);
    const file = path.join(f.state, 'runs', r.result.evidenceId!, 'evidence.json'), { integrityDigest: _, ...record } = JSON.parse(await fs.readFile(file, 'utf8')); record.session.epoch++;
    await fs.writeFile(file, JSON.stringify({ ...record, integrityDigest: digest(record) })); await assert.rejects(taskStatus(f.context, c.id), fails('LOCAL_ADMISSION_MISMATCH'));
  } finally { await f.archive('evidence-binding'); }
});

test('stop remains monotonic and list/diagnose report only recorded session ownership without liveness inference', async () => {
  const f = await localFixture(); try {
    const c = await f.create(); await f.approve(c); const handle = await openLocalSession(f.context, c.id, c.integrityDigest, await f.host()); const r = await runTask(f.context, c.id, 'unit', undefined, c.integrityDigest, handle);
    assert.equal((await listTasks(f.context)).tasks[0].local?.admission?.id, handle.admissionId);
    const d = await diagnose({ stateRoot: f.state, workspace: f.workspace, id: r.result.evidenceId! }); assert.equal(d.sessionLease?.admissionId, handle.admissionId); assert.equal(d.ownerLiveness, 'UNKNOWN');
    await stopTask(f.context, c.id); await assert.rejects(runTask(f.context, c.id, 'unit', undefined, c.integrityDigest, handle), fails('TASK_STOPPED')); await closeLocalSession(f.context, c.id, handle);
    await assert.rejects(openLocalSession(f.context, c.id, c.integrityDigest, await f.host()), fails('TASK_STOPPED'));
  } finally { await f.archive('stop-diagnosis'); }
});

test('legacy and new task-only approval cannot disable mandatory project controls', async () => {
  const f = await localFixture(); try {
    f.config.execution.requiredControls = ['network-deny']; await f.save(); const c = await f.create();
    await assert.rejects(f.approve(c), fails('REQUIRED_CONTROLS_UNSUPPORTED')); assert.equal((await taskStatus(f.context, c.id)).approved, false);
    assert.deepEqual(await fs.readdir(path.join(f.state, 'runs')), []);
  } finally { await f.archive('mandatory-controls'); }
});
