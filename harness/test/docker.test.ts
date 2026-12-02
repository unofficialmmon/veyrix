import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';
import path from 'node:path';
import { dockerFixture, dockerSettings } from './docker-fixture.ts';
import { byteDigest, digest, loadPlan, requestGate, validateConfig } from '../src/config.ts';
import { materialize, inputArchive, validateManifest } from '../src/materialize.ts';
import { DockerClient, validateDaemon, validateImage } from '../src/docker-backend.ts';
import { formatPlan } from '../src/terminal.ts';
const fails = (code: string) => (e: unknown) => (e as { code: string }).code === code;

test('Docker is explicit opt-in; strict policy rejects incomplete pins, remote endpoints, arbitrary controls and unsupported gates', async () => {
  const f = await dockerFixture(); try {
    validateConfig(f.config);
    for (const change of [
      (c: any) => delete c.snapshot,
      (c: any) => c.execution.backend.socket = 'tcp://localhost:2375',
      (c: any) => c.execution.backend.image = 'node:latest',
      (c: any) => c.execution.backend.mounts = ['/home'],
      (c: any) => c.gates.unit.env.EXTRA = 'value',
      (c: any) => c.gates.unit.argv.unshift('--import', 'tsx'),
      (c: any) => c.execution.backend.platform = 'linux/arm64',
    ]) { const c = structuredClone(f.config); change(c); assert.throws(() => validateConfig(c)); }
    for (const extra of ['backend', 'image', 'socket', 'snapshot', 'requiredControls']) assert.throws(() => requestGate({ gateId: 'unit', [extra]: {} }), fails('INVALID_REQUEST'));
  } finally { await f.clean(); }
});

test('backend client bytes and operator declaration are part of plan identity; inspect does not contact daemon', async t => {
  const f = await dockerFixture(); let calls = 0; t.mock.method(DockerClient.prototype, 'call', () => { calls++; throw Error('must not contact'); });
  try {
    const a = await loadPlan(f.workspace, f.configPath); assert.ok(a.backendIdentity);
    f.config.execution.backend!.daemonId = 'other'; await f.save(); const b = await loadPlan(f.workspace, f.configPath);
    assert.notEqual(a.planDigest, b.planDigest); assert.equal(calls, 0);
  } finally { await f.clean(); }
});

test('trust, requiredControls and gate-only validation block before Docker contact or materialization', async t => {
  const f = await dockerFixture(); let calls = 0; t.mock.method(DockerClient.prototype, 'call', () => { calls++; throw Error('must not contact'); });
  try {
    f.config.execution.requiredControls = ['network-isolation'];
    assert.deepEqual((await (await f.prepare()).verify({ gateId: 'unit' })).reasonCodes, ['REQUIRED_CONTROLS_UNSUPPORTED']);
    f.config.execution.requiredControls = []; f.config.execution.trustedProjectCode = false;
    assert.deepEqual((await (await f.prepare()).verify({ gateId: 'unit' })).reasonCodes, ['PROJECT_CODE_NOT_TRUSTED']);
    assert.deepEqual((await (await f.prepare()).verify({ gateId: 'unit', backend: {} })).reasonCodes, ['INVALID_REQUEST']);
    assert.equal(calls, 0);
  } finally { await f.clean(); }
});

test('materialized bytes and archive identity do not follow later source changes; normalized modes and helper are explicit', async () => {
  const f = await dockerFixture(); try {
    await f.put('data/a', 'FIRST'); await fs.chmod(path.join(f.workspace, 'data/a'), 0o600);
    const p = await loadPlan(f.workspace, f.configPath); const a = await materialize(p); validateManifest(a.manifest);
    assert.equal(a.manifest.entries.find(e => e.path === 'data/a')?.mode, 0o644);
    assert.equal(a.manifest.entries.find(e => e.path === 'data/a')?.digest, byteDigest(Buffer.from('FIRST')));
    assert.ok(a.archive.includes(Buffer.from('vh-control/manifest.json')));
    await f.put('data/a', 'LATER'); const b = await materialize(p);
    assert.notEqual(a.manifestDigest, b.manifestDigest); assert.notEqual(a.archiveDigest, b.archiveDigest);
    assert.ok(a.archive.includes(Buffer.from('FIRST'))); assert.equal(a.archiveDigest, byteDigest(a.archive));
    assert.equal(a.manifestDigest, digest(a.manifest));
  } finally { await f.clean(); }
});

test('protected names, explicit exclusions, config and raw Git metadata never enter the input image archive', async () => {
  const f = await dockerFixture(); try {
    await f.put('.env', 'SYNTHETIC-SECRET'); await f.put('private/data', 'SYNTHETIC-PRIVATE');
    f.config.snapshot!.excludePaths = ['private']; await f.save();
    const a = await materialize(await loadPlan(f.workspace, f.configPath));
    assert.ok(!a.archive.includes(Buffer.from('SYNTHETIC-SECRET'))); assert.ok(!a.archive.includes(Buffer.from('SYNTHETIC-PRIVATE')));
    for (const p of ['.env', 'private/data', '.git/index', '.veyrix-harness/config.json']) assert.ok(!a.manifest.entries.some(e => e.path === p));
  } finally { await f.clean(); }
});

