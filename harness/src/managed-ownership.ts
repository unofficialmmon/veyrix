import * as fs from 'node:fs/promises';
import { constants } from 'node:fs';
import type { BigIntStats } from 'node:fs';
import path from 'node:path';
import { homedir } from 'node:os';
import { byteDigest, canonical, relative, Rejected, exact } from './config.ts';
import type { SnapshotPolicy } from './config.ts';
import { excluded } from './observation.ts';
import { objectSchema, hashSchema } from './local-policy.ts';
export interface OwnershipGrant { profile: 'veyrix-receipt-v1' | 'veyrix2-project-state-v1' }
interface ReceiptBinding { profile: 'veyrix-receipt-v1'; lockDigest: string; receiptDigest: string; schema: 1 | 2; files: number; links: number }
interface ProjectStateBinding { profile: 'veyrix2-project-state-v1'; stateDigest: string; schema: 1; files: number; links: number }
export type OwnershipBinding = ReceiptBinding | ProjectStateBinding;
export const ownershipGrantSchema = objectSchema({ profile: { enum: ['veyrix-receipt-v1', 'veyrix2-project-state-v1'] } });
const counts = { files: { type: 'integer', minimum: 1, maximum: 4096 }, links: { type: 'integer', minimum: 0, maximum: 1024 } };
export const ownershipBindingSchema = { oneOf: [
  objectSchema({ profile: { const: 'veyrix-receipt-v1' }, lockDigest: hashSchema, receiptDigest: hashSchema, schema: { enum: [1, 2] }, ...counts }),
  objectSchema({ profile: { const: 'veyrix2-project-state-v1' }, stateDigest: hashSchema, schema: { const: 1 }, ...counts }),
] };
export const OWNERSHIP_LIMITS = { fileBytes: 2097152, files: 4096, links: 1024, pathBytes: 262144, depth: 32 } as const;
export const OWNERSHIP_READS = ['veyrix.lock.json', '.agents/veyrix/managed.json'] as const;
export const OWNERSHIP_PRESENCE = ['veyrix.yml', 'veyrix.yaml', '.agents/veyrix/write.lock'] as const;
const vid = /^[a-z0-9]+(?:-[a-z0-9]+)*(?![\s\S])/u, hash = /^[a-f0-9]{64}(?![\s\S])/u;
const roles = new Set(['fixer', 'designer', 'oracle', 'librarian']);
const hosts = new Set(['pi', 'opencode-omo', 'claude-code', 'zcode', 'antigravity']);
function fail(code = 'CODING_OWNERSHIP_INVALID'): never { throw new Rejected(code); }
const record = (v: unknown): v is Record<string, any> => !!v && typeof v === 'object' && !Array.isArray(v);
function keys(v: unknown, expected: string[]): asserts v is Record<string, any> {
  if (!record(v) || Object.keys(v).length !== expected.length || expected.some(k => !Object.hasOwn(v, k))) fail();
}
function ids(v: unknown): string[] {
  if (!Array.isArray(v) || v.length > 512 || v.some(n => typeof n !== 'string' || n.length > 128 || !vid.test(n)) || new Set(v).size !== v.length) fail();
  return v as string[];
}
function routes(v: unknown, selected: string[]): Record<string, string[]> {
  if (!record(v) || Object.keys(v).some(k => !roles.has(k))) fail();
  for (const values of Object.values(v)) if (ids(values).some(n => !selected.includes(n))) fail();
  return v as Record<string, string[]>;
}
/** JSON.parse validates grammar; this bounded lexical pass additionally rejects
 * duplicate decoded object keys (including escaped spellings). No JSONC/YAML. */
