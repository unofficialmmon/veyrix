import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { observationCoverage, requiredFilesView } from './input-check.ts';
import type { ObservationCoverage, RequiredFilesView } from './input-check.ts';
import { digest, exact, loadPlan, Rejected, assertTaskGates } from './config.ts';
import type { Plan } from './config.ts';
import { createVerifier, executionBlockReason, view } from './verifier.ts';
import type { Result } from './verifier.ts';
import {bindingFor} from './run-binding.ts';
import { TaskStore, validateTaskInput } from './task-store.ts';
import type { TaskContract } from './task-store.ts';
import type { Evidence } from './store.ts';
import { observeInputs, observePlan, freshness, compareInputs, boundedChanges } from './observation.ts';
import type { FreshnessView, InputObservation, PlanObservation, InputDomain } from './observation.ts';
import type { OperatorDeclaration, SessionHandle, LocalAdmission } from './local-policy.ts';
import { SessionLeases } from './session-lease.ts';
import type { TaskState } from './task-store.ts';
import { localProfileDigest } from './local-profile.ts';
import { inReadScope, excluded } from './observation.ts';
import { writable, checkCodingWorkspace, assertRoomPlan } from './coding-policy.ts';
import type { OwnershipBinding } from './managed-ownership.ts';
import { usageView } from './usage-policy.ts';
import { assertUsageAllowance } from './usage.ts';
import type { UsageView } from './usage-policy.ts';
import type { TestExpectationResult } from './test-expectations.ts';
import { bindAcceptance, acceptanceView } from './acceptance.ts';
import type { AcceptanceView } from './acceptance.ts';

