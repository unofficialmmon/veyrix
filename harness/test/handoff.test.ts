import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {execFile,spawnSync} from 'node:child_process';
import {promisify} from 'node:util';
import {fileURLToPath} from 'node:url';
import {dockerFixture} from './docker-fixture.ts';
import {localFixture} from './local-fixture.ts';
import {openLocalSession, closeLocalSession} from '../src/local-session.ts';
import {fixture as nativeFixture} from './helpers.ts';
import {byteDigest,digest,loadPlan,validateConfig} from '../src/config.ts';
import {createTask,approveTask,taskReview,stopTask,runTask} from '../src/tasks.ts';
import {TaskStore} from '../src/task-store.ts';
import type {TaskContract} from '../src/task-store.ts';
import {Store} from '../src/store.ts';
import {materialize} from '../src/materialize.ts';
import {observeInputs} from '../src/observation.ts';
import type {ObservationRecord} from '../src/observation.ts';
import {expectationDigest} from '../src/test-expectations.ts';
import {taskHandoff} from '../src/handoff.ts';
import {encodeReview} from '../src/detached-review.ts';
import {formatHandoff} from '../src/task-cli.ts';
const exec=promisify(execFile),cli=fileURLToPath(new URL('../dist/src/cli.js',import.meta.url));
const input=()=>({id:'handoff',title:'review inputs',goal:'human checks meaning',declaredModifyPaths:['src'],gateIds:['unit'],maxAttempts:8,
 acceptancePolicy:{profile:'test-gate-claims-v1' as const,criteria:[{id:'works',claim:'source regression',gateIds:['unit']}]}});
async function fixture(){
 const f=await dockerFixture();await f.put('src/value.mjs','export const value=1;');
 f.config.gates.unit.testExpectations={profile:'node-required-leaves-v1',requiredPaths:[['works']]};
 f.config.gates.unit.testInputs={profile:'fixed-test-inputs-v1',files:[{path:'test/pass.test.mjs',digest:byteDigest(await fs.readFile(path.join(f.workspace,'test/pass.test.mjs')))}]};
 f.config.taskGatePolicy={profile:'required-test-gates-v1',requiredGateIds:['unit']};f.config.snapshot!.requiredFiles=['src/value.mjs','test/pass.test.mjs'];await f.save();
 const context={workspace:f.workspace,stateRoot:f.state,configPath:f.configPath};
 const c=await createTask(context,input()),store=new TaskStore(f.state,f.workspace);await approveTask(context,c.id,c.integrityDigest);
 const report=(mode:'observe'|'not-observed'='observe')=>taskHandoff({workspace:f.workspace,stateRoot:f.state,taskId:c.id,currentInputs:mode});
 const archive=async(name:string)=>{if(process.env.VH_LOCAL_ARTIFACTS){const p=path.join(process.env.VH_LOCAL_ARTIFACTS,'handoff-'+name);await fs.mkdir(path.dirname(p),{recursive:true});await fs.cp(f.root,p,{recursive:true});}await f.clean();};
 return{...f,context,c,store,report,archive};
}
/** Synthetic metadata only: tests the reader, NOT an actual Docker/Gate success.
 * Actual end-to-end cases live in docker.integration.ts and pi.integration.ts. */