function strictJson(bytes: Buffer): unknown {
  let text: string; try { text = new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { return fail(); }
  let value: unknown; try { value = JSON.parse(text); } catch { return fail(); }
  const stack: ({ keys: Set<string>; expectingKey: boolean } | null)[] = [];
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"') {
      const start = i; for (i++; i < text.length && text[i] !== '"'; i++) if (text[i] === '\\') i++;
      const top = stack.at(-1);
      if (top?.expectingKey) { const key: string = JSON.parse(text.slice(start, i + 1)); if (top.keys.has(key)) fail(); top.keys.add(key); top.expectingKey = false; }
    } else if (c === '{') stack.push({ keys: new Set(), expectingKey: true });
    else if (c === '[') stack.push(null);
    else if (c === '}' || c === ']') stack.pop();
    else if (c === ',' && stack.at(-1)) stack.at(-1)!.expectingKey = true;
    if (stack.length > OWNERSHIP_LIMITS.depth) fail('CODING_OWNERSHIP_LIMIT');
  }
  return value;
}
const stable = (a: BigIntStats, b: BigIntStats) => ['dev', 'ino', 'mode', 'size', 'nlink', 'mtimeNs', 'ctimeNs'].every(k => a[k as keyof BigIntStats] === b[k as keyof BigIntStats]);
async function controlledFile(workspace: string, rel: string): Promise<{ bytes: Buffer; stat: BigIntStats; target: string }> {
  const target = path.join(workspace, rel); await exact(path.dirname(target), 'directory');
  const a = await fs.lstat(target, { bigint: true });
  if (!a.isFile() || a.isSymbolicLink() || a.nlink !== 1n || a.uid !== BigInt(process.getuid!())) fail('CODING_OWNERSHIP_UNOBSERVED');
  if (a.size > BigInt(OWNERSHIP_LIMITS.fileBytes)) fail('CODING_OWNERSHIP_LIMIT');
  const file = await fs.open(target, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    if (!stable(a, await file.stat({ bigint: true }))) fail('CODING_OWNERSHIP_CHANGED');
    const buffer = Buffer.alloc(Number(a.size) + 1); let length = 0;
    while (length < buffer.length) { const r = await file.read(buffer, length, buffer.length - length, length); if (!r.bytesRead) break; length += r.bytesRead; }
    if (length !== Number(a.size) || !stable(a, await file.stat({ bigint: true })) || !stable(a, await fs.lstat(target, { bigint: true }))) fail('CODING_OWNERSHIP_CHANGED');
    return { bytes: buffer.subarray(0, length), stat: a, target };
  } finally { await file.close(); }
}
async function unlocked(workspace: string): Promise<void> {
  const lock = path.join(workspace, '.agents/veyrix/write.lock');
  try { await fs.lstat(lock); } catch (e) { if ((e as NodeJS.ErrnoException).code === 'ENOENT') return; throw e; }
  fail('CODING_OWNERSHIP_BUSY'); // No owner/PID/age inference, acquisition or removal.
}
function repository(v: unknown): void {
  if (typeof v !== 'string' || !v || v.length > 8192 || /\s/u.test(v)) fail();
  if (/^git@[A-Za-z0-9.-]+:[A-Za-z0-9._/-]+$/u.test(v)) { if (v.split(':')[1].split('/').includes('..')) fail(); return; }
  let url: URL; try { url = new URL(v); } catch { return fail(); }
  if (url.password || url.search || url.hash || !['https:', 'ssh:', 'file:'].includes(url.protocol) ||
    (url.protocol === 'file:' ? !!url.hostname || !url.pathname.startsWith('/') : !url.hostname || url.pathname === '/' || !url.pathname) ||
    (url.protocol === 'https:' && url.username)) fail();
}
function validatePair(lockBytes: Buffer, receiptBytes: Buffer): ReceiptBinding {
  const lock = strictJson(lockBytes), receipt = strictJson(receiptBytes);
  if (!record(lock) || ![1, 2].includes(lock.schema)) fail('CODING_OWNERSHIP_UNSUPPORTED_SCHEMA');
  const shared = lock.schema === 2;
  keys(lock, ['schema', 'repository', 'commit', 'manifest', 'catalog_sha256', 'definitions', 'skills', 'routes', 'files', 'limitations', ...(shared ? ['links'] : [])]);
  keys(receipt, ['schema', 'lock_sha256', 'files', 'routes', ...(shared ? ['links'] : [])]);
  if (receipt.schema !== lock.schema || receipt.lock_sha256 !== byteDigest(lockBytes).slice(7)) fail();
  if (typeof lock.commit !== 'string' || !/^[a-f0-9]{40}(?![\s\S])/u.test(lock.commit) || !hash.test(lock.catalog_sha256) || !record(lock.limitations)) fail();
  repository(lock.repository);
  const spec = lock.manifest;
  if (!record(spec) || Object.keys(spec).some(k => !['schema', 'repository', 'profile', 'addons', 'accept_limitations', 'target', 'hosts'].includes(k)) || spec.schema !== 1 || spec.repository !== lock.repository || typeof spec.profile !== 'string' || !vid.test(spec.profile)) fail();
  const addons = ids(spec.addons), accepted = ids(spec.accept_limitations), names = ids(lock.skills);
  if (!names.length || accepted.some(n => !names.includes(n)) || Object.keys(lock.limitations).some(n => !names.includes(n))) fail();
  const target = spec.target ?? 'opencode-omo';
  if (!(shared ? target === 'skills-only' : ['pi', 'opencode-omo'].includes(target) && !Object.hasOwn(spec, 'hosts'))) fail();
  const selectedHosts: string[] = shared ? ids(spec.hosts ?? []) : [target];
  if (selectedHosts.some(h => !hosts.has(h))) fail();
  const definitions = [`profiles/${spec.profile}.json`, ...addons.map(n => `addons/${n}.json`)];
  keys(lock.definitions, definitions); if (Object.values(lock.definitions).some(v => typeof v !== 'string' || !hash.test(v))) fail();
  const grants = routes(lock.routes, names), ownedGrants = routes(receipt.routes, names);
  if (canonical([...new Set(Object.values(grants).flat())].sort()) !== canonical([...names].sort()) ||
    Object.entries(ownedGrants).some(([role, ns]) => ns.some(n => !(grants[role] ?? []).includes(n)))) fail();
  if (!record(lock.files) || !record(receipt.files)) fail();
  const files = Object.keys(lock.files); let pathBytes = 0;
  if (!files.length || files.length > OWNERSHIP_LIMITS.files) fail('CODING_OWNERSHIP_LIMIT');
  keys(receipt.files, files); if (files.some(p => receipt.files[p] !== lock.files[p])) fail();
  for (const p of files) {
    relative(p); if (p.endsWith('/') || p.split('/').some(s => !s || s === '.' || s === '.git') || /[\x7f]/u.test(p)) fail();
    pathBytes += Buffer.byteLength(p); if (pathBytes > OWNERSHIP_LIMITS.pathBytes) fail('CODING_OWNERSHIP_LIMIT');
    const parts = p.split('/');
    const skill = parts.length >= 4 && parts[0] === '.agents' && parts[1] === 'skills' && names.includes(parts[2]);
    const wrapper = ['pi', 'opencode-omo'].some(h => selectedHosts.includes(h) && ['setup', 'sync', 'audit'].some(cmd => p === `${h === 'pi' ? '.pi/prompts' : '.opencode/commands'}/veyrix-${cmd}.md`));
    if (!skill && !wrapper) fail('CODING_OWNERSHIP_UNSUPPORTED_PATH');
    if (typeof lock.files[p] !== 'string' || !hash.test(lock.files[p])) fail();
  }
  if (names.some(n => !Object.hasOwn(lock.files, `.agents/skills/${n}/SKILL.md`))) fail();
  for (const h of ['pi', 'opencode-omo']) if (selectedHosts.includes(h) && ['setup', 'sync', 'audit'].some(cmd => !Object.hasOwn(lock.files, `${h === 'pi' ? '.pi/prompts' : '.opencode/commands'}/veyrix-${cmd}.md`))) fail();
  let links = 0;
  if (shared) {
    const expected = Object.fromEntries(selectedHosts.filter(h => h === 'claude-code' || h === 'zcode').flatMap(h => names.map(n => [`${h === 'claude-code' ? '.claude' : '.zcode'}/skills/${n}`, `../../.agents/skills/${n}`])));
    keys(lock.links, Object.keys(expected)); keys(receipt.links, Object.keys(expected));
    if (Object.entries(expected).some(([p, dest]) => lock.links[p] !== dest || receipt.links[p] !== dest)) fail();
    links = Object.keys(expected).length; if (links > OWNERSHIP_LIMITS.links) fail('CODING_OWNERSHIP_LIMIT');
  }
  return { profile: 'veyrix-receipt-v1', lockDigest: byteDigest(lockBytes), receiptDigest: byteDigest(receiptBytes), schema: lock.schema, files: files.length, links };
}
const projectState = '.veyrix/state.json';
const legacyMarkers = ['veyrix.yaml', 'veyrix.yml', 'veyrix.lock.json', '.agents/veyrix'];
const v2Agents = new Set(['claude', 'codex', 'pi', 'opencode', 'zcode', 'antigravity']);

