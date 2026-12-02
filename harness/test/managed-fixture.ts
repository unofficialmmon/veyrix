import * as fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { dockerFixture } from './docker-fixture.ts';
import { byteDigest, digest } from '../src/config.ts';
import { createTask, approveTask } from '../src/tasks.ts';
import { localProfileDigest } from '../src/local-profile.ts';
import { openLocalSession } from '../src/local-session.ts';
import type { HostBinding } from '../src/local-policy.ts';
import { runCodingFile } from '../src/coding.ts';
import type { FileOperations, NativeResult } from '../pi/native-tools.ts';
import type { FileRequest, FileKind } from '../src/coding.ts';
import { TaskStore } from '../src/task-store.ts';
export const ownership = { profile: 'veyrix-receipt-v1' as const };
export async function managedTree(f: { put(p: string, s: string): Promise<unknown>; workspace: string }, schema: 1 | 2 = 2, target = schema === 1 ? 'pi' : 'skills-only') {
  const names = ['demo'], selected = target === 'skills-only' ? ['pi', 'claude-code', 'zcode', 'antigravity', 'opencode-omo'] : [target];
  const manifest = { schema: 1, repository: 'https://example.invalid/fixture.git', profile: 'fixture', addons: [], accept_limitations: [], target,
    ...(schema === 2 ? { hosts: selected } : {}) };
  const files: Record<string, string> = { '.agents/skills/demo/SKILL.md': '# Synthetic fixture\nDo not execute.\n' };
  for (const h of ['pi', 'opencode-omo']) if (selected.includes(h)) for (const c of ['setup', 'sync', 'audit']) files[`${h === 'pi' ? '.pi/prompts' : '.opencode/commands'}/veyrix-${c}.md`] = 'synthetic managed prompt\n';
  const links = Object.fromEntries(selected.filter(h => h === 'claude-code' || h === 'zcode').map(h => [`${h === 'claude-code' ? '.claude' : '.zcode'}/skills/demo`, '../../.agents/skills/demo']));
  const lock = { schema, repository: manifest.repository, commit: 'a'.repeat(40), manifest, catalog_sha256: 'b'.repeat(64), definitions: { 'profiles/fixture.json': 'c'.repeat(64) },
    skills: names, routes: { fixer: names }, files: Object.fromEntries(Object.entries(files).map(([p, s]) => [p, byteDigest(Buffer.from(s)).slice(7)])), limitations: {}, ...(schema === 2 ? { links } : {}) };
  const encode = (v: unknown) => JSON.stringify(v, null, 2) + '\n';
  const receipt = { schema, lock_sha256: byteDigest(Buffer.from(encode(lock))).slice(7), files: lock.files, routes: selected.includes('opencode-omo') ? lock.routes : {}, ...(schema === 2 ? { links } : {}) };
  await f.put('veyrix.yml', encode(manifest)); await f.put('veyrix.lock.json', encode(lock)); await f.put('.agents/veyrix/managed.json', encode(receipt));
  for (const [p, s] of Object.entries(files)) await f.put(p, s);
  const omo = selected.includes('opencode-omo') ? '{"agents":{"fixer":{"skills_add":["demo"],"model":"user-owned-value"}}}\n' : undefined;
  if (omo) await f.put('.opencode/oh-my-opencode-slim.jsonc', omo);
  for (const [p, dest] of Object.entries(links)) { const location = path.join(f.workspace, p); await fs.mkdir(path.dirname(location), { recursive: true }); await fs.symlink(dest, location); }
  return { lock, receipt, encode, files, links, omo };
}
export async function managedFixture(schema: 1 | 2 = 2, target?: string) {
  const f = await codingFixture(ownership);
  return { ...f, ...await managedTree(f, schema, target) };
}
export async function codingFixture(grant: {profile:'veyrix-receipt-v1'|'veyrix2-project-state-v1'}) {
  const f = await dockerFixture(); await f.put('src/value.mjs', 'export const value = 1;\n');
  f.config.snapshot = { profile: 'workspace-inputs-v2', readPaths: ['src', 'test'], excludePaths: [], dependencyRoots: [], outputPaths: [] }; await f.save();
  const context = { workspace: f.workspace, stateRoot: f.state, configPath: f.configPath };
  const input = { id: 'managed', title: 'managed source', goal: 'source only; no managed artifact changes', declaredModifyPaths: ['src'], gateIds: ['unit'], maxAttempts: 5,
    localPolicy: { profile: 'local-operator-v1' as const, maxVerificationMs: 30000, attemptWindowMs: 10000 },
    codingPolicy: { profile: 'pi-coding-v1' as const, writePaths: ['src'], maxMutations: 5, ownership: grant } };
  const create = (id = 'managed') => createTask(context, { ...input, id });
  const approve = (c: Awaited<ReturnType<typeof create>>) => approveTask(context, c.id, c.integrityDigest, undefined, { channel: 'operator-cli', processNonce: randomUUID() });
  const open = async (c: Awaited<ReturnType<typeof create>>) => {
    const host: HostBinding = { host: 'pi-cli', frontend: 'rpc', version: '1.4.0', sessionId: randomUUID(), processId: process.pid, processNonce: randomUUID(),
      profileDigest: await localProfileDigest('pi-cli'), coding: { profile: 'pi-coding-v1', nativeDigest: digest('trusted-unit-invoker') } };
    const handle = await openLocalSession(context, c.id, c.integrityDigest, host);
    return { host, handle, call: (kind: FileKind, params: unknown, invoke = write) => runCodingFile({ ...context, taskId: c.id, contractDigest: c.integrityDigest, host, handle }, kind, params, undefined, invoke) };
  };
  const store = new TaskStore(f.state, f.workspace);
  const archive = async (name: string) => { if (process.env.VH_LOCAL_ARTIFACTS) { const dir = path.join(process.env.VH_LOCAL_ARTIFACTS, 'managed-' + name); await fs.mkdir(path.dirname(dir), { recursive: true }); await fs.cp(f.root, dir, { recursive: true }); } await f.clean(); };
  return { ...f, context, input, create, approve, open, store, archive };
}
export async function write(p: FileRequest, ops: FileOperations): Promise<NativeResult> { await ops.mkdir(path.dirname(p.path)); await ops.writeFile(p.path, p.content!); return { content: [{ type: 'text', text: 'trusted unit simulation' }] }; }
