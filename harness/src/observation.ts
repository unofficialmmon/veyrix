import * as fs from 'node:fs/promises';
import { constants } from 'node:fs';
import type { BigIntStats } from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import os from 'node:os';
import { observeIndex, INDEX_LIMITS } from './git-index.ts';
import type { IndexObservation } from './git-index.ts';
import { digest, exact, relative, loadPlan, Rejected, ID } from './config.ts';
import type { SnapshotPolicy } from './config.ts';
import { inputFileLimit, RUNTIME_BINARY, RUNTIME_BINARY_DIGEST, RUNTIME_BINARY_BYTES } from './runtime-policy.ts';

export const OBSERVATION_LIMITS = { entries: 2048, pathBytes: 131072, fileBytes: 8388608, totalBytes: 33554432, elapsedMs: 5000 } as const;
const protectedNames = ['.git', 'node_modules', '.ssh', '.aws', '.gnupg', '.direnv', '.npmrc', '.pypirc', 'auth.json', 'credentials', 'id_rsa', 'id_ed25519'];
const protectedSuffixes = ['.pem', '.key', '.p12', '.pfx'];
export interface InputEntry {
  path: string; kind: 'file' | 'directory' | 'missing' | 'excluded' | 'symlink' | 'special' | 'unknown';
  mode: number | null; size: number | null; contentDigest: string | null; issue?: string;
}
export interface InputDomain {
  index: IndexObservation; environmentDigest: string | null; dependencyDigest: string | null;
  trackedUnobserved: string[]; planInputsUnobserved: string[]; untrackedEntries: string[]; outputEntries: string[];
}
export interface InputObservation {
  profile: SnapshotPolicy['profile']; domainDigest: string; capturedAt: string;
  completeness: 'partial'; stability: 'unverified'; entries: InputEntry[]; issues: string[]; bytesRead: number; domain?: InputDomain;
}
export interface PlanObservation { state: 'MATCH' | 'CHANGED' | 'UNKNOWN'; planDigest: string | null; reason: string | null }
export interface ObservationRecord {
  schemaVersion: 1; recordType: 'verifier-input-observation'; id: string; taskId: string; contractDigest: string;
  evidenceId: string; before: InputObservation; after: InputObservation; afterPlan: PlanObservation; integrityDigest: string;
}
export interface FreshnessView {
  freshness: 'STALE' | 'UNKNOWN'; reasons: string[]; changedPaths: string[]; changesTruncated: boolean;
  comparison: 'CHANGED' | 'MATCHED_OBSERVATIONS' | 'UNKNOWN';
  observationIssues: { before: string[]; after: string[]; current: string[] | null } | null;
}
const obj = (properties: Record<string, object>) => ({ type: 'object', additionalProperties: false, required: Object.keys(properties), properties });
const hash = { type: 'string', pattern: '^sha256:[a-f0-9]{64}$', minLength: 71, maxLength: 71 };
const uuid = { type: 'string', pattern: '^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$', minLength: 36, maxLength: 36 };
const nullable = (schema: object) => ({ anyOf: [schema, { type: 'null' }] });
const issue = { type: 'string', pattern: '^[A-Z_]+$', maxLength: 64 };
const entryProperties = {
  path: { type: 'string', minLength: 1, maxLength: 4096 },
  kind: { enum: ['file', 'directory', 'missing', 'excluded', 'symlink', 'special', 'unknown'] },
  mode: nullable({ type: 'integer', minimum: 0, maximum: 4095 }), size: nullable({ type: 'number', minimum: 0 }), contentDigest: nullable(hash),
};
const inputSchema = obj({
  profile: { const: 'workspace-observation-v1' }, domainDigest: hash,
  capturedAt: { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}\\.\\d{3}Z$', maxLength: 24 },
  completeness: { const: 'partial' }, stability: { const: 'unverified' },
  entries: { type: 'array', maxItems: OBSERVATION_LIMITS.entries, items: {
    ...obj(entryProperties), properties: { ...entryProperties, issue },
  } },
  issues: { type: 'array', maxItems: 32, uniqueItems: true, items: issue },
  bytesRead: { type: 'integer', minimum: 0, maximum: OBSERVATION_LIMITS.totalBytes },
});
const pathsSchema = { type: 'array', maxItems: 2048, uniqueItems: true, items: entryProperties.path };
const domainSchema = obj({
  index: obj({ state: { enum: ['OBSERVED', 'UNKNOWN'] }, digest: nullable(hash), reason: nullable(issue),
    entries: { type: 'array', maxItems: 2048, items: obj({ path: entryProperties.path, mode: { enum: [0o100644, 0o100755, 0o120000] },
      assumeValid: { type: 'boolean' }, skipWorktree: { type: 'boolean' }, intentToAdd: { type: 'boolean' } }) } }),
  environmentDigest: nullable(hash), dependencyDigest: nullable(hash), trackedUnobserved: pathsSchema, planInputsUnobserved: pathsSchema, untrackedEntries: pathsSchema, outputEntries: pathsSchema,
});
export const inputObservationSchema = { oneOf: [inputSchema, { ...inputSchema, required: [...inputSchema.required, 'domain'],
  properties: { ...inputSchema.properties, profile: { const: 'workspace-inputs-v2' }, domain: domainSchema } }] };
