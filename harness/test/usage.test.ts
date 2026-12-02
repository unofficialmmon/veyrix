import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {fileURLToPath} from 'node:url';
import {localFixture} from './local-fixture.ts';
import {createTask,approveTask,taskStatus,stopTask} from '../src/tasks.ts';
import {TaskStore} from '../src/task-store.ts';
import type {TaskState} from '../src/task-store.ts';
import {openLocalSession,closeLocalSession} from '../src/local-session.ts';
import {recordTaskUsage,assertUsageAllowance} from '../src/usage.ts';
import type {UsageContext} from '../src/usage.ts';
import {projectUsageMetadata,usageView,validateUsagePolicy} from '../src/usage-policy.ts';
import type {UsageInput,UsageStopPolicy} from '../src/usage-policy.ts';
import {digest} from '../src/config.ts';
import {createTaskVerifier} from '../src/task-verifier.ts';
import {SessionLeases} from '../src/session-lease.ts';
const exec=promisify(execFile),cli=fileURLToPath(new URL('../dist/src/cli.js',import.meta.url));
const policy={profile:'pi-live-usage-v1' as const,maxSamples:3};
const tokens={input:80,output:10,cacheRead:20,cacheWrite:0,total:110};
const sample=(entryId='entry01'):UsageInput=>({entryId,tokens:{...tokens},reportedCostEstimate:null,stopReason:'stop'});
async function fixture(maxSamples=3,enabled=true,stopPolicy?:UsageStopPolicy){
 const f=await localFixture(),store=new TaskStore(f.state,f.workspace),input={id:'usage',title:'Usage metadata',goal:'observe without billing or model cap claims',declaredModifyPaths:[],gateIds:['unit'],maxAttempts:5,localPolicy:{profile:'local-operator-v1' as const,maxVerificationMs:30000,attemptWindowMs:10000},...(enabled?{usagePolicy:{...policy,maxSamples,...(stopPolicy?{stopPolicy}:{})}}:{})};
 const contract=await createTask(f.context,input);await f.approve(contract);const host=await f.host('pi-cli'),handle=await openLocalSession(f.context,contract.id,contract.integrityDigest,host);
 const context:UsageContext={workspace:f.workspace,stateRoot:f.state,taskId:contract.id,contractDigest:contract.integrityDigest,host,handle};
 const call=(s=sample())=>recordTaskUsage(context,s),status=()=>taskStatus(f.context,contract.id,false);
 const file=(id:string)=>path.join(store.location(contract.id),'host-usage',id+'.json');
 return {...f,store,input,contract,context,call,status,file};
}
const fails=(code:string)=>(e:any)=>e.code===code;

test('metadata projection never inspects content/history/model/diagnostics and avoids cache/reasoning double count',()=>{
 const message:any={role:'assistant',stopReason:'toolUse',usage:{input:80,output:10,cacheRead:20,cacheWrite:0,cacheWrite1h:0,reasoning:6,totalTokens:110,cost:{input:0.1,output:0.2,cacheRead:0.05,cacheWrite:0,total:0.35}}};
 for(const k of ['content','thinking','diagnostics','model','provider','responseId'])Object.defineProperty(message,k,{get(){throw Error('MUST NOT READ '+k);}});
 const m=projectUsageMetadata(message)!;assert.deepEqual(m.tokens,tokens);assert.equal(m.reportedCostEstimate,0.35);assert.equal(m.stopReason,'toolUse');
 assert.equal(projectUsageMetadata({role:'toolResult',get usage(){throw Error('not main assistant');}}),null);
});

