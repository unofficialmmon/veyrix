import * as fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { Ajv2020 } from 'ajv/dist/2020.js';
import { digest, exact, loadPlan, within, Rejected } from './config.ts';
import { Store, UUID } from './store.ts';
import type { Evidence } from './store.ts';
import { assessGateEffect } from './effect-review.ts';
import type { EffectReview } from './effect-review.ts';
import { DockerClient, DAEMON_FORMAT, validateDaemon, validateContainer, validateImage } from './docker-backend.ts';
import type { DockerJournal } from './docker-backend.ts';
import { reason } from './verifier.ts';
import { SessionLeases } from './session-lease.ts';

const hash = { type: 'string', pattern: '^sha256:[a-f0-9]{64}$' };
const id = { type: 'string', pattern: UUID.source, minLength: 36, maxLength: 36 };
const text = { type: 'string', minLength: 1, maxLength: 4096 };
const cid = { anyOf: [{ type: 'null' }, { type: 'string', pattern: '^[a-f0-9]{64}$' }] };
const nullableHash = { anyOf: [{ type: 'null' }, hash] };
const obj = (properties: Record<string, object>) => ({ type: 'object', additionalProperties: false, required: Object.keys(properties), properties });
const ajv = new Ajv2020({ strict: true });
const validRun = ajv.compile<{ id: string; phase: string; planDigest: string }>(obj({
  schemaVersion: { const: 1 }, recordType: { const: 'verifier-run-state' }, id,
  phase: { enum: ['reserved', 'dispatching', 'finished', 'needs-reconciliation'] }, planDigest: hash,
  updatedAt: { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}\\.\\d{3}Z$' },
}));
const validJournal = ajv.compile<DockerJournal & { integrityDigest: string }>(obj({
  schemaVersion: { const: 1 }, recordType: { const: 'verifier-docker-operation' }, runId: id,
  phase: { enum: ['intent', 'stage-created', 'uploaded', 'image-created', 'runner-created', 'starting', 'stopped', 'cleaned', 'needs-reconciliation'] },
  workspaceId: hash, planDigest: hash, configDigest: hash, endpoint: text, daemonId: { ...text, maxLength: 128 },
  stageName: text, runnerName: text, imageTag: text, stageId: cid, runnerId: cid, imageId: nullableHash,
  manifestDigest: hash, archiveDigest: hash, integrityDigest: hash,
}));
const validLock = ajv.compile<{ id: string }>(obj({ schemaVersion: { const: 1 }, recordType: { const: 'verifier-lock' },
  id, nonce: id, pid: { type: 'integer', minimum: 1 } }));