function validateProjectState(bytes: Buffer, shared: boolean): ProjectStateBinding {
  const state = strictJson(bytes);
  keys(state, ['tool', 'schema', 'mode', 'linkMode', 'agents', 'skills', 'exclude', 'files', 'links', ...(shared ? ['shared'] : [])]);
  if (state.tool !== 'veyrix2' || state.schema !== 1 || (shared && state.shared !== true) ||
      !['personal','work'].includes(state.mode) || !['symlink','copy'].includes(state.linkMode)) fail();
  const agents = ids(state.agents), names = state.skills;
  if (!Array.isArray(names) || names.length > 512 || names.some(n => typeof n !== 'string' || !/^[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?(?![\s\S])/u.test(n)) || new Set(names).size !== names.length) fail();
  if (agents.some(a => !v2Agents.has(a)) || !names.length || !record(state.files) || !record(state.links)) fail();
  const files = Object.keys(state.files);
  if (!files.length || files.length > OWNERSHIP_LIMITS.files) fail('CODING_OWNERSHIP_LIMIT');
  const claude = agents.includes('claude'), copy = claude && state.linkMode === 'copy';
  let pathBytes = 0;
  for (const p of files) {
    relative(p); const [root, folder, name, ...tail] = p.split('/');
    if (!(root === '.agents' || (copy && root === '.claude')) || folder !== 'skills' || !names.includes(name) ||
        !tail.length || tail.some(s => !s || s === '.' || s.toLowerCase() === '.git') || /[\x7f]/u.test(p)) fail('CODING_OWNERSHIP_UNSUPPORTED_PATH');
    if (typeof state.files[p] !== 'string' || !hash.test(state.files[p])) fail();
    if (copy && state.files[(root === '.agents' ? '.claude' : '.agents') + p.slice(root.length)] !== state.files[p]) fail();
    pathBytes += Buffer.byteLength(p);
  }
  if (pathBytes > OWNERSHIP_LIMITS.pathBytes) fail('CODING_OWNERSHIP_LIMIT');
  if (names.some(n => !Object.hasOwn(state.files, `.agents/skills/${n}/SKILL.md`))) fail();
  const roots = claude ? names.map(n => `.claude/skills/${n}`) : [];
  const linkNames = copy ? [] : roots;
  keys(state.links, linkNames);
  if (linkNames.some((p,i) => state.links[p] !== `../../.agents/skills/${names[i]}`)) fail();
  const exclude = ['/.veyrix/', ...roots.map(p => '/' + p), ...(shared ? [] : names.map(n => `/.agents/skills/${n}/`))].sort();
  if (canonical(state.exclude) !== canonical(exclude)) fail();
  return { profile:'veyrix2-project-state-v1', schema:1, stateDigest:byteDigest(bytes), files:files.length, links:linkNames.length };
}

/** Only the state file may be opened. The team manifest and legacy markers are presence checks. */
export async function observeProjectState(workspace: string, policy: SnapshotPolicy, configRelative: string): Promise<ProjectStateBinding> {
  if (process.platform !== 'linux' || [homedir(), process.env.VEYRIX_USER_HOME].some(h => h && path.resolve(h) === workspace)) fail('CODING_OWNERSHIP_UNSUPPORTED');
  if ([projectState, 'veyrix.json', ...legacyMarkers].some(p => excluded(p, policy, configRelative))) fail('CODING_OWNERSHIP_READ_DENIED');
  try {
    await exact(workspace, 'directory'); await exact(path.join(workspace, '.agents'), 'directory');
    async function presence() {
      for (const p of legacyMarkers) {
        try { await fs.lstat(path.join(workspace,p)); } catch (e) { if ((e as NodeJS.ErrnoException).code === 'ENOENT') continue; throw e; }
        fail('CODING_OWNERSHIP_AMBIGUOUS');
      }
      try { await exact(path.join(workspace, 'veyrix.json'), 'file'); return true; }
      catch (e) { if (e instanceof Rejected && e.code === 'PATH_NOT_FOUND') return false; throw e; }
    }
    const shared = await presence(), file = await controlledFile(workspace, projectState);
    const binding = validateProjectState(file.bytes, shared);
    if (await presence() !== shared || !stable(file.stat, await fs.lstat(file.target, {bigint:true}))) fail('CODING_OWNERSHIP_CHANGED');
    return binding;
  } catch (e) { if (e instanceof Rejected && e.code.startsWith('CODING_OWNERSHIP_')) throw e; return fail('CODING_OWNERSHIP_UNOBSERVED'); }
}

/** Explicit fixed control-metadata grant only. Never read Skill bodies, follow
 * owned aliases, execute Veyrix/Git, parse YAML, adopt files or change receipts. */
export async function observeOwnership(workspace: string, policy: SnapshotPolicy, configRelative: string): Promise<ReceiptBinding> {
  if ([...OWNERSHIP_READS, ...OWNERSHIP_PRESENCE].some(p => excluded(p, policy, configRelative))) fail('CODING_OWNERSHIP_READ_DENIED');
  try {
    await exact(workspace, 'directory');
    // Presence/type only: the YAML manifest remains opaque and is never parsed/read.
    await exact(path.join(workspace, 'veyrix.yml'), 'file');
    try { await fs.lstat(path.join(workspace, 'veyrix.yaml')); fail('CODING_OWNERSHIP_AMBIGUOUS'); } catch (e) { if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e; }
    await exact(path.join(workspace, '.agents/veyrix'), 'directory'); await unlocked(workspace);
    const lock = await controlledFile(workspace, OWNERSHIP_READS[0]), receipt = await controlledFile(workspace, OWNERSHIP_READS[1]);
    const binding = validatePair(lock.bytes, receipt.bytes);
    for (const captured of [lock, receipt]) if (!stable(captured.stat, await fs.lstat(captured.target, { bigint: true }))) fail('CODING_OWNERSHIP_CHANGED');
    await unlocked(workspace); return binding;
  } catch (e) { if (e instanceof Rejected && e.code.startsWith('CODING_OWNERSHIP_')) throw e; return fail('CODING_OWNERSHIP_UNOBSERVED'); }
}