export interface TaskContext { workspace: string; stateRoot: string }
export type TaskPhase = 'DRAFT' | 'APPROVED' | 'ATTEMPT_LIMIT' | 'OPERATION_PENDING' | 'STOP_REQUESTED' | 'STOPPED' | 'VERIFICATION_LIMIT';
export interface TaskView {
  schemaVersion: 1; recordType: 'verifier-task-status'; taskId: string; workspace: string; title: string; goal: string;
  declaredModifyPaths: string[]; scopeEnforcement: 'declaration-only'; runBinding?:TaskContract['runBinding'];
  phase: TaskPhase; approved: boolean; approvalAuthentication: 'not-established'; contractDigest: string; planDigest: string;
  stopRequested: boolean; operationPending: boolean; ownerLiveness: 'UNKNOWN';
  attemptsUsed: number; maxAttempts: number; recordedExecutionMs: number;
  history: { attemptId: string; gateId: string; evidenceId: string; status: string; reasonCodes: string[]; current: FreshnessView; testExpectations?: TestExpectationResult }[];
  gates: { gateId: string; latestStatus: string; evidenceId: string | null; current: FreshnessView; testExpectations?: TestExpectationResult }[];
  inputObservation: { enabled: boolean; capturedAt: string | null; issues: string[]; plan: PlanObservation | null;
    coverage: ObservationCoverage | null; required: RequiredFilesView; domain: InputDomain | null };
  baseline: { id: string; capturedAt: string; comparison: 'CHANGED' | 'MATCHED_OBSERVATIONS' | 'UNKNOWN' | 'NOT_OBSERVED'; changedPaths: string[]; changesTruncated: boolean } | null;
  gatesWithoutLatestPass: string[];
  local?: { trust: 'local-operator-assumed'; approvalId: string | null; admission: null | { id: string; epoch: number; host: Omit<LocalAdmission['host'], 'processNonce' | 'processId'> }; epoch: number;
    budget: { maxVerificationMs: number; chargedMs: number; reservedMs: number; remainingMs: number; attemptWindowMs: number; enforcement: 'cooperative-verification-window' };
    hostModelUsage: 'UNKNOWN'; hostMutationAuthority: 'UNAVAILABLE' | 'GUARDED_PI_TOOLS' | 'GUARDED_ROOM_IMPORT' };
  coding?: { writePaths: string[]; mutationsUsed: number; maxMutations: number; pendingOperation: string | null;
    scopeEnforcement: 'guarded-tools-only'; outsideObservedChanges: string[]; changesTruncated: boolean;
    ownership?: { binding: OwnershipBinding; observation: 'MATCHED_METADATA' | 'CHANGED' | 'UNKNOWN' | 'NOT_OBSERVED'; reason: string | null } };
  usage?: UsageView;
  acceptance?: AcceptanceView;
  freshness: 'STALE' | 'UNKNOWN'; completion: 'UNAVAILABLE'; assurance: 'advisory'; isolation: 'none';
}
async function storeFor(context: TaskContext): Promise<TaskStore> {
  return new TaskStore(context.stateRoot, await exact(context.workspace, 'directory'));
}
export async function createTask(context: TaskContext & { configPath: string }, input: unknown): Promise<TaskContract> {
  const draft = validateTaskInput(input);
  const plan = await loadPlan(context.workspace, context.configPath);
  if (draft.gateIds.some(id => !Object.hasOwn(plan.config.gates, id))) throw new Rejected('INVALID_GATE_SELECTION');
  assertTaskGates(plan.config, draft.gateIds);
  if (draft.localPolicy && plan.config.snapshot?.profile !== 'workspace-inputs-v2') throw new Rejected('LOCAL_REQUIRES_INPUTS_V2');
  const acceptanceBinding = draft.acceptancePolicy ? bindAcceptance(draft.acceptancePolicy, plan.config) : undefined;
  let codingOwnership: OwnershipBinding | undefined;
  if (draft.codingPolicy) {
    if (draft.codingPolicy.writePaths.some(p => !draft.declaredModifyPaths.some(root => root === '.' || p === root || p.startsWith(root + '/')))) throw new Rejected('CODING_SCOPE_OUTSIDE_DECLARED');
    if (!plan.config.execution.backend || plan.config.snapshot?.profile !== 'workspace-inputs-v2') throw new Rejected('CODING_REQUIRES_DOCKER');
    if (draft.codingPolicy.writePaths.some(p => !inReadScope(p, plan.config.snapshot!) || excluded(p, plan.config.snapshot!, path.relative(plan.workspace, plan.configPath)))) throw new Rejected('CODING_SCOPE_NOT_READABLE');
    if (!draft.gateIds.some(id => plan.config.gates[id].claimKind === 'test')) throw new Rejected('CODING_REQUIRES_TEST_GATE');
    assertRoomPlan(plan,draft.codingPolicy,draft.gateIds);
    codingOwnership = await checkCodingWorkspace(plan.workspace, draft.codingPolicy, plan.config.snapshot, plan.configPath);
  }
  return new TaskStore(context.stateRoot, plan.workspace).create({ schemaVersion: draft.runBinding?2:1, recordType: 'verifier-task-contract', ...draft,
    workspace: plan.workspace, configPath: plan.configPath, projectId: plan.config.projectId,
    planDigest: plan.planDigest, configDigest: plan.configDigest, createdAt: new Date().toISOString(),
    ...(plan.config.snapshot ? { snapshotPolicy: structuredClone(plan.config.snapshot) } : {}), ...(codingOwnership ? { codingOwnership } : {}), ...(acceptanceBinding ? { acceptanceBinding } : {}) });
}
async function matchingPlan(contract: TaskContract): Promise<Plan> {
  let plan: Plan;
  try { plan = await loadPlan(contract.workspace, contract.configPath, contract.configDigest); } catch { throw new Rejected('PLAN_DRIFT'); }
  if (plan.planDigest !== contract.planDigest || plan.configDigest !== contract.configDigest) throw new Rejected('PLAN_DRIFT');
  assertTaskGates(plan.config, contract.gateIds);
  if (contract.acceptancePolicy && digest(bindAcceptance(contract.acceptancePolicy, plan.config)) !== digest(contract.acceptanceBinding)) throw new Rejected('ACCEPTANCE_BINDING_MISMATCH');
  const reason = executionBlockReason(plan.config);
  if (reason) throw new Rejected(reason);
  if (contract.codingOwnership) await checkCodingWorkspace(plan.workspace, contract.codingPolicy, contract.snapshotPolicy, contract.configPath, contract.codingOwnership);
  return plan;
}
export async function taskReview(context: TaskContext, id: string): Promise<{ contract: TaskContract; plan: Plan; approved: boolean }> {
  const store = await storeFor(context); const { contract, state } = await store.read(id);
  if (await store.stopped(contract)) throw new Rejected('TASK_STOPPED');
  if (state.active || state.coding?.active || await store.locked(id)) throw new Rejected('TASK_BUSY_OR_UNRECONCILED');
  return { contract, plan: await matchingPlan(contract), approved: !!state.approval };
}
/** Trusted caller operation. The CLI supplies the displayed digest only after TTY confirmation.
 * This does not authenticate a human, issue a capability, or implement design-0.2 ContractApproval. */