async function privatePath(p: string, kind: 'file' | 'directory'): Promise<void> {
  await exact(p, kind); const s = await fs.stat(p);
  if (s.uid !== process.getuid!() || s.mode & 0o077) throw new Rejected('INSECURE_STORE');
}
async function json(p: string): Promise<unknown> {
  await privatePath(p, 'file');
  if ((await fs.stat(p)).size > 65536) throw new Rejected('CORRUPT_DIAGNOSTIC_RECORD');
  const bytes = await fs.readFile(p); if (bytes.length > 65536) throw new Rejected('CORRUPT_DIAGNOSTIC_RECORD');
  try { return JSON.parse(bytes.toString('utf8')); } catch { throw new Rejected('CORRUPT_DIAGNOSTIC_RECORD'); }
}
async function exists(p: string): Promise<boolean> {
  try { await fs.lstat(p); return true; } catch (e) { if ((e as NodeJS.ErrnoException).code === 'ENOENT') return false; throw e; }
}
export interface Diagnosis {
  schemaVersion: 1; recordType: 'verifier-run-diagnosis'; runId: string;
  method: 'read-only-investigation'; runPhase: string;
  evidence: { state: 'PRESENT' | 'ABSENT' | 'INVALID'; status: string | null; reason: string | null };
  workspaceLock: 'RECORDED_THIS_RUN' | 'RECORDED_OTHER_RUN' | 'ABSENT'; ownerLiveness: 'UNKNOWN';
  docker: null | { phase: string; stageId: string | null; runnerId: string | null; imageId: string | null; unconfirmedNames: string[] };
  backendObservation: { state: 'NOT_RUN' | 'OBSERVED' | 'BLOCKED'; reason: string | null;
    objects: { kind: 'container' | 'image'; id: string; state: 'PRESENT' | 'ABSENT' | 'UNKNOWN'; running: boolean | null; exitCode: number | null }[] };
  effectReview: EffectReview; effectAbsence: 'NOT_ESTABLISHED'; recovery: 'MANUAL_DECISION_REQUIRED';
  sessionLease?: { taskId: string; admissionId: string; epoch: number; observation: 'recorded-owner-only' };
  freshness: 'UNKNOWN'; completion: 'UNAVAILABLE'; assurance: 'advisory'; isolation: 'none';
}
/** No state initialization, adoption, lock removal, cleanup, retry, or writer-liveness inference. */
export async function diagnose(options: { stateRoot: string; workspace: string; id: string; configPath?: string; backendCheck?: boolean }): Promise<Diagnosis> {
  options = { ...options }; // Keep the selected run/workspace and backend opt-in fixed across record reads.
  if (!UUID.test(options.id)) throw new Rejected('INVALID_EVIDENCE_ID');
  const root = path.resolve(options.stateRoot), dir = path.join(root, 'runs', options.id);
  for (const p of [root, path.join(root, 'runs'), dir, path.join(root, 'locks')]) await privatePath(p, 'directory');
  const workspace = await exact(options.workspace, 'directory'), workspaceId = digest(workspace);
  if (within(root, workspace) || within(workspace, root)) throw new Rejected('STORE_OVERLAPS_WORKSPACE');
  const run = await json(path.join(dir, 'state.json'));
  if (!validRun(run) || run.id !== options.id) throw new Rejected('CORRUPT_DIAGNOSTIC_RECORD');
  const result: Omit<Diagnosis, 'effectReview'> = { schemaVersion: 1, recordType: 'verifier-run-diagnosis', runId: options.id, method: 'read-only-investigation',
    runPhase: run.phase, evidence: { state: 'ABSENT', status: null, reason: null }, workspaceLock: 'ABSENT', ownerLiveness: 'UNKNOWN',
    docker: null, backendObservation: { state: 'NOT_RUN', reason: null, objects: [] }, effectAbsence: 'NOT_ESTABLISHED', recovery: 'MANUAL_DECISION_REQUIRED',
    freshness: 'UNKNOWN', completion: 'UNAVAILABLE', assurance: 'advisory', isolation: 'none' };
  let validatedEvidence: Evidence | undefined;
  if (await exists(path.join(dir, 'evidence.json'))) {
    try {
      await privatePath(path.join(dir, 'evidence.json'), 'file');
      const evidence = await new Store(root).read(options.id);
      if (evidence.workspaceId !== workspaceId || evidence.planDigest !== run.planDigest) throw new Rejected('DIAGNOSIS_BINDING_MISMATCH');
      validatedEvidence = evidence;
      result.evidence = { state: 'PRESENT', status: evidence.status, reason: null };
    } catch (error) { result.evidence = { state: 'INVALID', status: null, reason: reason(error) }; }
  }
  const lockDir = path.join(root, 'locks', workspaceId.slice(7) + '.lock');
  if (await exists(lockDir)) {
    await privatePath(lockDir, 'directory'); const lock = await json(path.join(lockDir, 'owner.json'));
    if (!validLock(lock)) throw new Rejected('CORRUPT_DIAGNOSTIC_RECORD');
    result.workspaceLock = lock.id === options.id ? 'RECORDED_THIS_RUN' : 'RECORDED_OTHER_RUN';
  }
  const lease = await new SessionLeases(root).read(workspaceId);
  if (lease) result.sessionLease = { taskId: lease.taskId, admissionId: lease.admissionId, epoch: lease.epoch, observation: 'recorded-owner-only' };
  let journal: DockerJournal | undefined;
  if (await exists(path.join(dir, 'docker-operation.json'))) {
    const record = await json(path.join(dir, 'docker-operation.json'));
    if (!validJournal(record)) throw new Rejected('CORRUPT_DOCKER_JOURNAL');
    const { integrityDigest, ...body } = record;
    if (digest(body) !== integrityDigest || record.runId !== options.id || record.workspaceId !== workspaceId || record.planDigest !== run.planDigest ||
      record.stageName !== `vh-${options.id}-stage` || record.runnerName !== `vh-${options.id}-run` || record.imageTag !== `veyrix-input:${options.id}`)
      throw new Rejected('DIAGNOSIS_BINDING_MISMATCH');
    journal = body;
    result.docker = { phase: record.phase, stageId: record.stageId, runnerId: record.runnerId, imageId: record.imageId,
      unconfirmedNames: [...(!record.stageId ? [record.stageName] : []), ...(!record.runnerId ? [record.runnerName] : []), ...(!record.imageId ? [record.imageTag] : [])] };
  }
  const effectReview = assessGateEffect(run.phase, validatedEvidence, result.evidence.state === 'INVALID', journal);
  if (!options.backendCheck) return { ...result, effectReview };
  let home: string | undefined;
  try {
    if (result.evidence.state === 'INVALID') throw new Rejected('DIAGNOSIS_EVIDENCE_INVALID');
    if (effectReview.basis === 'BACKEND_RECORDS_DISAGREE') throw new Rejected('DIAGNOSIS_BINDING_MISMATCH');
    if (!journal) throw new Rejected('DOCKER_JOURNAL_REQUIRED');
    const plan = await loadPlan(workspace, options.configPath ?? '.veyrix-harness/config.json', journal.configDigest);
    const backend = plan.config.execution.backend;
    if (!backend || plan.planDigest !== run.planDigest || backend.daemonId !== journal.daemonId || backend.socket !== journal.endpoint) throw new Rejected('PLAN_DRIFT');
    await exact(path.dirname(backend.socket), 'directory'); const socket = await fs.lstat(backend.socket);
    if (!socket.isSocket() || socket.uid !== process.getuid!()) throw new Rejected('INVALID_DOCKER_ENDPOINT');
    // Never reuse possibly interrupted client settings or inherit user Docker configuration.
    home = await fs.mkdtemp(path.join(os.tmpdir(), 'vh-diagnose-')); const client = new DockerClient(backend, home);
    validateDaemon(await client.json(['info', '--format', DAEMON_FORMAT]), backend);
    for (const [kind, id, name, image, readonly] of [
      ['container', journal.stageId, journal.stageName, backend.image, false],
      ['container', journal.runnerId, journal.runnerName, journal.imageId, true],
      ['image', journal.imageId, journal.imageTag, journal.imageId, false],
    ] as const) {
      if (!id) continue; // No name-based orphan adoption or discovery.
      const object: Diagnosis['backendObservation']['objects'][number] = { kind, id, state: 'UNKNOWN', running: null, exitCode: null };
      result.backendObservation.objects.push(object);
      const r = await client.call([kind, 'inspect', id]);
      if (r.interrupted) throw new Rejected('DOCKER_OBSERVATION_UNKNOWN');
      if (r.code !== 0) {
        if (r.code === 1 && /No such (?:object|container|image):/u.test(r.stderr) && r.stderr.includes(id)) { object.state = 'ABSENT'; continue; }
        throw new Rejected('DOCKER_OBSERVATION_UNKNOWN');
      }
      let value: any; try { value = JSON.parse(r.stdout)[0]; } catch { throw new Rejected('DOCKER_INVALID_RESPONSE'); }
      if (kind === 'container') {
        if (!image) throw new Rejected('DIAGNOSIS_BINDING_MISMATCH');
        validateContainer(value, image, options.id, name, readonly);
        if (value.Id !== id || typeof value.State?.Running !== 'boolean' || !Number.isInteger(value.State.ExitCode)) throw new Rejected('DOCKER_INVALID_RESPONSE');
        object.running = value.State.Running; object.exitCode = value.State.Running ? null : value.State.ExitCode;
      } else {
        validateImage(value, id);
        if (value.Config.Labels?.['io.veyrix.run'] !== options.id || value.RepoTags?.join() !== name) throw new Rejected('DOCKER_OWNERSHIP_MISMATCH');
      }
      object.state = 'PRESENT';
    }
    result.backendObservation.state = 'OBSERVED';
  } catch (error) { result.backendObservation.state = 'BLOCKED'; result.backendObservation.reason = reason(error); }
  finally { if (home) await fs.rm(home, { recursive: true, force: true }).catch(() => {}); }
  return { ...result, effectReview };
}
