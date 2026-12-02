import * as fs from 'node:fs/promises';
import { constants } from 'node:fs';
import type { BigIntStats } from 'node:fs';
import path from 'node:path';
import { byteDigest, digest, exact, Rejected, relative, TSX_VERSION } from './config.ts';
import { ESBUILD_VERSION, inputFileLimit, RUNTIME_BINARY, RUNTIME_BINARY_BYTES, RUNTIME_BINARY_DIGEST, RUNTIME_ROOTS, runtimeMember, TSX_RUNTIME_PROFILE } from './runtime-policy.ts';
import type { RuntimeBinding } from './runtime-policy.ts';

export interface RuntimeEntry { path: string; kind: 'file' | 'directory'; mode: number; size: number; digest: string | null }
const fail = (): never => { throw new Rejected('UNSUPPORTED_DOCKER_TSX_RUNTIME'); };
const stable = (a: BigIntStats, b: BigIntStats) => ['dev', 'ino', 'size', 'mode', 'mtimeNs', 'ctimeNs', 'nlink'].every(k => a[k as keyof BigIntStats] === b[k as keyof BigIntStats]);
// Must also respect observer protection before reading a package tree. Never
// follow a nested package, credential, link, or downloaded-binary fallback.
function supported(p: string): boolean {
  const parts = p.split('/');
  return !parts.some((name, i) => (i > 0 && name.toLowerCase() === 'node_modules') ||
    ['.git', '.ssh', '.aws', '.gnupg', '.direnv', '.npmrc', '.pypirc', 'auth.json', 'credentials', 'id_rsa', 'id_ed25519'].includes(name.toLowerCase()) ||
    name.toLowerCase().startsWith('.env') || /\.(pem|key|p12|pfx)$/iu.test(name));
}
export function runtimeIdentity(entries: RuntimeEntry[]): RuntimeBinding {
  return { profile: TSX_RUNTIME_PROFILE, packageDigest: digest(entries.filter(e => runtimeMember(e.path)).sort((a,b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0)) };
}
export function validateRuntimeBuffers(entries: RuntimeEntry[], files: Map<string, Buffer>, expected?: RuntimeBinding): RuntimeBinding {
  const read = (p: string) => {
    const e = entries.find(e => e.path === p); const b = files.get(p);
    if (!e || e.kind !== 'file' || !b || b.length !== e.size || byteDigest(b) !== e.digest) return fail();
    return b;
  };
  const json = (root: string): any => {
    const b = read(root + '/package.json'); if (b.length > 131072) return fail();
    try { const v = JSON.parse(b.toString('utf8')); if (!v || typeof v !== 'object' || Array.isArray(v)) return fail(); return v; } catch { return fail(); }
  };
  const tsx = json(RUNTIME_ROOTS[0]), esbuild = json(RUNTIME_ROOTS[1]), binary = json(RUNTIME_ROOTS[2]);
  if (tsx.name !== 'tsx' || tsx.version !== TSX_VERSION || tsx.exports?.['.'] !== './dist/loader.mjs' || tsx.type !== 'module' ||
    JSON.stringify(tsx.dependencies) !== JSON.stringify({ esbuild: '~0.28.0' }) ||
    esbuild.name !== 'esbuild' || esbuild.version !== ESBUILD_VERSION || esbuild.main !== 'lib/main.js' || esbuild.type || esbuild.exports || esbuild.imports ||
    Object.keys(esbuild.dependencies ?? {}).length || esbuild.optionalDependencies?.['@esbuild/linux-x64'] !== ESBUILD_VERSION ||
    binary.name !== '@esbuild/linux-x64' || binary.version !== ESBUILD_VERSION || binary.os?.join() !== 'linux' || binary.cpu?.join() !== 'x64') return fail();
  read('node_modules/tsx/dist/loader.mjs'); read('node_modules/esbuild/lib/main.js');
  const executable = read(RUNTIME_BINARY), entry = entries.find(e => e.path === RUNTIME_BINARY)!;
  if (executable.length !== RUNTIME_BINARY_BYTES || byteDigest(executable) !== RUNTIME_BINARY_DIGEST || entry.mode !== 0o755) return fail();
  if (entries.filter(e => runtimeMember(e.path)).some(e => !supported(e.path))) return fail();
  const identity = runtimeIdentity(entries);
  if (expected && digest(identity) !== digest(expected)) throw new Rejected('DOCKER_TSX_RUNTIME_CHANGED');
  return identity;
}
// Inspection hashes bounded local files; it never imports/executes a loader,
// binary, package postinstall, package manager, or a global/parent dependency.
export async function bindRuntime(workspace: string): Promise<RuntimeBinding> {
  const entries: RuntimeEntry[] = [], files = new Map<string, Buffer>(); let bytes = 0;
  const visit = async (p: string): Promise<void> => {
    relative(p); if (!supported(p) || ++count > 512 || Buffer.byteLength('vh-workspace/' + p) > 100) return fail();
    const target = path.join(workspace, p); await exact(path.dirname(target), 'directory');
    const st = await fs.lstat(target, { bigint: true });
    if (st.isDirectory()) {
      entries.push({ path:p, kind:'directory', mode:0o755, size:0, digest:null });
      const dir = await fs.opendir(target);
      for await (const child of dir) await visit(p + '/' + child.name);
      if (!stable(st, await fs.lstat(target, { bigint:true }))) throw new Rejected('DOCKER_TSX_RUNTIME_CHANGED');
      return;
    }
    if (!st.isFile() || st.nlink !== 1n || (st.mode & 0o6000n) || st.size > BigInt(inputFileLimit(p, {profile:TSX_RUNTIME_PROFILE})) || bytes + Number(st.size) > 33554432) return fail();
    const f = await fs.open(target, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    try {
      if (!stable(st, await f.stat({bigint:true}))) throw new Rejected('DOCKER_TSX_RUNTIME_CHANGED');
      const b = Buffer.alloc(Number(st.size)); let offset = 0;
      while (offset < b.length) { const r = await f.read(b,offset,Math.min(65536,b.length-offset),null); if (!r.bytesRead) return fail(); offset += r.bytesRead; }
      if ((await f.read(Buffer.alloc(1),0,1,null)).bytesRead || !stable(st,await f.stat({bigint:true})) || !stable(st,await fs.lstat(target,{bigint:true}))) throw new Rejected('DOCKER_TSX_RUNTIME_CHANGED');
      bytes += b.length; files.set(p,b);
      entries.push({path:p,kind:'file',mode:(st.mode & 0o111n)?0o755:0o644,size:b.length,digest:byteDigest(b)});
    } finally { await f.close(); }
  };
  let count = 0;
  try { for (const root of RUNTIME_ROOTS) await visit(root); }
  catch (e) { if (e instanceof Rejected) throw e; return fail(); }
  return validateRuntimeBuffers(entries,files);
}
