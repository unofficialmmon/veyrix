import { Ajv2020 } from 'ajv/dist/2020.js';
import path from 'node:path';
import * as fs from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { relative, Rejected, ID, within, digest } from './config.ts';
import type { Plan, SnapshotPolicy } from './config.ts';
import { ownershipGrantSchema, observeOwnership, observeProjectState } from './managed-ownership.ts';
import type { OwnershipGrant, OwnershipBinding } from './managed-ownership.ts';
import { objectSchema, hashSchema, uuidSchema } from './local-policy.ts';
export const CODING_LIMITS = { fileBytes: 1048576, requestBytes: 131072, edits: 32 } as const;
export interface CodingPolicy { profile: 'pi-coding-v1' | 'room-coding-v1'; roomContext?: string[]; writePaths: string[]; maxMutations: number; ownership?: OwnershipGrant }
export interface FileIdentity { kind: 'file' | 'missing'; bytes: number; mode: number | null; contentDigest: string | null }
export interface FileOperation {
  schemaVersion: 1; recordType: 'verifier-file-operation'; id: string; taskId: string; contractDigest: string;
  admissionId: string; hostBindingDigest: string; tool: 'write' | 'edit'; path: string; requestDigest: string;
  before: FileIdentity; after: FileIdentity | null; outcome: 'written' | 'not-written' | 'unknown';
  cancelled: boolean; durationMs: number; capturedAt: string; integrityDigest: string;
}
export interface CodingState {
  active: { id: string; tool: 'write' | 'edit'; path: string; requestDigest: string; admissionId: string; reservedAt: string } | null;
  operations: { id: string }[];
}
const policyBase = objectSchema({ profile: { const: 'pi-coding-v1' }, writePaths: { type: 'array', minItems: 1, maxItems: 64, uniqueItems: true,
  items: { type: 'string', minLength: 1, maxLength: 4096 } }, maxMutations: { type: 'integer', minimum: 1, maximum: 100 } });
export const codingPolicySchema = { oneOf: [
  { ...policyBase, properties: { ...policyBase.properties, ownership: ownershipGrantSchema } },
  objectSchema({ ...policyBase.properties, profile: { const: 'room-coding-v1' }, roomContext: { ...policyBase.properties.writePaths, minItems: 0 } }),
] };
const time = { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}\\.\\d{3}Z$' };
const toolSchema = { enum: ['write', 'edit'] };
export const codingStateSchema = objectSchema({ active: { anyOf: [{ type: 'null' }, objectSchema({ id: uuidSchema, tool: toolSchema,
  path: { type: 'string', minLength: 1, maxLength: 4096 }, requestDigest: hashSchema, admissionId: uuidSchema, reservedAt: time })] },
  operations: { type: 'array', maxItems: 100, items: objectSchema({ id: uuidSchema }) } });
const identity = objectSchema({ kind: { enum: ['file', 'missing'] }, bytes: { type: 'integer', minimum: 0, maximum: CODING_LIMITS.fileBytes },
  mode: { anyOf: [{ type: 'integer', minimum: 0, maximum: 4095 }, { type: 'null' }] }, contentDigest: { anyOf: [hashSchema, { type: 'null' }] } });
export const validFileOperation = new Ajv2020({ strict: true }).compile<FileOperation>(objectSchema({ schemaVersion: { const: 1 },
  recordType: { const: 'verifier-file-operation' }, id: uuidSchema, taskId: { type: 'string', pattern: ID.source }, contractDigest: hashSchema,
  admissionId: uuidSchema, hostBindingDigest: hashSchema, tool: toolSchema, path: { type: 'string', minLength: 1, maxLength: 4096 }, requestDigest: hashSchema,
  before: identity, after: { anyOf: [identity, { type: 'null' }] }, outcome: { enum: ['written', 'not-written', 'unknown'] }, cancelled: { type: 'boolean' },
  durationMs: { type: 'number', minimum: 0 }, capturedAt: time, integrityDigest: hashSchema }));
