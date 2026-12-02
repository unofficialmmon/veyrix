import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { syncBuiltinESMExports } from 'node:module';
import type { TestContext } from 'node:test';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { byteDigest } from '../src/config.ts';
import { observeOwnership, OWNERSHIP_LIMITS } from '../src/managed-ownership.ts';
import { checkCodingWorkspace, protectedCodingPath } from '../src/coding-policy.ts';
import { managedFixture } from './managed-fixture.ts';
import { dockerFixture } from './docker-fixture.ts';
import { createTask, approveTask, taskStatus, listTasks, stopTask, runTask } from '../src/tasks.ts';
import { closeLocalSession } from '../src/local-session.ts';
import { randomUUID } from 'node:crypto';
import { TaskStore } from '../src/task-store.ts';
const exec = promisify(execFile);
function spyOpen(t: TestContext, fn: (...args: Parameters<typeof fs.open>) => ReturnType<typeof fs.open>): void {
  t.mock.method(fs, 'open', fn); syncBuiltinESMExports();
  t.after(() => { t.mock.restoreAll(); syncBuiltinESMExports(); });
}
const metadata = (f: Awaited<ReturnType<typeof managedFixture>>) => observeOwnership(f.workspace, f.config.snapshot!, '.veyrix-harness/config.json');
async function update(f: Awaited<ReturnType<typeof managedFixture>>) {
  f.receipt.lock_sha256 = byteDigest(Buffer.from(f.encode(f.lock))).slice(7); f.receipt.files = f.lock.files;
  await f.put('veyrix.lock.json', f.encode(f.lock)); await f.put('.agents/veyrix/managed.json', f.encode(f.receipt));
}

