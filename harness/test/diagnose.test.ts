import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { fixture } from './helpers.ts';
import { digest, loadPlan } from '../src/config.ts';
import { Store } from '../src/store.ts';
import { diagnose } from '../src/diagnose.ts';
import { DockerClient } from '../src/docker-backend.ts';
import { dockerFixture } from './docker-fixture.ts';
const exec = promisify(execFile);
const cli = fileURLToPath(new URL('../dist/src/cli.js', import.meta.url));
const fails = (code: string) => (e: unknown) => (e as { code: string }).code === code;
export async function storeBytes(root: string): Promise<string> {
  const entries: [string, string | number][] = [];
  const visit = async (dir: string) => { for (const name of (await fs.readdir(dir)).sort()) { const p = path.join(dir, name), st = await fs.lstat(p); entries.push([path.relative(root, p), st.mode]); if (st.isDirectory()) await visit(p); else entries.push([path.relative(root, p), (await fs.readFile(p)).toString('base64')]); } };
  await visit(root); return digest(entries);
}

test('diagnose is read-only for historical native PASS, with no freshness or owner liveness inference', async t => {
  const f = await fixture(); t.mock.method(DockerClient.prototype, 'call', () => { throw Error('must not contact daemon'); });
  try {
    const r = await (await f.prepare()).verify({ gateId: 'unit' }); const before = await storeBytes(f.state);
    const d = await diagnose({ stateRoot: f.state, workspace: f.workspace, id: r.evidenceId! });
    assert.equal(d.evidence.state, 'PRESENT'); assert.equal(d.evidence.status, 'ACTUAL_PASS'); assert.equal(d.workspaceLock, 'ABSENT'); assert.equal(d.docker, null);
    assert.deepEqual(d.effectReview,{state:'HISTORICAL_RESULT_RECORDED',basis:'FINISHED_RUN_RESULT',recoveryAuthority:'NONE'});
    assert.equal(d.backendObservation.state, 'NOT_RUN'); assert.equal(d.ownerLiveness, 'UNKNOWN'); assert.equal(d.effectAbsence, 'NOT_ESTABLISHED'); assert.equal(d.completion, 'UNAVAILABLE');
    assert.equal(await storeBytes(f.state), before);
  } finally { await f.clean(); }
});

test('interrupted reservation and missing evidence are not a retry, adopted success, or dead-owner inference', async () => {
  const f = await fixture(); try {
    await f.save(); const p = await loadPlan(f.workspace, f.configPath), store = new Store(f.state), id = randomUUID();
    await store.initialize(f.workspace); await store.begin(id); await store.state(id, 'dispatching', p.planDigest); await store.acquire(digest(f.workspace), id);
    const before = await storeBytes(f.state); const d = await diagnose({ stateRoot: f.state, workspace: f.workspace, id });
    assert.equal(d.evidence.state, 'ABSENT'); assert.equal(d.workspaceLock, 'RECORDED_THIS_RUN'); assert.equal(d.runPhase, 'dispatching'); assert.equal(d.ownerLiveness, 'UNKNOWN'); assert.equal(d.recovery, 'MANUAL_DECISION_REQUIRED');
    assert.deepEqual(d.effectReview,{state:'EFFECT_UNRESOLVED',basis:'RUN_NOT_SETTLED',recoveryAuthority:'NONE'});
    const live = await diagnose({ stateRoot: f.state, workspace: f.workspace, id, backendCheck: true }); assert.equal(live.backendObservation.reason, 'DOCKER_JOURNAL_REQUIRED');assert.deepEqual(live.effectReview,d.effectReview);
    assert.equal(await storeBytes(f.state), before);
  } finally { await f.clean(); }
});