test('zero, missing, malformed or inconsistent usage is unknown, not known free billing or token usage',()=>{
 for(const usage of [undefined,{}, {input:0,output:0,cacheRead:0,cacheWrite:0,totalTokens:0},
  {input:80,output:10,cacheRead:20,cacheWrite:0,totalTokens:999},{input:'80',output:10,cacheRead:20,cacheWrite:0,totalTokens:110},
  {input:NaN,output:10,cacheRead:20,cacheWrite:0,totalTokens:110},{input:-1,output:10,cacheRead:20,cacheWrite:0,totalTokens:9}]){
  const m=projectUsageMetadata({role:'assistant',usage})!;assert.equal(m.tokens,null);assert.equal(m.reportedCostEstimate,null);
 }
 for(const cost of [{input:0,output:0,cacheRead:0,cacheWrite:0,total:0},{input:1,output:0,cacheRead:0,cacheWrite:0,total:2},{input:Infinity,output:0,cacheRead:0,cacheWrite:0,total:Infinity}])assert.equal(projectUsageMetadata({role:'assistant',usage:{cost}})!.reportedCostEstimate,null);
 const v=usageView(policy,[]);assert.equal(v.knownTokenSubtotal,null);assert.equal(v.positiveCostEstimateSubtotal,null);assert.equal(v.fullTaskUsage,'UNKNOWN');assert.equal(v.actualBilling,'UNKNOWN');
});

test('policy and state exist only for explicit new local tasks; unsupported ranges/extra control flags reject',async()=>{
 for(const p of [{...policy,maxSamples:0},{...policy,maxSamples:65},{...policy,maxSamples:1.5},{...policy,tokenLimit:100}])assert.throws(()=>validateUsagePolicy(p));
 const f=await fixture(3,false);try{
  assert.equal((await f.status()).usage,undefined);await assert.rejects(f.call(),fails('USAGE_POLICY_REQUIRED'));
  const{localPolicy:_,...nonlocal}=f.input;await assert.rejects(createTask({...f.context,configPath:f.configPath},{...nonlocal,id:'no-local',usagePolicy:policy}),fails('USAGE_REQUIRES_LOCAL_POLICY'));
  const d=await createTask({...f.context,configPath:f.configPath},{...f.input,id:'draft',usagePolicy:policy});const s=await f.store.read(d.id);assert.deepEqual(s.state.usage,{samples:[]});assert.equal(s.state.approval,null);assert.equal(s.state.local?.epoch,0);
 }finally{await f.archive('usage-policy');}
});

test('observations bind task/contract/admission and do not charge Gate, mutation or verification budgets',async()=>{
 const f=await fixture();try{
  const before=(await f.store.read(f.contract.id)).state;const a=await f.call(),r=await f.store.usageRecord(f.contract,a.id!);
  assert.equal(r.origin,'pi-cli-1.4.0-turn-end');assert.equal(r.admissionId,f.context.handle.admissionId);assert.equal(r.hostBindingDigest,f.context.handle.hostBindingDigest);assert.equal(r.sourceKey,digest({sessionId:f.context.host.sessionId,entryId:'entry01'}));
  assert.equal('entryId' in r,false);assert.equal('content' in r,false);assert.equal('provider' in r,false);
  const after=(await f.store.read(f.contract.id)).state;assert.equal(after.revision,before.revision+1);assert.deepEqual(after.local,before.local);assert.deepEqual(after.attempts,before.attempts);assert.deepEqual(after.approval,before.approval);
  const view=await f.status();assert.equal(view.usage?.state,'PARTIAL_HOST_REPORTED');assert.deepEqual(view.usage?.knownTokenSubtotal,tokens);assert.equal(view.usage?.positiveCostEstimateSubtotal,null);assert.equal(view.usage?.actualBilling,'UNKNOWN');assert.equal(view.local?.hostModelUsage,'UNKNOWN');assert.equal(view.completion,'UNAVAILABLE');
 }finally{await f.archive('usage-record');}
});

test('unknown observations count separately; positive host estimates remain estimates, never actual billing',async()=>{
 const f=await fixture();try{
  await f.call();await f.call({...sample('entry02'),tokens:null,reportedCostEstimate:0.25,stopReason:'aborted'});
  const v=(await f.status()).usage!;assert.equal(v.samples,2);assert.equal(v.unknownTokenSamples,1);assert.equal(v.unknownCostEstimateSamples,1);assert.equal(v.positiveCostEstimateSubtotal,0.25);assert.equal(v.fullTaskUsage,'UNKNOWN');assert.equal(v.enforcement,'none');
 }finally{await f.archive('usage-unknown');}
});

