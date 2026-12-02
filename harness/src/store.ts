import * as fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import os from 'node:os';
import { Ajv2020 } from 'ajv/dist/2020.js';
import {ownerRecord,type RunBinding} from './run-binding.ts';
import { digest, exact, within, ID, Rejected } from './config.ts';
import type { Execution } from './runner.ts';
import type { TestCounts } from './tap.ts';
import { validateManifest } from './materialize.ts';
import type { Materialization } from './materialize.ts';
import { sessionEvidenceSchema } from './local-policy.ts';
import type { SessionEvidence } from './local-policy.ts';
import { testExpectationResultSchema, validTestExpectationResult } from './test-expectations.ts';
import type { TestExpectationResult } from './test-expectations.ts';

export type Status = 'ACTUAL_PASS' | 'ACTUAL_FAIL' | 'BLOCKED';
export interface Evidence {
  schemaVersion: 1; recordType: 'verifier-evidence'; id: string; gateId: string | null;
  workspaceId: string; planDigest: string; gateSpecDigest: string | null;
  claimKind: 'test' | 'check' | null; origin: 'runner'; status: Status; reasonCodes: string[];
  execution: Execution | null; tests: TestCounts | null; log: string;
  nodeVersion: string; capturedAt: string; integrityDigest: string;
  session?: SessionEvidence;
  testExpectations?: TestExpectationResult;
}
export function stateRoot(): string {
  return path.join(process.env.XDG_STATE_HOME || path.join(os.homedir(), '.local', 'state'), 'veyrix-harness');
}
const object = (properties: Record<string, object>) => ({ type: 'object', additionalProperties: false, required: Object.keys(properties), properties });
const nullable = (schema: object) => ({ anyOf: [schema, { type: 'null' }] });
const hash = { type: 'string', pattern: '^sha256:[a-f0-9]{64}$', minLength: 71, maxLength: 71 };
const timestamp = { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}\\.\\d{3}Z$' };
const count = { type: 'integer', minimum: 0 };
const executionProperties = {
  startedAt: timestamp, endedAt: timestamp, durationMs: { type: 'number', minimum: 0 },
  exitCode: nullable({ type: 'integer', minimum: 0, maximum: 255 }), signal: nullable({ type: 'string', maxLength: 32 }),
  outcome: { enum: ['exited','spawn-error','timeout','cancelled','output-limit','descendants','unknown'] },
  outputBytes: count, cleanupConfirmed: { type: 'boolean' }, spawned: { type: 'boolean' },
  cleanupScope: { enum: ['observed-linux-process-group-only', 'owned-docker-resources-only'] },
};
const backendSchema = object({ profile: { const: 'docker-input-image-v1' }, baseImage: hash, inputImage: nullable(hash), manifestDigest: hash,
  archiveDigest: hash, daemonId: { type: 'string', minLength: 1, maxLength: 128 }, engineVersion: { const: '29.4.1' },
  platform: { const: 'linux/amd64' }, containerId: nullable({ type: 'string', pattern: '^[a-f0-9]{64}$' }) });
