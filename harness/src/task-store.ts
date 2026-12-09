import * as fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { Ajv2020 } from 'ajv/dist/2020.js';
import type { ValidateFunction } from 'ajv';
import { digest, exact, ID, relative, within, Rejected, snapshotPolicySchema, validateSnapshotPaths } from './config.ts';
import type { SnapshotPolicy } from './config.ts';
import { observationRecordSchema, observationDomain, inputObservationSchema } from './observation.ts';
import type { ObservationRecord, InputObservation } from './observation.ts';
import {bindingFor,bindingProfile,readBoundRun} from './run-binding.ts';
import { Store, UUID } from './store.ts';
import type { Evidence } from './store.ts';
import { localPolicySchema, localStateSchema, localActiveSchema, localAttemptSchema, validateLocalPolicy,
  validLocalApproval, validLocalAdmission, verifySealed } from './local-policy.ts';
import type { LocalPolicy, LocalState, LocalActive, LocalAttempt, LocalApproval, LocalAdmission, OperatorDeclaration } from './local-policy.ts';
import { codingPolicySchema, codingStateSchema, validateCodingPolicy, codingPath, writable, protectedCodingPath, validFileOperation } from './coding-policy.ts';
import type { CodingPolicy, CodingState, FileOperation } from './coding-policy.ts';
import { ownershipBindingSchema } from './managed-ownership.ts';
import type { OwnershipBinding } from './managed-ownership.ts';
import { usagePolicySchema, usageStateSchema, validUsageRecord, validateUsagePolicy, validateUsageMetadata } from './usage-policy.ts';
import type { UsagePolicy, UsageState, UsageRecord } from './usage-policy.ts';
import { acceptancePolicySchema, acceptanceBindingSchema, validateAcceptancePolicy, validateAcceptanceBinding } from './acceptance.ts';
import type { AcceptancePolicy, AcceptanceBinding } from './acceptance.ts';
import { validateTaskTransition } from './task-transition.ts';

export interface TaskContract {
  schemaVersion: 1|2; runBinding?:typeof bindingProfile; recordType: 'verifier-task-contract'; id: string;
  workspace: string; configPath: string; projectId: string;
  title: string; goal: string; declaredModifyPaths: string[]; gateIds: string[];
  maxAttempts: number; planDigest: string; configDigest: string; createdAt: string; integrityDigest: string;
  snapshotPolicy?: SnapshotPolicy;
  localPolicy?: LocalPolicy;
  codingPolicy?: CodingPolicy;
  codingOwnership?: OwnershipBinding;
  usagePolicy?: UsagePolicy;
  acceptancePolicy?: AcceptancePolicy;
  acceptanceBinding?: AcceptanceBinding;
}
export interface TaskState {
  schemaVersion: 1; recordType: 'verifier-task-state'; taskId: string; contractDigest: string; revision: number;
  approval: { confirmedAt: string; method: 'caller-confirmed'; authentication: 'not-established'; baselineId?: string } | null;
  active: { id: string; gateId: string; reservedAt: string; boundRunId?:string; local?: LocalActive } | null;
  attempts: { id: string; gateId: string; evidenceId: string; observationId?: string; local?: LocalAttempt }[];
  local?: LocalState;
  coding?: CodingState;
  usage?: UsageState;
  integrityDigest: string;
}
export interface BaselineRecord {
  schemaVersion: 1; recordType: 'verifier-input-baseline'; id: string; taskId: string; contractDigest: string;
  observation: InputObservation; integrityDigest: string;
}
interface StopRecord {
  schemaVersion: 1; recordType: 'verifier-task-stop'; taskId: string; contractDigest: string; integrityDigest: string;
}
export interface TaskInput { runBinding?:typeof bindingProfile; id: string; title: string; goal: string; declaredModifyPaths: string[]; gateIds: string[]; maxAttempts: number; localPolicy?: LocalPolicy; codingPolicy?: CodingPolicy; usagePolicy?: UsagePolicy; acceptancePolicy?: AcceptancePolicy }
const obj = (properties: Record<string, object>) => ({ type: 'object', additionalProperties: false, required: Object.keys(properties), properties });
const text = { type: 'string', minLength: 1, maxLength: 4096 };
const idSchema = { type: 'string', pattern: ID.source };
const hash = { type: 'string', pattern: '^sha256:[a-f0-9]{64}$' };
const uuid = { type: 'string', pattern: UUID.source, minLength: 36, maxLength: 36 };
const time = { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}\\.\\d{3}Z$' };
const inputProperties = {
  id: idSchema, title: { ...text, maxLength: 200 }, goal: text,
  declaredModifyPaths: { type: 'array', maxItems: 64, uniqueItems: true, items: text },
  gateIds: { type: 'array', minItems: 1, maxItems: 32, uniqueItems: true, items: idSchema },
  maxAttempts: { type: 'integer', minimum: 1, maximum: 100 },
};
const ajv = new Ajv2020({ strict: true });
const inputSchema = obj(inputProperties);
const validInput = ajv.compile<TaskInput>({ ...inputSchema, properties: { ...inputProperties, runBinding:{const:bindingProfile}, localPolicy: localPolicySchema, codingPolicy: codingPolicySchema, usagePolicy: usagePolicySchema, acceptancePolicy: acceptancePolicySchema } });
const contractSchema = obj({
  schemaVersion: { enum:[1,2] }, recordType: { const: 'verifier-task-contract' }, ...inputProperties,
  workspace: text, configPath: text, projectId: idSchema, planDigest: hash, configDigest: hash, createdAt: time, integrityDigest: hash,
});
const validContract = ajv.compile<TaskContract>({ ...contractSchema, properties: { ...contractSchema.properties, runBinding:{const:bindingProfile}, snapshotPolicy: snapshotPolicySchema, localPolicy: localPolicySchema, codingPolicy: codingPolicySchema, codingOwnership: ownershipBindingSchema, usagePolicy: usagePolicySchema, acceptancePolicy: acceptancePolicySchema, acceptanceBinding: acceptanceBindingSchema } });
export const feedbackFindings = ['useful', 'missed-requirement', 'weak-assertion', 'unclear-output', 'environment-issue', 'inconclusive'] as const;
type Finding = typeof feedbackFindings[number];
interface GateFeedback {
  format: 'vh-gate-feedback-v1'; origin: 'local-cli-unverified'; taskId: string; contractDigest: string; attemptId: string;
  evidenceId: string; evidenceDigest: string; finding: Finding; recordedAt: string; integrityDigest: string;
}
const validFeedback = ajv.compile<GateFeedback>(obj({ format:{const:'vh-gate-feedback-v1'}, origin:{const:'local-cli-unverified'}, taskId:idSchema, contractDigest:hash,
  attemptId:uuid, evidenceId:uuid, evidenceDigest:hash, finding:{enum:feedbackFindings}, recordedAt:time, integrityDigest:hash }));