const validate = new Ajv2020({ strict: true }).compile<CodingPolicy>(codingPolicySchema);
const protectedRoots = new Set(['.git', '.agents', '.pi', '.claude', '.codex', '.opencode', '.zcode', '.agent', '.veyrix', '.veyrix-harness', '.ssh', '.aws', '.gnupg', '.direnv', 'node_modules']);
const protectedFiles = /^(?:veyrix\.(?:json|yml|yaml|lock\.json)|agents(?:\.override)?\.md|claude\.md|auth\.json|credentials|id_rsa|id_ed25519|package(?:-lock)?\.json|npm-shrinkwrap\.json|pnpm-lock\.yaml|yarn\.lock|bun\.lockb?|tsconfig(?:\..*)?\.json)$/iu;
export function codingPath(p: string): void {
  relative(p);
  if (p === '.' || p.length > 4096 || !/^[A-Za-z0-9._/+\-]+$/u.test(p)) throw new Rejected('UNSUPPORTED_CODING_PATH');
}
export function protectedCodingPath(p: string, mutation = true): boolean {
  return p.split('/').some(part => (protectedRoots.has(part.toLowerCase()) && (mutation || part.toLowerCase() !== 'node_modules')) ||
    part.toLowerCase().startsWith('.env') || (protectedFiles.test(part) && (mutation || !/^(package(?:-lock)?\.json|npm-shrinkwrap\.json|pnpm-lock\.yaml|yarn\.lock|bun\.lockb?|tsconfig(?:\..*)?\.json)$/iu.test(part))) || /\.(pem|key|p12|pfx)$/iu.test(part));
}
export function writable(p: string, policy: CodingPolicy): boolean { return policy.profile === 'room-coding-v1' ? policy.writePaths.includes(p) : policy.writePaths.some(root => p === root || p.startsWith(root + '/')); }
export function validateCodingPolicy(policy: CodingPolicy): void {
  if (!validate(policy)) throw new Rejected('INVALID_CODING_POLICY');
  if (policy.profile === 'room-coding-v1') {
    const files=[...policy.writePaths,...policy.roomContext!];
    if(files.length>64 || files.some(p=>p.split('/').some(part=>part.startsWith('.')) || /(?:^|\/)(?:opencode\.jsonc?|AGENTS(?:\.override)?\.md|CLAUDE\.md)$/iu.test(p))) throw new Rejected('INVALID_ROOM_SCOPE');
  }
  for (const p of policy.roomContext ?? []) { codingPath(p); if (protectedCodingPath(p, false) || policy.writePaths.includes(p)) throw new Rejected('INVALID_ROOM_CONTEXT'); }
  for (const p of policy.writePaths) { codingPath(p); if (protectedCodingPath(p)) throw new Rejected('PROTECTED_CODING_PATH'); }
}
export function assertRoomPlan(plan:Plan,policy:CodingPolicy,selected:string[]):void {
  if(policy.profile!=='room-coding-v1')return;
  const snap=plan.config.snapshot;
  if(!plan.config.execution.backend || snap?.profile!=='workspace-inputs-v2' || [...policy.writePaths,...policy.roomContext!].some(p=>!snap.requiredFiles?.includes(p)))throw new Rejected('ROOM_REQUIRES_EXPLICIT_REQUIRED_FILES');
  if(selected.length!==Object.keys(plan.config.gates).length || Object.keys(plan.config.gates).some(id=>!selected.includes(id)))throw new Rejected('ROOM_REQUIRES_ALL_GATES');
  for(const id of selected){const g=plan.config.gates[id],refs=g.testInputs?.files??[],tests=plan.bindings[id].testFiles;
    if(g.claimKind!=='test'||!tests?.length||tests.some(p=>!refs.some(r=>r.path===path.relative(plan.workspace,p)))||refs.some(r=>policy.writePaths.includes(r.path)))throw new Rejected('ROOM_REQUIRES_PINNED_TEST_GATES');
  }
}
/** Presence only. A v1 receipt cannot authorize a project with v2 state. */
export async function rejectVeyrix2Project(workspace: string): Promise<void> {
  for (const marker of ['.veyrix', 'veyrix.json']) {
    try { await fs.lstat(path.join(workspace, marker)); }
    catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') continue; throw error; }
    throw new Rejected('CODING_MANAGED_OWNERSHIP_UNSUPPORTED');
  }
}
export async function checkCodingWorkspace(workspace: string, policy?: CodingPolicy, snapshot?: SnapshotPolicy,
  configPath?: string, expected?: OwnershipBinding): Promise<OwnershipBinding | undefined> {
  const directory = path.dirname(fileURLToPath(import.meta.url));
  const harness = path.basename(path.dirname(directory)) === 'dist' ? path.resolve(directory, '../..') : path.resolve(directory, '..');
  // In the integrated package the verifier lives below <package>/dist/harness/.
  const installed = harness.endsWith(path.join(path.sep, 'dist', 'harness')) ? path.resolve(harness, '../..') : harness;
  if (within(installed, workspace) || within(workspace, installed)) throw new Rejected('CODING_SELF_MODIFICATION_UNSUPPORTED');
  if (!/^[A-Za-z0-9._/+\-]+$/u.test(workspace)) throw new Rejected('UNSUPPORTED_CODING_PATH');
  const projectState = policy?.ownership?.profile === 'veyrix2-project-state-v1';
  if (!projectState) await rejectVeyrix2Project(workspace);
  if (policy?.ownership) {
    if (snapshot?.profile !== 'workspace-inputs-v2' || !configPath) throw new Rejected('CODING_OWNERSHIP_POLICY_REQUIRED');
    const observed = await (projectState ? observeProjectState : observeOwnership)(workspace, snapshot, path.relative(workspace, configPath));
    if (expected && digest(expected) !== digest(observed)) throw new Rejected('CODING_OWNERSHIP_CHANGED');
    return observed;
  }
  if (expected) throw new Rejected('CODING_OWNERSHIP_POLICY_REQUIRED');
  for (const name of ['veyrix.yml', 'veyrix.yaml', 'veyrix.lock.json', '.agents']) {
    try {
      const st = await fs.lstat(path.join(workspace, name));
      if (st.isSymbolicLink()) throw new Rejected('UNSUPPORTED_ALIAS');
      if (name !== '.agents') throw new Rejected('CODING_MANAGED_OWNERSHIP_UNSUPPORTED');
      try { await fs.lstat(path.join(workspace, '.agents/veyrix')); throw new Rejected('CODING_MANAGED_OWNERSHIP_UNSUPPORTED'); }
      catch (e) { if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e; }
    } catch (e) { if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e; }
  }
}
export function codingRelative(workspace: string, supplied: string): string {
  if (typeof supplied !== 'string' || !supplied || !/^[A-Za-z0-9._/+\-]+$/u.test(supplied)) throw new Rejected('UNSUPPORTED_CODING_PATH');
  const p = path.isAbsolute(supplied) ? path.relative(workspace, supplied) : supplied; codingPath(p);
  if (path.isAbsolute(supplied) && path.resolve(workspace, p) !== supplied) throw new Rejected('UNSUPPORTED_CODING_PATH');
  return p;
}