export const observationRecordSchema = obj({
  schemaVersion: { const: 1 }, recordType: { const: 'verifier-input-observation' }, id: uuid,
  taskId: { type: 'string', pattern: ID.source }, contractDigest: hash, evidenceId: uuid,
  before: inputObservationSchema, after: inputObservationSchema,
  afterPlan: obj({ state: { enum: ['MATCH', 'CHANGED', 'UNKNOWN'] }, planDigest: nullable(hash), reason: nullable(issue) }), integrityDigest: hash,
});
export function observationDomain(policy: SnapshotPolicy, configRelative: string): string {
  const base = { policy, configRelative, profileRevision: 1, protectedNames, protectedSuffixes, limits: OBSERVATION_LIMITS };
  return digest(policy.profile === 'workspace-inputs-v2' ? { ...base, profileRevision: policy.runtime ? 3 : 2, indexLimits: INDEX_LIMITS,
    ...(policy.runtime ? { runtimeBinary: { path: RUNTIME_BINARY, size: RUNTIME_BINARY_BYTES, digest: RUNTIME_BINARY_DIGEST } } : {}) } : base);
}
function beneath(p: string, root: string): boolean { return root === '.' || p === root || p.startsWith(root + '/'); }
export function inReadScope(p: string, policy: SnapshotPolicy): boolean {
  return [...policy.readPaths, ...(policy.profile === 'workspace-inputs-v2' ? policy.dependencyRoots : [])].some(root => beneath(p, root));
}
export function excluded(p: string, policy: SnapshotPolicy, configRelative: string): boolean {
  const dependency = policy.profile === 'workspace-inputs-v2' && policy.dependencyRoots.some(root => beneath(p, root));
  return p === configRelative || policy.excludePaths.some(root => beneath(p, root)) || p.split('/').some((name, i) => {
    const lower = name.toLowerCase();
    return lower.startsWith('.env') || (protectedNames.includes(lower) && !(dependency && i === 0 && lower === 'node_modules')) || protectedSuffixes.some(s => lower.endsWith(s));
  });
}
function stable(a: BigIntStats, b: BigIntStats): boolean {
  return ['dev', 'ino', 'size', 'mtimeNs', 'ctimeNs', 'mode', 'nlink'].every(key => a[key as keyof BigIntStats] === b[key as keyof BigIntStats]);
}
/** Bounded additional reads only. No Git subprocess, ignore inference, content cache or FRESH claim. */
export async function observeInputs(workspace: string, configPath: string, policy: SnapshotPolicy, signal?: AbortSignal, approvedConfigDigest?: string, capturedFiles?: Map<string, Buffer>): Promise<InputObservation> {
  if (capturedFiles && policy.profile !== 'workspace-inputs-v2') throw new Rejected('DOCKER_REQUIRES_INPUTS_V2');
  const configRelative = path.relative(workspace, configPath);
  const result: InputObservation = { profile: policy.profile, domainDigest: observationDomain(policy, configRelative), capturedAt: new Date().toISOString(),
    completeness: 'partial', stability: 'unverified', entries: [], issues: [], bytesRead: 0 };
  const issues = new Set<string>(['DEPENDENCY_COVERAGE_UNKNOWN', 'GIT_INDEX_UNOBSERVED', 'STABILITY_UNVERIFIED']);
  const seen = new Set<string>(); let pathBytes = 0; const start = performance.now();
  const metadataDenied = policy.excludePaths.some(root => beneath('.git/index', root));
  const readIndex = () => metadataDenied ? Promise.resolve<IndexObservation>({ state: 'UNKNOWN', digest: null, entries: [], reason: 'GIT_METADATA_EXCLUDED' }) : observeIndex(workspace, signal);
  const index = policy.profile === 'workspace-inputs-v2' ? await readIndex() : null;
  const stopped = (): boolean => {
    if (signal?.aborted) { issues.add('OBSERVATION_CANCELLED'); return true; }
    if (performance.now() - start > OBSERVATION_LIMITS.elapsedMs) { issues.add('OBSERVATION_TIME_LIMIT'); return true; }
    return false;
  };
  const visit = async (p: string): Promise<void> => {
    if (seen.has(p) || stopped()) return;
    try { relative(p); if (p.length > 4096 || p.includes('\uFFFD')) throw Error(); } catch { issues.add('UNSUPPORTED_INPUT_PATH'); return; }
    if (result.entries.length >= OBSERVATION_LIMITS.entries || pathBytes + Buffer.byteLength(p) > OBSERVATION_LIMITS.pathBytes) { issues.add('OBSERVATION_ENTRY_LIMIT'); return; }
    seen.add(p); pathBytes += Buffer.byteLength(p);
    const entry: InputEntry = { path: p, kind: 'unknown', mode: null, size: null, contentDigest: null }; result.entries.push(entry);
    const problem = (code: string): void => { entry.contentDigest = null; entry.issue = code; issues.add(code); };
    if (excluded(p, policy, configRelative)) { entry.kind = 'excluded'; problem('INPUT_NOT_READ'); return; }
    const target = path.resolve(workspace, p);
    try {
      // Ancestors are checked before lstat/open; this is not openat-style hostile-rename containment.
      await exact(p === '.' ? workspace : path.dirname(target), 'directory');
      const st = await fs.lstat(target, { bigint: true }); entry.mode = Number(st.mode & 0o7777n);
      if (st.isSymbolicLink()) { entry.kind = 'symlink'; problem('INPUT_ALIAS'); return; }
      if (st.isDirectory()) {
        entry.kind = 'directory'; const names: string[] = []; let complete = true;
        const dir = await fs.opendir(target);
        for await (const child of dir) {
          if (stopped() || result.entries.length >= OBSERVATION_LIMITS.entries || pathBytes >= OBSERVATION_LIMITS.pathBytes) {
            complete = false; problem(signal?.aborted ? 'OBSERVATION_CANCELLED' : performance.now() - start > OBSERVATION_LIMITS.elapsedMs ? 'OBSERVATION_TIME_LIMIT' : 'OBSERVATION_ENTRY_LIMIT'); break;
          }
          const childPath = p === '.' ? child.name : `${p}/${child.name}`;
          if (excluded(childPath, policy, configRelative)) { issues.add('INPUT_NOT_READ'); continue; }
          names.push(child.name); await visit(childPath);
        }
        if (!stable(st, await fs.lstat(target, { bigint: true }))) { complete = false; problem('VOLATILE_INPUT'); }
        if (complete) entry.contentDigest = digest(names.sort());
      } else if (st.isFile()) {
        entry.kind = 'file'; entry.size = Number(st.size);
        if (st.nlink !== 1n) { problem('INPUT_ALIAS'); return; }
        const runtime = policy.profile === 'workspace-inputs-v2' ? policy.runtime : undefined;
        const fileLimit = inputFileLimit(p, runtime);
        if (st.size > BigInt(fileLimit) || st.size + BigInt(result.bytesRead) > BigInt(OBSERVATION_LIMITS.totalBytes)) { problem('OBSERVATION_BYTE_LIMIT'); return; }
        const file = await fs.open(target, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
        try {
          const initial = await file.stat({ bigint: true });
          if (!initial.isFile() || !stable(st, initial)) { problem('VOLATILE_INPUT'); return; }
          const hash = createHash('sha256'); const buffer = Buffer.alloc(65536); let length = 0;
          const chunks: Buffer[] = [];
          while (true) {
            if (stopped()) { problem(signal?.aborted ? 'OBSERVATION_CANCELLED' : 'OBSERVATION_TIME_LIMIT'); return; }
            const remaining = Math.min(fileLimit - length, OBSERVATION_LIMITS.totalBytes - result.bytesRead);
            // A bounded final read distinguishes exact-boundary EOF without exceeding byte budgets.
            if (!remaining) {
              if (length === Number(initial.size) && stable(initial, await file.stat({ bigint: true }))) break;
              problem('OBSERVATION_BYTE_LIMIT'); return;
            }
            const { bytesRead } = await file.read(buffer, 0, Math.min(buffer.length, remaining), null);
            if (!bytesRead) break;
            length += bytesRead; result.bytesRead += bytesRead; hash.update(buffer.subarray(0, bytesRead));
            if (capturedFiles) chunks.push(Buffer.from(buffer.subarray(0, bytesRead)));
          }
          if (length !== Number(initial.size) || !stable(initial, await file.stat({ bigint: true })) || !stable(initial, await fs.lstat(target, { bigint: true }))) { problem('VOLATILE_INPUT'); return; }
          entry.contentDigest = `sha256:${hash.digest('hex')}`;
          if (runtime && p === RUNTIME_BINARY && (length !== RUNTIME_BINARY_BYTES || entry.contentDigest !== RUNTIME_BINARY_DIGEST)) { problem('RUNTIME_INPUT_MISMATCH'); return; }
          if (capturedFiles) capturedFiles.set(p, Buffer.concat(chunks));
        } finally { await file.close(); }
      } else { entry.kind = 'special'; problem('UNSUPPORTED_INPUT_TYPE'); }
    } catch (error) {
      const code = (error as NodeJS.ErrnoException)?.code;
      if (code === 'ENOENT' || code === 'ENOTDIR' || (error instanceof Rejected && error.code === 'PATH_NOT_FOUND')) { entry.kind = 'missing'; entry.mode = null; entry.size = null; problem('MISSING_INPUT'); }
      else { problem(code === 'ELOOP' || (error instanceof Rejected && error.code === 'UNSUPPORTED_ALIAS') ? 'INPUT_ALIAS' : 'UNREADABLE_INPUT'); }
    }
  };
  if (process.platform !== 'linux') issues.add('UNSUPPORTED_OBSERVER_PLATFORM');
  else {
    // Prioritize declared files without expanding the approved read scope. Still observe the shared domain.
    for (const p of [...(policy.requiredFiles ?? [])].sort()) if (inReadScope(p, policy)) await visit(p);
    if (index?.state === 'OBSERVED') for (const e of index.entries) if (inReadScope(e.path, policy) && !excluded(e.path, policy, configRelative)) await visit(e.path);
    for (const p of [...policy.readPaths, ...(policy.profile === 'workspace-inputs-v2' ? policy.dependencyRoots : [])].sort()) await visit(p);
  }
  result.entries.sort((a, b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0);
  if (policy.profile === 'workspace-inputs-v2' && index) {
    const end = await readIndex();
    if (index.state === 'OBSERVED' && end.state === 'OBSERVED' && index.digest === end.digest) issues.delete('GIT_INDEX_UNOBSERVED');
    else if (index.digest && end.digest && index.digest !== end.digest) issues.add('GIT_INDEX_CHANGED');
    const tracked = new Set(index.entries.map(e => e.path));
    const trackedUnobserved = index.entries.filter(e => e.path !== configRelative && !result.entries.some(r => r.path === e.path &&
      (r.kind === 'missing' || (r.kind === 'file' && r.contentDigest && !r.issue)))).map(e => e.path);
    if (trackedUnobserved.length) issues.add('TRACKED_INPUT_UNOBSERVED');
    if (index.entries.some(e => policy.outputPaths.some(root => beneath(e.path, root)))) issues.add('OUTPUT_INPUT_CONFLICT');
    const dependencies = result.entries.filter(e => policy.dependencyRoots.some(root => beneath(e.path, root)));
    const dependencyOK = policy.dependencyRoots.every(root => dependencies.some(e => e.path === root && e.kind === 'directory' && e.contentDigest) &&
      dependencies.some(e => e.path === root + '/package.json' && e.kind === 'file' && e.contentDigest && !e.issue)) &&
      dependencies.every(e => ['file', 'directory'].includes(e.kind) && !!e.contentDigest && !e.issue);
    if (!dependencyOK) issues.add('DEPENDENCY_INPUT_UNOBSERVED');
    let environmentDigest: string | null = null; let planInputsUnobserved: string[] = [];
    try {
      if (!approvedConfigDigest || stopped()) throw Error();
      const plan = await loadPlan(workspace, configPath, approvedConfigDigest);
      if (digest(plan.config.snapshot) !== digest(policy)) throw Error();
      const commandInputs = [...Object.values(plan.bindings).flatMap(b => b.testFiles ?? []),
        ...Object.values(plan.config.gates).filter(g => g.executable === 'node' && g.claimKind === 'check').map(g => path.resolve(workspace, g.cwd, g.argv.at(-1)!))];
      planInputsUnobserved = [...new Set(commandInputs.map(p => path.relative(workspace, p)))].filter(p => !result.entries.some(e => e.path === p && e.kind === 'file' && e.contentDigest && !e.issue)).sort();
      if (planInputsUnobserved.length) issues.add('COMMAND_INPUT_UNOBSERVED');
      environmentDigest = digest(plan.config.execution.backend ? {
        profile: 'docker-declared-environment-v1', planDigest: plan.planDigest, backend: plan.config.execution.backend,
        node: process.version, hostKernel: os.release(), home: 'container-tmpfs', parentEnv: 'not-inherited',
        runtimeIdentity: 'verified-separately-at-dispatch',
      } : { profile: 'fixed-runner-plan-v1', planDigest: plan.planDigest, platform: process.platform, arch: process.arch,
        node: process.version, kernel: os.release(), home: 'new-temp-directory', parentEnv: 'not-inherited', pathSuffix: '/usr/bin:/bin' });
    } catch { issues.add('ENVIRONMENT_IDENTITY_UNKNOWN'); }
    issues.add('ENVIRONMENT_COVERAGE_UNKNOWN');
    result.domain = { index, environmentDigest, dependencyDigest: dependencyOK ? digest(dependencies.map(({ issue: _, ...entry }) => entry)) : null,
      trackedUnobserved, planInputsUnobserved, untrackedEntries: result.entries.filter(e => ['file', 'symlink', 'special'].includes(e.kind) && !tracked.has(e.path)).map(e => e.path),
      outputEntries: result.entries.filter(e => policy.outputPaths.some(root => beneath(e.path, root))).map(e => e.path) };
    stopped();
  }
  result.issues = [...issues].sort();
  return result;
}
export function compareInputs(before: InputObservation, after: InputObservation): { changed: string[]; matched: boolean } {
  if (before.domainDigest !== after.domainDigest) return { changed: ['<input-domain>'], matched: false };
  const right = new Map(after.entries.map(e => [e.path, e])); const changed: string[] = [];
  for (const a of before.entries) {
    const b = right.get(a.path);
    if (!b || ['unknown', 'excluded'].includes(a.kind) || ['unknown', 'excluded'].includes(b.kind)) continue;
    if (a.kind !== b.kind || (a.mode !== null && b.mode !== null && a.mode !== b.mode) ||
      (a.size !== null && b.size !== null && a.size !== b.size) || (a.contentDigest && b.contentDigest && a.contentDigest !== b.contentDigest)) changed.push(a.path);
  }
  if (before.domain || after.domain) {
    if (before.issues.includes('GIT_INDEX_CHANGED') || after.issues.includes('GIT_INDEX_CHANGED')) changed.push('<git-index>');
    const pairs = [[before.domain?.index.digest, after.domain?.index.digest, '<git-index>'],
      [before.domain?.environmentDigest, after.domain?.environmentDigest, '<runner-environment>'],
      [before.domain?.dependencyDigest, after.domain?.dependencyDigest, '<declared-dependencies>']];
    for (const [a, b, label] of pairs) if (a && b && a !== b) changed.push(label!);
  }
  const comparable = (o: InputObservation) => o.entries.some(e => e.kind === 'file' && e.contentDigest) &&
    o.issues.every(i => ['DEPENDENCY_COVERAGE_UNKNOWN', 'GIT_INDEX_UNOBSERVED', 'ENVIRONMENT_COVERAGE_UNKNOWN', 'STABILITY_UNVERIFIED', 'INPUT_NOT_READ'].includes(i)) &&
    (o.profile !== 'workspace-inputs-v2' || domainReady(o));
  const identity = (o: InputObservation) => o.entries.map(({ issue: _, ...entry }) => entry);
  return { changed, matched: comparable(before) && comparable(after) && digest(identity(before)) === digest(identity(after)) };
}
export function domainReady(observation: InputObservation): boolean {
  const d = observation.domain;
  return !!d && d.index.state === 'OBSERVED' && !!d.index.digest && d.index.reason === null && !!d.environmentDigest && !!d.dependencyDigest && !d.trackedUnobserved.length && !d.planInputsUnobserved.length &&
    observation.issues.every(i => ['DEPENDENCY_COVERAGE_UNKNOWN', 'ENVIRONMENT_COVERAGE_UNKNOWN', 'STABILITY_UNVERIFIED', 'INPUT_NOT_READ', 'MISSING_INPUT'].includes(i));
}
export async function observePlan(workspace: string, configPath: string, configDigest: string, planDigest: string): Promise<PlanObservation> {
  try {
    const plan = await loadPlan(workspace, configPath, configDigest);
    return { state: plan.planDigest === planDigest ? 'MATCH' : 'CHANGED', planDigest: plan.planDigest, reason: plan.planDigest === planDigest ? null : 'PLAN_CHANGED' };
  } catch (error) {
    const code = error instanceof Rejected ? error.code : 'PLAN_UNREADABLE';
    return { state: ['PLAN_DRIFT', 'PATH_NOT_FOUND', 'UNSUPPORTED_ALIAS', 'UNSUPPORTED_FILE_TYPE'].includes(code) ? 'CHANGED' : 'UNKNOWN', planDigest: null, reason: code };
  }
}
export function boundedChanges(paths: string[]): { changedPaths: string[]; changesTruncated: boolean } {
  const unique = [...new Set(paths)].sort(); const changedPaths: string[] = []; let bytes = 0;
  for (const p of unique) {
    if (changedPaths.length >= 32 || bytes + Buffer.byteLength(p) > 4096) break;
    changedPaths.push(p); bytes += Buffer.byteLength(p);
  }
  return { changedPaths, changesTruncated: changedPaths.length < unique.length };
}
export function freshness(record: ObservationRecord | null, current: InputObservation | null, currentPlan: PlanObservation | null, executed: boolean): FreshnessView {
  const result: FreshnessView = { freshness: 'UNKNOWN', reasons: [], changedPaths: [], changesTruncated: false, comparison: 'UNKNOWN',
    observationIssues: record ? { before: record.before.issues, after: record.after.issues, current: current?.issues ?? null } : null };
  if (!record) { result.reasons = ['NO_INPUT_OBSERVATION']; return result; }
  if (!executed) { result.reasons = ['NOT_EXECUTED']; return result; }
  const during = compareInputs(record.before, record.after);
  const now = current ? compareInputs(record.after, current) : { changed: [], matched: false };
  const baseline = current ? compareInputs(record.before, current) : { changed: [], matched: false };
  const paths = [...new Set([...during.changed, ...now.changed, ...baseline.changed])].sort();
  Object.assign(result, boundedChanges(paths));
  if (during.changed.length) result.reasons.push('INPUTS_CHANGED_DURING_WINDOW');
  if (now.changed.length || baseline.changed.length) result.reasons.push('OBSERVED_INPUTS_CHANGED');
  if (record.afterPlan.state === 'CHANGED' || currentPlan?.state === 'CHANGED') result.reasons.push('PLAN_CHANGED');
  if (result.reasons.length) { result.freshness = 'STALE'; result.comparison = 'CHANGED'; }
  else {
    result.comparison = during.matched && now.matched && currentPlan?.state === 'MATCH' && record.afterPlan.state === 'MATCH' ? 'MATCHED_OBSERVATIONS' : 'UNKNOWN';
    result.reasons.push('STABILITY_UNVERIFIED', 'DEPENDENCY_COVERAGE_UNKNOWN');
    if (record.before.profile === 'workspace-observation-v1' || [record.before, record.after, ...(current ? [current] : [])].some(o => o.issues.includes('GIT_INDEX_UNOBSERVED'))) result.reasons.push('GIT_INDEX_UNOBSERVED');
    if (record.before.profile === 'workspace-inputs-v2') result.reasons.push('ENVIRONMENT_COVERAGE_UNKNOWN');
    if (record.afterPlan.state === 'UNKNOWN' || currentPlan?.state === 'UNKNOWN') result.reasons.push('PLAN_IDENTITY_UNKNOWN');
  }
  if (!current) result.reasons.push('CURRENT_INPUTS_NOT_OBSERVED');
  return result;
}