async function metadata(f:Awaited<ReturnType<typeof fixture>>,c:TaskContract=f.c,gateId='unit',reference=true,pass=true,
 tweak?:(body:Omit<ObservationRecord,'integrityDigest'>)=>void){
 const plan=await loadPlan(f.workspace,f.configPath),image=await materialize(plan),core=new Store(f.state),id=randomUUID(),stamp=new Date().toISOString();
 await core.initialize(f.workspace);await core.begin(id);await core.dockerHome(id,image.manifest);
 await core.save({schemaVersion:1,recordType:'verifier-evidence',id,workspaceId:digest(f.workspace),planDigest:c.planDigest,gateId,gateSpecDigest:digest(plan.config.gates[gateId]),claimKind:'test',origin:'runner',status:pass?'ACTUAL_PASS':'ACTUAL_FAIL',reasonCodes:[pass?'TESTS_PASSED':'TEST_FAILURE'],
  execution:{startedAt:stamp,endedAt:stamp,durationMs:1,exitCode:pass?0:1,signal:null,outcome:'exited',outputBytes:0,cleanupConfirmed:true,spawned:true,cleanupScope:'owned-docker-resources-only',backend:{profile:'docker-input-image-v1',baseImage:f.config.execution.backend!.image,inputImage:digest('SYNTHETIC IMAGE'),manifestDigest:image.manifestDigest,archiveDigest:image.archiveDigest,daemonId:'synthetic-not-an-execution',engineVersion:'29.4.1',platform:'linux/amd64',containerId:'f'.repeat(64)}},
  tests:{passed:pass?1:0,failed:pass?0:1,skipped:0,todo:0,cancelled:0,total:1},testExpectations:{profile:'node-required-leaves-v1',policyDigest:expectationDigest(plan.config.gates[gateId].testExpectations!),state:pass?'SATISFIED':'UNSATISFIED',expected:1,matched:pass?1:0,unmet:pass?[]:[{index:0,reason:'NON_PASSING'}]},
  log:'SYNTHETIC_METADATA_UNIT_TEST_NO_GATE_EXECUTION',nodeVersion:process.version,capturedAt:stamp});
 if(reference){
  const release=await f.store.acquire(c.id);try{
   const{state:s}=await f.store.read(c.id),active={id:randomUUID(),gateId,reservedAt:stamp};
   await f.store.writeState(c.id,{...s,revision:s.revision+1,active},s.revision);
   const before=await observeInputs(f.workspace,f.configPath,c.snapshotPolicy!,undefined,c.configDigest);
   const record:Omit<ObservationRecord,'integrityDigest'>={schemaVersion:1,recordType:'verifier-input-observation',id:randomUUID(),taskId:c.id,contractDigest:c.integrityDigest,evidenceId:id,before,after:structuredClone(before),afterPlan:{state:'MATCH',planDigest:c.planDigest,reason:null}};
   tweak?.(record);const observationId=await f.store.saveObservation(c.id,record);
   const{state:n}=await f.store.read(c.id);await f.store.writeState(c.id,{...n,revision:n.revision+1,active:null,attempts:[...n.attempts,{id:active.id,gateId,evidenceId:id,observationId}]},n.revision);
  }finally{await release();}
 }
 return id;
}

