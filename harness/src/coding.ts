import * as fs from 'node:fs/promises';
import { constants } from 'node:fs';
import type { BigIntStats } from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { byteDigest, canonical, digest, exact, loadPlan, Rejected } from './config.ts';
import { inReadScope, excluded } from './observation.ts';
import { TaskStore } from './task-store.ts';
import type { TaskContract, TaskState } from './task-store.ts';
import { Store } from './store.ts';
import { SessionLeases } from './session-lease.ts';
import type { HostBinding, SessionHandle } from './local-policy.ts';
import { localProfileDigest } from './local-profile.ts';
import { CODING_LIMITS, codingRelative, protectedCodingPath, writable, checkCodingWorkspace } from './coding-policy.ts';
import type { FileIdentity, FileOperation, CodingState } from './coding-policy.ts';
import type { FileOperations, NativeResult } from '../pi/native-tools.ts';
import { redact, byteTail } from './redact.ts';
import { assertUsageAllowance } from './usage.ts';
export type FileKind = 'read' | 'write' | 'edit';
export interface FileRequest { path: string; offset?: number; limit?: number; content?: string; edits?: { oldText: string; newText: string }[] }
export function fileRequest(kind: FileKind, input: unknown): FileRequest {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Rejected('INVALID_FILE_REQUEST');
  const p = input as Record<string, unknown>, allowed = { read: ['path', 'offset', 'limit'], write: ['path', 'content'], edit: ['path', 'edits'] }[kind];
  if (Object.keys(p).some(k => !allowed.includes(k)) || typeof p.path !== 'string') throw new Rejected('INVALID_FILE_REQUEST');
  if (kind === 'read') {
    for (const k of ['offset', 'limit']) if (Object.hasOwn(p, k) && (!Number.isInteger(p[k]) || Number(p[k]) < 1 || Number(p[k]) > 1000000)) throw new Rejected('INVALID_FILE_REQUEST');
  } else if (kind === 'write') { if (typeof p.content !== 'string') throw new Rejected('INVALID_FILE_REQUEST'); }
  else if (!Array.isArray(p.edits) || !p.edits.length || p.edits.length > CODING_LIMITS.edits || p.edits.some(e => !e || typeof e !== 'object' || Array.isArray(e) || Object.keys(e).sort().join() !== 'newText,oldText' || typeof e.oldText !== 'string' || typeof e.newText !== 'string')) throw new Rejected('INVALID_FILE_REQUEST');
  const text = canonical(p);
  if (Buffer.byteLength(text) > CODING_LIMITS.requestBytes || [p.path, p.content, ...(Array.isArray(p.edits) ? p.edits.flatMap(e => [e.oldText, e.newText]) : [])].some(v => typeof v === 'string' && v.includes('\0')))  throw new Rejected('FILE_REQUEST_LIMIT');
  return structuredClone(p) as unknown as FileRequest;
}
interface Captured { identity: FileIdentity; bytes: Buffer; stat?: BigIntStats }
const stable = (a: BigIntStats, b: BigIntStats) => ['dev', 'ino', 'size', 'mode', 'nlink', 'mtimeNs', 'ctimeNs'].every(k => a[k as keyof BigIntStats] === b[k as keyof BigIntStats]);
async function capture(target: string, missing = false): Promise<Captured> {
  await exact(path.dirname(target), 'directory');
  let st: BigIntStats;
  try { st = await fs.lstat(target, { bigint: true }); } catch (e) {
    if (missing && (e as NodeJS.ErrnoException).code === 'ENOENT') return { identity: { kind: 'missing', bytes: 0, mode: null, contentDigest: null }, bytes: Buffer.alloc(0) };
    throw new Rejected((e as NodeJS.ErrnoException).code === 'ENOENT' ? 'PATH_NOT_FOUND' : 'FILE_ACCESS_DENIED');
  }
  if (st.isSymbolicLink()) throw new Rejected('UNSUPPORTED_ALIAS');
  if (!st.isFile()) throw new Rejected('UNSUPPORTED_FILE_TYPE');
  if (st.nlink !== 1n) throw new Rejected('UNSUPPORTED_ALIAS');
  if (st.size > BigInt(CODING_LIMITS.fileBytes)) throw new Rejected('CODING_FILE_LIMIT');
  const f = await fs.open(target, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const a = await f.stat({ bigint: true }); if (!stable(st, a)) throw new Rejected('CODING_INPUT_CHANGED');
    const buffer = Buffer.alloc(Number(a.size) + 1); const { bytesRead } = await f.read(buffer, 0, buffer.length, 0);
    if (bytesRead !== Number(a.size) || !stable(a, await f.stat({ bigint: true })) || !stable(a, await fs.lstat(target, { bigint: true }))) throw new Rejected('CODING_INPUT_CHANGED');
    const bytes = buffer.subarray(0, bytesRead);
    try { new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { throw new Rejected('CODING_TEXT_ONLY'); }
    if (bytes.includes(0)) throw new Rejected('CODING_TEXT_ONLY');
    return { identity: { kind: 'file', bytes: bytes.length, mode: Number(a.mode & 0o7777n), contentDigest: byteDigest(bytes) }, bytes, stat: a };
  } finally { await f.close(); }
}
export interface CodingContext { workspace: string; stateRoot: string; taskId: string; contractDigest: string; handle: SessionHandle; host: HostBinding }
export interface CodingResult extends NativeResult { details?: unknown }
/** Host factories supply text matching/rendering; this function supplies binding,
 * approved path operations and a durable cooperative mutation/verification barrier. */
export async function runCodingFile(context: CodingContext, kind: FileKind, input: unknown, signal: AbortSignal | undefined,
  invoke: (params: FileRequest, operations: FileOperations) => Promise<NativeResult>): Promise<CodingResult> {
  const request = fileRequest(kind, input), requestDigest = digest(request); context = structuredClone(context);
  const store = new TaskStore(context.stateRoot, await exact(context.workspace, 'directory'));
  const releaseTask = await store.acquire(context.taskId); const core = new Store(store.root), leases = new SessionLeases(store.root);
  let releaseWorkspace: (() => Promise<void>) | null = null, pending = false, effectStarted = false, wrote = false, released = false, cleanupStarted = false;
  let contract: TaskContract | undefined, before: Captured | undefined, opId: string | undefined, relative: string | undefined;
  let reservation: CodingState['active'] = null; let writeCalled = false; let acceptingIO = true;
  let nativeError: unknown, native: NativeResult | undefined; const io: Promise<unknown>[] = []; const start = performance.now();
  const aborted = () => { if (signal?.aborted) throw new Rejected('CODING_CANCELLED'); };
  const control = async () => {
    aborted(); if (await store.stopped(contract!)) throw new Rejected('TASK_STOPPED');
    const lease = await leases.access(digest(store.workspace), context.handle);
    if (lease?.contractDigest !== context.contractDigest || context.handle.hostBindingDigest !== digest(context.host)) throw new Rejected('LOCAL_SESSION_CHANGED');
  };
  try {
    const { contract: c, state } = await store.read(context.taskId); contract = c;
    if (c.integrityDigest !== context.contractDigest) throw new Rejected('TASK_CONTRACT_CHANGED');
    if (!c.codingPolicy || !c.localPolicy || c.snapshotPolicy?.profile !== 'workspace-inputs-v2' || !state.coding || !state.approval ||
      !context.host.coding || context.host.coding.profile !== c.codingPolicy.profile || context.host.host !== (c.codingPolicy.profile === 'room-coding-v1' ? 'operator-cli' : 'pi-cli')) throw new Rejected('CODING_POLICY_REQUIRED');
    if (state.active || state.coding.active) throw new Rejected('BUSY');
    if (state.local?.admissionId !== context.handle.admissionId || state.local.epoch !== context.handle.epoch) throw new Rejected('LOCAL_SESSION_CHANGED');
    if (await localProfileDigest(context.host.host) !== context.host.profileDigest) throw new Rejected('LOCAL_PROFILE_CHANGED');
    const ownership = () => checkCodingWorkspace(store.workspace, c.codingPolicy, c.snapshotPolicy, c.configPath, c.codingOwnership);
    await control(); await assertUsageAllowance(store, c, state); await ownership();
    const plan = await loadPlan(store.workspace, c.configPath, c.configDigest);
    if (plan.planDigest !== c.planDigest) throw new Rejected('PLAN_DRIFT');
    if (plan.config.execution.requiredControls.length) throw new Rejected('REQUIRED_CONTROLS_UNSUPPORTED');
    if (!plan.config.execution.trustedProjectCode) throw new Rejected('PROJECT_CODE_NOT_TRUSTED');
    if (!plan.config.execution.backend) throw new Rejected('CODING_REQUIRES_DOCKER');
    relative = codingRelative(store.workspace, request.path);
    if (protectedCodingPath(relative, kind !== 'read') || !inReadScope(relative, c.snapshotPolicy) || excluded(relative, c.snapshotPolicy, path.relative(store.workspace, c.configPath))) throw new Rejected('CODING_PATH_DENIED');
    if (c.codingPolicy.profile === 'room-coding-v1' && kind === 'read' && !c.codingPolicy.writePaths.includes(relative) && !c.codingPolicy.roomContext?.includes(relative)) throw new Rejected('ROOM_READ_SCOPE');
    if (kind !== 'read' && !writable(relative, c.codingPolicy)) throw new Rejected('CODING_WRITE_SCOPE');
    if (kind !== 'read' && Object.values(plan.config.gates).some(g => g.testInputs?.files.some(f => f.path === relative))) throw new Rejected('CODING_FIXED_TEST_INPUT');
    if (kind !== 'read' && state.coding.operations.length >= c.codingPolicy.maxMutations) throw new Rejected('CODING_MUTATION_LIMIT');
    const target = path.resolve(store.workspace, relative);
    if (kind !== 'read' && Object.entries(plan.bindings).some(([id, b]) => b.executable === target || (b.launcherDigest && path.resolve(b.cwd, plan.config.gates[id].argv.at(-1)!) === target))) throw new Rejected('CODING_FROZEN_LAUNCHER');
    opId = randomUUID(); releaseWorkspace = await core.acquire(digest(store.workspace), opId); if (!releaseWorkspace) throw new Rejected('BUSY');
    await control(); before = await capture(target, kind === 'write');
    if (c.codingPolicy.profile === 'room-coding-v1' && before.identity.kind !== 'file') throw new Rejected('ROOM_FILE_MISSING');
    if (kind !== 'read' && before.stat && (before.stat.uid !== BigInt(process.getuid!()) || (before.stat.mode & 0o6000n) !== 0n || (before.stat.mode & 0o222n) === 0n)) throw new Rejected('FILE_ACCESS_DENIED');
    if (kind !== 'read' && before.identity.kind === 'missing') {
      const parent = await fs.stat(path.dirname(target));
      if (parent.uid !== process.getuid!() || (parent.mode & 0o222) === 0) throw new Rejected('FILE_ACCESS_DENIED');
    }
    const expected = before;
    const current = async (): Promise<Captured> => {
      const now = await capture(target, expected.identity.kind === 'missing');
      if (digest(now.identity) !== digest(expected.identity) || (expected.stat && (!now.stat || !stable(expected.stat, now.stat)))) throw new Rejected('CODING_INPUT_CHANGED');
      return now;
    };
    const boundPath = (p: string) => { if (p !== target) throw new Rejected('NATIVE_TARGET_CHANGED'); };
    const track = <T>(operation: () => Promise<T>): Promise<T> => {
      const p = acceptingIO ? operation() : Promise.reject<T>(new Rejected('NATIVE_OPERATION_CLOSED'));
      // Register rejection handling immediately, even if native code drops its promise.
      void p.catch(() => {}); if (acceptingIO) io.push(p); return p;
    };
    const operations: FileOperations = {
      access: p => track(async () => { boundPath(p); await control(); await current(); }),
      readFile: p => track(async () => { boundPath(p); await control(); return (await current()).bytes; }),
      detectImageMimeType: p => track(async () => { boundPath(p); return null; }),
      mkdir: p => track(async () => { if (kind === 'read') throw new Rejected('NATIVE_OPERATION_DENIED'); if (p !== path.dirname(target)) throw new Rejected('NATIVE_TARGET_CHANGED'); await control(); await exact(p, 'directory'); }),
      writeFile: (p, content) => track(async () => {
        if (kind === 'read' || writeCalled) throw new Rejected('NATIVE_OPERATION_DENIED');
        writeCalled = true;
        boundPath(p); if (kind === 'write' && content !== request.content) throw new Rejected('NATIVE_CONTENT_CHANGED'); await control(); await ownership(); await current();
        const bytes = Buffer.from(content, 'utf8');
        if (bytes.length > CODING_LIMITS.fileBytes || bytes.includes(0) || bytes.toString('utf8') !== content) throw new Rejected('CODING_TEXT_ONLY');
        await control(); await ownership();
        let f: fs.FileHandle;
        if (expected.identity.kind === 'missing') {
          effectStarted = true;
          try { f = await fs.open(target, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW | constants.O_NONBLOCK, 0o644); }
          catch (e) { if ((e as NodeJS.ErrnoException).code === 'EEXIST') effectStarted = false; throw e; }
        } else {
          f = await fs.open(target, constants.O_WRONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
        }
        try {
          const st = await f.stat({ bigint: true });
          if (!st.isFile() || st.nlink !== 1n || (expected.stat && !stable(expected.stat, st)) || !stable(st, await fs.lstat(target, { bigint: true }))) throw new Rejected('CODING_INPUT_CHANGED');
          await control(); await ownership(); effectStarted = true; await f.truncate(0); await f.writeFile(bytes); await f.sync();
        } finally { await f.close(); }
        const after = await capture(target);
        if (after.identity.contentDigest !== byteDigest(bytes)) throw new Rejected('CODING_INPUT_CHANGED');
        const parent = await fs.open(path.dirname(target), 'r'); try { await parent.sync(); } finally { await parent.close(); }
        wrote = true;
      }),
    };
    if (kind !== 'read') {
      const active: NonNullable<TaskState['coding']>['active'] = { id: opId, tool: kind, path: relative, requestDigest,
        admissionId: context.handle.admissionId, reservedAt: new Date().toISOString() };
      reservation = active; pending = true;
      await store.writeState(c.id, { ...state, revision: state.revision + 1, coding: { ...state.coding, active } }, state.revision);
    }
    const bound = { ...structuredClone(request), path: target };
    if (bound.edits) { for (const e of bound.edits) Object.freeze(e); Object.freeze(bound.edits); } Object.freeze(bound);
    try { native = await invoke(bound, operations); } catch (error) { nativeError = error; }
    finally { acceptingIO = false; }
    // Close registration first; drain the fixed set before publishing/releasing.
    // A swallowed callback failure must not become a successful native result.
    const settled = await Promise.allSettled(io);
    const failed = settled.find(r => r.status === 'rejected');
    if (!nativeError && failed?.status === 'rejected') nativeError = failed.reason;
    if (kind !== 'read') {
      if (!wrote && !nativeError) nativeError = new Rejected('NATIVE_WRITE_NOT_CONFIRMED');
      if (effectStarted && !wrote) throw new Rejected('CODING_EFFECT_UNCONFIRMED');
      let after: FileIdentity | null = null; try { after = (await capture(target, true)).identity; } catch { if (wrote) throw new Rejected('CODING_EFFECT_UNCONFIRMED'); }
      const record: Omit<FileOperation, 'integrityDigest'> = { schemaVersion: 1, recordType: 'verifier-file-operation', id: opId, taskId: c.id,
        contractDigest: c.integrityDigest, admissionId: context.handle.admissionId, hostBindingDigest: context.handle.hostBindingDigest,
        tool: kind, path: relative, requestDigest, before: expected.identity, after, outcome: wrote ? 'written' : 'not-written',
        cancelled: !!signal?.aborted, durationMs: performance.now() - start, capturedAt: new Date().toISOString() };
      await store.saveFileOperation(c, record); await store.fileOperation(c, opId);
      if (wrote) await ownership(); // A changed authority after an effect keeps the durable reservation, not a replay.
      // A stop-read failure is uncertainty. A known stop is monotonic and may still commit a settled effect.
      await store.stopped(c); await leases.access(digest(store.workspace), context.handle);
      const latest = await store.read(c.id), latestCoding = latest.state.coding;
      if (!latestCoding || digest(latestCoding.active) !== digest(reservation)) throw new Rejected('TASK_REVISION_CONFLICT');
      await store.writeState(c.id, { ...latest.state, revision: latest.state.revision + 1,
        coding: { active: null, operations: [...latestCoding.operations, { id: opId }] } }, latest.state.revision);
      pending = false;
    }
    cleanupStarted = true;
    await releaseWorkspace(); releaseWorkspace = null; await releaseTask(); released = true;
    const scrub = (text: string) => byteTail(redact(text, Object.values(plan.config.gates).flatMap(g => Object.values(g.env))), 65536);
    if (nativeError || !native) return { content: [{ type: 'text', text: nativeError instanceof Rejected ? nativeError.code : 'NATIVE_TOOL_REJECTED' }],
      details: { reason: nativeError instanceof Rejected ? nativeError.code : 'NATIVE_TOOL_REJECTED', ...(opId && kind !== 'read' ? { operationId: opId, effect: wrote ? 'written' : 'not-written' } : {}) }, isError: true };
    const result: NativeResult = { ...native, content: native.content.map(b => ({ type: 'text', text: scrub(b.text) })),
      ...(typeof native.structuredContent === 'string' ? { structuredContent: scrub(native.structuredContent) } : {}) };
    if (kind !== 'read') {
      const details = native.details as { diff?: unknown; patch?: unknown; firstChangedLine?: unknown } | undefined;
      result.details = { ...(typeof details?.diff === 'string' ? { diff: scrub(details.diff) } : {}),
        ...(typeof details?.patch === 'string' ? { patch: scrub(details.patch) } : {}),
        ...(Number.isInteger(details?.firstChangedLine) ? { firstChangedLine: details!.firstChangedLine } : {}),
        harness: { operationId: opId, scope: 'guarded-tools-only', completion: 'UNAVAILABLE' } };
    }
    return result;
  } catch (error) {
    if (pending || (cleanupStarted && !released)) throw new Rejected('TASK_NEEDS_RECONCILIATION');
    if (!released) { await releaseWorkspace?.(); await releaseTask(); } throw error;
  }
}
