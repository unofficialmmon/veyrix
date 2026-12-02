import path from 'node:path';
import { digest, requestGate, Rejected } from './config.ts';
import { blocked, reason, executionBlockReason } from './verifier.ts';
import type { Result } from './verifier.ts';
import { taskReview, runTask } from './tasks.ts';
import { openLocalSession, closeLocalSession } from './local-session.ts';
import type { HostBinding } from './local-policy.ts';
import { runCodingFile } from './coding.ts';
import type { FileKind, FileRequest } from './coding.ts';
import type { FileOperations, NativeResult } from '../pi/native-tools.ts';
import { TaskStore } from './task-store.ts';
import { checkCodingWorkspace, protectedCodingPath } from './coding-policy.ts';
import { recordTaskUsage, assertUsageAllowance } from './usage.ts';
import { SessionLeases } from './session-lease.ts';
import type { UsageCapture } from './usage.ts';
import type { UsageInput } from './usage-policy.ts';
import type { AcceptanceView } from './acceptance.ts';
export interface BoundTaskVerifier {
  planDigest: string; workspace: string; localSession: boolean; instructions?: string; close(): Promise<void>;
  verify(input: unknown, signal?: AbortSignal, host?: HostBinding): Promise<TaskLinkedResult>;
  usageStopEnabled?: boolean;
  checkUsageContinuation?(host: HostBinding): Promise<void>;
  stopForUsageFailure?(): Promise<void>;
  observeUsage?(input: UsageInput, host: HostBinding): Promise<UsageCapture>;
  file?(kind: FileKind, input: unknown, signal: AbortSignal | undefined, host: HostBinding,
    invoke: (params: FileRequest, operations: FileOperations) => Promise<NativeResult>): Promise<NativeResult>;
}

export interface TaskLinkedResult extends Result {
  task?: { id: string; contractDigest: string; attemptId: string; attemptsUsed: number; maxAttempts: number; acceptance?: AcceptanceView;
    verificationBudget?: { chargedMs: number; remainingMs: number; enforcement: 'cooperative-verification-window' } };
}
/** Bootstrap bookkeeping only: the fixed launch binding is neither an authenticated
 * Admission nor a host mutation lease. No task/approval/policy in model input. */