test('required project Gates are strict named pinned tests; task selection cannot drop minimum or inject policy',async()=>{
 const f=await fixture();try{
  for(const p of [{profile:'wrong',requiredGateIds:['unit']},{profile:'required-test-gates-v1',requiredGateIds:[]},{profile:'required-test-gates-v1',requiredGateIds:['unit','unit']},{profile:'required-test-gates-v1',requiredGateIds:['absent']},{profile:'required-test-gates-v1',requiredGateIds:['unit'],waive:true}])assert.throws(()=>validateConfig({...f.config,taskGatePolicy:p}));
  for(const field of ['testExpectations','testInputs'] as const){const c=structuredClone(f.config);delete c.gates.unit[field];assert.throws(()=>validateConfig(c));}
  f.config.gates.other=structuredClone(f.config.gates.unit);await f.save();
  await assert.rejects(createTask(f.context,{...input(),id:'drop',gateIds:['other'],acceptancePolicy:undefined}),/INVALID_TASK_INPUT|REQUIRED_TASK_GATES_MISSING/);
  const {acceptancePolicy:_,...plain}=input();await assert.rejects(createTask(f.context,{...plain,id:'missing',gateIds:['other']}),/REQUIRED_TASK_GATES_MISSING/);await assert.rejects(fs.stat(f.store.location('missing')));
  await assert.rejects(createTask(f.context,{...input(),id:'inject',taskGatePolicy:{}}),/INVALID_TASK_INPUT/);
  await assert.rejects(taskReview(f.context,f.c.id),/PLAN_DRIFT/);
 }finally{await f.archive('minimum-gates');}
});
test('handoff starts incomplete and never adopts an unreferenced synthetic PASS',async()=>{
 const f=await fixture();try{await metadata(f,f.c,'unit',false);const h=await f.report();assert.equal(h.status,'INCOMPLETE');assert.ok(h.reasonCodes.includes('LATEST_GATE_NOT_PASS'));assert.equal(h.gates[0].evidenceId,null);assert.equal(h.acceptance?.criteria[0].recordedGateCoverage,'INCOMPLETE');}finally{await f.archive('no-adoption');}
});
test('pending Gate attempt is not a run link, even if a loose run UUID exactly matches and an older committed PASS exists',async()=>{
 const f=await fixture();try{
  const previous=await metadata(f),collision=await metadata(f,f.c,'unit',false),{state}=await f.store.read(f.c.id);
  await f.store.writeState(f.c.id,{...state,revision:state.revision+1,active:{id:collision,gateId:'unit',reservedAt:new Date().toISOString()}},state.revision);
  const lock=await new Store(f.state).acquire(digest(f.workspace),collision);try{
   const h=await f.report();assert.equal(h.status,'INCOMPLETE');assert.equal(h.gates[0].evidenceId,previous);assert.equal(h.task.pendingGateAttempt,collision);
   assert.deepEqual(h.pendingInvestigation,{basis:'GATE_RUN_NOT_BOUND',target:null});assert.equal(h.currentInputs.capturedAt,null);
   const text=formatHandoff(h);assert.match(text,/Gate 예약 ID는 run ID가 아닙니다/);assert.ok(!text.includes('veyrix2 harness diagnose --id'));
   assert.ok(text.includes('OPERATION_PENDING'));assert.ok(text.includes('ALL_LATEST_PASS'));assert.ok(text.includes(previous));assert.throws(()=>encodeReview(h),/PENDING_REVIEW_NOT_PORTABLE/);
  }finally{await lock?.();}
 }finally{await f.archive('attempt-run-collision');}
});

// Current publication protocol: the test observer can see run IDs; handoff cannot borrow that authority.
for(const cut of ['intent-published','result-before-reference'] as const)test(`interrupted task Gate: ${cut} retains reservation without manufacturing a run link`,async t=>{
 const f=await nativeFixture();try{
  await f.save();const ctx={workspace:f.workspace,stateRoot:f.state},store=new TaskStore(f.state,f.workspace);
  const {acceptancePolicy:_,...plain}=input();const c=await createTask({...ctx,configPath:f.configPath},plain);await approveTask(ctx,c.id,c.integrityDigest);
  const publish=TaskStore.prototype.writeState;let injected=false;
  t.mock.method(TaskStore.prototype,'writeState',async function(this:TaskStore,...args:Parameters<TaskStore['writeState']>){
   if(cut==='result-before-reference'&&args[1].attempts.length){injected=true;throw Error('fixture: task reference not published');}
   await publish.call(this,...args);
   if(cut==='intent-published'&&args[1].active){injected=true;throw Error('fixture: task intent published, reply lost');}
  });
  await assert.rejects(runTask(ctx,c.id),/TASK_NEEDS_RECONCILIATION/);assert.equal(injected,true);t.mock.restoreAll();
  const runs=await fs.readdir(path.join(f.state,'runs')).catch((e:NodeJS.ErrnoException)=>{if(e.code==='ENOENT')return [];throw e;});
  assert.equal(runs.length,cut==='intent-published'?0:1);if(runs.length)assert.equal((await new Store(f.state).read(runs[0])).status,'ACTUAL_PASS');
  const before=await store.read(c.id),h=await taskHandoff({...ctx,taskId:c.id,currentInputs:'not-observed'});
  assert.ok(before.state.active);assert.equal(h.task.pendingGateAttempt,before.state.active.id);assert.equal(h.task.attemptsUsed,1);assert.equal(h.gates[0].evidenceId,null);
  assert.equal(h.status,'INCOMPLETE');assert.deepEqual(h.pendingInvestigation,{basis:'GATE_RUN_NOT_BOUND',target:null});assert.equal(await store.locked(c.id),true);assert.deepEqual(await store.read(c.id),before);
 }finally{await f.clean();}
});