test('sample cap is cumulative metadata capacity, not a task/model limit; duplicate events are idempotent',async()=>{
 const f=await fixture(1);try{
  const a=await f.call(),before=(await f.store.read(f.contract.id)).state;assert.deepEqual(await f.call(),{state:'DUPLICATE',id:a.id});
  await assert.rejects(f.call({...sample(),tokens:{...tokens,total:111,output:11}}),fails('USAGE_SOURCE_CHANGED'));
  assert.deepEqual(await f.call(sample('other')),{state:'LIMIT_REACHED',id:null});assert.deepEqual((await f.store.read(f.contract.id)).state,before);
  const v=await f.status();assert.equal(v.phase,'APPROVED');assert.equal(v.usage?.captureLimitReached,true);assert.equal(v.attemptsUsed,0);assert.equal((await fs.readdir(path.dirname(f.file(a.id!)))).length,1);
 }finally{await f.archive('usage-cap');}
});

test('approval/new sessions preserve records, baseline and all counters; native session IDs separate source keys',async()=>{
 const f=await fixture();try{
  await f.call();const before=(await f.store.read(f.contract.id)).state;await f.approve(f.contract);assert.deepEqual((await f.store.read(f.contract.id)).state,before);
  await closeLocalSession(f.context,f.contract.id,f.context.handle);f.context.host=await f.host('pi-cli');f.context.handle=await openLocalSession(f.context,f.contract.id,f.contract.integrityDigest,f.context.host);
  await f.call();const after=(await f.store.read(f.contract.id)).state;assert.equal(after.usage?.samples.length,2);assert.notEqual(after.usage?.samples[0].sourceKey,after.usage?.samples[1].sourceKey);assert.deepEqual(after.approval,before.approval);assert.equal(after.local?.chargedMs,before.local?.chargedMs);
 }finally{await f.archive('usage-sessions');}
});

test('host/session/profile/contract mismatches and authority injection cannot publish observations',async()=>{
 const f=await fixture();try{
  for(const [change,code]of [
   [(c:UsageContext)=>c.contractDigest=digest('wrong'),'TASK_CONTRACT_CHANGED'],[(c:UsageContext)=>c.host.sessionId=randomUUID(),'LOCAL_SESSION_CHANGED'],
   [(c:UsageContext)=>c.handle.admissionId=randomUUID(),'LOCAL_SESSION_CHANGED'],[(c:UsageContext)=>{c.host.profileDigest=digest('wrong');c.handle.hostBindingDigest=digest(c.host);},'LOCAL_PROFILE_CHANGED'],
  ] as const){const c=structuredClone(f.context);change(c);await assert.rejects(recordTaskUsage(c,sample()),fails(code));}
  for(const k of ['approval','maxSamples','taskId','model','path','argv'])await assert.rejects(f.call({...sample(),[k]:true}),fails('INVALID_USAGE_METADATA'));
  await assert.rejects(f.call({...sample(),reportedCostEstimate:0}),fails('INVALID_USAGE_METADATA'));
  assert.equal((await f.store.read(f.contract.id)).state.usage?.samples.length,0);
 }finally{await f.archive('usage-binding');}
});

test('lease mismatch and stopped task reject before publication; metadata capture never probes changed project config',async t=>{
 const f=await fixture();try{
  const original=SessionLeases.prototype.access;t.mock.method(SessionLeases.prototype,'access',async function(this:SessionLeases,...args:Parameters<SessionLeases['access']>){const v=await original.apply(this,args);return v?{...v,contractDigest:digest('other')}:v;});
  await assert.rejects(f.call(),fails('LOCAL_SESSION_CHANGED'));t.mock.restoreAll();
  await fs.writeFile(f.configPath,'MUST NOT PARSE');await f.call();
  await stopTask(f.context,f.contract.id);await assert.rejects(f.call(sample('after-stop')),fails('TASK_STOPPED'));assert.equal((await f.status()).usage?.samples,1);
 }finally{await f.archive('usage-stop');}
});

