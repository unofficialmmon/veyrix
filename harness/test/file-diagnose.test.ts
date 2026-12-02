import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {fileURLToPath} from 'node:url';
import {dockerFixture} from './docker-fixture.ts';
import {createTask,approveTask} from '../src/tasks.ts';
import {openLocalSession,closeLocalSession} from '../src/local-session.ts';
import {localProfileDigest} from '../src/local-profile.ts';
import {digest,Rejected} from '../src/config.ts';
import {TaskStore} from '../src/task-store.ts';
import type {TaskState} from '../src/task-store.ts';
import {runCodingFile} from '../src/coding.ts';
import type {CodingContext,FileRequest} from '../src/coding.ts';
import type {FileOperations} from '../pi/native-tools.ts';
import {diagnoseFileOperation} from '../src/file-diagnose.ts';
import {taskHandoff} from '../src/handoff.ts';
import {DockerClient} from '../src/docker-backend.ts';
const exec=promisify(execFile),cli=fileURLToPath(new URL('../dist/src/cli.js',import.meta.url));
const ok=()=>({content:[{type:'text' as const,text:'fixture invoker, not Pi runtime'}]});
async function write(p:FileRequest,ops:FileOperations){await ops.writeFile(p.path,p.content!);return ok();}
async function tree(root:string):Promise<string>{
 const items:unknown[]=[];const visit=async(dir:string)=>{for(const name of(await fs.readdir(dir)).sort()){
  const p=path.join(dir,name),s=await fs.lstat(p);items.push([path.relative(root,p),s.mode]);
  if(s.isDirectory())await visit(p);else if(s.isSymbolicLink())items.push(await fs.readlink(p));else if(s.isFile())items.push((await fs.readFile(p)).toString('base64'));
 }};await visit(root);return digest(items);
}
async function fixture(){
 const f=await dockerFixture();await f.put('src/value.mjs','ORIGINAL-SOURCE');
 f.config.snapshot={profile:'workspace-inputs-v2',readPaths:['src','test'],excludePaths:[],dependencyRoots:[],outputPaths:[]};await f.save();
 const context={workspace:f.workspace,stateRoot:f.state},input={id:'coding',title:'diagnosis',goal:'read-only source operation investigation',declaredModifyPaths:['src'],gateIds:['unit'],maxAttempts:5,
  localPolicy:{profile:'local-operator-v1' as const,maxVerificationMs:30000,attemptWindowMs:10000},codingPolicy:{profile:'pi-coding-v1' as const,writePaths:['src'],maxMutations:5}};
 const contract=await createTask({...context,configPath:f.configPath},input);await approveTask(context,contract.id,contract.integrityDigest,undefined,{channel:'operator-cli',processNonce:randomUUID()});
 const host={host:'pi-cli' as const,frontend:'rpc' as const,version:'1.4.0',sessionId:randomUUID(),processId:process.pid,processNonce:randomUUID(),profileDigest:await localProfileDigest('pi-cli'),coding:{profile:'pi-coding-v1' as const,nativeDigest:digest('unit invoker')}};
 const handle=await openLocalSession(context,contract.id,contract.integrityDigest,host),store=new TaskStore(f.state,f.workspace);
 const coding:CodingContext={...context,taskId:contract.id,contractDigest:contract.integrityDigest,handle,host};
 const call=(invoke=write)=>runCodingFile(coding,'write',{path:'src/value.mjs',content:'SYNTHETIC-SOURCE-NOT-REPORT-CONTENT'},undefined,invoke);
 const options=(operationId:string)=>({...context,taskId:contract.id,operationId});
 const recordPath=(id:string)=>path.join(store.location(contract.id),'file-operations',id+'.json');
 const diagnose=(id:string)=>diagnoseFileOperation(options(id));
 const id=async()=>{const s=(await store.read(contract.id)).state.coding!;return s.active?.id??s.operations.at(-1)!.id;};
 const archive=async(name:string)=>{if(process.env.VH_LOCAL_ARTIFACTS){const dir=path.join(process.env.VH_LOCAL_ARTIFACTS,'file-diagnose-'+name);await fs.mkdir(path.dirname(dir),{recursive:true});await fs.cp(f.root,dir,{recursive:true});}await f.clean();};
 return {...f,context,input,contract,coding,store,call,options,recordPath,diagnose,id,archive};
}
type Fixture=Awaited<ReturnType<typeof fixture>>;
async function orphan(f:Fixture,t:any){
 const original=TaskStore.prototype.writeState;
 t.mock.method(TaskStore.prototype,'writeState',async function(this:TaskStore,id:string,s:TaskState,r:number){if(s.coding?.operations.length)throw Error('test-owned reference fault');return original.call(this,id,s,r);});
 await assert.rejects(f.call(),/TASK_NEEDS_RECONCILIATION/);t.mock.restoreAll();return f.id();
}
async function reseal(p:string,change:(v:any)=>void){const v=JSON.parse(await fs.readFile(p,'utf8'));delete v.integrityDigest;change(v);await fs.writeFile(p,JSON.stringify({...v,integrityDigest:digest(v)}));}

