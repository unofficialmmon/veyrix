import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';
import path from 'node:path';
import { fixture } from './helpers.ts';
import { digest } from '../src/config.ts';
import { createTask, approveTask, taskStatus, stopTask } from '../src/tasks.ts';
import { createTaskVerifier } from '../src/task-verifier.ts';
async function setup(approved = true) {
  const f = await fixture(); await f.save(); const context = { workspace: f.workspace, stateRoot: f.state, configPath: f.configPath };
  const contract = await createTask(context, { id: 'pi-task', title: 'fixed', goal: 'fixed task linkage', declaredModifyPaths: [], gateIds: ['unit'], maxAttempts: 3 });
  if (approved) await approveTask(context, contract.id, contract.integrityDigest);
  const options = { ...context, taskId: contract.id, contractDigest: contract.integrityDigest, approvedPlanDigest: contract.planDigest, allowedGateIds: ['unit'] };
  return { ...f, context, contract, options };
}
const fails = (code: string) => (e: unknown) => (e as { code: string }).code === code;

test('fixed task verifier links red -> operator repair -> green without new approval or separate model task inputs', async () => {
  const f = await setup(); try {
    const v = await createTaskVerifier(f.options); await f.put('test/pass.test.mjs', "import{test}from'node:test';test('red',()=>{throw Error('red')});");
    const red = await v.verify({ gateId: 'unit' }); assert.equal(red.status, 'ACTUAL_FAIL'); assert.equal(red.task?.id, f.contract.id); assert.equal(red.task?.attemptsUsed, 1);
    await f.put('test/pass.test.mjs', "import{test}from'node:test';test('green',()=>{});");
    const green = await v.verify({ gateId: 'unit' }); assert.equal(green.status, 'ACTUAL_PASS'); assert.equal(green.task?.attemptsUsed, 2);
    const status = await taskStatus(f.context, f.contract.id); assert.equal(status.history[1].attemptId, green.task?.attemptId); assert.equal(status.history[1].evidenceId, green.evidenceId);
    assert.equal(status.approvalAuthentication, 'not-established'); assert.equal(status.completion, 'UNAVAILABLE');
  } finally { await f.clean(); }
});

test('unapproved task, changed contract/plan, wrong config or gate subset never become implicit approvals', async () => {
  const f = await setup(false); try {
    await assert.rejects(createTaskVerifier(f.options), fails('TASK_NOT_APPROVED'));
    await approveTask(f.context, f.contract.id, f.contract.integrityDigest);
    for (const [patch, code] of [[{ contractDigest: digest('other') }, 'TASK_CONTRACT_CHANGED'], [{ approvedPlanDigest: digest('other') }, 'PLAN_NOT_APPROVED'], [{ configPath: 'other.json' }, 'PLAN_NOT_APPROVED'], [{ allowedGateIds: ['other'] }, 'INVALID_GATE_SELECTION']] as const) await assert.rejects(createTaskVerifier({ ...f.options, ...patch }), fails(code));
    assert.equal((await taskStatus(f.context, f.contract.id)).attemptsUsed, 0);
  } finally { await f.clean(); }
});

test('model cannot replace fixed task, contract, approval, policy or allowed gates; rejected requests do not reserve', async () => {
  const f = await setup(); try {
    const v = await createTaskVerifier(f.options);
    for (const name of ['taskId', 'contractDigest', 'approved', 'backend', 'requiredFiles', 'waiver']) assert.deepEqual((await v.verify({ gateId: 'unit', [name]: 'other' })).reasonCodes, ['INVALID_REQUEST']);
    assert.deepEqual((await v.verify({ gateId: 'other' })).reasonCodes, ['GATE_NOT_APPROVED']);
    assert.equal((await taskStatus(f.context, f.contract.id)).attemptsUsed, 0);
  } finally { await f.clean(); }
});

test('task binding is rechecked inside reservation; overwritten fixture contract cannot be silently followed', async () => {
  const f = await setup(); try {
    const v = await createTaskVerifier(f.options); const dir = path.join(f.state, 'tasks', digest(f.workspace).slice(7), f.contract.id);
    const { integrityDigest: _, ...contract } = JSON.parse(await fs.readFile(path.join(dir, 'contract.json'), 'utf8')); contract.goal = 'replaced fixture';
    const next = { ...contract, integrityDigest: digest(contract) }; await fs.writeFile(path.join(dir, 'contract.json'), JSON.stringify(next));
    const { integrityDigest: _state, ...state } = JSON.parse(await fs.readFile(path.join(dir, 'state.json'), 'utf8')); state.contractDigest = next.integrityDigest;
    await fs.writeFile(path.join(dir, 'state.json'), JSON.stringify({ ...state, integrityDigest: digest(state) }));
    assert.deepEqual((await v.verify({ gateId: 'unit' })).reasonCodes, ['TASK_CONTRACT_CHANGED']);
    assert.equal((await taskStatus(f.context, f.contract.id)).attemptsUsed, 0);
  } finally { await f.clean(); }
});

test('recreated verifier/session retains budget and history; exhaustion does not fall back to standalone', async () => {
  const f = await setup(); try {
    for (let i = 1; i <= 3; i++) { const v = await createTaskVerifier(f.options); const r = await v.verify({ gateId: 'unit' }); assert.equal(r.status, 'ACTUAL_PASS'); assert.equal(r.task?.attemptsUsed, i); }
    const r = await (await createTaskVerifier(f.options)).verify({ gateId: 'unit' }); assert.deepEqual(r.reasonCodes, ['TASK_ATTEMPT_LIMIT']); assert.equal(r.evidenceId, null);
    assert.equal((await taskStatus(f.context, f.contract.id)).attemptsUsed, 3);
  } finally { await f.clean(); }
});

test('stop and cancellation remain authoritative and do not create a new task or approval', async () => {
  const f = await setup(); try {
    const v = await createTaskVerifier(f.options); const c = new AbortController(); c.abort();
    assert.deepEqual((await v.verify({ gateId: 'unit' }, c.signal)).reasonCodes, ['CANCELLED_BEFORE_DISPATCH']);
    assert.equal((await taskStatus(f.context, f.contract.id)).attemptsUsed, 0);
    await stopTask(f.context, f.contract.id); assert.deepEqual((await v.verify({ gateId: 'unit' })).reasonCodes, ['TASK_STOPPED']);
  } finally { await f.clean(); }
});
