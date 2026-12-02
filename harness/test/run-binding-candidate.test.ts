/** Protocol experiment, deliberately NOT a shipped reader/writer. Trusted private fixtures only. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import * as fs from 'node:fs/promises';
import path from 'node:path';
import {fixture} from './helpers.ts';
import {digest} from '../src/config.ts';
import {Store,UUID} from '../src/store.ts';
import {createTask,approveTask} from '../src/tasks.ts';
import {TaskStore} from '../src/task-store.ts';
import {taskHandoff} from '../src/handoff.ts';
import {diagnose} from '../src/diagnose.ts';

async function setup(){
 const f=await fixture();await f.save();const ctx={workspace:f.workspace,stateRoot:f.state};
 const c=await createTask({...ctx,configPath:f.configPath},{id:'candidate',title:'fixture',goal:'check lookup',declaredModifyPaths:[],gateIds:['unit'],maxAttempts:2});await approveTask(ctx,c.id,c.integrityDigest);
 const ts=new TaskStore(f.state,f.workspace),core=new Store(f.state),s=(await ts.read(c.id)).state,runId=randomUUID(),attemptId=randomUUID();
 await ts.writeState(c.id,{...s,revision:s.revision+1,active:{id:attemptId,gateId:'unit',reservedAt:new Date().toISOString()}},s.revision);
 await core.initialize(f.workspace);await core.begin(runId);await core.state(runId,'reserved',c.planDigest);
 const taskDir=ts.location(c.id),runDir=path.join(f.state,'runs',runId),intent=path.join(taskDir,'fixture-intent-'+attemptId+'.json'),run=path.join(runDir,'fixture-owner.json');
 const binding={workspaceId:digest(f.workspace),contractDigest:c.integrityDigest,planDigest:c.planDigest,taskId:c.id,attemptId,gateId:'unit',runId};
 function side(role:'intent'|'owner',b:unknown=binding){const body={format:'fixture-gate-binding-v1',role,binding:b};return {...body,integrityDigest:digest(body)};}
 const publish=(file:string,value:unknown)=>fs.writeFile(file,JSON.stringify(value),{flag:'wx',mode:0o600});
 async function sample(){
  try{
   const {state,contract}=await ts.read(c.id),a=state.active;if(!a)return null;
   const t=JSON.parse(await fs.readFile(path.join(taskDir,'fixture-intent-'+a.id+'.json'),'utf8')),rid=t?.binding?.runId;
   if(typeof rid!=='string'||rid.length!==36||!UUID.test(rid))return null;
   const expected={workspaceId:digest(ctx.workspace),taskId:contract.id,contractDigest:contract.integrityDigest,planDigest:contract.planDigest,attemptId:a.id,gateId:a.gateId,runId:rid};
   if(digest(t)!==digest(side('intent',expected)))return null;
   const owner=JSON.parse(await fs.readFile(path.join(ctx.stateRoot,'runs',rid,'fixture-owner.json'),'utf8'));
   if(digest(owner)!==digest(side('owner',expected)))return null;
   return {id:rid,stamp:digest({state:state.integrityDigest,t,owner,stopped:await ts.stopped(contract)})};
  }catch{return null;}
 }
 const lookup=async(between?:()=>Promise<void>)=>{const one=await sample();await between?.();const two=await sample();return one&&two&&one.stamp===two.stamp?one.id:null;};
 return {...f,ctx,c,ts,core,runId,runDir,taskDir,intent,run,binding,side,publish,lookup};
}
for(const cut of ['neither','intent','owner','both'] as const)test(`candidate publication cut: ${cut}; v1 cannot adopt sidecars`,async()=>{
 const f=await setup();try{
  if(cut==='intent'||cut==='both')await f.publish(f.intent,f.side('intent'));
  if(cut==='owner'||cut==='both')await f.publish(f.run,f.side('owner'));
  const state=await f.ts.read(f.c.id);assert.equal(await f.lookup(),cut==='both'?f.runId:null);
  const h=await taskHandoff({...f.ctx,taskId:f.c.id,currentInputs:'not-observed'});
  assert.equal(h.pendingInvestigation.basis,'GATE_RUN_NOT_BOUND');assert.equal(h.task.attemptsUsed,1);assert.deepEqual(await f.ts.read(f.c.id),state);
  const d=await diagnose({...f.ctx,id:f.runId});assert.equal(d.evidence.state,'ABSENT');assert.equal(d.effectReview.recoveryAuthority,'NONE');
 }finally{await f.clean();}
});
test('candidate rejects correctly re-sealed mismatches on each binding axis, swapped role, version and conflicting create',async()=>{
 const f=await setup();try{
  await f.publish(f.intent,f.side('intent'));await f.publish(f.run,f.side('owner'));
  await assert.rejects(f.publish(f.run,f.side('owner',{...f.binding,attemptId:randomUUID()})),{code:'EEXIST'});
  for(const key of Object.keys(f.binding)){
   const wrong=key.endsWith('Digest')||key==='workspaceId'?digest('wrong'):randomUUID();
   await fs.writeFile(f.run,JSON.stringify(f.side('owner',{...f.binding,[key]:wrong})));assert.equal(await f.lookup(),null,key);
  }
  for(const invalid of [f.side('intent'),{...f.side('owner'),format:'fixture-gate-binding-v2'},{...f.side('owner'),retry:true}]){
   await fs.writeFile(f.run,JSON.stringify(invalid));assert.equal(await f.lookup(),null);
  }
  await fs.writeFile(f.run,'{');assert.equal(await f.lookup(),null);
  await fs.writeFile(f.intent,JSON.stringify(f.side('intent',{...f.binding,runId:'../x'})));assert.equal(await f.lookup(),null);
 }finally{await f.clean();}
});
test('two mutually consistent records cannot borrow a different active attempt; changing records revoke lookup',async()=>{
 const f=await setup();try{
  const wrong={...f.binding,attemptId:randomUUID()};await f.publish(f.intent,f.side('intent',wrong));await f.publish(f.run,f.side('owner',wrong));assert.equal(await f.lookup(),null);
  await fs.writeFile(f.intent,JSON.stringify(f.side('intent')));await fs.writeFile(f.run,JSON.stringify(f.side('owner')));
  assert.equal(await f.lookup(()=>f.ts.stop(f.c.id)),null);
  assert.equal(await f.lookup(()=>fs.rename(f.run,f.run+'.saved')),null);assert.equal((await f.ts.read(f.c.id)).state.attempts.length,0);
 }finally{await f.clean();}
});
test('v1 readers refuse inline schema promotion, not a migration via checksum refresh',async()=>{
 const f=await setup();try{
  const sf=path.join(f.taskDir,'state.json'),rf=path.join(f.runDir,'state.json'),state=JSON.parse(await fs.readFile(sf,'utf8'));
  delete state.integrityDigest;state.active.runId=f.runId;await fs.writeFile(sf,JSON.stringify({...state,integrityDigest:digest(state)}));
  await assert.rejects(f.ts.read(f.c.id),/CORRUPT_TASK_RECORD/);
  const run=JSON.parse(await fs.readFile(rf,'utf8'));await fs.writeFile(rf,JSON.stringify({...run,schemaVersion:2,taskBinding:f.binding}));
  await assert.rejects(diagnose({...f.ctx,id:f.runId}),/CORRUPT_DIAGNOSTIC_RECORD/);
 }finally{await f.clean();}
});