test('missing index/required files, aliases and unsupported archive paths block, with no mutable-workspace fallback', async () => {
  for (const kind of ['required', 'index', 'alias', 'long']) {
    const f = await dockerFixture(); try {
      if (kind === 'required') f.config.snapshot!.requiredFiles = ['absent'];
      if (kind === 'index') await fs.unlink(path.join(f.workspace, '.git/index'));
      if (kind === 'alias') await fs.symlink('pass.test.mjs', path.join(f.workspace, 'test/link'));
      if (kind === 'long') await f.put('x'.repeat(100), 'long');
      await f.save();
      await assert.rejects(materialize(await loadPlan(f.workspace, f.configPath)), fails(kind === 'required' ? 'REQUIRED_INPUTS_UNOBSERVED' : kind === 'long' ? 'MATERIALIZATION_PATH_UNSUPPORTED' : 'INPUT_DOMAIN_UNOBSERVED'));
    } finally { await f.clean(); }
  }
});

test('abort before materialization does not create image/archive or relax required inputs', async () => {
  const f = await dockerFixture(); try { const c = new AbortController(); c.abort(); await assert.rejects(materialize(await loadPlan(f.workspace, f.configPath), c.signal), fails('CANCELLED_BEFORE_DISPATCH')); }
  finally { await f.clean(); }
});

test('generated tar is bounded, digest-checked and rejects traversal or mismatched payload', () => {
  const content = Buffer.from('test');
  const entry = { path: 'a', kind: 'file' as const, mode: 0o644, size: 4, digest: byteDigest(content) };
  const tar = inputArchive([entry], new Map([['a', content]])); assert.equal(tar.length, 2048); assert.equal(tar.subarray(156, 157).toString(), '0');
  assert.throws(() => inputArchive([{ ...entry, path: '../a' }], new Map()), fails('UNSUPPORTED_PATH'));
  assert.throws(() => inputArchive([entry], new Map([['a', Buffer.from('oops')]])), fails('MATERIALIZATION_MISMATCH'));
});

test('daemon/image metadata checks reject wrong identity/version/control reports instead of substituting runtime', () => {
  const b = dockerSettings();
  const good = { ID: b.daemonId, ServerVersion: '29.4.1', OSType: 'linux', Architecture: 'x86_64', CgroupVersion: '2', CgroupDriver: 'systemd', MemoryLimit: true, PidsLimit: true, SecurityOptions: ['name=rootless', 'name=seccomp,profile=builtin'] };
  validateDaemon(good, b);
  for (const patch of [{ ID: 'other' }, { ServerVersion: '29.4.2' }, { MemoryLimit: false }, { CgroupDriver: 'none' }, { SecurityOptions: [] }]) assert.throws(() => validateDaemon({ ...good, ...patch }, b), fails('DOCKER_UNSUPPORTED_DAEMON'));
  const image = { Id: b.image, Os: 'linux', Architecture: 'amd64', Config: {} }; validateImage(image, b.image);
  for (const patch of [{ Id: 'different' }, { Architecture: 'arm64' }, { Config: { Volumes: { '/work': {} } } }, { Config: { OnBuild: ['RUN evil'] } }]) assert.throws(() => validateImage({ ...image, ...patch }, b.image), fails('DOCKER_IMAGE_MISMATCH'));
});

test('manifest semantic validation rejects extra authority, duplicate paths and inconsistent file records', async () => {
  const f = await dockerFixture(); try {
    const a = await materialize(await loadPlan(f.workspace, f.configPath));
    for (const change of [(m: any) => m.waiver = true, (m: any) => m.entries.push(m.entries[0]), (m: any) => m.entries[0].path = '../x', (m: any) => m.entries[0].size = 1]) {
      const m = structuredClone(a.manifest); change(m); assert.throws(() => validateManifest(m), fails('CORRUPT_MATERIALIZATION'));
    }
  } finally { await f.clean(); }
});

test('manifest requires parent directory membership and exact digest types, not only a checksum', async () => {
  const f = await dockerFixture(); try {
    const a = await materialize(await loadPlan(f.workspace, f.configPath));
    const withoutParent = structuredClone(a.manifest); withoutParent.entries = withoutParent.entries.filter(e => e.path !== 'test');
    assert.throws(() => validateManifest(withoutParent), fails('CORRUPT_MATERIALIZATION'));
    const invalid = structuredClone(a.manifest); (invalid.entries.find(e => e.kind === 'file')! as any).digest = 123;
    assert.throws(() => validateManifest(invalid), fails('CORRUPT_MATERIALIZATION'));
  } finally { await f.clean(); }
});

test('confirmation discloses raw-content copying, immutable execution image limits and retained uncertain resources', async () => {
  const f = await dockerFixture(); try {
    const text = formatPlan(await loadPlan(f.workspace, f.configPath), 'unit', f.state);
    for (const s of ['docker-input-image-v1', '실제 내용', 'fallback', 'daemon에 남을', '원자적 snapshot이 아닙니다', 'PID 64']) assert.ok(text.includes(s), s);
  } finally { await f.clean(); }
});