test('completed mutation diagnosis is metadata-only, read-only, and not current source/owner/finish proof',async t=>{
 const f=await fixture();t.mock.method(DockerClient.prototype,'call',()=>{throw Error('no daemon calls');});try{
  await f.call();const id=await f.id();await closeLocalSession(f.context,f.contract.id,f.coding.handle);
  await fs.writeFile(f.configPath,'not valid config; MUST NOT PARSE');await fs.rm(path.join(f.workspace,'src'),{recursive:true});
  const before=await tree(f.state),workspace=await tree(f.workspace),d=await f.diagnose(id);
  assert.deepEqual(d.effectReview,{state:'HISTORICAL_RESULT_RECORDED',basis:'COMMITTED_WRITE_RESULT',recoveryAuthority:'NONE'});
  assert.equal(d.status,'OBSERVED');assert.equal(d.consistency.state,'MATCHED_RECORD_READS');assert.equal(d.reference,'COMMITTED_REFERENCE');assert.equal(d.operationRecord.value?.outcome,'written');
  assert.equal(d.taskOperationLock.state,'ABSENT');assert.equal(d.workspaceLock.state,'ABSENT');assert.equal(d.sessionLease.state,'ABSENT');assert.equal(d.currentFileObservation,'NOT_RUN');
  assert.equal(d.ownerLiveness,'UNKNOWN');assert.equal(d.effectAbsence,'NOT_ESTABLISHED');assert.equal(d.recovery,'MANUAL_DECISION_REQUIRED');assert.equal(d.completion,'UNAVAILABLE');assert.equal(d.freshness,'UNKNOWN');
  assert.ok(!JSON.stringify(d).includes('SYNTHETIC-SOURCE-NOT-REPORT-CONTENT'));assert.ok(!JSON.stringify(d).includes('processNonce'));assert.ok(!JSON.stringify(d).includes('ownerNonce'));assert.ok(!JSON.stringify(d).includes('"pid"'));
  assert.equal(await tree(f.state),before);assert.equal(await tree(f.workspace),workspace);
 }finally{await f.archive('committed');}
});

test('known not-written result retains its cumulative reservation; diagnosis does not refund it',async()=>{
 const f=await fixture();try{
  await f.call(async()=>{throw Error('matching rejected');});const before=await tree(f.state),d=await f.diagnose(await f.id());
  assert.deepEqual(d.effectReview,{state:'HISTORICAL_RESULT_RECORDED',basis:'COMMITTED_NOT_WRITTEN_RESULT',recoveryAuthority:'NONE'});
  assert.equal(d.operationRecord.value?.outcome,'not-written');assert.equal(d.taskState.mutationReservationsUsed,1);assert.equal(d.taskState.verificationChargedMs,0);
  assert.equal(d.effectAbsence,'NOT_ESTABLISHED');assert.equal(await tree(f.state),before);
 }finally{await f.archive('not-written');}
});

test('live durable intent with no record is not a dead owner or absent effect; locks remain usable by its owner',async()=>{
 const f=await fixture();let finish!:()=>void,entered!:()=>void;const ready=new Promise<void>(r=>entered=r),wait=new Promise<void>(r=>finish=r);let running:Promise<unknown>|undefined;
 try{
  running=f.call(async(p,ops)=>{entered();await wait;return write(p,ops);});await ready;const before=await tree(f.state),d=await f.diagnose(await f.id());
  assert.deepEqual(d.effectReview,{state:'EFFECT_UNRESOLVED',basis:'ACTIVE_MUTATION_NO_RESULT',recoveryAuthority:'NONE'});
  assert.equal(d.reference,'ACTIVE_RESERVATION');assert.equal(d.operationRecord.state,'ABSENT');assert.equal(d.operationRecord.value,null);assert.equal(d.taskOperationLock.state,'PRESENT');assert.equal(d.workspaceLock.state,'RECORDED_THIS_OPERATION');
  assert.equal(d.sessionLease.value?.association,'MATCHED_RECORDED_ADMISSION');assert.equal(d.ownerLiveness,'UNKNOWN');assert.equal(d.taskState.mutationReservationsUsed,1);assert.equal(await tree(f.state),before);
 }finally{finish();await running;await f.archive('live');}
});