test('ownership grant accepts supported schema1 Pi/OMO and schema2 metadata pairs without following owned aliases', async t => {
  for (const [schema, target] of [[1, 'pi'], [1, 'opencode-omo'], [2, 'skills-only']] as const) await t.test(target, async () => {
    const f = await managedFixture(schema, target); try {
      const binding = await metadata(f); assert.equal(binding.schema, schema); assert.equal(binding.files, Object.keys(f.files).length); assert.equal(binding.links, schema === 2 ? 2 : 0);
      assert.equal(binding.lockDigest, byteDigest(Buffer.from(f.encode(f.lock))));
      await assert.rejects(checkCodingWorkspace(f.workspace), /CODING_MANAGED_OWNERSHIP_UNSUPPORTED/);
    } finally { await f.archive('schemas-' + target); }
  });
});
test('explicit grant binds a new contract; source-only write preserves managed file bytes and links', async () => {
  const f = await managedFixture(); try {
    const c = await f.create(); assert.ok(c.codingOwnership); assert.deepEqual(c.snapshotPolicy!.readPaths, ['src', 'test']); await f.approve(c); const session = await f.open(c);
    await session.call('write', { path: 'src/value.mjs', content: 'export const value = 2;\n' });
    for (const [p, text] of Object.entries(f.files)) assert.equal(await fs.readFile(path.join(f.workspace, p), 'utf8'), text);
    for (const [p, dest] of Object.entries(f.links)) assert.equal(await fs.readlink(path.join(f.workspace, p)), dest);
    assert.equal(await fs.readFile(path.join(f.workspace, 'veyrix.lock.json'), 'utf8'), f.encode(f.lock));
    assert.equal(await fs.readFile(path.join(f.workspace, '.agents/veyrix/managed.json'), 'utf8'), f.encode(f.receipt));
    assert.equal(await fs.readFile(path.join(f.workspace, '.opencode/oh-my-opencode-slim.jsonc'), 'utf8'), f.omo);
    const state = await taskStatus(f.context, c.id); assert.equal(state.coding!.ownership!.observation, 'MATCHED_METADATA'); assert.equal(state.coding!.mutationsUsed, 1);
    await closeLocalSession(f.context, c.id, session.handle);
  } finally { await f.archive('source'); }
});
test('ownership opt-in does not grant native reads/writes of metadata, canonical Skills, host links or OMO files', async () => {
  const f = await managedFixture(); try {
    const c = await f.create(); await f.approve(c); const s = await f.open(c);
    for (const p of ['veyrix.yml', 'veyrix.lock.json', '.agents/veyrix/managed.json', '.agents/skills/demo/SKILL.md', '.pi/prompts/veyrix-sync.md', '.opencode/commands/veyrix-sync.md', '.opencode/oh-my-opencode-slim.jsonc', '.claude/skills/demo/SKILL.md', '.zcode/skills/demo/SKILL.md', '.agent/skills/demo/SKILL.md']) {
      await assert.rejects(s.call('read', { path: p }), /CODING_PATH_DENIED/); await assert.rejects(s.call('write', { path: p, content: 'BAD' }), /CODING_PATH_DENIED/);
    }
    assert.equal((await f.store.read(c.id)).state.coding!.operations.length, 0);
  } finally { await f.archive('protected'); }
});
test('metadata corruption/unknown schemas/unsupported app ownership/retargeted links fail closed', async t => {
  for (const variant of ['checksum', 'schema', 'extra', 'application', 'links', 'routes', 'definitions', 'duplicate']) await t.test(variant, async () => {
    const f = await managedFixture(); try {
      if (variant === 'checksum') f.receipt.lock_sha256 = '0'.repeat(64);
      if (variant === 'schema') (f.lock as any).schema = 3;
      if (variant === 'extra') (f.receipt as any).futurePermission = true;
      if (variant === 'application') { f.lock.files['src/value.mjs'] = 'a'.repeat(64); }
      if (variant === 'links') (f.lock as any).links['.zcode/skills/demo'] = '/outside';
      if (variant === 'routes') (f.receipt as any).routes = { unknown: ['demo'] };
      if (variant === 'definitions') (f.lock as any).definitions['profiles/fixture.json'] = 'not-a-hash';
      if (variant === 'duplicate') await f.put('.agents/veyrix/managed.json', f.encode(f.receipt).replace('"schema": 2', '"schema": 2, "sch\\u0065ma": 2'));
      else { await update(f); if (variant === 'checksum') { f.receipt.lock_sha256 = '0'.repeat(64); await f.put('.agents/veyrix/managed.json', f.encode(f.receipt)); } }
      await assert.rejects(metadata(f)); await assert.rejects(f.create());
    } finally { await f.archive('invalid-' + variant); }
  });
});
test('custom exclusions deny control reads before opening either file', async t => {
  const f = await managedFixture(); try {
    f.config.snapshot!.excludePaths = ['.agents']; await f.save();
    const original = fs.open; let count = 0;
    spyOpen(t, async (...args) => { if (String(args[0]).endsWith('veyrix.lock.json') || String(args[0]).endsWith('managed.json')) count++; return original(...args); });
    await assert.rejects(metadata(f), /CODING_OWNERSHIP_READ_DENIED/); assert.equal(count, 0); await assert.rejects(f.create(), /CODING_OWNERSHIP_READ_DENIED/);
  } finally { await f.archive('exclude'); }
});
test('alias metadata/ancestor and hardlinked receipts never become a control read grant', async t => {
  for (const kind of ['leaf', 'parent', 'hardlink']) await t.test(kind, async () => {
    const f = await managedFixture(); try {
      const receipt = path.join(f.workspace, '.agents/veyrix/managed.json');
      if (kind === 'hardlink') await fs.link(receipt, path.join(f.root, 'alias-receipt'));
      else if (kind === 'leaf') { await fs.rename(receipt, path.join(f.root, 'receipt')); await fs.symlink(path.join(f.root, 'receipt'), receipt); }
      else { await fs.rename(path.join(f.workspace, '.agents/veyrix'), path.join(f.root, 'metadata')); await fs.symlink(path.join(f.root, 'metadata'), path.join(f.workspace, '.agents/veyrix')); }
      await assert.rejects(metadata(f), /CODING_OWNERSHIP_UNOBSERVED/);
    } finally { await f.archive('alias-' + kind); }
  });
});
test('oversized, excessive-depth and missing metadata are blocked rather than treated as unowned', async t => {
  for (const kind of ['size', 'depth', 'missing']) await t.test(kind, async () => {
    const f = await managedFixture(); try {
      const p = '.agents/veyrix/managed.json';
      if (kind === 'size') await f.put(p, ' '.repeat(OWNERSHIP_LIMITS.fileBytes + 1));
      if (kind === 'depth') await f.put(p, '['.repeat(40) + '0' + ']'.repeat(40));
      if (kind === 'missing') await fs.unlink(path.join(f.workspace, p));
      await assert.rejects(metadata(f));
    } finally { await f.archive('limit-' + kind); }
  });
});
test('Veyrix write.lock blocks without owner-age/PID inference or lock deletion', async () => {
  const f = await managedFixture(); try {
    await fs.mkdir(path.join(f.workspace, '.agents/veyrix/write.lock')); await assert.rejects(metadata(f), /CODING_OWNERSHIP_BUSY/);
    assert.ok((await fs.stat(path.join(f.workspace, '.agents/veyrix/write.lock'))).isDirectory());
  } finally { await f.archive('busy'); }
});
test('binding drift between creation/approval blocks without approval or baseline replacement', async () => {
  const f = await managedFixture(); try {
    const c = await f.create(); await f.put('.agents/veyrix/managed.json', f.encode(f.receipt) + '\n'); await assert.rejects(f.approve(c), /CODING_OWNERSHIP_CHANGED/);
    const state = (await f.store.read(c.id)).state; assert.equal(state.approval, null); assert.equal(state.local!.epoch, 0);
  } finally { await f.archive('approval-drift'); }
});
test('binding drift blocks new writes and Gate reservation; status reports CHANGED without changing immutable history', async () => {
  const f = await managedFixture(); try {
    const c = await f.create(); await f.approve(c); const s = await f.open(c); await f.put('.agents/veyrix/managed.json', f.encode(f.receipt) + '\n');
    await assert.rejects(s.call('write', { path: 'src/value.mjs', content: 'BAD' }), /CODING_OWNERSHIP_CHANGED/);
    await assert.rejects(runTask(f.context, c.id, 'unit', undefined, c.integrityDigest, s.handle), /CODING_OWNERSHIP_CHANGED/);
    const state = await taskStatus(f.context, c.id); assert.equal(state.coding!.ownership!.observation, 'CHANGED'); assert.equal(state.attemptsUsed, 0); assert.equal(state.coding!.mutationsUsed, 0);
    assert.equal(await fs.readFile(path.join(f.workspace, 'src/value.mjs'), 'utf8'), 'export const value = 1;\n');
  } finally { await f.archive('drift'); }
});
test('metadata change inside native invocation is rechecked before writing; known non-effect can settle', async () => {
  const f = await managedFixture(); try {
    const c = await f.create(); await f.approve(c); const s = await f.open(c);
    const result = await s.call('write', { path: 'src/value.mjs', content: 'BAD' }, async (p, ops) => {
      await f.put('.agents/veyrix/managed.json', f.encode(f.receipt) + '\n'); await ops.writeFile(p.path, p.content!); return { content: [{ type: 'text', text: 'not reached' }] };
    });
    assert.equal(result.isError, true); const state = (await f.store.read(c.id)).state;
    assert.equal(state.coding!.active, null); assert.equal(state.coding!.operations.length, 1); assert.equal((await f.store.fileOperation(c, state.coding!.operations[0].id)).outcome, 'not-written');
    assert.equal(await fs.readFile(path.join(f.workspace, 'src/value.mjs'), 'utf8'), 'export const value = 1;\n');
  } finally { await f.archive('before-effect'); }
});
test('unsupported mandatory controls still block approval before dispatch with the ownership opt-in', async () => {
  const f = await managedFixture(); try {
    f.config.execution.requiredControls = ['external-isolation']; await f.save(); const c = await f.create();
    await assert.rejects(f.approve(c), /REQUIRED_CONTROLS_UNSUPPORTED/);
    const state = (await f.store.read(c.id)).state; assert.equal(state.approval, null); assert.equal(state.attempts.length, 0); assert.equal(state.coding!.operations.length, 0);
  } finally { await f.archive('controls'); }
});
test('ownership change after a known write retains orphan effect record and source barrier', async () => {
  const f = await managedFixture(); try {
    const c = await f.create(); await f.approve(c); const s = await f.open(c);
    await assert.rejects(s.call('write', { path: 'src/value.mjs', content: 'WRITTEN' }, async (p, ops) => {
      await ops.mkdir(path.dirname(p.path)); await ops.writeFile(p.path, p.content!); await f.put('.agents/veyrix/managed.json', f.encode(f.receipt) + '\n'); return { content: [{ type: 'text', text: 'known write' }] };
    }), /TASK_NEEDS_RECONCILIATION/);
    const state = (await f.store.read(c.id)).state; assert.ok(state.coding!.active); assert.equal(state.coding!.operations.length, 0);
    assert.equal((await f.store.fileOperation(c, state.coding!.active!.id)).outcome, 'written'); await assert.rejects(closeLocalSession(f.context, c.id, s.handle));
  } finally { await f.archive('after-effect'); }
});
test('DRAFT/list/stop do not scan metadata; old binding remains immutable and no raw control bodies enter task contract', async t => {
  const f = await managedFixture(); try {
    const c = await f.create(); const original = fs.open; let reads = 0;
    spyOpen(t, async (...args) => { if (String(args[0]).endsWith('managed.json') || String(args[0]).endsWith('veyrix.lock.json')) reads++; return original(...args); });
    assert.equal((await taskStatus(f.context, c.id)).coding!.ownership!.observation, 'NOT_OBSERVED'); await listTasks(f.context); await stopTask(f.context, c.id); assert.equal(reads, 0);
    assert.equal(Object.hasOwn(c, 'manifest'), false); assert.equal((await f.store.read(c.id)).contract.integrityDigest, c.integrityDigest);
  } finally { await f.archive('no-scan'); }
});
test('named control reader does not read YAML or Skill bodies and is not a Veyrix integrity audit', async t => {
  const f = await managedFixture(); try {
    await f.put('veyrix.yml', 'OPAQUE-YAML-NOT-PARSED'); await f.put('.agents/skills/demo/SKILL.md', 'EXTERNALLY MODIFIED SYNTHETIC BODY');
    const original = fs.open; const opened: string[] = [];
    spyOpen(t, async (...args) => { opened.push(String(args[0])); return original(...args); });
    assert.ok(await metadata(f)); assert.ok(opened.every(p => p.endsWith('veyrix.lock.json') || p.endsWith('managed.json')));
  } finally { await f.archive('metadata-only'); }
});
test('model/caller cannot inject a computed ownership binding or expand read/write tool inputs', async () => {
  const f = await managedFixture(); try {
    await assert.rejects(createTask(f.context, { ...f.input, codingOwnership: await metadata(f) }), /INVALID_TASK_INPUT/);
    const c = await f.create(); await f.approve(c); const s = await f.open(c);
    await assert.rejects(s.call('write', { path: 'src/value.mjs', content: 'BAD', ownership: { profile: 'none' } }), /INVALID_FILE_REQUEST/);
  } finally { await f.archive('injection'); }
});
test('compiled CLI requires an explicit ownership flag and does not retrofit legacy coding tasks', async () => {
  const f = await managedFixture(); try {
    const cli = fileURLToPath(new URL('../dist/src/cli.js', import.meta.url));
    const args = [cli, 'task', 'create', '--workspace', f.workspace, '--state-dir', f.state, '--id', 'from-cli', '--goal', 'source only', '--trust-profile', 'local-operator-v1', '--coding-scope', 'src', '--json'];
    await assert.rejects(exec(process.execPath, args));
    const created = await exec(process.execPath, [...args, '--coding-ownership', 'veyrix-receipt-v1']); const s = JSON.parse(created.stdout); assert.equal(s.phase, 'DRAFT'); assert.equal(s.coding.ownership.binding.profile, 'veyrix-receipt-v1');
    await assert.rejects(exec(process.execPath, [...args, '--coding-ownership', 'anything']));
  } finally { await f.archive('cli'); }
});
test('v2 markers block coding without inspecting state or accepting a v1 grant', async t => {
  for (const marker of ['.veyrix', 'veyrix.json']) await t.test(marker, async () => {
    const f = await dockerFixture();
    try {
      const p = path.join(f.workspace, marker);
      if (marker === '.veyrix') await fs.mkdir(p); else await fs.writeFile(p, 'not parsed');
      await assert.rejects(checkCodingWorkspace(f.workspace), /CODING_MANAGED_OWNERSHIP_UNSUPPORTED/);
      for (const mutation of [true, false])
        assert.ok(protectedCodingPath(marker === '.veyrix' ? '.veyrix/state.json' : marker, mutation));
    } finally { await f.clean(); }
  });
  const f = await managedFixture();
  try {
    await f.put('.veyrix/state.json', '{}');
    await assert.rejects(f.create(), /CODING_MANAGED_OWNERSHIP_UNSUPPORTED/);
  } finally { await f.clean(); }
});

test('captured v1 producer metadata remains readable without an installed Python CLI', async t => {
  for (const target of ['pi', 'opencode-omo', 'skills-only']) await t.test(target, async () => {
    const f = await dockerFixture(); try {
      const captured = new URL('./fixtures/veyrix-v1/' + target + '/', import.meta.url);
      await fs.cp(captured, f.workspace, { recursive: true });
      const observe = () => observeOwnership(f.workspace, f.config.snapshot!, '.veyrix-harness/config.json');
      const b = await observe(); assert.equal(b.schema, target === 'skills-only' ? 2 : 1);
      await fs.appendFile(path.join(f.workspace, 'veyrix.lock.json'), '\n');
      await assert.rejects(observe(), /CODING_OWNERSHIP_INVALID/);
    } finally { await f.clean(); }
  });
});
