import * as fs from 'node:fs/promises';
import path from 'node:path';
import { digest, exact, Rejected } from './config.ts';
import { validSessionLease, verifySealed } from './local-policy.ts';
import type { SessionEvidence, SessionHandle, SessionLease } from './local-policy.ts';
async function sync(dir: string): Promise<void> { const f = await fs.open(dir, 'r'); try { await f.sync(); } finally { await f.close(); } }
async function privatePath(p: string, kind: 'file' | 'directory'): Promise<void> {
  await exact(p, kind); const s = await fs.stat(p);
  if (s.uid !== process.getuid!() || s.mode & 0o077) throw new Rejected('INSECURE_SESSION_LEASE');
}
async function exists(p: string): Promise<boolean> {
  try { await fs.lstat(p); return true; } catch (e) { if ((e as NodeJS.ErrnoException).code === 'ENOENT') return false; throw e; }
}
/** Cooperative ownership in one workspace/state-root only. No PID-based takeover,
 * TTL expiry, host mutation permission, or same-UID adversary protection. */
export class SessionLeases {
  readonly root: string;
  constructor(root: string) { this.root = path.resolve(root); }
  location(workspaceId: string): string {
    if (!/^sha256:[a-f0-9]{64}$/u.test(workspaceId)) throw new Rejected('INVALID_WORKSPACE_ID');
    return path.join(this.root, 'sessions', workspaceId.slice(7) + '.lock');
  }
  async read(workspaceId: string): Promise<SessionLease | null> {
    const dir = this.location(workspaceId); await privatePath(this.root, 'directory');
    const parent = path.dirname(dir); if (!await exists(parent)) return null; await privatePath(parent, 'directory');
    if (!await exists(dir)) return null; await privatePath(dir, 'directory'); const file = path.join(dir, 'owner.json'); await privatePath(file, 'file');
    if ((await fs.stat(file)).size > 16384) throw new Rejected('CORRUPT_SESSION_LEASE');
    const bytes = await fs.readFile(file); if (bytes.length > 16384) throw new Rejected('CORRUPT_SESSION_LEASE');
    let value: unknown; try { value = JSON.parse(bytes.toString('utf8')); } catch { throw new Rejected('CORRUPT_SESSION_LEASE'); }
    if (!validSessionLease(value) || value.workspaceId !== workspaceId) throw new Rejected('CORRUPT_SESSION_LEASE');
    return verifySealed(value);
  }
  async create(body: Omit<SessionLease, 'integrityDigest'>): Promise<void> {
    const record = { ...body, integrityDigest: digest(body) };
    if (!validSessionLease(record)) throw new Rejected('CORRUPT_SESSION_LEASE');
    await privatePath(this.root, 'directory'); const dir = this.location(record.workspaceId), parent = path.dirname(dir);
    await fs.mkdir(parent, { mode: 0o700 }).catch(e => { if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e; }); await privatePath(parent, 'directory');
    try { await fs.mkdir(dir, { mode: 0o700 }); } catch (e) { if ((e as NodeJS.ErrnoException).code === 'EEXIST') throw new Rejected('TASK_SESSION_OWNED'); throw e; }
    const f = await fs.open(path.join(dir, 'owner.json'), 'wx', 0o600);
    try { await f.writeFile(JSON.stringify(record) + '\n'); await f.sync(); } finally { await f.close(); }
    await sync(dir); await sync(parent); await sync(this.root);
  }
  async access(workspaceId: string, handle?: SessionHandle): Promise<SessionEvidence | null> {
    const lease = await this.read(workspaceId);
    if (!lease) { if (handle) throw new Rejected('LOCAL_SESSION_CHANGED'); return null; }
    if (!handle) throw new Rejected('TASK_SESSION_OWNED');
    if (lease.admissionId !== handle.admissionId || lease.epoch !== handle.epoch || lease.ownerNonce !== handle.ownerNonce || lease.hostBindingDigest !== handle.hostBindingDigest) throw new Rejected('LOCAL_SESSION_CHANGED');
    return { admissionId: lease.admissionId, epoch: lease.epoch, approvalId: lease.approvalId, contractDigest: lease.contractDigest, hostBindingDigest: lease.hostBindingDigest };
  }
  async remove(workspaceId: string, handle: SessionHandle): Promise<void> {
    await this.access(workspaceId, handle); const dir = this.location(workspaceId);
    await fs.unlink(path.join(dir, 'owner.json')); await fs.rmdir(dir); await sync(path.dirname(dir));
  }
}