test('handoff points only to the reserved file investigation; opening it is separate and read-only',async t=>{
 const f=await fixture();try{
  const id=await orphan(f,t);await fs.writeFile(f.recordPath(id),'{}'); // readable intent, unusable orphan result
  const before=await tree(f.state),scope=['--workspace',f.workspace,'--state-dir',f.state];
  const report=[cli,'task','handoff',...scope,'--id',f.contract.id],h=JSON.parse((await exec(process.execPath,[...report,'--json'])).stdout);
  assert.equal(h.status,'INCOMPLETE');assert.deepEqual(h.pendingInvestigation,{basis:'ACTIVE_FILE_RESERVATION',target:{command:'task diagnose',taskId:f.contract.id,operationId:id}});
  assert.match((await exec(process.execPath,report)).stdout,new RegExp(`task diagnose --id ${f.contract.id} --operation ${id}`));
  const target=h.pendingInvestigation.target;
  await assert.rejects(exec(process.execPath,[cli,'task','diagnose',...scope,'--id',target.taskId,'--operation',target.operationId,'--json']),
   (e:any)=>e.code===2&&JSON.parse(e.stdout).operationRecord.state==='INVALID');assert.equal(await tree(f.state),before);
 }finally{await f.archive('handoff-target');}
});

test('changed handoff reads suppress even a recorded file target, without resolving the reservation',async t=>{
 const f=await fixture();try{
  const operationId=await orphan(f,t),original=TaskStore.prototype.locked;let first=true;
  t.mock.method(TaskStore.prototype,'locked',async function(this:TaskStore,id:string){
   const locked=await original.call(this,id);if(first){first=false;await f.store.stop(id);}return locked;
  });
  const h=await taskHandoff({...f.context,taskId:f.contract.id,currentInputs:'not-observed'});
  assert.equal(h.task.pendingFileOperation,operationId);assert.equal(h.recordConsistency,'CHANGED_DURING_READ');
  assert.deepEqual(h.pendingInvestigation,{basis:'HANDOFF_RECORDS_CHANGED',target:null});assert.equal(await f.id(),operationId);
 }finally{await f.archive('handoff-stale-target');}
});

test('known write with failed publication stays active and missing record is never rewritten as not-written',async t=>{
 const f=await fixture();try{
  t.mock.method(TaskStore.prototype,'saveFileOperation',async()=>{throw Error('publication fault');});await assert.rejects(f.call(),/TASK_NEEDS_RECONCILIATION/);t.mock.restoreAll();
  const before=await tree(f.state),d=await f.diagnose(await f.id());assert.equal(d.operationRecord.state,'ABSENT');assert.equal(d.reference,'ACTIVE_RESERVATION');assert.equal(d.workspaceLock.state,'RECORDED_THIS_OPERATION');
  assert.equal(d.effectReview.basis,'ACTIVE_MUTATION_NO_RESULT');assert.equal(await fs.readFile(path.join(f.workspace,'src/value.mjs'),'utf8'),'SYNTHETIC-SOURCE-NOT-REPORT-CONTENT');
  assert.equal(d.taskState.committedMutations,0);assert.equal(d.taskState.mutationReservationsUsed,1);assert.equal(await tree(f.state),before);await assert.rejects(f.call(),/TASK_BUSY_OR_UNRECONCILED/);
 }finally{await f.archive('publication-fault');}
});

test('written orphan is distinguished from a committed reference without adoption, replay or barrier release',async t=>{
 const f=await fixture();try{
  const id=await orphan(f,t),before=await tree(f.state),d=await f.diagnose(id);assert.equal(d.status,'OBSERVED');assert.equal(d.reference,'ACTIVE_RESERVATION');assert.equal(d.operationRecord.value?.outcome,'written');
  assert.deepEqual(d.effectReview,{state:'EFFECT_UNRESOLVED',basis:'MUTATION_RESULT_NOT_COMMITTED',recoveryAuthority:'NONE'});
  assert.equal(d.taskState.committedMutations,0);assert.equal(d.taskState.mutationReservationsUsed,1);assert.equal(d.workspaceLock.state,'RECORDED_THIS_OPERATION');assert.equal(await tree(f.state),before);
  await assert.rejects(closeLocalSession(f.context,f.contract.id,f.coding.handle));await assert.rejects(f.call());
 }finally{await f.archive('orphan');}
});