test('known stop after immutable publication can retain the already observed past metadata',async t=>{
 const f=await fixture();try{
  const original=TaskStore.prototype.saveUsageRecord;t.mock.method(TaskStore.prototype,'saveUsageRecord',async function(this:TaskStore,...args:Parameters<TaskStore['saveUsageRecord']>){await original.apply(this,args);await f.store.stop(f.contract.id);});
  await f.call();const v=await f.status();assert.equal(v.stopRequested,true);assert.equal(v.usage?.samples,1);assert.equal(v.phase,'STOPPED');
 }finally{await f.archive('usage-known-stop');}
});

for(const kind of ['publish','reference'] as const)test(`uncertain usage ${kind} keeps task barrier without adoption, refund or reset`,async t=>{
 const f=await fixture();try{
  if(kind==='publish')t.mock.method(TaskStore.prototype,'saveUsageRecord',async()=>{throw Error('publication fault');});
  else{const original=TaskStore.prototype.writeState;t.mock.method(TaskStore.prototype,'writeState',async function(this:TaskStore,id:string,s:TaskState,r:number){if(s.usage?.samples.length)throw Error('reference fault');return original.call(this,id,s,r);});}
  await assert.rejects(f.call(),fails('TASK_NEEDS_RECONCILIATION'));t.mock.restoreAll();const s=(await f.store.read(f.contract.id)).state;assert.equal(s.usage?.samples.length,0);assert.equal(s.local?.chargedMs,0);assert.equal(await f.store.locked(f.contract.id),true);
  if(kind==='reference'){const files=await fs.readdir(path.dirname(f.file('unused')));assert.equal(files.length,1);assert.equal((await f.store.usageRecord(f.contract,files[0].slice(0,-5))).tokens?.total,110);}
  await assert.rejects(f.call(),fails('TASK_BUSY_OR_UNRECONCILED'));await assert.rejects(closeLocalSession(f.context,f.contract.id,f.context.handle));
 }finally{await f.archive('usage-'+kind+'-fault');}
});

for(const kind of ['json','checksum','mode','alias','hardlink','binding','sum'] as const)test(`referenced ${kind} usage corruption blocks instead of silently returning zero`,async()=>{
 const f=await fixture();try{
  const id=(await f.call()).id!,p=f.file(id);if(kind==='json')await fs.writeFile(p,'{}');if(kind==='mode')await fs.chmod(p,0o644);
  if(kind==='alias'){await fs.rename(p,p+'.real');await fs.symlink(p+'.real',p);}if(kind==='hardlink')await fs.link(p,p+'.link');
  if(['checksum','binding','sum'].includes(kind)){const r=JSON.parse(await fs.readFile(p,'utf8'));delete r.integrityDigest;if(kind==='binding')r.admissionId=randomUUID();else r.tokens.total=111;await fs.writeFile(p,JSON.stringify({...r,integrityDigest:kind==='checksum'?digest('wrong'):digest(r)}));}
  await assert.rejects(f.store.read(f.contract.id));await assert.rejects(f.status());
 }finally{await f.archive('usage-invalid-'+kind);}
});

test('usage state append-only count/reference invariants cannot be reset, replaced or added to old contracts',async()=>{
 const f=await fixture();try{
  await f.call();const s=(await f.store.read(f.contract.id)).state;
  for(const change of [(v:TaskState)=>v.usage!.samples.pop(),(v:TaskState)=>v.usage!.samples[0].id=randomUUID(),(v:TaskState)=>v.usage!.samples.push(v.usage!.samples[0])]){
   const next=structuredClone(s);change(next);next.revision++;await assert.rejects(f.store.writeState(f.contract.id,next,s.revision));assert.deepEqual((await f.store.read(f.contract.id)).state,s);
  }
 }finally{await f.archive('usage-state');}
});

test('input snapshots detach before awaits and metadata source never reads original message content',async()=>{
 const f=await fixture();try{
  const input=sample(),pending=f.call(input);input.entryId='changed';input.tokens!.input=999;input.tokens!.total=1029;const r=await pending;
  const stored=await f.store.usageRecord(f.contract,r.id!);assert.equal(stored.tokens?.input,80);assert.equal(stored.sourceKey,digest({sessionId:f.context.host.sessionId,entryId:'entry01'}));
 }finally{await f.archive('usage-clone');}
});