const attemptSchema = obj({ id: uuid, gateId: idSchema, evidenceId: uuid });
const validObservation = ajv.compile<ObservationRecord>(observationRecordSchema);
const approvalSchema = obj({ confirmedAt: time, method: { const: 'caller-confirmed' }, authentication: { const: 'not-established' } });
const validBaseline = ajv.compile<BaselineRecord>(obj({ schemaVersion: { const: 1 }, recordType: { const: 'verifier-input-baseline' },
  id: uuid, taskId: idSchema, contractDigest: hash, observation: inputObservationSchema, integrityDigest: hash }));
const stateProperties = {
  schemaVersion: { const: 1 }, recordType: { const: 'verifier-task-state' }, taskId: idSchema, contractDigest: hash,
  revision: { type: 'integer', minimum: 0, maximum: 2465 },
  approval: { anyOf: [{ type: 'null' }, { ...approvalSchema, properties: { ...approvalSchema.properties, baselineId: uuid } }] },
  active: { anyOf: [{ type: 'null' }, { ...obj({ id: uuid, gateId: idSchema, reservedAt: time }), properties: { id: uuid, gateId: idSchema, reservedAt: time, boundRunId:uuid, local: localActiveSchema } }] },
  attempts: { type: 'array', maxItems: 100, items: { ...attemptSchema, properties: { ...attemptSchema.properties, observationId: uuid, local: localAttemptSchema } } }, integrityDigest: hash,
};
const validState = ajv.compile<TaskState>({ ...obj(stateProperties), properties: { ...stateProperties, local: localStateSchema, coding: codingStateSchema, usage: usageStateSchema } });
const validStop = ajv.compile<StopRecord>(obj({ schemaVersion: { const: 1 }, recordType: { const: 'verifier-task-stop' }, taskId: idSchema, contractDigest: hash, integrityDigest: hash }));
export function validateTaskInput(input: unknown): TaskInput {
  if (!validInput(input) || !input.title.trim() || !input.goal.trim() || input.maxAttempts < input.gateIds.length) throw new Rejected('INVALID_TASK_INPUT');
  for (const p of input.declaredModifyPaths) { relative(p); if (/[*?\[\]{}]/u.test(p)) throw new Rejected('INVALID_TASK_SCOPE'); }
  if (input.localPolicy) validateLocalPolicy(input.localPolicy);
  if (input.codingPolicy) { if (!input.localPolicy) throw new Rejected('CODING_REQUIRES_LOCAL_POLICY'); validateCodingPolicy(input.codingPolicy); }
  if (input.codingPolicy?.profile === 'room-coding-v1' && (!input.runBinding || input.usagePolicy)) throw new Rejected('INVALID_ROOM_CONTRACT');
  if (input.usagePolicy) { if (!input.localPolicy) throw new Rejected('USAGE_REQUIRES_LOCAL_POLICY'); validateUsagePolicy(input.usagePolicy); }
  if (input.acceptancePolicy) validateAcceptancePolicy(input.acceptancePolicy, input.gateIds);
  // Detach caller-owned objects before any awaits/approval rendering.
  return structuredClone(input);
}
function seal<T extends object>(body: T): T & { integrityDigest: string } { return { ...body, integrityDigest: digest(body) }; }
async function syncDir(dir: string): Promise<void> { const f = await fs.open(dir, 'r'); try { await f.sync(); } finally { await f.close(); } }
async function privatePath(p: string, kind: 'file' | 'directory'): Promise<void> {
  await exact(p, kind); const st = await fs.stat(p);
  if (st.uid !== process.getuid!() || (st.mode & 0o077)) throw new Rejected('INSECURE_TASK_STORE');
}
// Reject known alias ancestors before recursive creation; not a hostile-rename defense.
async function creationAncestor(dir: string): Promise<void> {
  let parent = dir;
  while (!(await exists(parent))) {
    const next = path.dirname(parent);
    if (next === parent) throw new Rejected('UNSUPPORTED_PATH');
    parent = next;
  }
  await exact(parent, 'directory');
}
async function makeDir(dir: string): Promise<void> { await fs.mkdir(dir, { recursive: true, mode: 0o700 }); await privatePath(dir, 'directory'); }
async function create(file: string, value: unknown): Promise<void> {
  const h = await fs.open(file, 'wx', 0o600);
  try { await h.writeFile(JSON.stringify(value) + '\n'); await h.sync(); } finally { await h.close(); }
  await syncDir(path.dirname(file));
}
async function atomic(file: string, value: unknown): Promise<void> {
  const temp = path.join(path.dirname(file), `${randomUUID()}.tmp`);
  await create(temp, value); await fs.rename(temp, file); await syncDir(path.dirname(file));
}
async function exists(p: string): Promise<boolean> {
  try { await fs.lstat(p); return true; } catch (e) { if ((e as NodeJS.ErrnoException).code === 'ENOENT') return false; throw e; }
}
async function readRecord<T extends { integrityDigest: string }>(file: string, valid: ValidateFunction<T>, limit = 1048576): Promise<T> {
  await privatePath(file, 'file');
  if ((await fs.stat(file)).size > limit) throw new Rejected('CORRUPT_TASK_RECORD');
  const bytes = await fs.readFile(file);
  if (bytes.length > limit) throw new Rejected('CORRUPT_TASK_RECORD');
  let data: unknown; try { data = JSON.parse(bytes.toString('utf8')); } catch { throw new Rejected('CORRUPT_TASK_RECORD'); }
  if (!valid(data)) throw new Rejected('CORRUPT_TASK_RECORD');
  const { integrityDigest, ...body } = data;
  if (digest(body) !== integrityDigest) throw new Rejected('CORRUPT_TASK_RECORD');
  return data;
}