const evidenceSchema = object({
  schemaVersion: { const: 1 }, recordType: { const: 'verifier-evidence' }, id: { type: 'string', pattern: '^[a-f0-9-]{36}$' },
  gateId: nullable({ type: 'string', pattern: ID.source }), workspaceId: hash, planDigest: hash, gateSpecDigest: nullable(hash),
  claimKind: { enum: ['test', 'check', null] }, origin: { const: 'runner' }, status: { enum: ['ACTUAL_PASS','ACTUAL_FAIL','BLOCKED'] },
  reasonCodes: { type: 'array', minItems: 1, maxItems: 16, items: { type: 'string', pattern: '^[A-Z_]{1,64}$' } },
  execution: nullable({ ...object(executionProperties), properties: { ...executionProperties, backend: backendSchema } }),
  tests: nullable(object({ passed: count, failed: count, skipped: count, todo: count, cancelled: count, total: count })),
  log: { type: 'string', maxLength: 16384 }, nodeVersion: { type: 'string', maxLength: 32 }, capturedAt: timestamp, integrityDigest: hash,
});
const validEvidence = new Ajv2020({ strict: true }).compile<Evidence>({ ...evidenceSchema, properties: { ...evidenceSchema.properties, session: sessionEvidenceSchema, testExpectations: testExpectationResultSchema } });
function validateEvidence(value: unknown): asserts value is Evidence {
  if (!validEvidence(value) || Buffer.byteLength(value.log) > 16384) throw new Rejected('CORRUPT_EVIDENCE');
  if ((value.claimKind === null) !== (value.gateSpecDigest === null) || (value.claimKind !== null && !value.gateId) ||
    (value.tests && value.claimKind !== 'test')) throw new Rejected('CORRUPT_EVIDENCE');
  if (value.status === 'ACTUAL_PASS' && (!value.claimKind || value.execution?.signal !== null ||
    value.reasonCodes.length !== 1 || value.reasonCodes[0] !== (value.claimKind === 'test' ? 'TESTS_PASSED' : 'CHECK_EXIT_ZERO'))) throw new Rejected('CORRUPT_EVIDENCE');
  if (value.execution && ((value.execution.cleanupScope === 'owned-docker-resources-only') !== !!value.execution.backend)) throw new Rejected('CORRUPT_EVIDENCE');
  if (value.status === 'ACTUAL_PASS' && value.execution?.backend && (!value.execution.backend.inputImage || !value.execution.backend.containerId)) throw new Rejected('CORRUPT_EVIDENCE');
  const expected = value.testExpectations;
  if (expected && (!validTestExpectationResult(expected) || value.claimKind !== 'test' ||
    (expected.state === 'NOT_OBSERVED' ? value.tests !== null : !value.tests || !value.execution?.spawned || value.execution.outcome !== 'exited' || expected.matched > value.tests.passed) ||
    (value.status === 'ACTUAL_PASS' && expected.state !== 'SATISFIED'))) throw new Rejected('CORRUPT_EVIDENCE');
  if (value.tests && value.tests.total !== value.tests.passed + value.tests.failed + value.tests.skipped + value.tests.todo + value.tests.cancelled) throw new Rejected('CORRUPT_EVIDENCE');
  if (value.status === 'ACTUAL_PASS' && (!value.execution?.spawned || !value.execution.cleanupConfirmed || value.execution.outcome !== 'exited' || value.execution.exitCode !== 0 || (value.claimKind === 'test' && (!value.tests?.passed || value.tests.failed || value.tests.cancelled)))) throw new Rejected('CORRUPT_EVIDENCE');
}
export const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/u;
async function privateDir(dir: string): Promise<void> {
  await fs.mkdir(dir, { recursive: true, mode: 0o700 }); await exact(dir, 'directory');
  const st = await fs.stat(dir);
  if ((st.mode & 0o077) !== 0 || st.uid !== process.getuid!()) throw new Rejected('INSECURE_STORE');
}
async function privateExisting(target: string, kind: 'file' | 'directory'): Promise<void> {
  await exact(target, kind); const st = await fs.stat(target);
  if (st.uid !== process.getuid!() || (st.mode & 0o077)) throw new Rejected('INSECURE_STORE');
}
async function flushDir(dir: string): Promise<void> {
  const handle = await fs.open(dir, 'r'); try { await handle.sync(); } finally { await handle.close(); }
}
async function create(file: string, value: unknown): Promise<void> {
  const h = await fs.open(file, 'wx', 0o600);
  try { await h.writeFile(JSON.stringify(value) + '\n'); await h.sync(); } finally { await h.close(); }
  await flushDir(path.dirname(file));
}
export class Store {
  readonly root: string;
  constructor(root: string) { this.root = path.resolve(root); }
  async initialize(workspace: string): Promise<void> {
    if (within(workspace, this.root) || within(this.root, workspace)) throw new Rejected('STORE_OVERLAPS_WORKSPACE');
    await privateDir(this.root); await privateDir(path.join(this.root, 'runs')); await privateDir(path.join(this.root, 'locks'));
  }
  async begin(id: string): Promise<void> { await privateDir(path.join(this.root, 'runs', id)); }
  async beginBound(binding:RunBinding):Promise<void>{
    const record=ownerRecord(binding),runs=path.join(this.root,'runs'),dir=path.join(runs,binding.runId);
    await flushDir(this.root); // persist the runs entry before publishing a bound child
    await fs.mkdir(dir,{mode:0o700}); // exclusive: never reuse or overwrite a colliding run
    await flushDir(runs);await create(path.join(dir,'task-run-owner.json'),record);
  }
  async state(id: string, phase: 'reserved' | 'dispatching' | 'finished' | 'needs-reconciliation', planDigest: string): Promise<void> {
    const dir = path.join(this.root, 'runs', id); const temp = path.join(dir, `${randomUUID()}.tmp`);
    await create(temp, { schemaVersion: 1, recordType: 'verifier-run-state', id, phase, planDigest, updatedAt: new Date().toISOString() });
    await fs.rename(temp, path.join(dir, 'state.json')); await flushDir(dir);
  }
  async dockerHome(id: string, manifest: unknown): Promise<string> {
    const dir = path.join(this.root, 'runs', id);
    await create(path.join(dir, 'input-manifest.json'), manifest);
    const home = path.join(dir, 'docker-client'); await fs.mkdir(home, { mode: 0o700 });
    return home;
  }
  async dockerState(id: string, journal: unknown): Promise<void> {
    const dir = path.join(this.root, 'runs', id); const temp = path.join(dir, `${randomUUID()}.tmp`);
    await create(temp, { ...journal as object, integrityDigest: digest(journal) });
    await fs.rename(temp, path.join(dir, 'docker-operation.json')); await flushDir(dir);
  }
  async acquire(workspaceId: string, id: string): Promise<(() => Promise<void>) | null> {
    const lock = path.join(this.root, 'locks', workspaceId.slice(7) + '.lock');
    try { await fs.mkdir(lock, { mode: 0o700 }); } catch (e) { if ((e as NodeJS.ErrnoException).code === 'EEXIST') return null; throw e; }
    const nonce = randomUUID();
    await create(path.join(lock, 'owner.json'), { schemaVersion: 1, recordType: 'verifier-lock', id, nonce, pid: process.pid });
    await flushDir(path.dirname(lock));
    return async () => {
      await exact(path.join(lock, 'owner.json'), 'file');
      const current = JSON.parse(await fs.readFile(path.join(lock, 'owner.json'), 'utf8'));
      if (current.id !== id || current.nonce !== nonce) throw new Rejected('LOCK_OWNER_CHANGED');
      await fs.unlink(path.join(lock, 'owner.json')); await fs.rmdir(lock); await flushDir(path.dirname(lock));
    };
  }
  async save(evidence: Omit<Evidence, 'integrityDigest'>): Promise<Evidence> {
    const record = { ...evidence, integrityDigest: digest(evidence) };
    validateEvidence(record);
    await create(path.join(this.root, 'runs', evidence.id, 'evidence.json'), record); return record;
  }
  async read(id: string): Promise<Evidence> { return (await this.readWithManifest(id)).evidence; }
  async readWithManifest(id: string): Promise<{evidence:Evidence;manifest:Materialization['manifest']|null}> {
    if (!UUID.test(id)) throw new Rejected('INVALID_EVIDENCE_ID');
    for (const dir of [this.root, path.join(this.root, 'runs'), path.join(this.root, 'runs', id)]) await privateExisting(dir, 'directory');
    const file = path.join(this.root, 'runs', id, 'evidence.json'); await privateExisting(file, 'file');
    if ((await fs.stat(file)).size > 65536) throw new Rejected('CORRUPT_EVIDENCE');
    const bytes = await fs.readFile(file);
    if (bytes.length > 65536) throw new Rejected('CORRUPT_EVIDENCE');
    let parsed: unknown; try { parsed = JSON.parse(bytes.toString('utf8')); } catch { throw new Rejected('CORRUPT_EVIDENCE'); }
    validateEvidence(parsed);
    const { integrityDigest, ...body } = parsed;
    if (body.id !== id || integrityDigest !== digest(body)) throw new Rejected('CORRUPT_EVIDENCE');
    let checkedManifest: Materialization['manifest']|null = null;
    if (parsed.execution?.backend) {
      const manifestPath = await exact(path.join(this.root, 'runs', id, 'input-manifest.json'), 'file');
      const stat = await fs.stat(manifestPath);
      if (stat.uid !== process.getuid!() || (stat.mode & 0o077)) throw new Rejected('INSECURE_STORE');
      if (stat.size > 2097152) throw new Rejected('CORRUPT_MATERIALIZATION');
      let manifest: unknown;
      try { const bytes = await fs.readFile(manifestPath); if (bytes.length > 2097152) throw Error(); manifest = JSON.parse(bytes.toString('utf8')); } catch { throw new Rejected('CORRUPT_MATERIALIZATION'); }
      validateManifest(manifest);
      if (digest(manifest) !== parsed.execution.backend.manifestDigest || manifest.planDigest !== parsed.planDigest) throw new Rejected('MATERIALIZATION_MISMATCH');
      checkedManifest=manifest;
    }
    return {evidence:parsed,manifest:checkedManifest};
  }
}