test('unknown-effect orphan remains unknown even when its envelope/reference bindings are valid',async t=>{
 const f=await fixture();try{const id=await orphan(f,t);await reseal(f.recordPath(id),v=>{v.outcome='unknown';v.after=null;});
  const before=await tree(f.state),d=await f.diagnose(id);assert.equal(d.operationRecord.value?.outcome,'unknown');assert.equal(d.effectReview.basis,'MUTATION_OUTCOME_UNKNOWN');assert.equal(d.reference,'ACTIVE_RESERVATION');assert.equal(d.recovery,'MANUAL_DECISION_REQUIRED');assert.equal(await tree(f.state),before);
 }finally{await f.archive('unknown');}
});

for(const field of ['tool','path','requestDigest','admissionId'] as const)test(`active reservation/record ${field} disagreement blocks diagnosis without repair`,async t=>{
 const f=await fixture();try{const id=await orphan(f,t);await reseal(f.recordPath(id),v=>{v[field]=field==='tool'?'edit':field==='path'?'src/other':field==='admissionId'?randomUUID():digest('mismatch');});
  const before=await tree(f.state),d=await f.diagnose(id);assert.equal(d.operationRecord.state,'INVALID');assert.equal(d.status,'BLOCKED');assert.equal(d.consistency.state,'UNKNOWN');assert.equal(await tree(f.state),before);
 }finally{await f.archive('mismatch-'+field);}
});

for(const kind of ['json','checksum','extra','mode','alias','hardlink','parent-alias','oversize'] as const)test(`invalid orphan ${kind} is INVALID rather than absent or adopted`,async t=>{
 const f=await fixture();try{const id=await orphan(f,t),p=f.recordPath(id);
  if(kind==='json')await fs.writeFile(p,'{');if(kind==='checksum')await fs.writeFile(p,(await fs.readFile(p,'utf8')).replace('written','unknown'));
  if(kind==='extra')await reseal(p,v=>{v.cleanup=true;});if(kind==='mode')await fs.chmod(p,0o644);
  if(kind==='alias'){await fs.rename(p,p+'.real');await fs.symlink(path.basename(p)+'.real',p);}
  if(kind==='hardlink')await fs.link(p,p+'.copy');
  if(kind==='parent-alias'){const dir=path.dirname(p);await fs.rename(dir,dir+'.real');await fs.symlink(dir+'.real',dir);}
  if(kind==='oversize')await fs.writeFile(p,'x'.repeat(1048577));
  const before=await tree(f.state),d=await f.diagnose(id);assert.equal(d.operationRecord.state,'INVALID');assert.equal(d.status,'BLOCKED');assert.equal(d.effectReview.basis,'MUTATION_READS_UNCONFIRMED');assert.equal(await tree(f.state),before);
 }finally{await f.archive('invalid-'+kind);}
});

test('unreferenced UUID never discovers or adopts another operation and reports other recorded workspace owner',async()=>{
 const f=await fixture();let finish!:()=>void,entered!:()=>void;const ready=new Promise<void>(r=>entered=r),wait=new Promise<void>(r=>finish=r);let running:Promise<unknown>|undefined;
 try{running=f.call(async(p,ops)=>{entered();await wait;return write(p,ops);});await ready;const before=await tree(f.state),d=await f.diagnose(randomUUID());
  assert.equal(d.effectReview.state,'INSUFFICIENT_RECORDS');assert.equal(d.effectReview.basis,'MISSING_MUTATION_RECORD');
  assert.equal(d.reference,'UNREFERENCED');assert.equal(d.operationRecord.state,'ABSENT');assert.equal(d.workspaceLock.state,'RECORDED_OTHER_OPERATION');assert.equal(d.workspaceLock.recordedId,await f.id());assert.equal(await tree(f.state),before);
 }finally{finish();await running;await f.archive('other-owner');}
});