/** Bootstrap task records, not a workspace writer lease or design-0.2 TaskState. */
export class TaskStore {
  readonly root: string; readonly workspace: string; readonly directory: string;
  constructor(root: string, workspace: string) {
    this.root = path.resolve(root); this.workspace = path.resolve(workspace);
    if (within(this.workspace, this.root) || within(this.root, this.workspace)) throw new Rejected('STORE_OVERLAPS_WORKSPACE');
    this.directory = path.join(this.root, 'tasks', digest(this.workspace).slice(7));
  }
  location(id: string): string { if (!ID.test(id)) throw new Rejected('INVALID_TASK_ID'); return path.join(this.directory, id); }
  async parents(): Promise<void> {
    for (const p of [this.root, path.join(this.root, 'tasks'), this.directory]) await privatePath(p, 'directory');
  }
  async create(body: Omit<TaskContract, 'integrityDigest'>): Promise<TaskContract> {
    body = structuredClone(body);
    if (body.acceptancePolicy) validateAcceptancePolicy(body.acceptancePolicy, body.gateIds);
    validateAcceptanceBinding(body.acceptancePolicy, body.acceptanceBinding);
    await exact(this.workspace, 'directory');
    const dir = this.location(body.id);
    await creationAncestor(this.root);
    await new Store(this.root).initialize(this.workspace);
    await makeDir(path.join(this.root, 'tasks')); await makeDir(this.directory);
    try { await fs.mkdir(dir, { mode: 0o700 }); } catch (e) { if ((e as NodeJS.ErrnoException).code === 'EEXIST') throw new Rejected('TASK_ALREADY_EXISTS'); throw e; }
    await syncDir(this.directory);
    const contract = seal(body);
    if (!validContract(contract)||(contract.schemaVersion===2)!==!!contract.runBinding) throw new Rejected('INVALID_TASK_INPUT');
    await create(path.join(dir, 'contract.json'), contract);
    await create(path.join(dir, 'state.json'), seal({ schemaVersion: 1, recordType: 'verifier-task-state', taskId: body.id,
      contractDigest: contract.integrityDigest, revision: 0, approval: null, active: null, attempts: [],
      ...(contract.localPolicy ? { local: { approvalId: null, admissionId: null, epoch: 0, sessionEvents: 0, chargedMs: 0 } } : {}),
      ...(contract.codingPolicy ? { coding: { active: null, operations: [] } } : {}),
      ...(contract.usagePolicy ? { usage: { samples: [] } } : {}) }));
    return contract;
  }
  async read(id: string): Promise<{ contract: TaskContract; state: TaskState }> {
    const dir = this.location(id); await this.parents(); await privatePath(dir, 'directory');
    const contract = await readRecord(path.join(dir, 'contract.json'), validContract);
    const state = await readRecord(path.join(dir, 'state.json'), validState);
    validateTaskInput({ ...(contract.runBinding ? { runBinding:contract.runBinding } : {}), id: contract.id, title: contract.title, goal: contract.goal, declaredModifyPaths: contract.declaredModifyPaths, gateIds: contract.gateIds, maxAttempts: contract.maxAttempts, ...(contract.localPolicy ? { localPolicy: contract.localPolicy } : {}), ...(contract.codingPolicy ? { codingPolicy: contract.codingPolicy } : {}), ...(contract.usagePolicy ? { usagePolicy: contract.usagePolicy } : {}), ...(contract.acceptancePolicy ? { acceptancePolicy: contract.acceptancePolicy } : {}) });
    validateAcceptanceBinding(contract.acceptancePolicy, contract.acceptanceBinding);
    if (contract.id !== id || contract.workspace !== this.workspace || !within(this.workspace, contract.configPath) || !path.isAbsolute(contract.configPath) || path.resolve(contract.configPath) !== contract.configPath ||
      state.taskId !== id || state.contractDigest !== contract.integrityDigest) throw new Rejected('TASK_BINDING_MISMATCH');
    if (contract.codingPolicy?.ownership?.profile !== contract.codingOwnership?.profile) throw new Rejected('CODING_OWNERSHIP_BINDING_MISSING');
    if (contract.snapshotPolicy) validateSnapshotPaths(contract.snapshotPolicy);
    await this.validateState(contract, state);
    return { contract, state };
  }
  private async validateState(contract: TaskContract, state: TaskState): Promise<void> {
    if (state.taskId !== contract.id || state.contractDigest !== contract.integrityDigest) throw new Rejected('TASK_BINDING_MISMATCH');
    if (!!state.approval?.baselineId !== (!!state.approval && contract.snapshotPolicy?.profile === 'workspace-inputs-v2')) throw new Rejected('TASK_BASELINE_MISSING');
    if (state.approval?.baselineId) await this.baseline(contract, state.approval.baselineId);
    if (state.attempts.some(a => !!a.observationId !== !!contract.snapshotPolicy)) throw new Rejected('TASK_OBSERVATION_MISSING');
    if((contract.schemaVersion===2)!==!!contract.runBinding || (state.active && (!!state.active.boundRunId!==!!contract.runBinding || state.active.boundRunId===state.active.id || state.attempts.some(a=>a.evidenceId===state.active!.boundRunId))))throw new Rejected('TASK_RUN_BINDING_MISMATCH');
    const used = state.attempts.length + Number(!!state.active);
    if (used > contract.maxAttempts || (used > 0 && !state.approval) || state.revision !== Number(!!state.approval) + state.attempts.length * 2 + Number(!!state.active) + (state.local?.sessionEvents ?? 0) + (state.coding ? state.coding.operations.length * 2 + Number(!!state.coding.active) : 0) + (state.usage?.samples.length ?? 0)) throw new Rejected('CORRUPT_TASK_RECORD');
    const attempts = [...state.attempts, ...(state.active ? [state.active] : [])];
    if (attempts.some(a => !contract.gateIds.includes(a.gateId)) || new Set(attempts.map(a => a.id)).size !== attempts.length || new Set(state.attempts.map(a => a.evidenceId)).size !== state.attempts.length) throw new Rejected('CORRUPT_TASK_RECORD');
    await this.validateLocalState(contract, state);
    await this.validateCodingState(contract, state);
    await this.validateUsageState(contract, state);
  }
  private async validateLocalState(contract: TaskContract, state: TaskState): Promise<void> {
    if (!!contract.localPolicy !== !!state.local) throw new Rejected('CORRUPT_LOCAL_AUTHORITY');
    if (!contract.localPolicy || !state.local) {
      if (state.active?.local || state.attempts.some(a => a.local)) throw new Rejected('CORRUPT_LOCAL_AUTHORITY');
      return;
    }
    const local = state.local;
    if (contract.snapshotPolicy?.profile !== 'workspace-inputs-v2' || !!local.approvalId !== !!state.approval ||
      local.sessionEvents !== local.epoch * 2 - Number(!!local.admissionId) || (local.epoch > 0 && !local.approvalId) ||
      (!!state.active && (!state.active.local || state.active.local.admissionId !== local.admissionId)) ||
      state.attempts.some(a => !a.local) || local.chargedMs !== state.attempts.reduce((n, a) => n + (a.local?.chargedMs ?? 0), 0) + (state.active?.local?.reservedMs ?? 0)) throw new Rejected('CORRUPT_LOCAL_AUTHORITY');
    if (state.active?.local && (state.active.local.reservedMs > contract.localPolicy.attemptWindowMs || local.chargedMs > contract.localPolicy.maxVerificationMs)) throw new Rejected('CORRUPT_LOCAL_AUTHORITY');
    if (local.approvalId) await this.localApproval(contract, local.approvalId);
    if (local.admissionId) {
      const admission = await this.localAdmission(contract, local.admissionId);
      if (admission.epoch !== local.epoch || admission.approvalId !== local.approvalId || admission.baselineId !== state.approval?.baselineId) throw new Rejected('LOCAL_ADMISSION_MISMATCH');
    }
    for (const a of state.attempts) {
      const admission = await this.localAdmission(contract, a.local!.admissionId);
      if (admission.epoch > local.epoch || admission.approvalId !== local.approvalId || admission.baselineId !== state.approval?.baselineId) throw new Rejected('LOCAL_ADMISSION_MISMATCH');
    }
  }
  private async validateCodingState(contract: TaskContract, state: TaskState): Promise<void> {
    if (!!contract.codingPolicy !== !!state.coding) throw new Rejected('CORRUPT_CODING_STATE');
    if (!state.coding || !contract.codingPolicy) return;
    const c = state.coding;
    if (!contract.localPolicy || !state.local || (c.active && (state.active || !state.approval || c.active.admissionId !== state.local.admissionId)) ||
      c.operations.length + Number(!!c.active) > contract.codingPolicy.maxMutations || new Set(c.operations.map(o => o.id)).size !== c.operations.length ||
      (c.active && c.operations.some(o => o.id === c.active!.id))) throw new Rejected('CORRUPT_CODING_STATE');
    if (c.active) { codingPath(c.active.path); if (!writable(c.active.path, contract.codingPolicy) || protectedCodingPath(c.active.path)) throw new Rejected('CORRUPT_CODING_STATE'); }
    for (const op of c.operations) {
      const record = await this.fileOperation(contract, op.id);
      if (record.outcome === 'unknown') throw new Rejected('TASK_NEEDS_RECONCILIATION');
      if ((await this.localAdmission(contract, record.admissionId)).epoch > state.local.epoch) throw new Rejected('CORRUPT_CODING_STATE');
    }
  }
  private async validateUsageState(contract: TaskContract, state: TaskState): Promise<void> {
    if (!!contract.usagePolicy !== !!state.usage) throw new Rejected('CORRUPT_USAGE_STATE');
    if (!state.usage || !contract.usagePolicy) return;
    const refs = state.usage.samples;
    if (!contract.localPolicy || !state.local || refs.length > contract.usagePolicy.maxSamples || (refs.length > 0 && !state.approval) ||
      new Set(refs.map(r => r.id)).size !== refs.length || new Set(refs.map(r => r.sourceKey)).size !== refs.length) throw new Rejected('CORRUPT_USAGE_STATE');
    for (const ref of refs) {
      const r = await this.usageRecord(contract, ref.id), a = await this.localAdmission(contract, r.admissionId);
      if (r.sourceKey !== ref.sourceKey || a.epoch > state.local.epoch || a.approvalId !== state.local.approvalId || a.baselineId !== state.approval?.baselineId) throw new Rejected('USAGE_BINDING_MISMATCH');
    }
  }
  async writeState(id: string, state: TaskState, expectedRevision: number): Promise<void> {
    state = structuredClone(state);
    const current = await this.read(id);
    if (current.state.revision !== expectedRevision || state.revision !== expectedRevision + 1) throw new Rejected('TASK_REVISION_CONFLICT');
    if (current.state.approval?.baselineId && state.approval?.baselineId !== current.state.approval.baselineId) throw new Rejected('TASK_BASELINE_CHANGED');
    const { integrityDigest: _, ...body } = state; const next = seal(body);
    if (!validState(next)) throw new Rejected('CORRUPT_TASK_RECORD');
    if (current.state.local) {
      const old = current.state;
      if (!next.local || (old.local!.approvalId && next.local.approvalId !== old.local!.approvalId) ||
        next.local.epoch < old.local!.epoch || next.local.epoch > old.local!.epoch + 1 ||
        next.attempts.length < old.attempts.length || next.attempts.length > old.attempts.length + 1 ||
        digest(next.attempts.slice(0, old.attempts.length)) !== digest(old.attempts) ||
        (old.local!.admissionId && next.local.admissionId && old.local!.admissionId !== next.local.admissionId) ||
        next.revision !== Number(!!next.approval) + next.attempts.length * 2 + Number(!!next.active) + next.local.sessionEvents +
          (next.coding ? next.coding.operations.length * 2 + Number(!!next.coding.active) : 0) + (next.usage?.samples.length ?? 0)) throw new Rejected('LOCAL_STATE_RESET_FORBIDDEN');
      if (old.coding && (!next.coding || next.coding.operations.length < old.coding.operations.length ||
        next.coding.operations.length > old.coding.operations.length + 1 || digest(next.coding.operations.slice(0, old.coding.operations.length)) !== digest(old.coding.operations))) throw new Rejected('CODING_STATE_RESET_FORBIDDEN');
    }
    if (current.state.usage && (!next.usage || next.usage.samples.length < current.state.usage.samples.length ||
      next.usage.samples.length > current.state.usage.samples.length + 1 || digest(next.usage.samples.slice(0, current.state.usage.samples.length)) !== digest(current.state.usage.samples))) throw new Rejected('USAGE_STATE_RESET_FORBIDDEN');
    validateTaskTransition(current.contract, current.state, next);
    await this.validateState(current.contract, next);
    if (next.attempts.length > current.state.attempts.length) {
      const last = next.attempts.at(-1)!;
      await this.evidence(current.contract, last); await this.observation(current.contract, last);
    }
    if (current.state.coding?.active && !next.coding?.active) {
      const intent = current.state.coding.active, record = await this.fileOperation(current.contract, intent.id);
      if (record.tool !== intent.tool || record.path !== intent.path || record.requestDigest !== intent.requestDigest || record.admissionId !== intent.admissionId) throw new Rejected('FILE_OPERATION_MISMATCH');
    }
    await atomic(path.join(this.location(id), 'state.json'), next);
  }
  async locked(id: string): Promise<boolean> { return exists(path.join(this.location(id), 'operation.lock')); }
  async acquire(id: string): Promise<() => Promise<void>> {
    await this.read(id); const lock = path.join(this.location(id), 'operation.lock'); const nonce = randomUUID();
    try { await fs.mkdir(lock, { mode: 0o700 }); } catch (e) { if ((e as NodeJS.ErrnoException).code === 'EEXIST') throw new Rejected('TASK_BUSY_OR_UNRECONCILED'); throw e; }
    await create(path.join(lock, 'owner.json'), { nonce }); await syncDir(this.location(id));
    return async () => {
      await privatePath(path.join(lock, 'owner.json'), 'file');
      const owner = JSON.parse(await fs.readFile(path.join(lock, 'owner.json'), 'utf8'));
      if (owner.nonce !== nonce) throw new Rejected('TASK_LOCK_CHANGED');
      await fs.unlink(path.join(lock, 'owner.json')); await fs.rmdir(lock); await syncDir(this.location(id));
    };
  }
  async stopped(contract: TaskContract): Promise<boolean> {
    await this.parents(); await privatePath(this.location(contract.id), 'directory');
    const file = path.join(this.location(contract.id), 'stop.json');
    if (!(await exists(file))) return false;
    const stop = await readRecord(file, validStop);
    if (stop.taskId !== contract.id || stop.contractDigest !== contract.integrityDigest) throw new Rejected('TASK_BINDING_MISMATCH');
    return true;
  }
  async stop(id: string): Promise<void> {
    const { contract } = await this.read(id);
    if (await this.stopped(contract)) return;
    // Monotonic, identical bytes across concurrent requests. Publish atomically, never remove.
    await atomic(path.join(this.location(id), 'stop.json'), seal({ schemaVersion: 1, recordType: 'verifier-task-stop', taskId: id, contractDigest: contract.integrityDigest }));
  }
  async evidence(contract: TaskContract, attempt: { id:string; gateId: string; evidenceId: string; local?: LocalAttempt }): Promise<Evidence> {
    if (!UUID.test(attempt.evidenceId)) throw new Rejected('INVALID_EVIDENCE_ID');
    await privatePath(path.join(this.root, 'runs', attempt.evidenceId, 'evidence.json'), 'file');
    if(contract.runBinding && (await readBoundRun(this.root,bindingFor(contract,attempt.id,attempt.gateId,attempt.evidenceId))).phase!=='finished')throw new Rejected('TASK_RUN_NOT_SETTLED');
    const evidence = await new Store(this.root).read(attempt.evidenceId);
    if (evidence.workspaceId !== digest(contract.workspace) || evidence.planDigest !== contract.planDigest || evidence.gateId !== attempt.gateId || !contract.gateIds.includes(attempt.gateId)) throw new Rejected('TASK_EVIDENCE_MISMATCH');
    const acceptanceGate = contract.acceptanceBinding?.find(g => g.gateId === attempt.gateId);
    if (acceptanceGate && (evidence.gateSpecDigest !== acceptanceGate.gateSpecDigest || evidence.testExpectations?.policyDigest !== acceptanceGate.testPolicyDigest)) throw new Rejected('TASK_ACCEPTANCE_EVIDENCE_MISMATCH');
    if (evidence.execution && !evidence.execution.cleanupConfirmed) throw new Rejected('TASK_NEEDS_RECONCILIATION');
    if (contract.localPolicy) {
      if (!attempt.local) throw new Rejected('LOCAL_ADMISSION_MISSING');
      const admission = await this.localAdmission(contract, attempt.local.admissionId);
      const expected = { admissionId: admission.id, epoch: admission.epoch, approvalId: admission.approvalId,
        contractDigest: contract.integrityDigest, hostBindingDigest: admission.hostBindingDigest };
      if (evidence.session ? digest(evidence.session) !== digest(expected) : evidence.execution?.spawned) throw new Rejected('LOCAL_ADMISSION_MISMATCH');
    } else if (evidence.session) throw new Rejected('TASK_EVIDENCE_MISMATCH');
    return evidence;
  }
  // Optional operator annotations never participate in task state, admission, handoff or Gate verdicts.
  async recordFeedback(id: string, evidenceId: string, supplied: string) {
    const finding = feedbackFindings.find(value => value === supplied);
    if (!finding || !UUID.test(evidenceId)) throw new Rejected('INVALID_GATE_FEEDBACK');
    const {contract,state} = await this.read(id);
    const attempt = state.attempts.find(a => a.evidenceId === evidenceId);
    if (!attempt) throw new Rejected('FEEDBACK_REQUIRES_SETTLED_EVIDENCE');
    const evidence = await this.evidence(contract,attempt);
    const record = seal({format:'vh-gate-feedback-v1' as const, origin:'local-cli-unverified' as const, taskId:id, contractDigest:contract.integrityDigest,
      attemptId:attempt.id, evidenceId, evidenceDigest:evidence.integrityDigest, finding, recordedAt:new Date().toISOString()});
    // Exclusive create: never replace even an incomplete write after interruption.
    try { await create(path.join(this.location(id),`feedback-${evidenceId}.json`),record); }
    catch (error) { if ((error as NodeJS.ErrnoException).code === 'EEXIST') throw new Rejected('FEEDBACK_PATH_EXISTS'); throw error; }
    return record;
  }
  async feedback(contract: TaskContract, attemptId: string, evidence: Evidence) {
    if (!UUID.test(evidence.id)) throw new Rejected('INVALID_EVIDENCE_ID');
    const file = path.join(this.location(contract.id),`feedback-${evidence.id}.json`);
    if (!await exists(file)) return null;
    const record = await readRecord(file,validFeedback,2048);
    if (record.taskId !== contract.id || record.contractDigest !== contract.integrityDigest || record.attemptId !== attemptId ||
      record.evidenceId !== evidence.id || record.evidenceDigest !== evidence.integrityDigest) throw new Rejected('FEEDBACK_BINDING_MISMATCH');
    return {finding:record.finding, recordedAt:record.recordedAt};
  }
  async saveLocalApproval(contract: TaskContract, declaration: OperatorDeclaration): Promise<string> {
    if (!contract.localPolicy || declaration.channel !== 'operator-cli') throw new Rejected('LOCAL_OPERATOR_DECLARATION_REQUIRED');
    const record = seal({ schemaVersion: 1, recordType: 'verifier-local-approval', id: randomUUID(), taskId: contract.id,
      contractDigest: contract.integrityDigest, configDigest: contract.configDigest, planDigest: contract.planDigest,
      policy: structuredClone(contract.localPolicy), trust: 'local-operator-assumed', authentication: 'not-established',
      actorUid: process.getuid!(), channel: 'operator-cli', processNonce: declaration.processNonce, issuedAt: new Date().toISOString() });
    if (!validLocalApproval(record)) throw new Rejected('LOCAL_OPERATOR_DECLARATION_REQUIRED');
    const dir = path.join(this.location(contract.id), 'local-approvals'); await makeDir(dir); await create(path.join(dir, record.id + '.json'), record);
    return record.id;
  }
  async localApproval(contract: TaskContract, id: string): Promise<LocalApproval> {
    if (!contract.localPolicy || !UUID.test(id)) throw new Rejected('LOCAL_APPROVAL_MISSING');
    const record = await readRecord(path.join(this.location(contract.id), 'local-approvals', id + '.json'), validLocalApproval);
    if (record.id !== id || record.taskId !== contract.id || record.contractDigest !== contract.integrityDigest || record.configDigest !== contract.configDigest ||
      record.planDigest !== contract.planDigest || digest(record.policy) !== digest(contract.localPolicy)) throw new Rejected('LOCAL_APPROVAL_MISMATCH');
    return record;
  }
  async saveLocalAdmission(contract: TaskContract, body: Omit<LocalAdmission, 'integrityDigest'>): Promise<void> {
    const record = seal(body);
    if (!validLocalAdmission(record) || record.taskId !== contract.id || record.contractDigest !== contract.integrityDigest) throw new Rejected('LOCAL_ADMISSION_MISMATCH');
    const dir = path.join(this.location(contract.id), 'admissions'); await makeDir(dir); await create(path.join(dir, body.id + '.json'), record);
  }
  async localAdmission(contract: TaskContract, id: string): Promise<LocalAdmission> {
    if (!contract.localPolicy || !UUID.test(id)) throw new Rejected('LOCAL_ADMISSION_MISSING');
    const record = verifySealed(await readRecord(path.join(this.location(contract.id), 'admissions', id + '.json'), validLocalAdmission));
    if (record.id !== id || record.taskId !== contract.id || record.contractDigest !== contract.integrityDigest || record.workspaceId !== digest(contract.workspace) ||
      record.planDigest !== contract.planDigest || record.configDigest !== contract.configDigest || record.hostBindingDigest !== digest(record.host)) throw new Rejected('LOCAL_ADMISSION_MISMATCH');
    if(record.host.coding && (record.host.coding.profile!==contract.codingPolicy?.profile || (record.host.coding.profile==='room-coding-v1' ?
      record.host.host!=='operator-cli'||record.host.frontend!=='cli'||record.host.coding.nativeDigest!==record.host.profileDigest : record.host.host!=='pi-cli')))throw new Rejected('LOCAL_ADMISSION_MISMATCH');
    return record;
  }
  async saveFileOperation(contract: TaskContract, body: Omit<FileOperation, 'integrityDigest'>): Promise<void> {
    const record = seal(body);
    if (!validFileOperation(record) || record.taskId !== contract.id || record.contractDigest !== contract.integrityDigest) throw new Rejected('CORRUPT_FILE_OPERATION');
    const dir = path.join(this.location(contract.id), 'file-operations'); await makeDir(dir); await create(path.join(dir, record.id + '.json'), record);
  }
  async fileOperation(contract: TaskContract, id: string): Promise<FileOperation> {
    if (!contract.codingPolicy || !UUID.test(id)) throw new Rejected('CORRUPT_FILE_OPERATION');
    const record = await readRecord(path.join(this.location(contract.id), 'file-operations', id + '.json'), validFileOperation);
    codingPath(record.path);
    if (record.id !== id || record.taskId !== contract.id || record.contractDigest !== contract.integrityDigest || !writable(record.path, contract.codingPolicy) || protectedCodingPath(record.path)) throw new Rejected('FILE_OPERATION_MISMATCH');
    const admission = await this.localAdmission(contract, record.admissionId);
    if (record.hostBindingDigest !== admission.hostBindingDigest || admission.host.coding?.profile !== contract.codingPolicy.profile || admission.host.host !== (contract.codingPolicy.profile === 'room-coding-v1' ? 'operator-cli' : 'pi-cli')) throw new Rejected('FILE_OPERATION_MISMATCH');
    for (const identity of [record.before, record.after]) if (identity && (identity.kind === 'file' ? identity.mode === null || !identity.contentDigest : identity.bytes !== 0 || identity.mode !== null || identity.contentDigest !== null)) throw new Rejected('CORRUPT_FILE_OPERATION');
    if (record.outcome === 'written' && record.after?.kind !== 'file') throw new Rejected('CORRUPT_FILE_OPERATION');
    return record;
  }
  async saveUsageRecord(contract: TaskContract, body: Omit<UsageRecord, 'integrityDigest'>): Promise<void> {
    const r = seal(body);
    if (!contract.usagePolicy || !validUsageRecord(r) || r.taskId !== contract.id || r.contractDigest !== contract.integrityDigest) throw new Rejected('CORRUPT_USAGE_RECORD');
    validateUsageMetadata(r);
    const dir = path.join(this.location(contract.id), 'host-usage'); await makeDir(dir); await create(path.join(dir, r.id + '.json'), r);
  }
  async usageRecord(contract: TaskContract, id: string): Promise<UsageRecord> {
    if (!contract.usagePolicy || !UUID.test(id)) throw new Rejected('CORRUPT_USAGE_RECORD');
    const dir = path.join(this.location(contract.id), 'host-usage'); await privatePath(dir, 'directory');
    const r = await readRecord(path.join(dir, id + '.json'), validUsageRecord, 16384); validateUsageMetadata(r);
    if (r.id !== id || r.taskId !== contract.id || r.contractDigest !== contract.integrityDigest) throw new Rejected('USAGE_BINDING_MISMATCH');
    const a = await this.localAdmission(contract, r.admissionId);
    if (a.host.host !== 'pi-cli' || a.host.version !== '1.4.0' || a.hostBindingDigest !== r.hostBindingDigest) throw new Rejected('USAGE_BINDING_MISMATCH');
    return r;
  }
  async saveBaseline(contract: TaskContract, observation: InputObservation): Promise<string> {
    this.validateInput(contract, observation);
    const id = randomUUID();
    const record = seal({ schemaVersion: 1, recordType: 'verifier-input-baseline', id, taskId: contract.id, contractDigest: contract.integrityDigest, observation });
    if (!validBaseline(record)) throw new Rejected('CORRUPT_TASK_BASELINE');
    const directory = path.join(this.location(contract.id), 'baselines'); await makeDir(directory);
    await create(path.join(directory, id + '.json'), record); return id;
  }
  async baseline(contract: TaskContract, id?: string): Promise<BaselineRecord | null> {
    if (!id) return null;
    if (contract.snapshotPolicy?.profile !== 'workspace-inputs-v2' || !UUID.test(id)) throw new Rejected('TASK_BASELINE_MISSING');
    const directory = path.join(this.location(contract.id), 'baselines'); await privatePath(directory, 'directory');
    const record = await readRecord(path.join(directory, id + '.json'), validBaseline, 2097152);
    if (record.id !== id || record.taskId !== contract.id || record.contractDigest !== contract.integrityDigest) throw new Rejected('TASK_BASELINE_MISMATCH');
    this.validateInput(contract, record.observation); return record;
  }
  private validateInput(contract: TaskContract, observation: InputObservation): void {
    if (!contract.snapshotPolicy || observation.profile !== contract.snapshotPolicy.profile || observation.domainDigest !== observationDomain(contract.snapshotPolicy, path.relative(contract.workspace, contract.configPath))) throw new Rejected('UNSUPPORTED_OBSERVATION_DOMAIN');
    if (observation.domain) {
      const index = observation.domain.index;
      if (index.state === 'OBSERVED' ? !index.digest || index.reason !== null : index.digest !== null || !index.reason || index.entries.length !== 0) throw new Rejected('CORRUPT_TASK_OBSERVATION');
    }
    const groups = [observation.entries.map(e => e.path), ...(observation.domain ? [observation.domain.index.entries.map(e => e.path), observation.domain.trackedUnobserved, observation.domain.planInputsUnobserved, observation.domain.untrackedEntries, observation.domain.outputEntries] : [])];
    for (const paths of groups) {
      if (new Set(paths).size !== paths.length) throw new Rejected('CORRUPT_TASK_OBSERVATION');
      for (const p of paths) relative(p);
    }
  }
  async saveObservation(id: string, body: Omit<ObservationRecord, 'integrityDigest'>): Promise<string> {
    const record = seal(body);
    if (!validObservation(record) || !UUID.test(body.id) || body.taskId !== id) throw new Rejected('CORRUPT_TASK_OBSERVATION');
    const directory = path.join(this.location(id), 'observations'); await makeDir(directory);
    await create(path.join(directory, body.id + '.json'), record);
    return body.id;
  }
  async observation(contract: TaskContract, attempt: { evidenceId: string; observationId?: string }): Promise<ObservationRecord | null> {
    if (!contract.snapshotPolicy && !attempt.observationId) return null;
    if (!contract.snapshotPolicy || !attempt.observationId || !UUID.test(attempt.observationId)) throw new Rejected('TASK_OBSERVATION_MISSING');
    const directory = path.join(this.location(contract.id), 'observations'); await privatePath(directory, 'directory');
    const record = await readRecord(path.join(directory, attempt.observationId + '.json'), validObservation, 2097152);
    const expected = observationDomain(contract.snapshotPolicy, path.relative(contract.workspace, contract.configPath));
    if (record.id !== attempt.observationId || record.taskId !== contract.id || record.contractDigest !== contract.integrityDigest || record.evidenceId !== attempt.evidenceId || record.before.domainDigest !== record.after.domainDigest) throw new Rejected('TASK_OBSERVATION_MISMATCH');
    // Engine/profile changes never silently reinterpret an old inventory under a new domain.
    if (record.before.domainDigest !== expected) throw new Rejected('UNSUPPORTED_OBSERVATION_DOMAIN');
    for (const observation of [record.before, record.after]) this.validateInput(contract, observation);
    return record;
  }
  async ids(): Promise<{ ids: string[]; truncated: boolean }> {
    if (!(await exists(this.root))) return { ids: [], truncated: false };
    await privatePath(this.root, 'directory');
    if (!(await exists(path.join(this.root, 'tasks')))) return { ids: [], truncated: false };
    await privatePath(path.join(this.root, 'tasks'), 'directory');
    if (!(await exists(this.directory))) return { ids: [], truncated: false };
    await this.parents(); const ids = (await fs.readdir(this.directory)).sort();
    if (ids.some(id => !ID.test(id))) throw new Rejected('CORRUPT_TASK_RECORD');
    return { ids: ids.slice(0, 256), truncated: ids.length > 256 };
  }
}