test('diagnose reports corrupt evidence but never repairs it; invalid state/journal bindings fail closed', async () => {
  const f = await fixture(); try {
    const r = await (await f.prepare()).verify({ gateId: 'unit' }), dir = path.join(f.state, 'runs', r.evidenceId!);
    await fs.writeFile(path.join(dir, 'evidence.json'), '{}'); const before = await storeBytes(f.state);
    const d = await diagnose({ stateRoot: f.state, workspace: f.workspace, id: r.evidenceId!, backendCheck: true });
    assert.deepEqual(d.effectReview,{state:'INSUFFICIENT_RECORDS',basis:'INVALID_EVIDENCE',recoveryAuthority:'NONE'});
    assert.equal(d.evidence.state, 'INVALID'); assert.equal(d.backendObservation.reason, 'DIAGNOSIS_EVIDENCE_INVALID'); assert.equal(await storeBytes(f.state), before);
    await fs.writeFile(path.join(dir, 'docker-operation.json'), '{}', { mode: 0o600 });
    await assert.rejects(diagnose({ stateRoot: f.state, workspace: f.workspace, id: r.evidenceId! }), fails('CORRUPT_DOCKER_JOURNAL'));
    await fs.writeFile(path.join(dir, 'state.json'), '{}');
    await assert.rejects(diagnose({ stateRoot: f.state, workspace: f.workspace, id: r.evidenceId! }), fails('CORRUPT_DIAGNOSTIC_RECORD'));
  } finally { await f.clean(); }
});

test('reservation before dispatch and finished state without evidence do not establish an effect', async () => {
  const f=await fixture();try{
    const verifier=await f.prepare(),store=new Store(f.state),id=randomUUID();await store.initialize(f.workspace);await store.begin(id);
    for(const phase of ['reserved','finished'] as const){
      await store.state(id,phase,verifier.planDigest);const before=await storeBytes(f.state);
      const d=await diagnose({workspace:f.workspace,stateRoot:f.state,id});
      assert.deepEqual(d.effectReview,{state:'INSUFFICIENT_RECORDS',basis:'MISSING_EVIDENCE',recoveryAuthority:'NONE'});
      assert.equal(d.effectAbsence,'NOT_ESTABLISHED');assert.equal(await storeBytes(f.state),before);
    }
  }finally{await f.clean();}
});

test('result published but run state publication interrupted is not a settled result',async t=>{
  const f=await fixture();try{
    const original=Store.prototype.state;
    t.mock.method(Store.prototype,'state',function(this:Store,...args:Parameters<Store['state']>){
      if(args[1]==='finished')throw Error('fixture interrupted after evidence publication');return original.call(this,...args);
    });
    const v=await f.prepare(),r=await v.verify({gateId:'unit'});assert.deepEqual(r.reasonCodes,['EVIDENCE_OR_CLEANUP_FAILURE']);
    const [id]=await fs.readdir(path.join(f.state,'runs')),before=await storeBytes(f.state);
    const d=await diagnose({workspace:f.workspace,stateRoot:f.state,id});
    assert.equal(d.evidence.status,'ACTUAL_PASS');assert.equal(d.runPhase,'dispatching');assert.equal(d.workspaceLock,'RECORDED_THIS_RUN');
    assert.equal(d.effectReview.state,'EFFECT_UNRESOLVED');assert.equal(await storeBytes(f.state),before);
  }finally{await f.clean();}
});

test('recorded policy refusal is not evidence that a Gate ran',async()=>{
  const f=await fixture();try{
    f.config.execution.trustedProjectCode=false;const r=await(await f.prepare()).verify({gateId:'unit'});
    assert.deepEqual(r.reasonCodes,['PROJECT_CODE_NOT_TRUSTED']);const d=await diagnose({workspace:f.workspace,stateRoot:f.state,id:r.evidenceId!});
    assert.equal(d.evidence.status,'BLOCKED');assert.equal(d.runPhase,'finished');assert.deepEqual(d.effectReview,{state:'INSUFFICIENT_RECORDS',basis:'NO_GATE_EXECUTION_RECORD',recoveryAuthority:'NONE'});
  }finally{await f.clean();}
});

test('selected diagnostic inputs cannot be retargeted or opt into a backend check after invocation',async()=>{
  const f=await fixture();try{
    const r=await(await f.prepare()).verify({gateId:'unit'}),options={workspace:f.workspace,stateRoot:f.state,id:r.evidenceId!,backendCheck:false};
    const pending=diagnose(options);options.id=randomUUID();options.backendCheck=true;
    const d=await pending;assert.equal(d.runId,r.evidenceId);assert.equal(d.backendObservation.state,'NOT_RUN');assert.equal(d.effectReview.basis,'FINISHED_RUN_RESULT');
  }finally{await f.clean();}
});

