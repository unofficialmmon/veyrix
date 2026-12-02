import { randomUUID } from 'node:crypto';
import { digest, exact, loadPlan, Rejected, assertTaskGates } from './config.ts';
import { TaskStore } from './task-store.ts';
import { Store } from './store.ts';
import { validateHostBinding } from './local-policy.ts';
import type { HostBinding, LocalAdmission, SessionHandle } from './local-policy.ts';
import { SessionLeases } from './session-lease.ts';
import { localProfileDigest } from './local-profile.ts';
import { checkCodingWorkspace } from './coding-policy.ts';
import { assertUsageAllowance } from './usage.ts';

interface Context { workspace: string; stateRoot: string }
export async function openLocalSession(context: Context, id: string, contractDigest: string, host: HostBinding, signal?: AbortSignal): Promise<SessionHandle> {
  context = structuredClone(context); host = structuredClone(host); validateHostBinding(host);
  if (host.profileDigest !== await localProfileDigest(host.host)) throw new Rejected('LOCAL_PROFILE_CHANGED');
  const workspace = await exact(context.workspace, 'directory'), store = new TaskStore(context.stateRoot, workspace);
  const releaseTask = await store.acquire(id); const core = new Store(store.root), leases = new SessionLeases(store.root);
  let releaseWorkspace: (() => Promise<void>) | null = null, uncertain = false;
  try {
    const { contract, state } = await store.read(id);
    if (contract.integrityDigest !== contractDigest) throw new Rejected('TASK_CONTRACT_CHANGED');
    if (!contract.localPolicy || !state.local) throw new Rejected('LOCAL_POLICY_REQUIRED');
    if (!state.approval || !state.local.approvalId) throw new Rejected('TASK_NOT_APPROVED');
    if (state.active || state.coding?.active || state.local.admissionId) throw new Rejected('TASK_SESSION_OWNED');
    if (host.coding && host.coding.profile !== contract.codingPolicy?.profile) throw new Rejected('CODING_POLICY_REQUIRED');
    if (await store.stopped(contract)) throw new Rejected('TASK_STOPPED');
    await assertUsageAllowance(store, contract, state);
    if (state.local.epoch >= 1000) throw new Rejected('LOCAL_SESSION_LIMIT');
    if (state.attempts.length >= contract.maxAttempts) throw new Rejected('TASK_ATTEMPT_LIMIT');
    if (state.local.chargedMs >= contract.localPolicy.maxVerificationMs) throw new Rejected('TASK_VERIFICATION_BUDGET');
    if (signal?.aborted) throw new Rejected('CANCELLED_BEFORE_DISPATCH');
    const plan = await loadPlan(workspace, contract.configPath, contract.configDigest);
    if (plan.planDigest !== contract.planDigest) throw new Rejected('PLAN_DRIFT');
    assertTaskGates(plan.config, contract.gateIds);
    if (contract.codingOwnership) await checkCodingWorkspace(workspace, contract.codingPolicy, contract.snapshotPolicy, contract.configPath, contract.codingOwnership);
    const admissionId = randomUUID(); releaseWorkspace = await core.acquire(digest(workspace), admissionId);
    if (!releaseWorkspace) throw new Rejected('BUSY');
    if (await leases.read(digest(workspace))) throw new Rejected('TASK_SESSION_OWNED');
    if (contract.codingOwnership) await checkCodingWorkspace(workspace, contract.codingPolicy, contract.snapshotPolicy, contract.configPath, contract.codingOwnership);
    if (await store.stopped(contract)) throw new Rejected('TASK_STOPPED');
    if (signal?.aborted) throw new Rejected('CANCELLED_BEFORE_DISPATCH');
    const handle: SessionHandle = { admissionId, epoch: state.local.epoch + 1, ownerNonce: randomUUID(), hostBindingDigest: digest(host) };
    const record: Omit<LocalAdmission, 'integrityDigest'> = { schemaVersion: 1, recordType: 'verifier-local-admission', id: admissionId,
      taskId: id, contractDigest, workspaceId: digest(workspace), configDigest: contract.configDigest, planDigest: contract.planDigest,
      approvalId: state.local.approvalId, baselineId: state.approval.baselineId!, epoch: handle.epoch, host,
      hostBindingDigest: handle.hostBindingDigest, issuedAt: new Date().toISOString() };
    uncertain = true; // Publication/lease/reference ambiguity is never adopted or rolled back automatically.
    await store.saveLocalAdmission(contract, record);
    await leases.create({ schemaVersion: 1, recordType: 'verifier-session-lease', workspaceId: digest(workspace), taskId: id,
      contractDigest, admissionId, epoch: handle.epoch, ownerNonce: handle.ownerNonce, hostBindingDigest: handle.hostBindingDigest, approvalId: record.approvalId });
    if (signal?.aborted || await store.stopped(contract)) throw new Rejected('LOCAL_SESSION_OPEN_INTERRUPTED');
    await store.writeState(id, { ...state, revision: state.revision + 1,
      local: { ...state.local, admissionId, epoch: handle.epoch, sessionEvents: state.local.sessionEvents + 1 } }, state.revision);
    await releaseWorkspace(); releaseWorkspace = null; await releaseTask(); uncertain = false;
    return handle;
  } catch (error) {
    if (uncertain) throw new Rejected('TASK_NEEDS_RECONCILIATION');
    await releaseWorkspace?.(); await releaseTask(); throw error;
  }
}
export async function closeLocalSession(context: Context, id: string, handle: SessionHandle): Promise<void> {
  handle = structuredClone(handle);
  const workspace = await exact(context.workspace, 'directory'), store = new TaskStore(context.stateRoot, workspace);
  const releaseTask = await store.acquire(id); const leases = new SessionLeases(store.root);
  let releaseWorkspace: (() => Promise<void>) | null = null, uncertain = false;
  try {
    const { state } = await store.read(id);
    if (!state.local || state.local.admissionId !== handle.admissionId || state.local.epoch !== handle.epoch) throw new Rejected('LOCAL_SESSION_CHANGED');
    if (state.active || state.coding?.active) throw new Rejected('TASK_BUSY_OR_UNRECONCILED');
    await leases.access(digest(workspace), handle);
    releaseWorkspace = await new Store(store.root).acquire(digest(workspace), handle.admissionId);
    if (!releaseWorkspace) throw new Rejected('BUSY');
    uncertain = true;
    await store.writeState(id, { ...state, revision: state.revision + 1,
      local: { ...state.local, admissionId: null, sessionEvents: state.local.sessionEvents + 1 } }, state.revision);
    await leases.remove(digest(workspace), handle);
    await releaseWorkspace(); releaseWorkspace = null; await releaseTask(); uncertain = false;
  } catch (error) {
    if (uncertain) throw new Rejected('TASK_NEEDS_RECONCILIATION');
    await releaseWorkspace?.(); await releaseTask(); throw error;
  }
}