test('fixed task verifier opts in from immutable contract only, model verify input remains gate ID only',async()=>{
 const f=await fixture();try{
  await closeLocalSession(f.context,f.contract.id,f.context.handle);
  const v=await createTaskVerifier({...f.context,configPath:f.configPath,approvedPlanDigest:f.contract.planDigest,allowedGateIds:['unit'],hostBinding:await f.host('pi-cli')});
  assert.ok(v.observeUsage);assert.deepEqual((await v.verify({gateId:'unit',usagePolicy:{maxSamples:999}})).reasonCodes,['INVALID_REQUEST']);await v.close();
 }finally{await f.archive('usage-verifier');}
});

test('compiled CLI grants only draft observation policy with explicit flag, not model budget or automatic activation',async()=>{
 const f=await fixture();try{
  const args=[cli,'task','create','--workspace',f.workspace,'--state-dir',f.state,'--id','cli-usage','--goal','usage metadata','--usage-profile','pi-live-usage-v1','--trust-profile','local-operator-v1','--json'];
  const r=JSON.parse((await exec(process.execPath,args,{env:{PATH:process.env.PATH,HOME:f.root,TMPDIR:process.env.TMPDIR}})).stdout);assert.equal(r.phase,'DRAFT');assert.equal(r.usage.maxSamples,32);assert.equal(r.usage.state,'UNKNOWN');assert.equal(r.usage.knownTokenSubtotal,null);assert.equal(r.local.epoch,0);
  for(const extra of [['--max-usage-samples','0'],['--max-usage-samples','65']])await assert.rejects(exec(process.execPath,[...args.slice(0,args.indexOf('--id')+1),'other',...args.slice(args.indexOf('--id')+2),...extra]),(e:any)=>e.code===2);
  await assert.rejects(exec(process.execPath,[cli,'task','create','--id','bad','--goal','x','--max-usage-samples','1','--workspace',f.workspace,'--state-dir',f.state,'--json']),(e:any)=>e.code===2);
 }finally{await f.archive('usage-cli');}
});