export async function createTaskVerifier(options: {
  workspace: string; configPath: string; stateRoot: string; taskId: string; contractDigest: string;
  approvedPlanDigest: string; allowedGateIds: readonly string[]; hostBinding?: HostBinding; codingMode?: boolean;
}, hostProvider?: () => Promise<HostBinding>): Promise<BoundTaskVerifier> {
  options = structuredClone(options);
  const context = { workspace: options.workspace, stateRoot: options.stateRoot };
  const review = await taskReview(context, options.taskId);
  if (!review.approved) throw new Rejected('TASK_NOT_APPROVED');
  if (review.contract.integrityDigest !== options.contractDigest) throw new Rejected('TASK_CONTRACT_CHANGED');
  if (review.plan.planDigest !== options.approvedPlanDigest || review.contract.configPath !== path.resolve(review.plan.workspace, options.configPath)) throw new Rejected('PLAN_NOT_APPROVED');
  const allowed = new Set(options.allowedGateIds);
  if (!allowed.size || [...allowed].some(id => !review.contract.gateIds.includes(id))) throw new Rejected('INVALID_GATE_SELECTION');
  // Copy operator-owned primitives; never dereference mutable launch options after awaits.
  const taskId = review.contract.id, contractDigest = review.contract.integrityDigest;
  if (review.contract.localPolicy && !options.hostBinding && !hostProvider) throw new Rejected('LOCAL_SESSION_REQUIRED');
  if (options.codingMode) {
    if (review.contract.codingPolicy?.profile !== 'pi-coding-v1') throw new Rejected('CODING_POLICY_REQUIRED');
    const blockReason = executionBlockReason(review.plan.config); if (blockReason) throw new Rejected(blockReason);
    await checkCodingWorkspace(review.plan.workspace, review.contract.codingPolicy, review.contract.snapshotPolicy, review.contract.configPath, review.contract.codingOwnership);
  }
  const hostBinding = review.contract.localPolicy ? options.hostBinding ?? await hostProvider!() : undefined;
  if (options.codingMode && !hostBinding?.coding) throw new Rejected('CODING_HOST_REQUIRED');
  let closed = false;
  let instructions: string | undefined;
  if (options.codingMode) {
    const store = new TaskStore(context.stateRoot, review.plan.workspace), state = (await store.read(taskId)).state;
    const baseline = await store.baseline(review.contract, state.approval?.baselineId);
    const paths = baseline?.observation.entries.filter(e => e.kind === 'file' && !protectedCodingPath(e.path, false)).map(e => e.path).slice(0, 64) ?? [];
    instructions = ['Veyrix Harness — approved coding task (not completion certification)',
      `Task: ${taskId}; goal: ${JSON.stringify(review.contract.goal)}`,
      `Read scope: ${JSON.stringify(review.contract.snapshotPolicy!.readPaths)}`,
      `Write scope: ${JSON.stringify(review.contract.codingPolicy!.writePaths)}; max mutations: ${review.contract.codingPolicy!.maxMutations}`,
      ...(review.contract.codingOwnership ? ['Veyrix ownership metadata binding is fixed. Managed paths/control metadata stay protected; no Skill activation or Veyrix commands.'] : []),
      `Known input files (partial): ${JSON.stringify(paths).slice(0, 4096)}`,
      ...(review.contract.usagePolicy ? ['Live assistant usage metadata observation is partial; task totals/billing remain UNKNOWN; no hard billing cap.',
        ...(review.contract.usagePolicy.stopPolicy ? ['An operator-fixed observed-usage threshold can permanently stop this task, including on unknown metadata. Do not reset counts, retry stopped work, or infer a hard cost cap.'] : [])] : []),
      ...(review.contract.acceptancePolicy ? [`Operator-fixed acceptance mapping (claim truth NOT_ESTABLISHED): ${JSON.stringify(review.contract.acceptancePolicy.criteria)}`,
        'Do not change acceptance/required tests or infer task completion from passing Gate records.'] : []),
      ...(Object.values(review.plan.config.gates).some(g => g.testInputs) ? ['Operator-pinned reference test/data files are immutable to coding tools, even inside write scope. Do not remove assertions or refresh hashes to pass.'] : []),
      `Verification Gates: ${JSON.stringify(review.contract.gateIds)}. Call vh_verify({gateId}) after edits; fix failures within the same task.`,
      'Use read/write/edit with exact paths and edit.edits[]. Do not use bash, delegation, policy/approval changes, implicit directories or protected paths.',
      'Only bounded UTF-8 text files and existing parent directories are supported. PASS is a Gate result, not VERIFIED/task completion.',
    ].join('\n');
  }
  const handle = hostBinding ? await openLocalSession(context, taskId, contractDigest, hostBinding) : undefined;
  return Object.freeze({ planDigest: review.plan.planDigest, workspace: review.plan.workspace, localSession: !!handle, ...(instructions ? { instructions } : {}),
    ...(review.contract.usagePolicy?.stopPolicy && handle ? {
      usageStopEnabled: true,
      async checkUsageContinuation(host: HostBinding): Promise<void> {
        if (closed || digest(host) !== handle.hostBindingDigest) throw new Rejected('LOCAL_SESSION_CHANGED');
        const store = new TaskStore(context.stateRoot, review.plan.workspace), {contract:c,state:s} = await store.read(taskId);
        if (c.integrityDigest !== contractDigest || s.local?.admissionId !== handle.admissionId) throw new Rejected('LOCAL_SESSION_CHANGED');
        await new SessionLeases(store.root).access(digest(store.workspace),handle);
        if (await store.stopped(c)) throw new Rejected('TASK_STOPPED');
        if (s.active || s.coding?.active || await store.locked(taskId)) throw new Rejected('TASK_BUSY_OR_UNRECONCILED');
        await assertUsageAllowance(store,c,s);
      },
      async stopForUsageFailure(): Promise<void> {
        if (closed) throw new Rejected('LOCAL_SESSION_CHANGED');
        const store = new TaskStore(context.stateRoot,review.plan.workspace),{state:s}=await store.read(taskId);
        if(s.local?.admissionId!==handle.admissionId)throw new Rejected('LOCAL_SESSION_CHANGED');
        await new SessionLeases(store.root).access(digest(store.workspace),handle);
        await store.stop(taskId);
      },
    } : {}),
    ...(review.contract.usagePolicy && handle ? { async observeUsage(input: UsageInput, host: HostBinding): Promise<UsageCapture> {
      if (closed || digest(host) !== handle.hostBindingDigest) throw new Rejected('LOCAL_SESSION_CHANGED');
      return recordTaskUsage({ ...context, taskId, contractDigest, handle, host }, input);
    } } : {}),
    ...(options.codingMode ? { async file(kind: FileKind, input: unknown, signal: AbortSignal | undefined, host: HostBinding,
      invoke: (params: FileRequest, operations: FileOperations) => Promise<NativeResult>): Promise<NativeResult> {
      if (closed || !handle || digest(host) !== handle.hostBindingDigest) throw new Rejected('LOCAL_SESSION_CHANGED');
      return runCodingFile({ ...context, taskId, contractDigest, handle, host }, kind, input, signal, invoke);
    } } : {}),
    async close(): Promise<void> { if (!closed) { if (handle) await closeLocalSession(context, taskId, handle); closed = true; } },
    async verify(input: unknown, signal?: AbortSignal, host?: HostBinding): Promise<TaskLinkedResult> {
    let gateId: string;
    try { gateId = requestGate(input); } catch (error) { return blocked(reason(error)); }
    if (!allowed.has(gateId)) return blocked('GATE_NOT_APPROVED', gateId);
    if (closed || (handle && (!host || digest(host) !== handle.hostBindingDigest))) return blocked('LOCAL_SESSION_CHANGED', gateId);
    try {
      const run = await runTask(context, taskId, gateId, signal, contractDigest, handle);
      return { ...run.result, task: { id: taskId, contractDigest, attemptId: run.attemptId, attemptsUsed: run.task.attemptsUsed, maxAttempts: run.task.maxAttempts,
        ...(run.task.acceptance ? { acceptance: run.task.acceptance } : {}),
        ...(run.task.local ? { verificationBudget: { chargedMs: run.task.local.budget.chargedMs, remainingMs: run.task.local.budget.remainingMs, enforcement: 'cooperative-verification-window' as const } } : {}) } };
    } catch (error) { return blocked(reason(error), gateId); }
  } });
}
