import { Ajv2020 } from 'ajv/dist/2020.js';
import { digest, ID, NODE_VERSION, Rejected } from './config.ts';

export interface LocalPolicy { profile: 'local-operator-v1'; maxVerificationMs: number; attemptWindowMs: number }
export interface LocalState { approvalId: string | null; admissionId: string | null; epoch: number; sessionEvents: number; chargedMs: number }
export interface LocalActive { admissionId: string; reservedMs: number }
export interface LocalAttempt { admissionId: string; chargedMs: number; deadlineExceeded: boolean }
export interface OperatorDeclaration { channel: 'operator-cli'; processNonce: string }
export interface HostBinding {
  host: 'operator-cli' | 'pi-cli'; frontend: 'cli' | 'rpc' | 'tui'; version: string;
  sessionId: string; processId: number; processNonce: string; profileDigest: string;
  coding?: { profile: 'pi-coding-v1' | 'room-coding-v1'; nativeDigest: string };
}
export interface LocalApproval {
  schemaVersion: 1; recordType: 'verifier-local-approval'; id: string; taskId: string; contractDigest: string;
  configDigest: string; planDigest: string; policy: LocalPolicy;
  trust: 'local-operator-assumed'; authentication: 'not-established';
  actorUid: number; channel: 'operator-cli'; processNonce: string; issuedAt: string; integrityDigest: string;
}
export interface LocalAdmission {
  schemaVersion: 1; recordType: 'verifier-local-admission'; id: string; taskId: string; contractDigest: string;
  workspaceId: string; configDigest: string; planDigest: string; approvalId: string; baselineId: string;
  epoch: number; host: HostBinding; hostBindingDigest: string; issuedAt: string; integrityDigest: string;
}
/** Trusted caller memory only. Never accepted in model requests or printed to model context. */
export interface SessionHandle { admissionId: string; epoch: number; ownerNonce: string; hostBindingDigest: string }
export interface SessionEvidence { admissionId: string; epoch: number; approvalId: string; contractDigest: string; hostBindingDigest: string }
export interface SessionLease extends SessionEvidence {
  schemaVersion: 1; recordType: 'verifier-session-lease'; workspaceId: string; taskId: string; ownerNonce: string; integrityDigest: string;
}
export const objectSchema = (properties: Record<string, object>) => ({ type: 'object', additionalProperties: false, required: Object.keys(properties), properties });
export const hashSchema = { type: 'string', pattern: '^sha256:[a-f0-9]{64}$' };
export const uuidSchema = { type: 'string', pattern: '^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$', minLength: 36, maxLength: 36 };
const nullableUuid = { anyOf: [{ type: 'null' }, uuidSchema] };
const integer = { type: 'integer', minimum: 0, maximum: Number.MAX_SAFE_INTEGER };
const epoch = { type: 'integer', minimum: 1, maximum: 1000 };
const time = { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}\\.\\d{3}Z$' };
export const localPolicySchema = objectSchema({ profile: { const: 'local-operator-v1' },
  maxVerificationMs: { type: 'integer', minimum: 100, maximum: 3600000 }, attemptWindowMs: { type: 'integer', minimum: 50, maximum: 300000 } });
export const localStateSchema = objectSchema({ approvalId: nullableUuid, admissionId: nullableUuid,
  epoch: { type: 'integer', minimum: 0, maximum: 1000 }, sessionEvents: { type: 'integer', minimum: 0, maximum: 2000 }, chargedMs: integer });
export const localActiveSchema = objectSchema({ admissionId: uuidSchema, reservedMs: { type: 'integer', minimum: 1, maximum: 300000 } });
export const localAttemptSchema = objectSchema({ admissionId: uuidSchema, chargedMs: { ...integer, minimum: 1 }, deadlineExceeded: { type: 'boolean' } });
const hostBase = objectSchema({ host: { enum: ['operator-cli', 'pi-cli'] }, frontend: { enum: ['cli', 'rpc', 'tui'] },
  version: { type: 'string', minLength: 1, maxLength: 32 }, sessionId: uuidSchema, processId: { type: 'integer', minimum: 1 }, processNonce: uuidSchema, profileDigest: hashSchema });
const hostSchema = { ...hostBase, properties: { ...hostBase.properties,
  coding: objectSchema({ profile: { enum: ['pi-coding-v1', 'room-coding-v1'] }, nativeDigest: hashSchema }) } };
export const sessionEvidenceSchema = objectSchema({ admissionId: uuidSchema, epoch, approvalId: uuidSchema, contractDigest: hashSchema, hostBindingDigest: hashSchema });
const ajv = new Ajv2020({ strict: true });
const policyValid = ajv.compile<LocalPolicy>(localPolicySchema);
const hostValid = ajv.compile<HostBinding>(hostSchema);
export const validLocalApproval = ajv.compile<LocalApproval>(objectSchema({ schemaVersion: { const: 1 }, recordType: { const: 'verifier-local-approval' },
  id: uuidSchema, taskId: { type: 'string', pattern: ID.source }, contractDigest: hashSchema, configDigest: hashSchema, planDigest: hashSchema, policy: localPolicySchema,
  trust: { const: 'local-operator-assumed' }, authentication: { const: 'not-established' }, actorUid: { type: 'integer', minimum: 0 }, channel: { const: 'operator-cli' },
  processNonce: uuidSchema, issuedAt: time, integrityDigest: hashSchema }));
export const validLocalAdmission = ajv.compile<LocalAdmission>(objectSchema({ schemaVersion: { const: 1 }, recordType: { const: 'verifier-local-admission' },
  id: uuidSchema, taskId: { type: 'string', pattern: ID.source }, contractDigest: hashSchema, workspaceId: hashSchema, configDigest: hashSchema, planDigest: hashSchema,
  approvalId: uuidSchema, baselineId: uuidSchema, epoch, host: hostSchema, hostBindingDigest: hashSchema, issuedAt: time, integrityDigest: hashSchema }));
export const validSessionLease = ajv.compile<SessionLease>(objectSchema({ ...sessionEvidenceSchema.properties,
  schemaVersion: { const: 1 }, recordType: { const: 'verifier-session-lease' }, workspaceId: hashSchema, taskId: { type: 'string', pattern: ID.source },
  ownerNonce: uuidSchema, integrityDigest: hashSchema }));
export function validateLocalPolicy(policy: LocalPolicy): void {
  if (!policyValid(policy) || policy.attemptWindowMs > policy.maxVerificationMs) throw new Rejected('INVALID_LOCAL_POLICY');
}
export function validateHostBinding(binding: HostBinding): void {
  if (!hostValid(binding) || binding.processId !== process.pid ||
    (binding.host === 'operator-cli' ? binding.frontend !== 'cli' || binding.version !== NODE_VERSION || (!!binding.coding && (binding.coding.profile !== 'room-coding-v1' || binding.coding.nativeDigest !== binding.profileDigest)) :
      (binding.frontend !== 'rpc' && !(binding.coding && binding.frontend === 'tui')) || binding.version !== '1.4.0' || (!!binding.coding && binding.coding.profile !== 'pi-coding-v1'))) throw new Rejected('UNSUPPORTED_LOCAL_SESSION');
}
export function verifySealed<T extends { integrityDigest: string }>(record: T): T {
  const { integrityDigest, ...body } = record;
  if (integrityDigest !== digest(body)) throw new Rejected('CORRUPT_LOCAL_AUTHORITY');
  return record;
}