const stopPolicy=(maxKnownTokens=220):UsageStopPolicy=>({profile:'observed-usage-stop-v1',maxKnownTokens});
test('usage stop policy is explicit strict bounded and cannot waive unknowns',()=>{
 for(const s of [{...stopPolicy(),maxKnownTokens:0},{...stopPolicy(),maxKnownTokens:1.5},{...stopPolicy(),maxKnownTokens:1e13},{...stopPolicy(),maxPositiveCostEstimate:0},{...stopPolicy(),onUnknown:'continue'},{...stopPolicy(),profile:'billing-cap'}])assert.throws(()=>validateUsagePolicy({...policy,stopPolicy:s} as any));
 assert.doesNotThrow(()=>validateUsagePolicy({...policy,stopPolicy:{...stopPolicy(),maxPositiveCostEstimate:0.01}}));
});
for(const [name,limit,metadata,expected] of [
 ['tokens',stopPolicy(110),sample(),'KNOWN_TOKEN_THRESHOLD'],
 ['unknown-tokens',stopPolicy(),{...sample(),tokens:null},'TOKEN_USAGE_UNKNOWN'],
 ['cost',{...stopPolicy(999),maxPositiveCostEstimate:0.2},{...sample(),reportedCostEstimate:0.25},'POSITIVE_COST_ESTIMATE_THRESHOLD'],
 ['unknown-cost',{...stopPolicy(999),maxPositiveCostEstimate:0.2},sample(),'COST_ESTIMATE_UNKNOWN'],
 ['capacity',stopPolicy(999),sample(),'USAGE_SAMPLE_CAP'],
] as const)test(`observed-boundary ${name} commits metadata then permanently stops without budget refunds`,async()=>{
 const f=await fixture(name==='capacity'?1:8,true,limit);try{
  const before=(await f.store.read(f.contract.id)).state,r=await f.call(metadata),after=(await f.store.read(f.contract.id)).state;
  assert.equal(r.stopReason,expected);assert.equal(await f.store.stopped(f.contract),true);assert.equal(await f.store.locked(f.contract.id),false);
  assert.deepEqual(after.attempts,before.attempts);assert.deepEqual(after.local,before.local);assert.equal(after.usage?.samples.length,1);
  const v=await f.status();assert.equal(v.phase,'STOPPED');assert.equal(v.usage?.stopControl?.reason,expected);assert.equal(v.usage?.enforcement,'observed-turn-boundary');assert.equal(v.usage?.actualBilling,'UNKNOWN');
  await assert.rejects(f.call(sample('next')),/TASK_STOPPED/);await assert.rejects(f.approve(f.contract),/TASK_STOPPED/);
  await closeLocalSession(f.context,f.contract.id,f.context.handle);await assert.rejects(openLocalSession(f.context,f.contract.id,f.contract.integrityDigest,await f.host('pi-cli')),/TASK_STOPPED/);
 }finally{await f.archive('usage-stop-'+name);}
});
test('observed threshold accumulates across sessions without resetting the initial baseline',async()=>{
 const f=await fixture(8,true,stopPolicy());try{
  assert.equal((await f.call()).stopReason,undefined);const baseline=(await f.store.read(f.contract.id)).state.approval;
  await closeLocalSession(f.context,f.contract.id,f.context.handle);f.context.host=await f.host('pi-cli');f.context.handle=await openLocalSession(f.context,f.contract.id,f.contract.integrityDigest,f.context.host);
  assert.equal((await f.call()).stopReason,'KNOWN_TOKEN_THRESHOLD');assert.deepEqual((await f.store.read(f.contract.id)).state.approval,baseline);
  assert.equal((await f.status()).usage?.knownTokenSubtotal?.total,220);
 }finally{await f.archive('usage-stop-sessions');}
});
test('stop publication failure after sample commit keeps barrier and derived threshold still denies new work',async t=>{
 const f=await fixture(8,true,stopPolicy(110));try{
  t.mock.method(TaskStore.prototype,'stop',async()=>{throw Error('lost stop publication');});
  await assert.rejects(f.call(),/TASK_NEEDS_RECONCILIATION/);t.mock.restoreAll();
  const {state}=await f.store.read(f.contract.id);assert.equal(state.usage?.samples.length,1);assert.equal(await f.store.locked(f.contract.id),true);assert.equal(await f.store.stopped(f.contract),false);
  await assert.rejects(assertUsageAllowance(f.store,f.contract,state),/TASK_OBSERVED_USAGE_STOP/);
  await assert.rejects(closeLocalSession(f.context,f.contract.id,f.context.handle),/TASK_BUSY_OR_UNRECONCILED/);
 }finally{await f.archive('usage-stop-fault');}
});
test('compiled usage stop flags are draft-only and explicit; malformed or runtime replacement rejects',async()=>{
 const f=await fixture();try{
  const args=[cli,'task','create','--workspace',f.workspace,'--state-dir',f.state,'--id','stop-policy','--goal','observed stop','--usage-profile','pi-live-usage-v1','--trust-profile','local-operator-v1','--usage-stop-profile','observed-usage-stop-v1','--stop-known-tokens','220','--json'];
  const r=JSON.parse((await exec(process.execPath,args)).stdout);assert.equal(r.phase,'DRAFT');assert.equal(r.usage.stopControl.policy.maxKnownTokens,220);assert.equal(r.usage.stopControl.hardBillingCap,false);
  for(const extra of [['--stop-known-tokens','0'],['--usage-stop-profile','unsupported']])await assert.rejects(exec(process.execPath,[cli,'task','create','--workspace',f.workspace,'--state-dir',f.state,'--id','bad','--goal','bad',...extra,'--json']),(e:any)=>e.code===2);
  await assert.rejects(exec(process.execPath,[cli,'task','run','--workspace',f.workspace,'--state-dir',f.state,'--id',f.contract.id,'--stop-known-tokens','999']),(e:any)=>e.code===2);
 }finally{await f.archive('usage-stop-cli');}
});
