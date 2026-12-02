import path from 'node:path';
import { byteDigest, canonical, digest, relative, Rejected } from './config.ts';
import type { Plan } from './config.ts';
import { observeInputs, domainReady } from './observation.ts';
import type { InputObservation } from './observation.ts';
import { requiredFilesView } from './input-check.ts';
import { inputFileLimit, RUNTIME_BINARY, RUNTIME_BINARY_BYTES, RUNTIME_BINARY_DIGEST, RUNTIME_ROOTS, TSX_RUNTIME_PROFILE } from './runtime-policy.ts';
import type { RuntimeBinding } from './runtime-policy.ts';
import { runtimeIdentity, validateRuntimeBuffers } from './tsx-runtime.ts';
import { testInputMismatch } from './test-inputs.ts';

export const IMAGE_WORKSPACE = '/vh-workspace';
export interface MaterializedEntry { path: string; kind: 'file' | 'directory'; mode: number; size: number; digest: string | null }
export interface Materialization {
  manifest: { schemaVersion: 1; recordType: 'verifier-input-materialization'; profile: 'docker-input-image-v1'; planDigest: string; domainDigest: string; observationDigest: string; entries: MaterializedEntry[]; runtime?: RuntimeBinding };
  manifestDigest: string; archiveDigest: string; archive: Buffer;
}
export function validateManifest(value: unknown): asserts value is Materialization['manifest'] {
  const m = value as Materialization['manifest']; const h = /^sha256:[a-f0-9]{64}$/u;
  const keys = (v: object, expected: string[]) => Object.keys(v).sort().join() === expected.sort().join();
  if (!m || typeof m !== 'object' || !keys(m, ['schemaVersion', 'recordType', 'profile', 'planDigest', 'domainDigest', 'observationDigest', 'entries', ...(Object.hasOwn(m,'runtime') ? ['runtime'] : [])]) ||
    m.schemaVersion !== 1 || m.recordType !== 'verifier-input-materialization' || m.profile !== 'docker-input-image-v1' ||
    ![m.planDigest, m.domainDigest, m.observationDigest].every(v => typeof v === 'string' && h.test(v)) ||
    !Array.isArray(m.entries) || !m.entries.length || m.entries.length > 4096) throw new Rejected('CORRUPT_MATERIALIZATION');
  if (Object.hasOwn(m,'runtime') && (!m.runtime || !keys(m.runtime,['profile','packageDigest']) || m.runtime.profile !== TSX_RUNTIME_PROFILE || typeof m.runtime.packageDigest !== 'string' || !h.test(m.runtime.packageDigest))) throw new Rejected('CORRUPT_MATERIALIZATION');
  const paths = new Set<string>(); let bytes = 0;
  for (const e of m.entries) {
    if (!e || typeof e !== 'object' || !keys(e, ['path', 'kind', 'mode', 'size', 'digest']) || typeof e.path !== 'string' || paths.has(e.path) ||
      !Number.isInteger(e.size) || e.size < 0 || e.size > inputFileLimit(e.path, m.runtime) || ![0o644, 0o755].includes(e.mode) ||
      Buffer.byteLength(`vh-workspace/${e.path}`) > 100 || e.path.includes('\uFFFD') ||
      (e.kind === 'file' ? typeof e.digest !== 'string' || !h.test(e.digest) : e.kind !== 'directory' || e.digest !== null || e.size !== 0 || e.mode !== 0o755)) throw new Rejected('CORRUPT_MATERIALIZATION');
    try { relative(e.path); } catch { throw new Rejected('CORRUPT_MATERIALIZATION'); }
    paths.add(e.path); bytes += e.size;
  }
  if (bytes > 33554432 || !m.entries.some(e => e.path === '.' && e.kind === 'directory')) throw new Rejected('CORRUPT_MATERIALIZATION');
  const directories = new Set(m.entries.filter(e => e.kind === 'directory').map(e => e.path));
  if (m.entries.some(e => e.path !== '.' && !directories.has(path.posix.dirname(e.path)))) throw new Rejected('CORRUPT_MATERIALIZATION');
  if (m.runtime) {
    const binary = m.entries.find(e => e.path === RUNTIME_BINARY);
    if (RUNTIME_ROOTS.some(root => !directories.has(root) || !m.entries.some(e => e.path === root + '/package.json' && e.kind === 'file')) ||
      !binary || binary.mode !== 0o755 || binary.size !== RUNTIME_BINARY_BYTES || binary.digest !== RUNTIME_BINARY_DIGEST ||
      digest(runtimeIdentity(m.entries)) !== digest(m.runtime)) throw new Rejected('CORRUPT_MATERIALIZATION');
  }
}
// Only our generated ordinary-file/directory headers. No incoming archive extraction,
// links, PAX names, arbitrary metadata, shell, or host path passed to Docker cp.
export function inputArchive(entries: MaterializedEntry[], files: Map<string, Buffer>, manifest?: Materialization['manifest']): Buffer {
  const chunks: Buffer[] = [];
  const control = manifest ? Buffer.from(canonical(manifest)) : undefined;
  const records = [...entries.map(e => ({ ...e, archivePath: e.path === '.' ? 'vh-workspace' : `vh-workspace/${e.path}`, content: files.get(e.path) })),
    ...(control ? [
      { path: '.', archivePath: 'vh-control', kind: 'directory' as const, mode: 0o555, size: 0, digest: null, content: undefined },
      { path: 'manifest.json', archivePath: 'vh-control/manifest.json', kind: 'file' as const, mode: 0o444, size: control.length, digest: byteDigest(control), content: control },
    ] : [])];
  for (const entry of records) {
    relative(entry.path);
    const name = entry.archivePath;
    if (Buffer.byteLength(name) > 100 || name.includes('\uFFFD')) throw new Rejected('MATERIALIZATION_PATH_UNSUPPORTED');
    const body = entry.kind === 'file' ? entry.content : Buffer.alloc(0);
    if (!body || body.length !== entry.size || (entry.kind === 'file' && byteDigest(body) !== entry.digest)) throw new Rejected('MATERIALIZATION_MISMATCH');
    const h = Buffer.alloc(512);
    const octal = (value: number, at: number, length: number) => h.write(value.toString(8).padStart(length - 1, '0') + '\0', at, length, 'ascii');
    h.write(name, 0, 100, 'utf8'); octal(entry.mode, 100, 8); octal(0, 108, 8); octal(0, 116, 8);
    octal(body.length, 124, 12); octal(0, 136, 12); h.fill(32, 148, 156);
    h.write(entry.kind === 'directory' ? '5' : '0', 156); h.write('ustar\0', 257); h.write('00', 263);
    const sum = h.reduce((a, b) => a + b, 0); h.write(sum.toString(8).padStart(6, '0') + '\0 ', 148, 8, 'ascii');
    chunks.push(h, body, Buffer.alloc((512 - body.length % 512) % 512));
  }
  chunks.push(Buffer.alloc(1024));
  return Buffer.concat(chunks);
}
export function materializedEntries(observation: InputObservation): MaterializedEntry[] {
  const records = new Map<string,MaterializedEntry>();
  const directory = (p:string):void => {
    if(!records.has(p))records.set(p,{path:p,kind:'directory',mode:0o755,size:0,digest:null});
    if(p!=='.')directory(path.posix.dirname(p));
  };
  directory('.');
  for(const entry of observation.entries){
    if(entry.kind==='directory'&&!entry.issue&&entry.contentDigest)directory(entry.path);
    if(entry.kind!=='file'||entry.issue||!entry.contentDigest)continue;
    if(entry.size===null||entry.mode===null)throw new Rejected('MATERIALIZATION_MISMATCH');
    directory(path.posix.dirname(entry.path));
    records.set(entry.path,{path:entry.path,kind:'file',mode:(entry.mode&0o111)?0o755:0o644,size:entry.size,digest:entry.contentDigest});
  }
  if(records.size>4096)throw new Rejected('MATERIALIZATION_ENTRY_LIMIT');
  return [...records.values()].sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0);
}
export function materializedIdentity(m:Pick<Materialization['manifest'],'planDigest'|'domainDigest'|'observationDigest'|'entries'|'runtime'>):string {
  return digest({planDigest:m.planDigest,domainDigest:m.domainDigest,observationDigest:m.observationDigest,entries:m.entries,runtime:m.runtime??null});
}
export async function materialize(plan: Plan, signal?: AbortSignal): Promise<Materialization> {
  const policy = plan.config.snapshot;
  if (!plan.config.execution.backend || policy?.profile !== 'workspace-inputs-v2') throw new Rejected('DOCKER_REQUIRES_INPUTS_V2');
  const runtimes = Object.values(plan.bindings).flatMap(b => b.tsx?.runtime ? [b.tsx.runtime] : []);
  const runtime = policy.runtime ? runtimes[0] : undefined;
  if (policy.runtime && (!runtime || runtimes.some(r => digest(r) !== digest(runtime)))) throw new Rejected('DOCKER_TSX_RUNTIME_CHANGED');
  const files = new Map<string, Buffer>();
  const observation = await observeInputs(plan.workspace, plan.configPath, policy, signal, plan.configDigest, files);
  if (signal?.aborted) throw new Rejected('CANCELLED_BEFORE_DISPATCH');
  const required = requiredFilesView(policy, observation, path.relative(plan.workspace, plan.configPath));
  if (!['OBSERVED', 'NOT_CONFIGURED'].includes(required.state)) throw new Rejected('REQUIRED_INPUTS_UNOBSERVED');
  if (!domainReady(observation)) throw new Rejected('INPUT_DOMAIN_UNOBSERVED');
  const mismatch = testInputMismatch(Object.values(plan.config.gates).flatMap(g => g.testInputs ? [g.testInputs] : []), files);
  if (mismatch) throw new Rejected(mismatch);
  const entries = materializedEntries(observation);
  for(const entry of entries)if(entry.kind==='file'){
    const content=files.get(entry.path);
    if(!content||content.length!==entry.size||byteDigest(content)!==entry.digest)throw new Rejected('MATERIALIZATION_MISMATCH');
  }
  for (const gate of Object.values(plan.config.gates)) if (!entries.some(e=>e.path===gate.cwd&&e.kind==='directory')) throw new Rejected('MATERIALIZATION_CWD_MISSING');
  if (runtime) validateRuntimeBuffers(entries, files, runtime);
  const { capturedAt: _, ...identity } = observation;
  const manifest: Materialization['manifest'] = { schemaVersion: 1, recordType: 'verifier-input-materialization', profile: 'docker-input-image-v1', planDigest: plan.planDigest,
    domainDigest: observation.domainDigest, observationDigest: digest(identity), entries, ...(runtime ? {runtime} : {}) };
  if (entries.some(e => Buffer.byteLength(`vh-workspace/${e.path}`) > 100 || e.path.includes('\uFFFD'))) throw new Rejected('MATERIALIZATION_PATH_UNSUPPORTED');
  validateManifest(manifest);
  const archive = inputArchive(entries, files, manifest);
  if (archive.length > 40 * 1024 * 1024) throw new Rejected('MATERIALIZATION_BYTE_LIMIT');
  return { manifest, manifestDigest: digest(manifest), archiveDigest: byteDigest(archive), archive };
}
