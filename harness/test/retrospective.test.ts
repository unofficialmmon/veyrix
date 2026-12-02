import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { fixture } from './helpers.ts';
import { createTask, approveTask, runTask } from '../src/tasks.ts';
import { TaskStore } from '../src/task-store.ts';
import { Store } from '../src/store.ts';
import { digest } from '../src/config.ts';

const input = { id: 'review', title: 'review', goal: 'state invariants', declaredModifyPaths: [], gateIds: ['unit'], maxAttempts: 5 };
async function using(name: string, fn: (f: Awaited<ReturnType<typeof fixture>>) => Promise<void>) {
  const f = await fixture(); try { await f.save(); await fn(f); } finally {
    if (process.env.VH_LOCAL_ARTIFACTS) { const p = path.join(process.env.VH_LOCAL_ARTIFACTS, 'review-' + name); await fs.mkdir(path.dirname(p), { recursive: true }); await fs.cp(f.root, p, { recursive: true }); }
    await f.clean();
  }
}
const ctx = (f: Awaited<ReturnType<typeof fixture>>) => ({ workspace: f.workspace, stateRoot: f.state, configPath: f.configPath });

test('review: state writer rejects replacing an active reservation with an unrelated completed attempt', () => using('active-substitution', async f => {
  const c = await createTask(ctx(f), input); await approveTask(ctx(f), c.id, c.integrityDigest); await runTask(ctx(f), c.id);
  const store = new TaskStore(f.state, f.workspace); let { state } = await store.read(c.id);
  await store.writeState(c.id, { ...state, revision: state.revision + 1, active: { id: randomUUID(), gateId: 'unit', reservedAt: new Date().toISOString() } }, state.revision);
  state = (await store.read(c.id)).state; const before = await fs.readFile(path.join(store.location(c.id), 'state.json'));
  // Reuses a valid result but attempts to erase a different unresolved intent.
  await assert.rejects(store.writeState(c.id, { ...state, revision: state.revision + 1, active: null,
    attempts: [...state.attempts, { ...state.attempts[0], id: randomUUID() }] }, state.revision));
  assert.deepEqual(await fs.readFile(path.join(store.location(c.id), 'state.json')), before);
}));

test('review: immutable approval cannot be rewritten while reserving a Gate', () => using('approval-rewrite', async f => {
  const c = await createTask(ctx(f), input); await approveTask(ctx(f), c.id, c.integrityDigest);
  const store = new TaskStore(f.state, f.workspace), { state } = await store.read(c.id);
  const before = await fs.readFile(path.join(store.location(c.id), 'state.json'));
  await assert.rejects(store.writeState(c.id, { ...state, revision: state.revision + 1,
    approval: { ...state.approval!, confirmedAt: '2000-01-01T00:00:00.000Z' }, active: { id: randomUUID(), gateId: 'unit', reservedAt: new Date().toISOString() } }, state.revision));
  assert.deepEqual(await fs.readFile(path.join(store.location(c.id), 'state.json')), before);
}));

test('review: state publication rejects unrelated edits, unreserved append and unapproved dispatch before bytes change', () => using('single-event', async f => {
  const c = await createTask(ctx(f), input), store = new TaskStore(f.state, f.workspace);
  const draft = (await store.read(c.id)).state;
  await assert.rejects(store.writeState(c.id, { ...draft, revision: 1, active: { id: randomUUID(), gateId: 'unit', reservedAt: new Date().toISOString() } }, 0));
  await approveTask(ctx(f), c.id, c.integrityDigest); const { state } = await store.read(c.id);
  const before = await fs.readFile(path.join(store.location(c.id), 'state.json'));
  for (const patch of [{ taskId: 'other' }, { contractDigest: digest('other') }, { approval: null },
    { attempts: [{ id: randomUUID(), gateId: 'unit', evidenceId: randomUUID() }] },
    { active: { id: randomUUID(), gateId: 'other', reservedAt: new Date().toISOString() } }]) {
    await assert.rejects(store.writeState(c.id, { ...state, revision: state.revision + 1, ...patch }, state.revision));
    assert.deepEqual(await fs.readFile(path.join(store.location(c.id), 'state.json')), before);
  }
}));

test('review: report rejects publicly readable evidence without changing its permissions', () => using('private-evidence', async f => {
  const r = await (await f.prepare()).verify({ gateId: 'unit' });
  const file = path.join(f.state, 'runs', r.evidenceId!, 'evidence.json'); await fs.chmod(file, 0o644);
  await assert.rejects(new Store(f.state).read(r.evidenceId!)); assert.equal((await fs.stat(file)).mode & 0o777, 0o644);
}));

test('review: rechecksummed PASS cannot discard its Gate/claim identity or carry a failure reason', () => using('evidence-meaning', async f => {
  const r = await (await f.prepare()).verify({ gateId: 'unit' }), file = path.join(f.state, 'runs', r.evidenceId!, 'evidence.json');
  const { integrityDigest: _, ...original } = JSON.parse(await fs.readFile(file, 'utf8'));
  for (const patch of [{ gateId: null, gateSpecDigest: null, claimKind: null }, { reasonCodes: ['TEST_FAILURE'] }, { execution: { ...original.execution, signal: 'SIGTERM' } }]) {
    const body = { ...original, ...patch }; await fs.writeFile(file, JSON.stringify({ ...body, integrityDigest: digest(body) }));
    await assert.rejects(new Store(f.state).read(r.evidenceId!));
  }
}));