test('valid unreferenced result is metadata only and does not become a committed operation',async()=>{
 const f=await fixture();try{
  await f.call();const original=await f.store.fileOperation(f.contract,await f.id()),id=randomUUID();const{integrityDigest:_,...body}=original;await f.store.saveFileOperation(f.contract,{...body,id});
  const before=await tree(f.state),d=await f.diagnose(id);assert.equal(d.effectReview.basis,'MUTATION_RESULT_NOT_COMMITTED');assert.equal(d.reference,'UNREFERENCED');assert.equal(d.operationRecord.state,'PRESENT');assert.equal(d.taskState.committedMutations,1);assert.equal(await tree(f.state),before);
 }finally{await f.archive('unreferenced');}
});

for(const kind of ['task','core','lease'] as const)test(`malformed ${kind} ownership record is not interpreted as lock absence`,async t=>{
 const f=await fixture();try{const id=await orphan(f,t),base=kind==='task'?path.join(f.store.location(f.contract.id),'operation.lock'):path.join(f.state,kind==='core'?'locks':'sessions',digest(f.workspace).slice(7)+'.lock');
  await fs.writeFile(path.join(base,'owner.json'),'{}');const before=await tree(f.state),d=await f.diagnose(id);
  assert.equal((kind==='task'?d.taskOperationLock:kind==='core'?d.workspaceLock:d.sessionLease).state,'INVALID');assert.equal(d.status,'BLOCKED');assert.equal(d.ownerLiveness,'UNKNOWN');assert.equal(await tree(f.state),before);
 }finally{await f.archive('invalid-lock-'+kind);}
});

test('changes during two record reads are explicit and never become an atomic snapshot claim',async t=>{
 const f=await fixture();try{await f.call();const id=await f.id(),original=TaskStore.prototype.read;let n=0;
  t.mock.method(TaskStore.prototype,'read',async function(this:TaskStore,id:string){const value=await original.call(this,id);if(++n===2)await f.store.stop(f.contract.id);return value;});
  const d=await f.diagnose(id);assert.equal(d.status,'BLOCKED');assert.equal(d.consistency.state,'CHANGED_DURING_READ');assert.equal(d.effectReview.basis,'MUTATION_READS_UNCONFIRMED');assert.equal(d.taskState.stopRequested,false);assert.equal(await f.store.stopped(f.contract),true);
 }finally{await f.archive('drift');}
});

test('failed second read preserves first observation as UNKNOWN and does not synthesize success',async t=>{
 const f=await fixture();try{await f.call();const id=await f.id(),original=TaskStore.prototype.read;let n=0;
  t.mock.method(TaskStore.prototype,'read',async function(this:TaskStore,id:string){if(++n===2)throw new Rejected('CORRUPT_TASK_RECORD');return original.call(this,id);});
  const before=await tree(f.state),d=await f.diagnose(id);assert.equal(d.status,'BLOCKED');assert.equal(d.consistency.state,'UNKNOWN');assert.equal(d.consistency.reason,'CORRUPT_TASK_RECORD');assert.equal(d.effectReview.state,'INSUFFICIENT_RECORDS');assert.equal(d.operationRecord.state,'PRESENT');assert.equal(await tree(f.state),before);
 }finally{await f.archive('second-read');}
});

test('API options are strict and cloned before awaits, no new source selectors or authority flags',async()=>{
 const f=await fixture();try{await f.call();const id=await f.id(),input=f.options(id),pending=diagnoseFileOperation(input);input.operationId=randomUUID();input.taskId='other';assert.equal((await pending).operationId,id);
  for(const extra of ['cleanup','retry','adopt','path','fileCheck','configPath','gateId','argv','approval'])await assert.rejects(diagnoseFileOperation({...f.options(id),[extra]:true}),/INVALID_FILE_DIAGNOSIS_REQUEST/);
  for(const operationId of ['../x',id+'\n','',path.join(f.workspace,'src/value.mjs')])await assert.rejects(f.diagnose(operationId),/INVALID_FILE_DIAGNOSIS_REQUEST/);
 }finally{await f.archive('request');}
});

test('diagnosis does not initialize a missing store or bypass corrupt task references/aliases',async()=>{
 const f=await fixture();try{
  const missing=path.join(f.root,'absent');await assert.rejects(diagnoseFileOperation({...f.options(randomUUID()),stateRoot:missing}));await assert.rejects(fs.stat(missing),{code:'ENOENT'});
  await f.call();const id=await f.id(),alias=path.join(f.root,'alias');await fs.symlink(f.state,alias);await assert.rejects(diagnoseFileOperation({...f.options(id),stateRoot:alias}),/UNSUPPORTED_ALIAS/);
  await fs.writeFile(f.recordPath(id),'{}');const before=await tree(f.state);await assert.rejects(f.diagnose(id),/CORRUPT_TASK_RECORD/);assert.equal(await tree(f.state),before);
 }finally{await f.archive('store');}
});

