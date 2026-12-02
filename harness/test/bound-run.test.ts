import {test} from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import * as fs from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {fixture} from './helpers.ts';
import {TaskStore} from '../src/task-store.ts';
import {Store} from '../src/store.ts';
import {createTask,approveTask,runTask,taskStatus} from '../src/tasks.ts';
import {bindingFor,ownerRecord,readBoundRun,type RunBinding} from '../src/run-binding.ts';
import {taskHandoff} from '../src/handoff.ts';
import {diagnose} from '../src/diagnose.ts';
import {SessionLeases} from '../src/session-lease.ts';

async function setup(multi=false){
 const f=await fixture();await f.put('test/pass.test.mjs',"import {writeFileSync} from 'node:fs';import {test} from 'node:test';test('ran',()=>writeFileSync('gate-marker','ran'));\n");if(multi)f.config.gates.second=structuredClone(f.config.gates.unit);await f.save();
 const ctx={workspace:f.workspace,stateRoot:f.state},c=await createTask({...ctx,configPath:f.configPath},{id:'bound',title:'v2',goal:'link only',declaredModifyPaths:[],maxAttempts:2,gateIds:multi?['unit','second']:['unit'],runBinding:'task-gate-run-v1'});
 await approveTask(ctx,c.id,c.integrityDigest);const ts=new TaskStore(f.state,f.workspace);
 return {...f,ctx,c,ts,report:()=>taskHandoff({...ctx,taskId:c.id,currentInputs:'not-observed'}),owner:(id:string)=>path.join(f.state,'runs',id,'task-run-owner.json')};
}
test('each selected Gate in a v2 multi-Gate task gets a distinct owner and direct history reference',async()=>{
 const f=await setup(true);try{
  const first=await runTask(f.ctx,f.c.id,'second'),next=await runTask(f.ctx,f.c.id,'unit');assert.equal(first.result.status,'ACTUAL_PASS');assert.equal(next.result.status,'ACTUAL_PASS');assert.notEqual(first.result.evidenceId,next.result.evidenceId);assert.equal(next.task.gatesWithoutLatestPass.length,0);
 }finally{await f.clean();}
});
test('bound handoff suppresses a once-matched owner lost during the second record sample',async t=>{
 const f=await setup();try{
  const s=(await f.ts.read(f.c.id)).state,id=randomUUID(),active={id:randomUUID(),gateId:'unit',boundRunId:id,reservedAt:new Date().toISOString()};
  await f.ts.writeState(f.c.id,{...s,active,revision:s.revision+1},s.revision);const core=new Store(f.state);await core.beginBound(bindingFor(f.c,active.id,'unit',id));await core.state(id,'reserved',f.c.planDigest);
  const original=SessionLeases.prototype.read;let reads=0;t.mock.method(SessionLeases.prototype,'read',async function(this:SessionLeases,...args:Parameters<SessionLeases['read']>){if(++reads===2)await fs.rename(f.owner(id),f.owner(id)+'.lost');return original.call(this,...args);});
  const h=await f.report();assert.equal(h.recordConsistency,'CHANGED_DURING_READ');assert.equal(h.pendingInvestigation.target,null);assert.equal(h.status,'INCOMPLETE');
 }finally{await f.clean();}
});
test('bound task commits only its own immutable owner; missing historical owner cannot fall back to PASS',async()=>{
 const f=await setup();try{
  assert.equal(f.c.schemaVersion,2);const r=await runTask(f.ctx,f.c.id);assert.equal(r.result.status,'ACTUAL_PASS');
  const id=r.result.evidenceId!,b=bindingFor(f.c,r.attemptId,'unit',id);assert.notEqual(id,r.attemptId);assert.equal((await readBoundRun(f.state,b)).phase,'finished');
  await assert.rejects(new Store(f.state).beginBound(b),{code:'EEXIST'});const original=await fs.readFile(f.owner(id));
  for(const key of Object.keys(b) as (keyof RunBinding)[]){
   const wrong={...b,[key]:key==='gateId'||key==='taskId'?'other':key==='runId'||key==='attemptId'?randomUUID():'sha256:'+'0'.repeat(64)};
   await fs.writeFile(f.owner(id),JSON.stringify(ownerRecord(wrong))+'\n');await assert.rejects(taskStatus(f.ctx,f.c.id,false),/RUN_BINDING_MISMATCH/);
  }
  await fs.writeFile(f.owner(id),original);await fs.chmod(f.owner(id),0o644);await assert.rejects(f.report(),/INVALID_BOUND_RUN_RECORD/);
  await fs.rename(f.owner(id),f.owner(id)+'.lost');await assert.rejects(runTask(f.ctx,f.c.id));assert.equal((await f.ts.read(f.c.id)).state.attempts.length,1);
 }finally{await f.clean();}
});
for(const cut of ['intent-only','collision','partial-owner','owner-no-state','owner-reply-loss','corrupt-before-command','result-before-reference'] as const)test(`production bound writer cut: ${cut}`,async t=>{
 const f=await setup();try{
  const original=Store.prototype.beginBound,publish=Store.prototype.state,commit=TaskStore.prototype.writeState;let injected=false;
  t.mock.method(Store.prototype,'beginBound',async function(this:Store,b:RunBinding){
   if(cut==='intent-only'){injected=true;throw Error('fixture after intent');}
   if(cut==='collision'){injected=true;await fs.mkdir(path.dirname(f.owner(b.runId)),{mode:0o700});await fs.writeFile(f.owner(b.runId),'untouched',{mode:0o600});}
   if(cut==='partial-owner'){injected=true;await fs.mkdir(path.dirname(f.owner(b.runId)),{mode:0o700});await fs.writeFile(f.owner(b.runId),'{',{mode:0o600});throw Error('short write');}
   await original.call(this,b);
   if(cut==='owner-no-state'){injected=true;throw Error('owner fsync response lost');}
  });
  t.mock.method(Store.prototype,'state',async function(this:Store,...args:Parameters<Store['state']>){
   await publish.call(this,...args);
   if(cut==='owner-reply-loss'&&args[1]==='reserved'){injected=true;throw Error('reserved fsync response lost');}
   if(cut==='corrupt-before-command'&&args[1]==='dispatching'){injected=true;await fs.writeFile(f.owner(args[0]),'{}');}
  });
  t.mock.method(TaskStore.prototype,'writeState',async function(this:TaskStore,...args:Parameters<TaskStore['writeState']>){
   if(cut==='result-before-reference'&&args[1].attempts.length){injected=true;throw Error('commit fault');}await commit.call(this,...args);
  });
  await assert.rejects(runTask(f.ctx,f.c.id),/TASK_NEEDS_RECONCILIATION/);assert.ok(injected);t.mock.restoreAll();
  const before=await f.ts.read(f.c.id),a=before.state.active!,id=a.boundRunId!,h=await f.report();assert.equal(h.task.attemptsUsed,1);assert.equal(h.status,'INCOMPLETE');assert.equal(h.gates[0].evidenceId,null);
  if(['owner-reply-loss','result-before-reference'].includes(cut)){
   assert.deepEqual(h.pendingInvestigation,{basis:'MATCHED_GATE_RESERVATION',target:{command:'diagnose',runId:id}});assert.equal((await diagnose({...f.ctx,id})).recovery,'MANUAL_DECISION_REQUIRED');
  }else assert.deepEqual(h.pendingInvestigation,{basis:'RUN_BINDING_UNCONFIRMED',target:null});
  if(cut==='collision')assert.equal(await fs.readFile(f.owner(id),'utf8'),'untouched');
  if(cut==='result-before-reference')assert.equal(await fs.readFile(path.join(f.workspace,'gate-marker'),'utf8'),'ran');else await assert.rejects(fs.stat(path.join(f.workspace,'gate-marker')),{code:'ENOENT'});
  assert.ok(await f.ts.locked(f.c.id));await assert.rejects(runTask(f.ctx,f.c.id),/TASK_BUSY_OR_UNRECONCILED/);assert.deepEqual(await f.ts.read(f.c.id),before);
 }finally{await f.clean();}
});