test('export-review refuses pending or incomplete task without emitting importable bytes; observation must be explicit',async()=>{
 const f=await fixture();try{
  const args=[cli,'task','export-review','--workspace',f.workspace,'--state-dir',f.state,'--id',f.c.id];
  const rejects=(extra:string[],reason:string)=>assert.rejects(exec(process.execPath,[...args,...extra]),(e:any)=>e.code===2&&e.stdout===''&&e.stderr.includes(reason));
  await rejects([],'EXPORT_REQUIRES_INPUT_OBSERVATION');await rejects(['--current-inputs','observe'],'REVIEW_INPUTS_REQUIRED');
  await metadata(f);const release=await f.store.acquire(f.c.id);try{await rejects(['--current-inputs','observe'],'PENDING_REVIEW_NOT_PORTABLE');}finally{await release();}
 }finally{await f.archive('export-refused');}
});
test('export-review reports delivery failure if the packet or pin cannot be written',async()=>{
 const f=await fixture();try{
  await metadata(f);const args=[cli,'task','export-review','--workspace',f.workspace,'--state-dir',f.state,'--id',f.c.id,'--current-inputs','observe'];
  const full=await fs.open('/dev/full','w');try{
   const packetFailed=spawnSync(process.execPath,args,{stdio:['ignore',full.fd,'pipe'],encoding:'utf8',timeout:60000});
   assert.equal(packetFailed.stderr.trim(),'["REVIEW_OUTPUT_FAILED"]');assert.equal(packetFailed.status,2);
   const pinFailed=spawnSync(process.execPath,args,{stdio:['ignore','pipe',full.fd],encoding:'utf8',timeout:60000});
   assert.equal(JSON.parse(pinFailed.stdout).format,'vh-detached-review-v1');assert.equal(pinFailed.status,2);
  }finally{await full.close();}
 }finally{await f.clean();}
});
test('local review can succeed without a scoped required artifact; detached v1 cannot',async()=>{
 const f=await fixture();try{
  const c=await createTask(f.context,{...input(),id:'without-file',declaredModifyPaths:[]});await approveTask(f.context,c.id,c.integrityDigest);await metadata(f,c);
  const h=await taskHandoff({workspace:f.workspace,stateRoot:f.state,taskId:c.id,currentInputs:'observe'});
  assert.equal(h.status,'REVIEW_INPUTS_AVAILABLE');assert.deepEqual(h.gates[0].scopedRequiredFiles,[]);assert.throws(()=>encodeReview(h),/MATCHED_REVIEW_FILES_REQUIRED/);
 }finally{await f.archive('missing-portable-file');}
});
test('matched reference metadata gives review inputs, never truth/FRESH/completion, and does not mutate state',async()=>{
 const f=await fixture();try{
  await metadata(f);const p=path.join(f.store.location(f.c.id),'state.json'),bytes=await fs.readFile(p),h=await f.report();
  assert.deepEqual(h.pendingInvestigation,{basis:'NO_PENDING_RESERVATION',target:null});assert.equal(h.status,'REVIEW_INPUTS_AVAILABLE',JSON.stringify(h));assert.equal(h.executionInputAgreement,'MATCHED_RECORDED_INPUTS');assert.equal(h.currentInputs.comparison,'MATCHED_OBSERVATIONS');
  assert.deepEqual(h.gates[0].window,{before:'MATCHED_MANIFEST',after:'MATCHED_MANIFEST',planAfter:'MATCH'});
  assert.equal(h.claimTruth,'NOT_ESTABLISHED');assert.equal(h.completion,'UNAVAILABLE');assert.equal(h.freshness,'UNKNOWN');assert.equal(h.recordConsistency,'MATCHED_RECORD_READS');assert.ok(!JSON.stringify(h).includes('SYNTHETIC_METADATA_UNIT_TEST_NO_GATE_EXECUTION'));
  const{integrityDigest,...body}=h;assert.equal(digest(body),integrityDigest);assert.deepEqual(await fs.readFile(p),bytes);assert.match(formatHandoff(h),/완료 승인 아님/);
  await stopTask(f.context,f.c.id);const stopped=await f.report();assert.equal(stopped.status,'REVIEW_INPUTS_AVAILABLE');assert.equal(stopped.task.stopRequested,true);
 }finally{await f.archive('matched');}
});
for(const side of ['before','after','both'] as const)test(`equal current bytes do not erase recorded Gate window mismatch (${side})`,async()=>{
 const f=await fixture();try{
  await metadata(f,f.c,'unit',true,true,r=>{
   for(const s of side==='both'?['before','after'] as const:[side])r[s].entries.find(e=>e.path==='src/value.mjs')!.contentDigest=byteDigest(Buffer.from('export const value=2;'));
  });
  const h=await f.report();assert.equal(h.status,'INCOMPLETE');assert.ok(h.reasonCodes.includes('GATE_WINDOW_INPUTS_DIFFER'));assert.equal(h.currentInputs.comparison,'MATCHED_OBSERVATIONS');
  assert.equal(h.gates[0].window.before,side==='after'?'MATCHED_MANIFEST':'DIFFERS_FROM_MANIFEST');
  assert.equal(h.gates[0].window.after,side==='before'?'MATCHED_MANIFEST':'DIFFERS_FROM_MANIFEST');
  assert.ok((await f.report('not-observed')).reasonCodes.includes('GATE_WINDOW_INPUTS_DIFFER'));
 }finally{await f.archive('window-diff-'+side);}
});
test('unready window observations are unknown, not a known input change',async()=>{
 const f=await fixture();try{
  await metadata(f,f.c,'unit',true,true,r=>{r.after.issues.push('OBSERVATION_CANCELLED');});
  const h=await f.report();assert.equal(h.status,'INCOMPLETE');assert.ok(h.reasonCodes.includes('GATE_WINDOW_INPUTS_UNOBSERVED'));
  assert.ok(!h.reasonCodes.includes('GATE_WINDOW_INPUTS_DIFFER'));assert.equal(h.gates[0].window.after,'UNOBSERVED');
 }finally{await f.archive('window-unobserved');}
});
for(const state of ['CHANGED','UNKNOWN','WRONG_DIGEST'] as const)test(`current matching plan does not replace historical post-Gate plan (${state})`,async()=>{
 const f=await fixture();try{
  await metadata(f,f.c,'unit',true,true,r=>{
   r.afterPlan=state==='WRONG_DIGEST'?{state:'MATCH',reason:null,planDigest:digest('not the approved plan')}:{state,reason:'PLAN_DRIFT',planDigest:null};
  });
  const h=await f.report();assert.equal(h.status,'INCOMPLETE');assert.equal(h.currentInputs.comparison,'MATCHED_OBSERVATIONS');
  assert.equal(h.gates[0].window.planAfter,state==='CHANGED'?'CHANGED':'UNKNOWN');
  assert.ok(h.reasonCodes.includes(state==='CHANGED'?'GATE_WINDOW_PLAN_CHANGED':'GATE_WINDOW_PLAN_UNCONFIRMED'));
 }finally{await f.archive('window-plan-'+state);}
});
test('post-run source change invalidates review-input match while historical PASS remains',async()=>{
 const f=await fixture();try{await metadata(f);await f.put('src/value.mjs','export const value=2;');const h=await f.report();assert.equal(h.status,'INCOMPLETE');assert.equal(h.currentInputs.comparison,'CHANGED');assert.ok(h.reasonCodes.includes('CURRENT_INPUTS_DIFFER'));assert.equal(h.gates[0].status,'ACTUAL_PASS');}finally{await f.archive('changed');}
});
test('records-only review identifies scoped required file bytes from the latest Gate copy, not current bytes or earlier PASS',async()=>{
 const f=await fixture();try{
  const first=await metadata(f);const p=path.join(f.workspace,'src/value.mjs'),initial=byteDigest(await fs.readFile(p));
  await f.put('src/value.mjs','revised document bytes');const latest=await metadata(f,f.c,'unit',true,false),executed=byteDigest(await fs.readFile(p));
  assert.notEqual(first,latest);assert.notEqual(initial,executed);await f.put('src/value.mjs','not the captured bytes');
  await f.put('extra.txt','not in the contract');const h=await f.report('not-observed');assert.equal(h.gates[0].evidenceId,latest);
  assert.equal(h.gates[0].status,'ACTUAL_FAIL');assert.deepEqual(h.gates[0].scopedRequiredFiles,[{path:'src/value.mjs',materializedDigest:executed}]);
  assert.equal(h.currentInputs.capturedAt,null);assert.equal(h.status,'INCOMPLETE');assert.match(formatHandoff(h),new RegExp(executed));
 }finally{await f.archive('materialized-file-bytes');}
});
test('no referenced manifest means no file digest, even when current required bytes are visible',async()=>{
 const f=await fixture();try{
  const h=await f.report();assert.ok(h.currentInputs.requiredFiles.find(e=>e.path==='src/value.mjs')?.digest);
  assert.deepEqual(h.gates[0].scopedRequiredFiles,[{path:'src/value.mjs',materializedDigest:null}]);
 }finally{await f.archive('no-materialized-file-bytes');}
});
test('different latest Gate input observations cannot combine into a matched review set',async()=>{
 const f=await fixture();try{
  f.config.gates.second=structuredClone(f.config.gates.unit);await f.save();const c=await createTask(f.context,{...input(),id:'two',gateIds:['unit','second']});await approveTask(f.context,c.id,c.integrityDigest);
  await metadata(f,c);await f.put('src/value.mjs','export const value=2;');await metadata(f,c,'second');
  const h=await taskHandoff({workspace:f.workspace,stateRoot:f.state,taskId:c.id,currentInputs:'observe'});assert.equal(h.executionInputAgreement,'DIFFERENT_RECORDED_INPUTS');assert.ok(h.reasonCodes.includes('GATES_USED_DIFFERENT_INPUTS'));assert.equal(h.status,'INCOMPLETE');
 }finally{await f.archive('different-gates');}
});
test('latest failed record wins over earlier PASS; outside-scope changes are not silently approved',async()=>{
 const f=await fixture();try{
  await metadata(f);await f.put('test/unapproved.txt','later');await metadata(f,f.c,'unit',true,false);const h=await f.report();
  assert.equal(h.gates[0].status,'ACTUAL_FAIL');assert.ok(h.reasonCodes.includes('LATEST_GATE_NOT_PASS'));assert.ok(h.reasonCodes.includes('BASELINE_CHANGES_OUTSIDE_DECLARED_SCOPE'));
 }finally{await f.archive('latest-outside');}
});
test('record-only handoff never parses current config or scans source; requested drift fails closed',async()=>{
 const f=await fixture();try{
  await metadata(f);await fs.writeFile(f.configPath,'DO NOT PARSE OR FOLLOW CHANGED SCOPES');await fs.rename(path.join(f.workspace,'src'),path.join(f.root,'source-not-in-workspace'));
  const h=await f.report('not-observed');assert.equal(h.gates[0].status,'ACTUAL_PASS');assert.equal(h.currentInputs.capturedAt,null);assert.ok(h.reasonCodes.includes('CURRENT_INPUTS_NOT_REQUESTED'));
  assert.ok((await f.report()).reasonCodes.includes('PLAN_DRIFT'));
 }finally{await f.archive('record-only');}
});
for(const kind of ['task','workspace'] as const)test(`pending ${kind} barrier prevents handoff source observation and remains byte-identical`,async()=>{
 const f=await fixture();try{
  await metadata(f);const core=new Store(f.state),release=kind==='task'?await f.store.acquire(f.c.id):(await core.acquire(digest(f.workspace),randomUUID()))!;
  await fs.writeFile(f.configPath,'MUST NOT READ WHILE PENDING');const before=await fs.readFile(path.join(f.store.location(f.c.id),'state.json'));
  const h=await f.report();assert.deepEqual(h.pendingInvestigation,{basis:'BARRIER_WITHOUT_RESERVATION',target:null});assert.equal(h.currentInputs.capturedAt,null);assert.ok(h.reasonCodes.includes('UNRESOLVED_OPERATION_OR_BARRIER'));assert.deepEqual(await fs.readFile(path.join(f.store.location(f.c.id),'state.json')),before);await release();
 }finally{await f.archive('barrier-'+kind);}
});
test('a session alone defers current input observation for its task and other tasks in the workspace',async()=>{
 const f=await localFixture();try{
  const a=await f.create('editing'),b=await f.create('review');await f.approve(a);await f.approve(b);
  const report=(taskId:string)=>taskHandoff({workspace:f.workspace,stateRoot:f.state,taskId,currentInputs:'observe'});
  const owner=await openLocalSession(f.context,a.id,a.integrityDigest,await f.host());
  try{
   for(const id of [a.id,b.id]){
    const h=await report(id);assert.deepEqual(h.barriers,{taskOperation:false,workspace:'ABSENT',session:'PRESENT'});
    assert.equal(h.pendingInvestigation.basis,'BARRIER_WITHOUT_RESERVATION');assert.equal(h.currentInputs.capturedAt,null);
    assert.ok(h.reasonCodes.includes('CURRENT_INPUTS_NOT_OBSERVED_WHILE_PENDING'));assert.equal(h.status,'INCOMPLETE');
   }
   await fs.writeFile(f.configPath,'do not parse while the session is recorded');
   assert.ok(!(await report(a.id)).reasonCodes.includes('PLAN_DRIFT'));
  }finally{await f.save();await closeLocalSession(f.context,a.id,owner);}
  assert.ok((await report(b.id)).currentInputs.capturedAt);
 }finally{await f.clean();}
});
test('handoff catches state/stop changes during reads without asserting atomicity',async t=>{
 const f=await fixture();try{await metadata(f);const original=Store.prototype.readWithManifest;let count=0;t.mock.method(Store.prototype,'readWithManifest',async function(this:Store,id:string){const r=await original.call(this,id);if(++count===3)await f.store.stop(f.c.id);return r;});
  const h=await f.report('not-observed');assert.equal(h.recordConsistency,'CHANGED_DURING_READ');assert.deepEqual(h.pendingInvestigation,{basis:'HANDOFF_RECORDS_CHANGED',target:null});assert.ok(h.reasonCodes.includes('HANDOFF_RECORDS_CHANGED'));assert.throws(()=>encodeReview(h),/REVIEW_RECORDS_UNSTABLE/);
 }finally{await f.archive('concurrent-stop');}
});
test('handoff resamples latest Gate window records even when headline status is unchanged',async t=>{
 const f=await fixture();try{
  await metadata(f);const {state}=await f.store.read(f.c.id);
  const file=path.join(f.store.location(f.c.id),'observations',state.attempts[0].observationId!+'.json');
  const original=TaskStore.prototype.observation;let count=0;
  t.mock.method(TaskStore.prototype,'observation',async function(this:TaskStore,c:TaskContract,a:Parameters<TaskStore['observation']>[1]){
   if(++count===3){
    const {integrityDigest:_,...record}=JSON.parse(await fs.readFile(file,'utf8')) as ObservationRecord;
    record.after.capturedAt=new Date(Date.parse(record.after.capturedAt)+1).toISOString();
    await fs.writeFile(file,JSON.stringify({...record,integrityDigest:digest(record)}));
   }
   return original.call(this,c,a);
  });
  const h=await f.report('not-observed');assert.equal(h.recordConsistency,'CHANGED_DURING_READ');
  assert.ok(h.reasonCodes.includes('HANDOFF_RECORDS_CHANGED'));assert.equal(h.gates[0].status,'ACTUAL_PASS');
 }finally{await f.archive('window-record-changed');}
});
for(const fault of ['missing','mode','manifest'] as const)test(`handoff rejects ${fault} referenced evidence rather than discovering an older result`,async()=>{
 const f=await fixture();try{
  const id=await metadata(f),dir=path.join(f.state,'runs',id);
  if(fault==='missing')await fs.rename(path.join(dir,'evidence.json'),path.join(dir,'original.json'));
  if(fault==='mode')await fs.chmod(path.join(dir,'evidence.json'),0o644);
  if(fault==='manifest')await fs.writeFile(path.join(dir,'input-manifest.json'),'{}');
  await assert.rejects(f.report());
 }finally{await f.archive('corrupt-'+fault);}
});
test('rechecksummed manifest entries cannot borrow an unchanged observation digest to match current source',async()=>{
 const f=await fixture();try{
  const id=await metadata(f),dir=path.join(f.state,'runs',id),mp=path.join(dir,'input-manifest.json'),ep=path.join(dir,'evidence.json');
  const m=JSON.parse(await fs.readFile(mp,'utf8'));m.entries.find((e:any)=>e.path==='src/value.mjs').digest=digest('DIFFERENT_EXECUTED_BYTES');await fs.writeFile(mp,JSON.stringify(m));
  const e=JSON.parse(await fs.readFile(ep,'utf8'));delete e.integrityDigest;e.execution.backend.manifestDigest=digest(m);await fs.writeFile(ep,JSON.stringify({...e,integrityDigest:digest(e)}));
  const h=await f.report();assert.equal(h.currentInputs.comparison,'CHANGED');assert.equal(h.status,'INCOMPLETE');
 }finally{await f.archive('manifest-identity');}
});
test('old plans lacking the project floor are not silently promoted by handoff',async()=>{
 const f=await fixture();try{
  delete f.config.taskGatePolicy;await f.save();const c=await createTask(f.context,{...input(),id:'legacy'});await approveTask(f.context,c.id,c.integrityDigest);await metadata(f,c);
  const h=await taskHandoff({workspace:f.workspace,stateRoot:f.state,taskId:c.id,currentInputs:'observe'});assert.ok(h.reasonCodes.includes('PROJECT_GATE_FLOOR_NOT_DECLARED'));assert.equal(h.status,'INCOMPLETE');
 }finally{await f.archive('legacy-floor');}
});
test('current reviewed leaf count is checked independently of self-consistent synthetic PASS metadata',async()=>{
 const f=await fixture();try{
  f.config.gates.unit.testExpectations!.requiredPaths.push(['not-observed']);await f.save();const c=await createTask(f.context,{...input(),id:'wrong-leaves'});await approveTask(f.context,c.id,c.integrityDigest);await metadata(f,c);
  const h=await taskHandoff({workspace:f.workspace,stateRoot:f.state,taskId:c.id,currentInputs:'observe'});assert.equal(h.status,'INCOMPLETE');assert.ok(h.reasonCodes.includes('TASK_TEST_POLICY_MISMATCH'));
 }finally{await f.archive('leaf-count');}
});
test('handoff clones the exact four-field request before awaiting records',async()=>{
 const f=await fixture();try{
  const request={workspace:f.workspace,stateRoot:f.state,taskId:f.c.id,currentInputs:'not-observed' as const},promise=taskHandoff(request);request.taskId='different';
  assert.equal((await promise).taskId,f.c.id);
 }finally{await f.archive('clone');}
});

test('compiled handoff CLI is strict read-only with exit zero meaning report delivery, not completion',async()=>{
 const f=await fixture();try{
  const args=[cli,'task','handoff','--workspace',f.workspace,'--state-dir',f.state,'--id',f.c.id,'--json'];
  const h=JSON.parse((await exec(process.execPath,args)).stdout);assert.equal(h.status,'INCOMPLETE');assert.equal(h.completion,'UNAVAILABLE');
  for(const extra of [['--current-inputs','all'],['--adopt','true'],['--reset','true'],['--yes']])await assert.rejects(exec(process.execPath,[...args,...extra]),(e:any)=>e.code===2);
  await assert.rejects(taskHandoff({workspace:f.workspace,stateRoot:f.state,taskId:f.c.id,currentInputs:'observe',approved:true} as any),/INVALID_HANDOFF_REQUEST/);
 }finally{await f.archive('cli');}
});