test('stopped tasks remain inspectable without clearing stop, reapproving, or resetting counters',async()=>{
 const f=await fixture();try{await f.call();const id=await f.id();await f.store.stop(f.contract.id);const before=await tree(f.state),d=await f.diagnose(id);
  assert.equal(d.status,'OBSERVED');assert.equal(d.taskState.stopRequested,true);assert.equal(d.taskState.mutationReservationsUsed,1);assert.equal(d.reference,'COMMITTED_REFERENCE');assert.equal(await tree(f.state),before);
 }finally{await f.archive('stopped');}
});

test('another current session is only recorded ownership, not the selected operation owner',async()=>{
 const f=await fixture();try{await f.call();const id=await f.id();await closeLocalSession(f.context,f.contract.id,f.coding.handle);
  const other=await createTask({...f.context,configPath:f.configPath},{...f.input,id:'other-local'});await approveTask(f.context,other.id,other.integrityDigest,undefined,{channel:'operator-cli',processNonce:randomUUID()});
  await openLocalSession(f.context,other.id,other.integrityDigest,{...f.coding.host,sessionId:randomUUID()});
  const before=await tree(f.state),d=await f.diagnose(id);assert.equal(d.sessionLease.value?.association,'OTHER_RECORDED_SESSION');assert.equal(d.sessionLease.value?.taskId,other.id);assert.equal(d.ownerLiveness,'UNKNOWN');assert.equal(await tree(f.state),before);
 }finally{await f.archive('other-session');}
});

test('store overlap and non-coding contracts never acquire diagnosis or mutation authority',async()=>{
 const f=await fixture();try{
  await assert.rejects(diagnoseFileOperation({...f.options(randomUUID()),stateRoot:f.workspace}),/STORE_OVERLAPS_WORKSPACE/);
  const{codingPolicy:_,...legacy}=f.input;await createTask({...f.context,configPath:f.configPath},{...legacy,id:'legacy'});
  const before=await tree(f.state);await assert.rejects(diagnoseFileOperation({...f.options(randomUUID()),taskId:'legacy'}),/CODING_POLICY_REQUIRED/);assert.equal(await tree(f.state),before);
 }finally{await f.archive('no-authority');}
});

test('compiled task diagnose works without TTY; JSON/text are investigation not PASS, mutations/options rejected',async t=>{
 const f=await fixture();try{const id=await orphan(f,t),args=[cli,'task','diagnose','--workspace',f.workspace,'--state-dir',f.state,'--id',f.contract.id,'--operation',id],env={PATH:process.env.PATH,HOME:f.root,TMPDIR:process.env.TMPDIR};
  const before=await tree(f.state),json=JSON.parse((await exec(process.execPath,[...args,'--json'],{env})).stdout);assert.equal(json.recordType,'verifier-file-operation-diagnosis');assert.equal(json.reference,'ACTIVE_RESERVATION');assert.equal(json.operationRecord.value.outcome,'written');
  assert.equal(json.effectReview.recoveryAuthority,'NONE');const text=(await exec(process.execPath,args,{env})).stdout;
  assert.match(text,/0\/OBSERVED는 조사 성공만/);assert.match(text,/EFFECT_UNRESOLVED \/ MUTATION_RESULT_NOT_COMMITTED/);assert.equal(await tree(f.state),before);
  for(const extra of [['--cleanup','true'],['--retry','true'],['--adopt','true'],['--config','anything'],['--file-check','read-only'],['--gate','unit']])await assert.rejects(exec(process.execPath,[...args,...extra,'--json'],{env}),(e:any)=>e.code===2&&JSON.parse(e.stdout).reasonCodes[0]==='INVALID_CLI_ARGUMENTS');
  await fs.writeFile(f.recordPath(id),'{}');const broken=await tree(f.state);await assert.rejects(exec(process.execPath,[...args,'--json'],{env}),(e:any)=>e.code===2&&JSON.parse(e.stdout).status==='BLOCKED');assert.equal(await tree(f.state),broken);
  await assert.rejects(exec(process.execPath,[cli,'task','diagnose','--id','coding','--json'],{env}),(e:any)=>e.code===2&&JSON.parse(e.stdout).reasonCodes[0]==='FILE_OPERATION_ID_REQUIRED');
 }finally{await f.archive('cli');}
});
