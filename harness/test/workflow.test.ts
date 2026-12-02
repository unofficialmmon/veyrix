import {test} from 'node:test';
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {fileURLToPath} from 'node:url';
import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {fixture} from './helpers.ts';
import {createTask,approveTask,runTask} from '../src/tasks.ts';
import {TaskStore} from '../src/task-store.ts';
const exec=promisify(execFile),cli=fileURLToPath(new URL('../dist/src/cli.js',import.meta.url));

test('workflow CLI covers every selected Gate; a draft, barrier, exhausted failure and stop are not admissions',async()=>{
 const f=await fixture();try{
  await f.put('test/pass.test.mjs',"import{test}from'node:test';test('sad',()=>{throw Error('sad')});");await f.save();
  const ctx={workspace:f.workspace,stateRoot:f.state},s=new TaskStore(f.state,f.workspace),c=await createTask({...ctx,configPath:f.configPath},{id:'flow',title:'test',goal:'show dependencies',declaredModifyPaths:[],gateIds:['unit'],maxAttempts:1});
  const args=[cli,'task','workflow','--workspace',f.workspace,'--state-dir',f.state,'--id',c.id];
  const file=path.join(s.location(c.id),'state.json');const view=async()=>{const before=await readFile(file),v=JSON.parse((await exec(process.execPath,[...args,'--json'])).stdout);
   assert.deepEqual(await readFile(file),before);assert.equal(v.executionAuthority,'NONE');assert.equal(v.admission,'NOT_EVALUATED');assert.equal(v.completion,'UNAVAILABLE');return v;};
  assert.equal((await view()).focus,'REVIEW_DRAFT');await approveTask(ctx,c.id,c.integrityDigest);
  const release=await s.acquire(c.id);try{assert.equal((await view()).focus,'INSPECT_BARRIER');}finally{await release();}
  await runTask(ctx,c.id);const v=await view();assert.equal(v.focus,'REVIEW_EXHAUSTED_ATTEMPTS');assert.equal(v.attemptSlots,0);
  assert.deepEqual(v.nodes.map((n:{id:string})=>n.id),['approval','gate/unit','handoff','human-review']);assert.deepEqual(v.nodes[2].dependsOn,['gate/unit']);
  assert.equal(v.nodes[1].recorded,'ACTUAL_FAIL');assert.equal(v.nodes[3].recorded,'NOT_ASSESSED');assert.ok(v.blockers.includes('LATEST_GATE_NOT_PASS'));
  await s.stop(c.id);assert.equal((await view()).focus,'REVIEW_STOPPED_TASK');assert.match((await exec(process.execPath,args)).stdout,/실행 권한 없음/);
  for(const extra of [['--skip','unit'],['--gate','other'],['--approve','yes'],['--current-inputs','auto']])await assert.rejects(exec(process.execPath,[...args,...extra]),(e:any)=>e.code===2);
 }finally{await f.clean();}
});