export async function approveTask(context: TaskContext, id: string, displayedContractDigest: string, signal?: AbortSignal, declaration?: OperatorDeclaration): Promise<void> {
  const store = await storeFor(context); const release = await store.acquire(id); let commitUnknown = false;
  try {
    const { contract, state } = await store.read(id);
    if (contract.integrityDigest !== displayedContractDigest) throw new Rejected('TASK_CONTRACT_CHANGED');
    if (state.active || state.coding?.active) throw new Rejected('TASK_BUSY_OR_UNRECONCILED');
    if (await store.stopped(contract)) throw new Rejected('TASK_STOPPED');
    await matchingPlan(contract);
    if (signal?.aborted) throw new Rejected('APPROVAL_CANCELLED');
    if (state.approval) return; // No budget reset or approval refresh.
    if (contract.localPolicy && !declaration) throw new Rejected('LOCAL_OPERATOR_DECLARATION_REQUIRED');
    let baselineId: string | undefined;
    if (contract.snapshotPolicy?.profile === 'workspace-inputs-v2') {
      const observation = await observeInputs(contract.workspace, contract.configPath, contract.snapshotPolicy, signal, contract.configDigest);
      await matchingPlan(contract);
      if (signal?.aborted) throw new Rejected('APPROVAL_CANCELLED');
      if (await store.stopped(contract)) throw new Rejected('TASK_STOPPED');
      commitUnknown = true;
      baselineId = await store.saveBaseline(contract, observation);
      if (await store.stopped(contract)) throw new Rejected('TASK_STOPPED');
      if (signal?.aborted) throw new Rejected('APPROVAL_CANCELLED');
    }
    commitUnknown = true;
    const approvalId = contract.localPolicy ? await store.saveLocalApproval(contract, declaration!) : undefined;
    if (await store.stopped(contract)) throw new Rejected('TASK_STOPPED');
    if (signal?.aborted) throw new Rejected('APPROVAL_CANCELLED');
    await store.writeState(id, { ...state, revision: state.revision + 1,
      ...(state.local ? { local: { ...state.local, approvalId: approvalId! } } : {}),
      approval: { confirmedAt: new Date().toISOString(), method: 'caller-confirmed', authentication: 'not-established', ...(baselineId ? { baselineId } : {}) } }, state.revision);
    commitUnknown = false;
  } catch (error) {
    if (commitUnknown) throw new Rejected('TASK_NEEDS_RECONCILIATION');
    throw error;
  } finally { if (!commitUnknown) await release(); }
}
/** Replay referenced attempts, not a transcript or an audit of calls rejected before reservation. */
export async function taskHistory(context: TaskContext, id: string) {
  const store = await storeFor(context), {contract,state} = await store.read(id);
  const rows = [];
  const findings: Record<string,number> = {};
  for (const attempt of state.attempts) {
    const e = await store.evidence(contract,attempt), feedback = await store.feedback(contract,attempt.id,e);
    if (feedback) findings[feedback.finding] = (findings[feedback.finding] ?? 0) + 1;
    rows.push({request:{attemptId:attempt.id, gateId:attempt.gateId,
      criterionIds:(contract.acceptancePolicy?.criteria ?? []).filter(c=>c.gateIds.includes(attempt.gateId)).map(c=>c.id)},
      response:{evidenceId:e.id, capturedAt:e.capturedAt, executionOutcome:e.execution?.outcome ?? null, tests:e.tests},
      gateReview:{status:e.status, reasonCodes:e.reasonCodes, namedTests:e.testExpectations?.state ?? null}, operatorFeedback:feedback});
  }
  const end = await store.read(id);
  if (end.contract.integrityDigest !== contract.integrityDigest || end.state.integrityDigest !== state.integrityDigest) throw new Rejected('TASK_HISTORY_CHANGED');
  return {format:'vh-task-history-v1', taskId:id, contractDigest:contract.integrityDigest, planDigest:contract.planDigest,
    revision:state.revision, goalDigest:digest(contract.goal), runBinding:contract.runBinding ?? null, rows,
    pending:state.active ? {attemptId:state.active.id, gateId:state.active.gateId, reservedAt:state.active.reservedAt} : null,
    summary:{settled:rows.length, unreviewed:rows.filter(r=>!r.operatorFeedback).length, findings},
    feedbackAuthentication:'NOT_ESTABLISHED', currentInputs:'NOT_OBSERVED', executionAuthority:'NONE', claimTruth:'NOT_ESTABLISHED', completion:'UNAVAILABLE'} as const;
}

