import * as fs from 'node:fs/promises';
import { constants } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { byteDigest, exact, relative, Rejected } from './config.ts';

export const INDEX_LIMITS = { bytes: 2097152, entries: 2048, pathBytes: 131072 } as const;
export interface IndexEntry { path: string; mode: number; assumeValid: boolean; skipWorktree: boolean; intentToAdd: boolean }
export interface IndexObservation { state: 'OBSERVED' | 'UNKNOWN'; digest: string | null; entries: IndexEntry[]; reason: string | null }
const unsupported = (): never => { throw new Rejected('UNSUPPORTED_GIT_INDEX'); };
/** SHA-1 index v2/v3 only. Never consult stat cache/object bytes as worktree content. No Git executable/config/hooks. */
export function parseIndex(bytes: Buffer): IndexEntry[] {
  if (bytes.length < 32 || bytes.length > INDEX_LIMITS.bytes || bytes.toString('ascii', 0, 4) !== 'DIRC') return unsupported();
  const version = bytes.readUInt32BE(4), count = bytes.readUInt32BE(8), end = bytes.length - 20;
  if (![2, 3].includes(version) || count > INDEX_LIMITS.entries || !createHash('sha1').update(bytes.subarray(0, end)).digest().equals(bytes.subarray(end))) return unsupported();
  const entries: IndexEntry[] = []; let offset = 12, pathBytes = 0; let previous = Buffer.alloc(0);
  for (let i = 0; i < count; i++) {
    const start = offset;
    if (offset + 62 > end) return unsupported();
    const mode = bytes.readUInt32BE(offset + 24), flags = bytes.readUInt16BE(offset + 60);
    if ((flags & 0x3000) || ![0o100644, 0o100755, 0o120000].includes(mode)) return unsupported(); // no conflicts/gitlinks/sparse directories
    offset += 62; let extended = 0;
    if (flags & 0x4000) {
      if (version !== 3 || offset + 2 > end) return unsupported();
      extended = bytes.readUInt16BE(offset); offset += 2;
      if (extended & ~0x6000) return unsupported();
    }
    const nul = bytes.indexOf(0, offset);
    if (nul < offset || nul >= end) return unsupported();
    const name = bytes.subarray(offset, nul); pathBytes += name.length;
    if (!name.length || name.length > 4096 || pathBytes > INDEX_LIMITS.pathBytes || Math.min(name.length, 0xfff) !== (flags & 0xfff) || (i > 0 && Buffer.compare(previous, name) >= 0)) return unsupported();
    let p: string;
    try { p = new TextDecoder('utf-8', { fatal: true }).decode(name); relative(p); } catch { return unsupported(); }
    if (p === '.' || p.split('/').some(s => s.toLowerCase() === '.git') || p.includes('\uFFFD')) return unsupported();
    const next = start + Math.ceil((nul + 1 - start) / 8) * 8;
    if (next > end || bytes.subarray(nul, next).some(b => b !== 0)) return unsupported();
    entries.push({ path: p, mode, assumeValid: !!(flags & 0x8000), skipWorktree: !!(extended & 0x4000), intentToAdd: !!(extended & 0x2000) });
    previous = Buffer.from(name); offset = next;
  }
  while (offset < end) {
    if (offset + 8 > end || bytes[offset] < 65 || bytes[offset] > 90) return unsupported(); // mandatory extensions (link/sdir) refused
    const size = bytes.readUInt32BE(offset + 4); offset += 8;
    if (offset + size > end) return unsupported();
    offset += size;
  }
  return entries;
}
/** Explicit v2-profile metadata grant covers only root .git/index, not HEAD/config/includes/object DB or linked worktrees. */
export async function observeIndex(workspace: string, signal?: AbortSignal): Promise<IndexObservation> {
  try {
    if (process.platform !== 'linux') throw new Rejected('UNSUPPORTED_OBSERVER_PLATFORM');
    if (signal?.aborted) throw new Rejected('OBSERVATION_CANCELLED');
    await exact(path.join(workspace, '.git'), 'directory');
    const target = path.join(workspace, '.git/index'); await exact(target, 'file');
    const st = await fs.lstat(target, { bigint: true });
    if (st.size > BigInt(INDEX_LIMITS.bytes)) throw new Rejected('GIT_INDEX_LIMIT');
    const same = (s: typeof st) => ['dev', 'ino', 'size', 'mode', 'nlink', 'mtimeNs', 'ctimeNs'].every(k => s[k as keyof typeof st] === st[k as keyof typeof st]);
    const h = await fs.open(target, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    try {
      if (!same(await h.stat({ bigint: true }))) throw new Rejected('VOLATILE_GIT_INDEX');
      const buffer = Buffer.alloc(Number(st.size) + 1); let n = 0;
      while (n < buffer.length) {
        if (signal?.aborted) throw new Rejected('OBSERVATION_CANCELLED');
        const { bytesRead } = await h.read(buffer, n, Math.min(65536, buffer.length - n), null);
        if (!bytesRead) break;
        n += bytesRead;
      }
      if (n !== Number(st.size) || !same(await h.stat({ bigint: true })) || !same(await fs.lstat(target, { bigint: true }))) throw new Rejected('VOLATILE_GIT_INDEX');
      const bytes = buffer.subarray(0, n);
      return { state: 'OBSERVED', digest: byteDigest(bytes), entries: parseIndex(bytes), reason: null };
    } finally { await h.close(); }
  } catch (e) { return { state: 'UNKNOWN', digest: null, entries: [], reason: e instanceof Rejected ? e.code : 'GIT_INDEX_UNREADABLE' }; }
}