test('diagnose never initializes a missing store and rejects ID traversal/aliases', async () => {
  const f = await fixture(); try {
    await assert.rejects(diagnose({ stateRoot: f.state, workspace: f.workspace, id: '../run' }), fails('INVALID_EVIDENCE_ID'));
    await assert.rejects(diagnose({ stateRoot: f.state, workspace: f.workspace, id: randomUUID() })); await assert.rejects(fs.stat(f.state), { code: 'ENOENT' });
    const r = await (await f.prepare()).verify({ gateId: 'unit' }); const alias = path.join(f.root, 'alias'); await fs.symlink(f.state, alias);
    await assert.rejects(diagnose({ stateRoot: alias, workspace: f.workspace, id: r.evidenceId! }), fails('UNSUPPORTED_ALIAS'));
  } finally { await f.clean(); }
});

test('read-only Docker diagnosis uses frozen config identity before interpreting changed endpoints/commands', async t => {
  const f = await dockerFixture(); let calls = 0; t.mock.method(DockerClient.prototype, 'call', () => { calls++; throw Error('must not contact'); });
  try {
    const plan = await loadPlan(f.workspace, f.configPath), store = new Store(f.state), id = randomUUID();
    await store.initialize(f.workspace); await store.begin(id); await store.state(id, 'dispatching', plan.planDigest); await store.acquire(digest(f.workspace), id);
    await store.dockerState(id, { schemaVersion: 1, recordType: 'verifier-docker-operation', runId: id, phase: 'intent', workspaceId: digest(f.workspace), planDigest: plan.planDigest, configDigest: plan.configDigest,
      endpoint: f.config.execution.backend!.socket, daemonId: f.config.execution.backend!.daemonId, stageName: `vh-${id}-stage`, runnerName: `vh-${id}-run`, imageTag: `veyrix-input:${id}`,
      stageId: null, runnerId: null, imageId: null, manifestDigest: digest('manifest'), archiveDigest: digest('archive') });
    f.config.execution.backend!.client = '/UNAPPROVED-MISSING-CLIENT'; f.config.gates.unit.argv[2] = 'test/UNAPPROVED-MISSING.mjs'; await f.save();
    const before = await storeBytes(f.state), options = { workspace: f.workspace, stateRoot: f.state, id, configPath: f.configPath };
    assert.equal((await diagnose(options)).backendObservation.state, 'NOT_RUN');
    const d = await diagnose({ ...options, backendCheck: true }); assert.equal(d.backendObservation.reason, 'PLAN_DRIFT'); assert.equal(calls, 0); assert.equal(await storeBytes(f.state), before);
    const file = path.join(f.state, 'runs', id, 'docker-operation.json'), record = JSON.parse(await fs.readFile(file, 'utf8'));
    const { integrityDigest: _, ...body } = record; body.runnerName = 'other-container'; await fs.writeFile(file, JSON.stringify({ ...body, integrityDigest: digest(body) }));
    await assert.rejects(diagnose(options), fails('DIAGNOSIS_BINDING_MISMATCH')); assert.equal(calls, 0);
  } finally { await f.clean(); }
});

test('compiled diagnose returns JSON investigation, not verification PASS; unknown mutation flags are rejected', async () => {
  const f = await fixture(); try {
    const r = await (await f.prepare()).verify({ gateId: 'unit' });
    const args = [cli, 'diagnose', '--workspace', f.workspace, '--state-dir', f.state, '--id', r.evidenceId!]; const before = await storeBytes(f.state);
    const result = await exec(process.execPath, args, { env: { PATH: process.env.PATH, HOME: f.root, TMPDIR: process.env.TMPDIR } });
    assert.equal(JSON.parse(result.stdout).recordType, 'verifier-run-diagnosis'); assert.equal(await storeBytes(f.state), before);
    for (const extra of [['--cleanup', 'true'], ['--retry', 'true'], ['--backend-check', 'apply']]) await assert.rejects(exec(process.execPath, [...args, ...extra]), (e: any) => e.code === 2 && JSON.parse(e.stdout).reasonCodes[0] === 'INVALID_CLI_ARGUMENTS');
  } finally { await f.clean(); }
});