export async function taskStatus(context: TaskContext, id: string, observeCurrent = true): Promise<TaskView> {
  const store = await storeFor(context); const { contract, state } = await store.read(id);
  const stopped = await store.stopped(contract); const pending = !!state.active || !!state.coding?.active || await store.locked(id);
  const evidence: Evidence[] = [];
  for (const attempt of state.attempts) evidence.push(await store.evidence(contract, attempt));
  const baseline = await store.baseline(contract, state.approval?.baselineId);
  let current: InputObservation | null = null, currentPlan: PlanObservation | null = null;
  const ownership: NonNullable<TaskView['coding']>['ownership'] = contract.codingOwnership ? { binding: contract.codingOwnership, observation: 'NOT_OBSERVED', reason: null } : undefined;
  if (ownership && observeCurrent && state.approval) {
    try { await checkCodingWorkspace(contract.workspace, contract.codingPolicy, contract.snapshotPolicy, contract.configPath, contract.codingOwnership); ownership.observation = 'MATCHED_METADATA'; }
    catch (e) { ownership.reason = e instanceof Rejected ? e.code : 'CODING_OWNERSHIP_UNOBSERVED'; ownership.observation = ownership.reason === 'CODING_OWNERSHIP_CHANGED' ? 'CHANGED' : 'UNKNOWN'; }
  }
  if (observeCurrent && state.approval && contract.snapshotPolicy && (baseline || evidence.some(e => e.execution?.spawned) || (contract.snapshotPolicy.requiredFiles?.length && evidence.length))) {
    // Read only the frozen policy. Config drift must not expand the status reader's authority.
    current = await observeInputs(contract.workspace, contract.configPath, contract.snapshotPolicy, undefined, contract.configDigest);
    currentPlan = await observePlan(contract.workspace, contract.configPath, contract.configDigest, contract.planDigest);
  }
  const history: TaskView['history'] = [];
  for (const [i, attempt] of state.attempts.entries()) {
    const record = await store.observation(contract, attempt);
    const validity = freshness(record, current, currentPlan, !!evidence[i].execution?.spawned);
    if (attempt.local && attempt.local.admissionId !== state.local?.admissionId) {
      validity.freshness = 'STALE'; validity.reasons.push('LOCAL_ADMISSION_NOT_CURRENT');
    }
    if (ownership && ownership.observation !== 'MATCHED_METADATA') {
      validity.reasons.push(ownership.reason ?? 'CODING_OWNERSHIP_NOT_OBSERVED');
      if (ownership.observation === 'CHANGED') validity.freshness = 'STALE';
    }
    history.push({ attemptId: attempt.id, gateId: attempt.gateId, evidenceId: attempt.evidenceId, status: evidence[i].status,
      reasonCodes: evidence[i].reasonCodes, current: validity, ...(evidence[i].testExpectations ? {testExpectations: evidence[i].testExpectations} : {}) });
  }
  const initialComparison = baseline && current ? compareInputs(baseline.observation, current) : null;
  const outside = contract.codingPolicy ? boundedChanges((initialComparison?.changed ?? []).filter(p => !p.startsWith('<') && p !== '.' && !writable(p, contract.codingPolicy!))) : null;
  const used = state.attempts.length + Number(!!state.active);
  const admission = state.local?.admissionId ? await store.localAdmission(contract, state.local.admissionId) : null;
  const gates = contract.gateIds.map(gateId => {
    const last = history.findLast(record => record.gateId === gateId);
    return { gateId, latestStatus: last?.status ?? 'NOT_RUN', evidenceId: last?.evidenceId ?? null, current: last?.current ?? freshness(null, null, null, false), ...(last?.testExpectations ? {testExpectations:last.testExpectations} : {}) };
  });
  return {
    schemaVersion: 1, recordType: 'verifier-task-status', taskId: id, workspace: contract.workspace, title: contract.title, goal: contract.goal,
    ...(contract.runBinding?{runBinding:contract.runBinding}:{}),declaredModifyPaths: contract.declaredModifyPaths, scopeEnforcement: 'declaration-only',
    phase: stopped ? (pending ? 'STOP_REQUESTED' : 'STOPPED') : pending ? 'OPERATION_PENDING' : !state.approval ? 'DRAFT' : used >= contract.maxAttempts ? 'ATTEMPT_LIMIT' : contract.localPolicy && state.local!.chargedMs >= contract.localPolicy.maxVerificationMs ? 'VERIFICATION_LIMIT' : 'APPROVED',
    approved: !!state.approval, approvalAuthentication: 'not-established', contractDigest: contract.integrityDigest, planDigest: contract.planDigest,
    stopRequested: stopped, operationPending: pending, ownerLiveness: 'UNKNOWN', attemptsUsed: used, maxAttempts: contract.maxAttempts,
    recordedExecutionMs: evidence.reduce((total, e) => total + (e.execution?.durationMs ?? 0), 0),
    ...(contract.acceptancePolicy ? { acceptance: acceptanceView(contract.acceptancePolicy, gates) } : {}),
    history, gates, gatesWithoutLatestPass: gates.filter(g => g.latestStatus !== 'ACTUAL_PASS').map(g => g.gateId),
    ...(contract.codingPolicy && state.coding ? { coding: { writePaths: contract.codingPolicy.writePaths,
      mutationsUsed: state.coding.operations.length + Number(!!state.coding.active), maxMutations: contract.codingPolicy.maxMutations,
      pendingOperation: state.coding.active?.id ?? null, scopeEnforcement: 'guarded-tools-only' as const,
      outsideObservedChanges: outside!.changedPaths, changesTruncated: outside!.changesTruncated, ...(ownership ? { ownership } : {}) } } : {}),
    ...(contract.localPolicy && state.local ? { local: { trust: 'local-operator-assumed' as const, approvalId: state.local.approvalId,
      admission: admission ? { id: admission.id, epoch: admission.epoch, host: { host: admission.host.host, frontend: admission.host.frontend,
        version: admission.host.version, sessionId: admission.host.sessionId, profileDigest: admission.host.profileDigest } } : null, epoch: state.local.epoch,
      budget: { maxVerificationMs: contract.localPolicy.maxVerificationMs, chargedMs: state.local.chargedMs, reservedMs: state.active?.local?.reservedMs ?? 0,
        remainingMs: Math.max(0, contract.localPolicy.maxVerificationMs - state.local.chargedMs), attemptWindowMs: contract.localPolicy.attemptWindowMs,
        enforcement: 'cooperative-verification-window' as const }, hostModelUsage: 'UNKNOWN' as const, hostMutationAuthority: admission?.host.coding?.profile === 'room-coding-v1' ? 'GUARDED_ROOM_IMPORT' as const : admission?.host.coding ? 'GUARDED_PI_TOOLS' as const : 'UNAVAILABLE' as const } } : {}),
    ...(contract.usagePolicy && state.usage ? { usage: usageView(contract.usagePolicy, await Promise.all(state.usage.samples.map(r => store.usageRecord(contract, r.id)))) } : {}),
    baseline: baseline ? { id: baseline.id, capturedAt: baseline.observation.capturedAt,
      comparison: initialComparison ? initialComparison.changed.length ? 'CHANGED' : initialComparison.matched ? 'MATCHED_OBSERVATIONS' : 'UNKNOWN' : 'NOT_OBSERVED',
      ...boundedChanges(initialComparison?.changed ?? []) } : null,
    inputObservation: { domain: current?.domain ?? null, enabled: !!contract.snapshotPolicy, capturedAt: current?.capturedAt ?? null, issues: current?.issues ?? [], plan: currentPlan,
      coverage: current ? observationCoverage(current) : null,
      required: requiredFilesView(contract.snapshotPolicy, current, path.relative(contract.workspace, contract.configPath)) },
    freshness: gates.some(g => g.current.freshness === 'STALE') ? 'STALE' : 'UNKNOWN', completion: 'UNAVAILABLE', assurance: 'advisory', isolation: 'none',
  };
}
export async function listTasks(context: TaskContext): Promise<{ schemaVersion: 1; recordType: 'verifier-task-list'; tasks: TaskView[]; truncated: boolean }> {
  const { ids, truncated } = await (await storeFor(context)).ids(); const tasks = [];
  for (const id of ids) tasks.push(await taskStatus(context, id, false));
  return { schemaVersion: 1, recordType: 'verifier-task-list', tasks, truncated };
}
export async function stopTask(context: TaskContext, id: string): Promise<TaskView> {
  await (await storeFor(context)).stop(id);
  return taskStatus(context, id, false); // No input scan on the cooperative stop path.
}
export interface TaskRun {
  schemaVersion: 1; recordType: 'verifier-task-run-result'; taskId: string; attemptId: string; result: Result; task: TaskView;
}
export async function runTask(context: TaskContext, id: string, gateId?: string, signal?: AbortSignal, expectedContractDigest?: string, localSession?: SessionHandle): Promise<TaskRun> {
  localSession = localSession ? structuredClone(localSession) : undefined;
  const store = await storeFor(context); const release = await store.acquire(id);
  let pending = false, released = false;
  const controller = new AbortController(); const cancel = () => controller.abort();
  signal?.addEventListener('abort', cancel, { once: true });
  if (signal?.aborted) cancel();
  let timer: ReturnType<typeof setInterval> | undefined; let checkInFlight: Promise<void> | undefined; let stopReadFailed = false;
  let budgetTimer: ReturnType<typeof setTimeout> | undefined; let budgetStart = 0; let budgetExpired = false;
  try {
    const { contract, state } = await store.read(id);
    if (expectedContractDigest !== undefined && contract.integrityDigest !== expectedContractDigest) throw new Rejected('TASK_CONTRACT_CHANGED');
    if (state.active || state.coding?.active) throw new Rejected('TASK_BUSY_OR_UNRECONCILED');
    if (await store.stopped(contract)) throw new Rejected('TASK_STOPPED');
    if (!state.approval) throw new Rejected('TASK_NOT_APPROVED');
    await assertUsageAllowance(store, contract, state);
    if (state.attempts.length >= contract.maxAttempts) throw new Rejected('TASK_ATTEMPT_LIMIT');
    const gate = gateId ?? (contract.gateIds.length === 1 ? contract.gateIds[0] : undefined);
    if (!gate) throw new Rejected('GATE_REQUIRED');
    if (!contract.gateIds.includes(gate)) throw new Rejected('GATE_NOT_APPROVED');
    if (contract.localPolicy && state.local) {
      if (!localSession) throw new Rejected('LOCAL_SESSION_REQUIRED');
      if (state.local.admissionId !== localSession.admissionId || state.local.epoch !== localSession.epoch) throw new Rejected('LOCAL_SESSION_CHANGED');
      const lease = await new SessionLeases(store.root).access(digest(contract.workspace), localSession);
      if (lease?.contractDigest !== contract.integrityDigest) throw new Rejected('LOCAL_SESSION_CHANGED');
      const admission = await store.localAdmission(contract, localSession.admissionId);
      if (admission.host.profileDigest !== await localProfileDigest(admission.host.host)) throw new Rejected('LOCAL_PROFILE_CHANGED');
      if (state.local.chargedMs >= contract.localPolicy.maxVerificationMs) throw new Rejected('TASK_VERIFICATION_BUDGET');
    } else if (localSession) throw new Rejected('LOCAL_POLICY_REQUIRED');
    const plan = await matchingPlan(contract);
    // Validate earlier associations too. Missing/corrupt history is never silently forgotten.
    for (const attempt of state.attempts) { await store.evidence(contract, attempt); await store.observation(contract, attempt); }
    const attemptId=randomUUID(),binding=contract.runBinding?bindingFor(contract,attemptId,gate,randomUUID()):undefined;
    const checkActive=async()=>{
      const current=await store.read(id),a=current.state.active;
      if(current.contract.integrityDigest!==contract.integrityDigest||!a||a.id!==attemptId||a.gateId!==gate||a.boundRunId!==binding?.runId)throw new Rejected('TASK_RUN_BINDING_MISMATCH');
      if(await store.stopped(contract)||controller.signal.aborted)throw new Rejected('TASK_DISPATCH_INTERRUPTED');
    };
    const verifier = await createVerifier({ workspace: contract.workspace, configPath: contract.configPath, stateRoot: store.root,
      approvedPlanDigest: contract.planDigest, approvedConfigDigest: contract.configDigest, allowedGateIds: binding?[gate]:contract.gateIds,
      ...(binding?{taskRun:{binding,checkActive}}:{}),...(localSession ? { localSession } : {}) });
    if (verifier.planDigest !== contract.planDigest) throw new Rejected('PLAN_DRIFT');
    if (controller.signal.aborted) throw new Rejected('CANCELLED_BEFORE_DISPATCH');
    if (await store.stopped(contract)) throw new Rejected('TASK_STOPPED');
    const allocation = contract.localPolicy ? Math.min(contract.localPolicy.attemptWindowMs, contract.localPolicy.maxVerificationMs - state.local!.chargedMs) : 0;
    const active: NonNullable<TaskState['active']> = { id: attemptId, ...(binding?{boundRunId:binding.runId}:{}), gateId: gate, reservedAt: new Date().toISOString(),
      ...(localSession ? { local: { admissionId: localSession.admissionId, reservedMs: allocation } } : {}) };
    pending = true; // Even a failed fsync after replace leaves the reservation uncertain.
    await store.writeState(id, { ...state, revision: state.revision + 1, active,
      ...(state.local ? { local: { ...state.local, chargedMs: state.local.chargedMs + allocation } } : {}) }, state.revision);
    if (contract.localPolicy) {
      budgetStart = performance.now(); budgetTimer = setTimeout(() => { budgetExpired = true; controller.abort(); }, allocation);
    }
    const checkStop = async (): Promise<void> => {
      try { if (await store.stopped(contract)) controller.abort(); }
      catch { stopReadFailed = true; controller.abort(); }
    };
    timer = setInterval(() => { if (!checkInFlight) { checkInFlight = checkStop().finally(() => { checkInFlight = undefined; }); } }, 50);
    await checkStop();
    const before = contract.snapshotPolicy ? await observeInputs(contract.workspace, contract.configPath, contract.snapshotPolicy, controller.signal, contract.configDigest) : null;
    const result = await verifier.verify({ gateId: gate }, controller.signal);
    await checkInFlight; await checkStop();
    if (stopReadFailed || !result.evidenceId || (result.execution && !result.execution.cleanupConfirmed)) throw new Rejected('TASK_NEEDS_RECONCILIATION');
    const attempt: TaskState['attempts'][number] = { id: active.id, gateId: gate, evidenceId: result.evidenceId,
      ...(localSession ? { local: { admissionId: localSession.admissionId, chargedMs: 1, deadlineExceeded: false } } : {}) };
    const evidence = await store.evidence(contract, attempt);
    if (digest(view(evidence)) !== digest(result) || evidence.gateSpecDigest !== digest(plan.config.gates[gate])) throw new Rejected('TASK_EVIDENCE_MISMATCH');
    if (contract.snapshotPolicy && before) {
      const after = await observeInputs(contract.workspace, contract.configPath, contract.snapshotPolicy, controller.signal, contract.configDigest);
      const afterPlan: PlanObservation = controller.signal.aborted ? { state: 'UNKNOWN', planDigest: null, reason: 'OBSERVATION_CANCELLED' } :
        await observePlan(contract.workspace, contract.configPath, contract.configDigest, contract.planDigest);
      attempt.observationId = await store.saveObservation(id, { schemaVersion: 1, recordType: 'verifier-input-observation', id: randomUUID(),
        taskId: id, contractDigest: contract.integrityDigest, evidenceId: attempt.evidenceId, before, after, afterPlan });
      await store.observation(contract, attempt);
    }
    clearInterval(timer); timer = undefined; await checkInFlight; await checkStop();
    if (stopReadFailed) throw new Rejected('TASK_NEEDS_RECONCILIATION');
    const current = await store.read(id);
    if (current.state.active?.id !== active.id) throw new Rejected('TASK_REVISION_CONFLICT');
    clearTimeout(budgetTimer); budgetTimer = undefined;
    if (attempt.local) {
      const chargedMs = Math.max(1, Math.ceil(performance.now() - budgetStart));
      attempt.local = { ...attempt.local, chargedMs, deadlineExceeded: budgetExpired || chargedMs > allocation };
    }
    await store.writeState(id, { ...current.state, revision: current.state.revision + 1, active: null, attempts: [...current.state.attempts, attempt],
      ...(current.state.local ? { local: { ...current.state.local, chargedMs: current.state.local.chargedMs - allocation + attempt.local!.chargedMs } } : {}) }, current.state.revision);
    pending = false;
    released = true; await release();
    return { schemaVersion: 1, recordType: 'verifier-task-run-result', taskId: id, attemptId: active.id, result, task: await taskStatus(context, id, !controller.signal.aborted) };
  } catch (error) {
    if (pending) throw new Rejected('TASK_NEEDS_RECONCILIATION');
    throw error;
  } finally {
    if (timer) clearInterval(timer);
    clearTimeout(budgetTimer);
    await checkInFlight;
    signal?.removeEventListener('abort', cancel);
    if (!pending && !released) await release();
  }
}
