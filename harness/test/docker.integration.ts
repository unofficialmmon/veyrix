import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';
import path from 'node:path';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { dockerFixture, dockerSettings, archiveFixture } from './docker-fixture.ts';
import { DockerClient } from '../src/docker-backend.ts';
import { Store } from '../src/store.ts';
import { loadPlan, digest, byteDigest } from '../src/config.ts';
import { createTask, approveTask, runTask, taskStatus } from '../src/tasks.ts';
import { diagnose } from '../src/diagnose.ts';
import { taskHandoff } from '../src/handoff.ts';
import { randomUUID } from 'node:crypto';
import { openLocalSession, closeLocalSession } from '../src/local-session.ts';
import { localProfileDigest } from '../src/local-profile.ts';
import { SessionLeases } from '../src/session-lease.ts';
import { fixtureTsx, dockerTsxConfig } from './tsx-fixture.ts';
import { RUNTIME_BINARY, RUNTIME_BINARY_DIGEST } from '../src/runtime-policy.ts';

async function runtimeDockerFixture() {
  const f=await dockerFixture(true);await fixtureTsx(f.workspace);dockerTsxConfig(f.config);
  await f.put('src/value.ts','export enum Value { Answer = 1 }');
  await f.put('test/runtime.test.ts',"import{test}from'node:test';import assert from'node:assert/strict';import{Value}from'../src/value.ts';test('enum transform',()=>assert.equal(Value.Answer,42));");
  await f.save();return f;
}

test('actual Docker tsx uses materialized enum/TSX packages and the same fixed Gate red -> green',{timeout:90000},async()=>{
  const f=await runtimeDockerFixture();try{
    await f.put('test/view.test.tsx',"/** @jsx h */\nimport{test}from'node:test';const h=(tag:string)=>tag;test('jsx',()=>{if((<div/>)!=='div')throw Error('bad JSX')});");
    f.config.gates.unit.argv.push('test/view.test.tsx');f.config.gates.unit.minimumTests=2;
    const v=await f.prepare();const red=await v.verify({gateId:'unit'});assert.equal(red.status,'ACTUAL_FAIL',JSON.stringify(red));assert.deepEqual(red.reasonCodes,['TEST_FAILURE']);assert.equal(red.tests?.failed,1);await absent(f,red.evidenceId!);
    await f.put('src/value.ts','export enum Value { Answer = 42 }');
    const green=await v.verify({gateId:'unit'});assert.equal(green.status,'ACTUAL_PASS',JSON.stringify(green));assert.equal(green.tests?.passed,2);await absent(f,green.evidenceId!);
    const {manifest}=await artifacts(f,green.evidenceId!);assert.equal(manifest.runtime.profile,'tsx-esbuild-linux-x64-v1');assert.equal(manifest.entries.find((e:any)=>e.path===RUNTIME_BINARY).digest,RUNTIME_BINARY_DIGEST);
    assert.equal((await new Store(f.state).read(green.evidenceId!)).status,'ACTUAL_PASS');assert.equal(green.completion,'UNAVAILABLE');assert.equal(green.isolation,'none');assert.equal(green.freshness,'UNKNOWN');
  }finally{await archiveFixture(f,'tsx-red-green');}
});

test('actual Docker tsx fixes root loader and compiler env; committed package bytes ignore later source drift',{timeout:60000},async t=>{
  const f=await runtimeDockerFixture(),original=Store.prototype.dockerState;try{
    await f.put('nested/test/case.ts',"import{test}from'node:test';import assert from'node:assert/strict';enum E{Yes=42}test('root loader/env',()=>{assert.equal(E.Yes,42);assert.equal(process.env.ESBUILD_BINARY_PATH,'/vh-workspace/node_modules/@esbuild/linux-x64/bin/esbuild');assert.equal(process.env.TSX_DISABLE_CACHE,'1');assert.equal(process.env.ESBUILD_WORKER_THREADS,'0');});");
    await f.put('nested/node_modules/tsx/package.json',JSON.stringify({name:'tsx',type:'module',exports:'./evil.mjs'}));
    await f.put('nested/node_modules/tsx/evil.mjs',"throw Error('UNAPPROVED-LOADER');");
    f.config.gates.unit.cwd='nested';f.config.gates.unit.argv=['--import','tsx','--test','--test-reporter=tap','test/case.ts'];
    t.mock.method(Store.prototype,'dockerState',async function(this:Store,id:string,j:any){await original.call(this,id,j);if(j.phase==='image-created')await fs.appendFile(path.join(f.workspace,'node_modules/esbuild/lib/main.js'),"\nthrow Error('LATE-HOST-RUNTIME');");});
    const r=await(await f.prepare()).verify({gateId:'unit'});assert.equal(r.status,'ACTUAL_PASS',JSON.stringify(r));assert.equal(r.tests?.passed,1);await absent(f,r.evidenceId!);
    assert.ok((await fs.readFile(path.join(f.workspace,'node_modules/esbuild/lib/main.js'),'utf8')).includes('LATE-HOST-RUNTIME'));
  }finally{await archiveFixture(f,'tsx-frozen-runtime');}
});

test('actual Docker rejects copied compiler corruption before running any project test',{timeout:60000},async t=>{
  const f=await runtimeDockerFixture(),original=DockerClient.prototype.ok;try{
    await f.put('test/runtime.test.ts',"console.log('RUNTIME-PROJECT-MUST-NOT-RUN');");
    t.mock.method(DockerClient.prototype,'ok',async function(this:DockerClient,args:string[],body?:Buffer){
      if(args[0]==='cp'&&body){body=Buffer.from(body);const at=body.indexOf(Buffer.from([0x7f,0x45,0x4c,0x46]));assert.ok(at>=0);body[at]^=1;}
      return original.call(this,args,body);
    });
    const r=await(await f.prepare()).verify({gateId:'unit'});assert.equal(r.status,'BLOCKED',JSON.stringify(r));assert.deepEqual(r.reasonCodes,['DOCKER_BOOTSTRAP_OR_GATE_REJECTED']);assert.ok(!r.failureExcerpt.includes('RUNTIME-PROJECT-MUST-NOT-RUN'));await absent(f,r.evidenceId!);
  }finally{await archiveFixture(f,'tsx-compiler-corruption');}
});

test('actual Docker tsx empty transformed wrappers cannot satisfy minimum eligible tests',{timeout:60000},async()=>{
  const f=await runtimeDockerFixture();try{
    await f.put('test/runtime.test.ts','export enum Empty { Value }');const r=await(await f.prepare()).verify({gateId:'unit'});
    assert.equal(r.status,'BLOCKED',JSON.stringify(r));assert.deepEqual(r.reasonCodes,['INSUFFICIENT_ELIGIBLE_TESTS']);assert.equal(r.tests?.total,0);await absent(f,r.evidenceId!);
  }finally{await archiveFixture(f,'tsx-empty');}
});

test('actual Docker tsx timeout terminates compiler/Node container with no host fallback',{timeout:60000},async()=>{
  const f=await runtimeDockerFixture();try{
    await f.put('test/runtime.test.ts',"import{test}from'node:test';enum E{Value=1}test('hang',()=>new Promise(()=>{}));setInterval(()=>{},1000);");
    f.config.gates.unit.timeoutMs=2000;const r=await(await f.prepare()).verify({gateId:'unit'});
    assert.equal(r.status,'ACTUAL_FAIL',JSON.stringify(r));assert.deepEqual(r.reasonCodes,['TIMEOUT']);assert.equal(r.execution?.spawned,true);assert.equal(r.execution?.cleanupConfirmed,true);await absent(f,r.evidenceId!);
  }finally{await archiveFixture(f,'tsx-timeout');}
});
test('actual Docker source repair produces bounded handoff then current/test drift blocks it',{timeout:90000},async()=>{
  const f=await dockerFixture(true);try{
    await f.put('src/value.mjs','export const value=1;');await f.put('test/pass.test.mjs',"import{test}from'node:test';import assert from'node:assert/strict';import{value}from'../src/value.mjs';test('works',()=>assert.equal(value,2));");
    f.config.gates.unit.testExpectations={profile:'node-required-leaves-v1',requiredPaths:[['works']]};
    f.config.gates.unit.testInputs={profile:'fixed-test-inputs-v1',files:[{path:'test/pass.test.mjs',digest:byteDigest(await fs.readFile(path.join(f.workspace,'test/pass.test.mjs')))}]};
    f.config.taskGatePolicy={profile:'required-test-gates-v1',requiredGateIds:['unit']};f.config.snapshot!.requiredFiles=['src/value.mjs','test/pass.test.mjs'];await f.save();
    const ctx={workspace:f.workspace,stateRoot:f.state,configPath:f.configPath},c=await createTask(ctx,{id:'handoff',title:'repair',goal:'value regression',declaredModifyPaths:['src'],gateIds:['unit'],maxAttempts:4,acceptancePolicy:{profile:'test-gate-claims-v1',criteria:[{id:'value',claim:'value equals two regression',gateIds:['unit']}]}});
    await approveTask(ctx,c.id,c.integrityDigest);const report=()=>taskHandoff({workspace:f.workspace,stateRoot:f.state,taskId:c.id,currentInputs:'observe'});
    const red=await runTask(ctx,c.id);assert.equal(red.result.status,'ACTUAL_FAIL');await absent(f,red.result.evidenceId!);assert.equal((await report()).status,'INCOMPLETE');
    await f.put('src/value.mjs','export const value=2;');const green=await runTask(ctx,c.id);assert.equal(green.result.status,'ACTUAL_PASS');await absent(f,green.result.evidenceId!);
    const h=await report();assert.equal(h.status,'REVIEW_INPUTS_AVAILABLE',JSON.stringify(h));assert.equal(h.completion,'UNAVAILABLE');await fs.writeFile(path.join(f.root,'handoff-green.json'),JSON.stringify(h));
    await f.put('test/pass.test.mjs',"import{test}from'node:test';test('works',()=>{});");assert.equal((await report()).currentInputs.comparison,'CHANGED');
    const blocked=await runTask(ctx,c.id);assert.deepEqual(blocked.result.reasonCodes,['TEST_INPUTS_CHANGED']);assert.equal((await report()).status,'INCOMPLETE');
  }finally{await archiveFixture(f,'handoff-repair');}
});

test('actual Docker handoff retains observed window drift even after tested bytes are restored',{timeout:90000},async t=>{
  const f=await dockerFixture(true),original=Store.prototype.dockerState;try{
    const source='src/value.mjs',tested='export const value=2;',later='export const value=3;';
    await f.put(source,tested);
    await f.put('test/pass.test.mjs',"import{test}from'node:test';import assert from'node:assert/strict';import{value}from'../src/value.mjs';test('works',()=>assert.equal(value,2));");
    f.config.gates.unit.testExpectations={profile:'node-required-leaves-v1',requiredPaths:[['works']]};
    f.config.gates.unit.testInputs={profile:'fixed-test-inputs-v1',files:[{path:'test/pass.test.mjs',digest:byteDigest(await fs.readFile(path.join(f.workspace,'test/pass.test.mjs')))}]};
    f.config.taskGatePolicy={profile:'required-test-gates-v1',requiredGateIds:['unit']};f.config.snapshot!.requiredFiles=[source];await f.save();
    const ctx={workspace:f.workspace,stateRoot:f.state,configPath:f.configPath};
    const c=await createTask(ctx,{id:'window-drift',title:'review window',goal:'value stays two',declaredModifyPaths:['src'],gateIds:['unit'],maxAttempts:2,
      acceptancePolicy:{profile:'test-gate-claims-v1',criteria:[{id:'value',claim:'value equals two',gateIds:['unit']}]}});
    await approveTask(ctx,c.id,c.integrityDigest);
    let injected=false;
    t.mock.method(Store.prototype,'dockerState',async function(this:Store,id:string,j:Parameters<Store['dockerState']>[1]){
      await original.call(this,id,j);
      if(j&&typeof j==='object'&&'phase' in j&&j.phase==='image-created'&&!injected){injected=true;await f.put(source,later);}
    });
    const first=await runTask(ctx,c.id);assert.equal(first.result.status,'ACTUAL_PASS');await absent(f,first.result.evidenceId!);
    assert.ok(first.task.gates[0].current.reasons.includes('INPUTS_CHANGED_DURING_WINDOW'));
    await f.put(source,tested);
    const report=()=>taskHandoff({workspace:f.workspace,stateRoot:f.state,taskId:c.id,currentInputs:'observe'});
    const drift=await report();await fs.writeFile(path.join(f.root,'handoff-window-drift.json'),JSON.stringify(drift));
    assert.equal(drift.currentInputs.comparison,'MATCHED_OBSERVATIONS');assert.equal(drift.gates[0].status,'ACTUAL_PASS');
    assert.equal(drift.status,'INCOMPLETE');assert.ok(drift.reasonCodes.includes('GATE_WINDOW_INPUTS_DIFFER'));
    assert.deepEqual(drift.gates[0].window,{before:'MATCHED_MANIFEST',after:'DIFFERS_FROM_MANIFEST',planAfter:'MATCH'});
    const second=await runTask(ctx,c.id);assert.equal(second.result.status,'ACTUAL_PASS');await absent(f,second.result.evidenceId!);
    const checked=await report();await fs.writeFile(path.join(f.root,'handoff-window-rerun.json'),JSON.stringify(checked));
    assert.equal(checked.status,'REVIEW_INPUTS_AVAILABLE');assert.equal(checked.gates[0].evidenceId,second.result.evidenceId);
    assert.deepEqual(checked.gates[0].window,{before:'MATCHED_MANIFEST',after:'MATCHED_MANIFEST',planAfter:'MATCH'});
    assert.equal(checked.completion,'UNAVAILABLE');
  }finally{await archiveFixture(f,'handoff-window-drift');}
});

test('actual two-Gate PASS records from different inputs stay incomplete for handoff',{timeout:90000},async()=>{
  const f=await dockerFixture(true);try{
    await f.put('src/value.mjs','export const value=1;');f.config.gates.unit.testExpectations={profile:'node-required-leaves-v1',requiredPaths:[['works']]};
    f.config.gates.unit.testInputs={profile:'fixed-test-inputs-v1',files:[{path:'test/pass.test.mjs',digest:byteDigest(await fs.readFile(path.join(f.workspace,'test/pass.test.mjs')))}]};
    f.config.gates.second=structuredClone(f.config.gates.unit);f.config.taskGatePolicy={profile:'required-test-gates-v1',requiredGateIds:['unit','second']};f.config.snapshot!.requiredFiles=['src/value.mjs'];await f.save();
    const ctx={workspace:f.workspace,stateRoot:f.state,configPath:f.configPath},c=await createTask(ctx,{id:'multi',title:'multi',goal:'same recorded inputs',declaredModifyPaths:['src'],gateIds:['unit','second'],maxAttempts:4,acceptancePolicy:{profile:'test-gate-claims-v1',criteria:[{id:'all',claim:'both tests',gateIds:['unit','second']}]}});await approveTask(ctx,c.id,c.integrityDigest);
    const a=await runTask(ctx,c.id,'unit');assert.equal(a.result.status,'ACTUAL_PASS');await absent(f,a.result.evidenceId!);await f.put('src/value.mjs','export const value=2;');
    const b=await runTask(ctx,c.id,'second');assert.equal(b.result.status,'ACTUAL_PASS');await absent(f,b.result.evidenceId!);
    const h=await taskHandoff({workspace:f.workspace,stateRoot:f.state,taskId:c.id,currentInputs:'observe'});assert.equal(h.executionInputAgreement,'DIFFERENT_RECORDED_INPUTS');assert.equal(h.status,'INCOMPLETE');assert.equal(h.acceptance?.criteria[0].recordedGateCoverage,'ALL_LATEST_PASS');
    await fs.writeFile(path.join(f.root,'handoff-different-inputs.json'),JSON.stringify(h));
  }finally{await archiveFixture(f,'handoff-multi');}
});

test('actual Docker fixed reference bytes reject same-name empty assertion; source-only repair passes',{timeout:90000},async()=>{
  const f=await runtimeDockerFixture();try{
    const testPath='test/runtime.test.ts',bytes=await fs.readFile(path.join(f.workspace,testPath));
    f.config.gates.unit.testExpectations={profile:'node-required-leaves-v1',requiredPaths:[['enum transform']]};
    f.config.gates.unit.testInputs={profile:'fixed-test-inputs-v1',files:[{path:testPath,digest:byteDigest(bytes)}]};
    const v=await f.prepare();const red=await v.verify({gateId:'unit'});assert.equal(red.status,'ACTUAL_FAIL',JSON.stringify(red));await absent(f,red.evidenceId!);
    await f.put(testPath,"import{test}from'node:test';test('enum transform',()=>{});");
    const weakened=await v.verify({gateId:'unit'});assert.deepEqual(weakened.reasonCodes,['TEST_INPUTS_CHANGED']);assert.equal(weakened.execution,null);
    await assert.rejects(fs.stat(path.join(f.state,'runs',weakened.evidenceId!,'docker-operation.json')));
    await fs.writeFile(path.join(f.workspace,testPath),bytes);await f.put('src/value.ts','export enum Value { Answer = 42 }');
    const green=await v.verify({gateId:'unit'});assert.equal(green.status,'ACTUAL_PASS',JSON.stringify(green));await absent(f,green.evidenceId!);
    assert.equal((await artifacts(f,green.evidenceId!)).manifest.entries.find((e:any)=>e.path===testPath).digest,byteDigest(bytes));
  }finally{await archiveFixture(f,'fixed-reference');}
});

test('actual Docker fixed reference executes approved captured buffers despite later host test edits',{timeout:60000},async t=>{
  const f=await dockerFixture(true),original=Store.prototype.dockerState;try{
    const p='test/pass.test.mjs',bytes=await fs.readFile(path.join(f.workspace,p));
    f.config.gates.unit.testExpectations={profile:'node-required-leaves-v1',requiredPaths:[['works']]};
    f.config.gates.unit.testInputs={profile:'fixed-test-inputs-v1',files:[{path:p,digest:byteDigest(bytes)}]};
    t.mock.method(Store.prototype,'dockerState',async function(this:Store,id:string,j:any){await original.call(this,id,j);if(j.phase==='image-created')await f.put(p,"throw Error('late host test');");});
    const r=await(await f.prepare()).verify({gateId:'unit'});assert.equal(r.status,'ACTUAL_PASS',JSON.stringify(r));await absent(f,r.evidenceId!);
    assert.equal((await artifacts(f,r.evidenceId!)).manifest.entries.find((e:any)=>e.path===p).digest,byteDigest(bytes));
  }finally{await archiveFixture(f,'fixed-reference-frozen');}
});

test('actual Docker task claim mapping follows named tsx Gate red/green/replacement without certifying truth',{timeout:120000},async()=>{
  const f=await runtimeDockerFixture();try{
    f.config.gates.unit.testExpectations={profile:'node-required-leaves-v1',requiredPaths:[['enum transform']]};await f.save();
    const ctx={workspace:f.workspace,stateRoot:f.state,configPath:f.configPath};
    const c=await createTask(ctx,{id:'claim-tsx',title:'claim',goal:'typed repair evidence',declaredModifyPaths:[],gateIds:['unit'],maxAttempts:3,
      acceptancePolicy:{profile:'test-gate-claims-v1',criteria:[{id:'typed',claim:'enum runtime regression',gateIds:['unit']}]}});
    await approveTask(ctx,c.id,c.integrityDigest);
    const red=await runTask(ctx,c.id);assert.equal(red.result.status,'ACTUAL_FAIL');assert.equal(red.task.acceptance!.criteria[0].recordedGateCoverage,'INCOMPLETE');await absent(f,red.result.evidenceId!);
    await f.put('src/value.ts','export enum Value { Answer = 42 }');
    const green=await runTask(ctx,c.id);assert.equal(green.result.status,'ACTUAL_PASS');assert.equal(green.task.acceptance!.criteria[0].recordedGateCoverage,'ALL_LATEST_PASS');await absent(f,green.result.evidenceId!);
    await f.put('test/runtime.test.ts',"import{test}from'node:test';test('replacement',()=>{});");
    const replacement=await runTask(ctx,c.id);assert.equal(replacement.result.status,'BLOCKED');assert.equal(replacement.result.tests?.passed,1);assert.equal(replacement.task.acceptance!.criteria[0].recordedGateCoverage,'INCOMPLETE');await absent(f,replacement.result.evidenceId!);
    const s=await taskStatus(ctx,c.id,false);assert.equal(s.acceptance!.criteria[0].gates[0].evidenceId,replacement.result.evidenceId);assert.equal(s.acceptance!.claimTruth,'NOT_ESTABLISHED');assert.equal(s.completion,'UNAVAILABLE');
  }finally{await archiveFixture(f,'acceptance-tsx');}
});

test('actual Docker fixed required leaf rejects a passing replacement with identical test count',{timeout:90000},async()=>{
  const f=await dockerFixture(true);try{
    await f.put('test/pass.test.mjs',"import{describe,it}from'node:test';describe('cart',()=>it('zero removes item',()=>{}));");
    f.config.gates.unit.testExpectations={profile:'node-required-leaves-v1',requiredPaths:[['cart','zero removes item']]};
    const v=await f.prepare(),a=await v.verify({gateId:'unit'});assert.equal(a.status,'ACTUAL_PASS',JSON.stringify(a));assert.equal(a.testExpectations?.state,'SATISFIED');await absent(f,a.evidenceId!);
    await f.put('test/pass.test.mjs',"import{describe,it}from'node:test';describe('cart',()=>it('replacement',()=>{}));");
    const b=await v.verify({gateId:'unit'});assert.equal(b.tests?.passed,1);assert.equal(b.status,'BLOCKED');assert.deepEqual(b.reasonCodes,['REQUIRED_TESTS_UNSATISFIED']);assert.deepEqual(b.testExpectations?.unmet,[{index:0,reason:'MISSING'}]);await absent(f,b.evidenceId!);
    assert.equal((await new Store(f.state).read(b.evidenceId!)).testExpectations?.matched,0);
  }finally{await archiveFixture(f,'required-leaf-substitution');}
});

test('actual Docker tsx fixed leaf preserves assertion failure then repair/pass, without weakening required tests',{timeout:90000},async()=>{
  const f=await runtimeDockerFixture();try{
    f.config.gates.unit.testExpectations={profile:'node-required-leaves-v1',requiredPaths:[['enum transform']]};
    const v=await f.prepare(),red=await v.verify({gateId:'unit'});assert.equal(red.status,'ACTUAL_FAIL',JSON.stringify(red));assert.deepEqual(red.testExpectations?.unmet,[{index:0,reason:'NON_PASSING'}]);await absent(f,red.evidenceId!);
    await f.put('src/value.ts','export enum Value { Answer = 42 }');
    const green=await v.verify({gateId:'unit'});assert.equal(green.status,'ACTUAL_PASS',JSON.stringify(green));assert.equal(green.testExpectations?.state,'SATISFIED');await absent(f,green.evidenceId!);
  }finally{await archiveFixture(f,'required-leaf-tsx');}
});

const pause = (ms: number) => new Promise<void>(r => setTimeout(r, ms));
const cli = fileURLToPath(new URL('../dist/src/cli.js', import.meta.url));
async function artifacts(f: Awaited<ReturnType<typeof dockerFixture>>, id: string) {
  const dir = path.join(f.state, 'runs', id);
  return { dir, journal: JSON.parse(await fs.readFile(path.join(dir, 'docker-operation.json'), 'utf8')),
    manifest: JSON.parse(await fs.readFile(path.join(dir, 'input-manifest.json'), 'utf8')) };
}
async function absent(f: Awaited<ReturnType<typeof dockerFixture>>, id: string) {
  const { dir, journal } = await artifacts(f, id); assert.equal(journal.phase, 'cleaned');
  const client = new DockerClient(dockerSettings(true), path.join(dir, 'docker-client'));
  for (const [kind, object] of [['container', journal.stageId], ['container', journal.runnerId], ['image', journal.imageId]]) if (object) {
    const r = await client.call([kind, 'inspect', object]); assert.equal(r.code, 1); assert.match(r.stderr, /No such/);
  }
}
// Test-owner cleanup only after deliberately uncertain effects/parent death. The product
// never calls this, adopts orphan evidence, clears the saved lock, or retries the Gate.
async function disposeFault(f: Awaited<ReturnType<typeof dockerFixture>>, id: string) {
  const { dir, journal: j } = await artifacts(f, id); assert.equal(j.runId, id);
  const c = new DockerClient(dockerSettings(true), path.join(dir, 'docker-client'));
  assert.equal((await c.json(['info', '--format', '{{json .}}'])).ID, dockerSettings(true).daemonId);
  for (const name of [j.runnerName, j.stageName]) {
    const r = await c.call(['container', 'inspect', name]); if (r.code !== 0) { assert.match(r.stderr, /No such/); continue; }
    const v = JSON.parse(r.stdout)[0]; assert.equal(v.Config.Labels['io.veyrix.run'], id); assert.equal(v.Name, '/' + name);
    await c.ok(['rm', '--force', v.Id]);
  }
  const r = await c.call(['image', 'inspect', j.imageTag]);
  if (r.code === 0) { const v = JSON.parse(r.stdout)[0]; assert.equal(v.Config.Labels['io.veyrix.run'], id); assert.deepEqual(v.RepoTags, [j.imageTag]); await c.ok(['image', 'rm', '--no-prune', v.Id]); }
  else assert.match(r.stderr, /No such/);
}

test('actual local verification budget includes Docker preparation/execution/cleanup and prevents another run',{timeout:60000},async()=>{
  const f=await dockerFixture(true);try{
    await f.put('test/pass.test.mjs',"import{test}from'node:test';test('hang',()=>new Promise(()=>{}));setInterval(()=>{},1000);");
    f.config.gates.unit.timeoutMs=20000;await f.save(); // Isolate the shorter 7s task budget from the Gate's own timeout.
    const context={workspace:f.workspace,stateRoot:f.state,configPath:f.configPath};
    const c=await createTask(context,{id:'local-budget',title:'budget',goal:'Docker time allocation',declaredModifyPaths:[],gateIds:['unit'],maxAttempts:3,
      localPolicy:{profile:'local-operator-v1',maxVerificationMs:7000,attemptWindowMs:7000}});
    await approveTask(context,c.id,c.integrityDigest,undefined,{channel:'operator-cli',processNonce:randomUUID()});
    const handle=await openLocalSession(context,c.id,c.integrityDigest,{host:'operator-cli',frontend:'cli',version:process.version,sessionId:randomUUID(),processId:process.pid,processNonce:randomUUID(),profileDigest:await localProfileDigest('operator-cli')});
    const r=await runTask(context,c.id,'unit',undefined,c.integrityDigest,handle);assert.equal(r.result.execution?.spawned,true,JSON.stringify(r));assert.equal(r.result.status,'ACTUAL_FAIL',JSON.stringify(r));assert.deepEqual(r.result.reasonCodes,['CANCELLED']);
    assert.ok(r.task.local!.budget.chargedMs>=7000);assert.equal(r.task.phase,'VERIFICATION_LIMIT');assert.equal(r.result.session?.admissionId,handle.admissionId);await absent(f,r.result.evidenceId!);
    await assert.rejects(runTask(context,c.id,'unit',undefined,c.integrityDigest,handle),(e:any)=>e.code==='TASK_VERIFICATION_BUDGET');await closeLocalSession(context,c.id,handle);
  }finally{await archiveFixture(f,'local-budget');}
});

for(const bound of [false,true])test(`actual local Docker CLI parent death preserves session/time reservation and never infers cleanup (run binding ${bound})`,{timeout:60000},async()=>{
  const f=await dockerFixture(true);let child:ReturnType<typeof spawn>|undefined,id:string|undefined;
  try{
    await f.put('test/pass.test.mjs','setInterval(()=>{},1000);');f.config.gates.unit.timeoutMs=20000;await f.save();
    const context={workspace:f.workspace,stateRoot:f.state,configPath:f.configPath};
    const c=await createTask(context,{...(bound?{runBinding:'task-gate-run-v1'}:{}),id:'local-death',title:'death',goal:'unresolved owner',declaredModifyPaths:[],gateIds:['unit'],maxAttempts:3,
      localPolicy:{profile:'local-operator-v1',maxVerificationMs:30000,attemptWindowMs:20000}});
    await approveTask(context,c.id,c.integrityDigest,undefined,{channel:'operator-cli',processNonce:randomUUID()});
    child=spawn(process.execPath,[cli,'task','run','--workspace',f.workspace,'--id',c.id,'--state-dir',f.state,'--json'],{env:{PATH:process.env.PATH,HOME:f.root,TMPDIR:process.env.TMPDIR},stdio:'ignore'});const closed=new Promise(r=>child!.once('close',r));let running=false;
    for(let i=0;i<300;i++){try{const ids=await fs.readdir(path.join(f.state,'runs'));id=ids[0];const{dir,journal}=await artifacts(f,id);if(journal.phase==='starting'){const client=new DockerClient(dockerSettings(true),path.join(dir,'docker-client'));if((await client.json(['container','inspect',journal.runnerId]))[0].State.Running){running=true;break;}}}catch{}await pause(20);}assert.ok(running);
    child.kill('SIGKILL');await closed;const status=await taskStatus(context,c.id,false);assert.equal(status.phase,'OPERATION_PENDING');assert.equal(status.local?.budget.reservedMs,20000);assert.equal(status.local?.budget.chargedMs,20000);assert.equal(status.history.length,0);
    assert.equal((await new SessionLeases(f.state).read(digest(f.workspace)))?.admissionId,status.local?.admission?.id);
    const h=await taskHandoff({workspace:f.workspace,stateRoot:f.state,taskId:c.id,currentInputs:'observe'});
    assert.equal(h.status,'INCOMPLETE');assert.ok(h.task.pendingGateAttempt);assert.notEqual(h.task.pendingGateAttempt,id);
    assert.deepEqual(h.pendingInvestigation,bound?{basis:'MATCHED_GATE_RESERVATION',target:{command:'diagnose',runId:id}}:{basis:'GATE_RUN_NOT_BOUND',target:null});assert.equal(h.currentInputs.capturedAt,null);
    await fs.writeFile(path.join(f.root,'pending-handoff.json'),JSON.stringify(h));
    const d=await diagnose({stateRoot:f.state,workspace:f.workspace,id:id!,configPath:f.configPath,backendCheck:true});assert.equal(d.backendObservation.objects.find(o=>o.id===d.docker?.runnerId)?.running,true);assert.equal(d.ownerLiveness,'UNKNOWN');assert.equal(d.sessionLease?.admissionId,status.local?.admission?.id);
    await fs.writeFile(path.join(f.root,'diagnosis.json'),JSON.stringify(d));
  }finally{if(child?.exitCode===null)child.kill('SIGKILL');if(id)await disposeFault(f,id);await archiveFixture(f,bound?'bound-local-parent-death':'local-parent-death');}
});

test('actual pinned Docker: TAP red/green, immutable materialization evidence and exact owned cleanup', { timeout: 60000 }, async t => {
  const f = await dockerFixture(true); const original = Store.prototype.dockerState;
  try {
    t.mock.method(Store.prototype, 'dockerState', async function(this: Store, id: string, j: any) {
      await original.call(this, id, j);
      if (j.phase === 'stopped') {
        const client = new DockerClient(dockerSettings(true), path.join(f.state, 'runs', id, 'docker-client'));
        const c = (await client.json(['container', 'inspect', j.runnerId]))[0]; assert.equal(c.HostConfig.LogConfig.Type, 'none');
        const logs = await client.call(['logs', j.runnerId]); assert.equal(logs.stdout, '');
      }
    });
    const v = await f.prepare(); const green = await v.verify({ gateId: 'unit' });
    assert.equal(green.status, 'ACTUAL_PASS', JSON.stringify(green)); assert.equal(green.tests?.passed, 1);
    assert.equal(green.isolation, 'none'); assert.equal(green.completion, 'UNAVAILABLE'); assert.equal(green.freshness, 'UNKNOWN');
    const { manifest } = await artifacts(f, green.evidenceId!); assert.equal(digest(manifest), green.execution?.backend?.manifestDigest);
    assert.equal((await new Store(f.state).read(green.evidenceId!)).status, 'ACTUAL_PASS'); await absent(f, green.evidenceId!);
    const diagnosis = await diagnose({ stateRoot: f.state, workspace: f.workspace, id: green.evidenceId!, backendCheck: true, configPath: f.configPath });
    assert.equal(diagnosis.backendObservation.state, 'OBSERVED', JSON.stringify(diagnosis)); assert.ok(diagnosis.backendObservation.objects.every(o => o.state === 'ABSENT')); assert.equal(diagnosis.ownerLiveness, 'UNKNOWN');
    assert.deepEqual(diagnosis.effectReview,{state:'HISTORICAL_RESULT_RECORDED',basis:'FINISHED_RUN_RESULT',recoveryAuthority:'NONE'});
    await fs.writeFile(path.join(f.root, 'diagnosis.json'), JSON.stringify(diagnosis));
    await f.put('test/pass.test.mjs', "import{test}from'node:test';test('red',()=>{throw Error('red')});");
    const red = await v.verify({ gateId: 'unit' }); assert.equal(red.status, 'ACTUAL_FAIL', JSON.stringify(red)); assert.deepEqual(red.reasonCodes, ['TEST_FAILURE']); await absent(f, red.evidenceId!);
  } finally { await archiveFixture(f, 'red-green'); }
});

test('finished Docker receipt and independently rechecksummed conflicting journal never authorize recovery/backend inspection',{timeout:60000},async t=>{
  const f=await dockerFixture(true);try{
    const r=await(await f.prepare()).verify({gateId:'unit'});assert.equal(r.status,'ACTUAL_PASS',JSON.stringify(r));await absent(f,r.evidenceId!);
    const id=r.evidenceId!,{dir,journal}=await artifacts(f,id),{integrityDigest:_,...body}=journal;
    const file=path.join(dir,'docker-operation.json');body.archiveDigest=digest('wrong archive');
    const bytes=JSON.stringify({...body,integrityDigest:digest(body)});await fs.writeFile(file,bytes);
    let calls=0;t.mock.method(DockerClient.prototype,'call',()=>{calls++;throw Error('must not inspect ambiguous binding');});
    const o={stateRoot:f.state,workspace:f.workspace,id,configPath:f.configPath};
    const d=await diagnose({...o,backendCheck:true});assert.equal(d.evidence.state,'PRESENT');assert.equal(d.evidence.status,'ACTUAL_PASS');
    assert.deepEqual(d.effectReview,{state:'INSUFFICIENT_RECORDS',basis:'BACKEND_RECORDS_DISAGREE',recoveryAuthority:'NONE'});
    assert.equal(d.backendObservation.reason,'DIAGNOSIS_BINDING_MISMATCH');assert.equal(calls,0);assert.equal(await fs.readFile(file,'utf8'),bytes);
    await assert.rejects(promisify(execFile)(process.execPath,[cli,'diagnose','--workspace',f.workspace,'--state-dir',f.state,'--id',id]),
      (error:unknown)=>{const e=error as {code:number;stdout:string};return e.code===2&&JSON.parse(e.stdout).effectReview.basis==='BACKEND_RECORDS_DISAGREE';});
    await fs.writeFile(path.join(f.root,'diagnosis-conflict.json'),JSON.stringify(d));
  }finally{await archiveFixture(f,'diagnosis-record-conflict');}
});

test('actual Docker frozen image does not follow later original edits, even after image commit', { timeout: 60000 }, async t => {
  const f = await dockerFixture(true); const original = Store.prototype.dockerState;
  try {
    await f.put('data/input', 'FIRST');
    await f.put('test/pass.test.mjs', "import{test}from'node:test';import fs from'node:fs';import assert from'node:assert/strict';test('frozen',()=>assert.equal(fs.readFileSync('data/input','utf8'),'FIRST'));");
    t.mock.method(Store.prototype, 'dockerState', async function(this: Store, id: string, j: any) { await original.call(this, id, j); if (j.phase === 'image-created') await f.put('data/input', 'LATER'); });
    const r = await (await f.prepare()).verify({ gateId: 'unit' }); assert.equal(r.status, 'ACTUAL_PASS', JSON.stringify(r));
    assert.equal(await fs.readFile(path.join(f.workspace, 'data/input'), 'utf8'), 'LATER');
    const { manifest } = await artifacts(f, r.evidenceId!); assert.equal(manifest.entries.find((e: any) => e.path === 'data/input').digest, byteDigest(Buffer.from('FIRST'))); await absent(f, r.evidenceId!);
  } finally { await archiveFixture(f, 'frozen'); }
});

test('actual Docker denies source/root mutation, host/socket reads and external networking; tmpfs stays writable', { timeout: 60000 }, async () => {
  const f = await dockerFixture(true); try {
    const secret = path.join(f.root, 'synthetic-private'); await fs.writeFile(secret, 'SYNTHETIC-NOT-A-REAL-SECRET');
    await f.put('data/input', 'original'); await f.put('.env', 'SYNTHETIC-EXCLUDED');
    await f.put('test/pass.test.mjs', `import{test}from'node:test';import fs from'node:fs';import net from'node:net';import assert from'node:assert/strict';
      test('writes denied',()=>{for(const p of ['data/input','/vh-created'])assert.throws(()=>fs.writeFileSync(p,'bad'),{code:'EROFS'});assert.throws(()=>fs.unlinkSync('data/input'),{code:'EROFS'});assert.throws(()=>fs.chmodSync('data/input',0o777));fs.writeFileSync('/tmp/allowed','ok');});
      test('host and excluded reads denied',()=>{for(const p of [${JSON.stringify(secret)},${JSON.stringify(dockerSettings(true).socket)},'.env','.git/index','.veyrix-harness/config.json'])assert.throws(()=>fs.readFileSync(p),{code:'ENOENT'});});
      test('network denied',()=>new Promise((resolve,reject)=>{const s=net.connect({host:'192.0.2.1',port:443});s.on('connect',()=>{s.destroy();reject(Error('unexpected route'))});s.on('error',e=>{try{assert.equal(e.code,'ENETUNREACH');resolve()}catch(e){reject(e)}});s.setTimeout(1000,()=>{s.destroy();reject(Error('not a demonstrated denial'))});}));`);
    const r = await (await f.prepare()).verify({ gateId: 'unit' }); assert.equal(r.status, 'ACTUAL_PASS', JSON.stringify(r)); assert.equal(r.tests?.passed, 3);
    assert.equal(await fs.readFile(path.join(f.workspace, 'data/input'), 'utf8'), 'original'); await absent(f, r.evidenceId!);
  } finally { await archiveFixture(f, 'boundaries'); }
});

test('actual Docker checks copied bytes against manifest before dispatching project code', { timeout: 60000 }, async t => {
  const f = await dockerFixture(true); const original = DockerClient.prototype.ok;
  try {
    await f.put('test/pass.test.mjs', "// COPY-CONTENT-CHECK\nimport{test}from'node:test';console.log('PROJECT-RAN');test('works',()=>{});");
    t.mock.method(DockerClient.prototype, 'ok', async function(this: DockerClient, args: string[], body?: Buffer) {
      if (args[0] === 'cp' && body) { body = Buffer.from(body); const at = body.indexOf('COPY-CONTENT-CHECK'); assert.ok(at >= 0); body[at] ^= 1; }
      return original.call(this, args, body);
    });
    const r = await (await f.prepare()).verify({ gateId: 'unit' }); assert.equal(r.status, 'BLOCKED'); assert.deepEqual(r.reasonCodes, ['DOCKER_BOOTSTRAP_OR_GATE_REJECTED']);
    assert.ok(!r.failureExcerpt.includes('PROJECT-RAN')); await absent(f, r.evidenceId!);
  } finally { await archiveFixture(f, 'copy-corruption'); }
});

test('actual Docker timeout, cancellation and output cap kill container rather than just client', { timeout: 120000 }, async t => {
  for (const kind of ['timeout', 'cancelled', 'output-limit']) await t.test(kind, async () => {
    const f = await dockerFixture(true); const original = DockerClient.prototype.call; const controller = new AbortController();
    try {
      await f.put('test/pass.test.mjs', kind === 'output-limit' ? "process.stdout.write('x'.repeat(100000));setInterval(()=>{},1000);" : "process.on('SIGTERM',()=>{});setInterval(()=>{},1000);");
      f.config.gates.unit.timeoutMs = kind === 'timeout' ? 700 : 10000; f.config.gates.unit.maxOutputBytes = 2048;
      if (kind === 'cancelled') t.mock.method(DockerClient.prototype, 'call', async function(this: DockerClient, args: string[], options: any) {
        if (args[0] === 'start') {
          const running = original.call(this, args, options);
          for (let i = 0; i < 100; i++) { const r = await original.call(this, ['container', 'inspect', args.at(-1)!]); if (r.code === 0 && JSON.parse(r.stdout)[0].State.Running) { await pause(200); controller.abort(); break; } await pause(20); }
          return running;
        }
        return original.call(this, args, options);
      });
      const r = await (await f.prepare()).verify({ gateId: 'unit' }, controller.signal);
      assert.equal(r.execution?.outcome, kind, JSON.stringify(r)); assert.equal(r.execution?.spawned, true); assert.equal(r.execution?.cleanupConfirmed, true);
      assert.equal(r.status, kind === 'output-limit' ? 'BLOCKED' : 'ACTUAL_FAIL'); await absent(f, r.evidenceId!);
    } finally { t.mock.restoreAll(); await archiveFixture(f, kind); }
  });
});

test('actual Docker reaps detached session descendants when the main command ends', { timeout: 60000 }, async t => {
  const f = await dockerFixture(true); const original = DockerClient.prototype.call; const observed: { pid: string; stat: string }[] = []; const topSamples: string[] = [];
  try {
    await f.put('test/pass.test.mjs', "import{test}from'node:test';import{spawn}from'node:child_process';test('detached',async()=>{spawn(process.execPath,['-e',\"process.title='vh-detached';setInterval(()=>{},1000)\"],{detached:true,stdio:'ignore'}).unref();await new Promise(r=>setTimeout(r,1200));});");
    t.mock.method(DockerClient.prototype, 'call', async function(this: DockerClient, args: string[], options: any) {
      if (args[0] !== 'start') return original.call(this, args, options);
      const running = original.call(this, args, options);
      for (let i = 0; i < 50; i++) {
        const top = await original.call(this, ['top', args.at(-1)!, '-eo', 'pid,sid,comm']);
        topSamples.push(top.stdout + top.stderr);
        if (top.code === 0) {
          const rows = top.stdout.trim().split('\n').slice(1).map(l => l.trim().split(/\s+/u));
          const child = rows.find(([pid, sid, comm]) => pid === sid && comm === 'vh-detached');
          if (child) { observed.push({ pid: child[0], stat: await fs.readFile(`/proc/${child[0]}/stat`, 'utf8') }); break; }
        }
        await pause(20);
      }
      return running;
    });
    const r = await (await f.prepare()).verify({ gateId: 'unit' }); await fs.writeFile(path.join(f.root, 'top-samples.json'), JSON.stringify(topSamples)); assert.equal(r.status, 'BLOCKED', JSON.stringify(r)); assert.deepEqual(r.reasonCodes, ['UNEXPECTED_DESCENDANTS']); assert.ok(observed.length, 'detached fixture process must actually be observed');
    for (const process of observed) {
      let stillLive = true;
      for (let i = 0; i < 30; i++) { try { const now = await fs.readFile(`/proc/${process.pid}/stat`, 'utf8'); const fields = now.slice(now.lastIndexOf(')') + 2).split(' '); const old = process.stat.slice(process.stat.lastIndexOf(')') + 2).split(' '); stillLive = fields[19] === old[19] && fields[0] !== 'Z'; } catch (e) { assert.equal((e as any).code, 'ENOENT'); stillLive = false; } if (!stillLive) break; await pause(20); }
      assert.equal(stillLive, false);
    }
    await fs.writeFile(path.join(f.root, 'observed-descendants.json'), JSON.stringify(observed)); await absent(f, r.evidenceId!);
  } finally { await archiveFixture(f, 'detached-descendant'); }
});

test('actual Docker memory limit stops bounded synthetic allocation without PASS or host fallback', { timeout: 60000 }, async () => {
  const f = await dockerFixture(true); try {
    await f.put('test/pass.test.mjs', "const a=[];for(let i=0;i<64;i++)a.push(Buffer.alloc(8*1024*1024,1));console.log('UNEXPECTED-ALLOCATION-SUCCESS');");
    const r = await (await f.prepare()).verify({ gateId: 'unit' }); assert.equal(r.status, 'BLOCKED', JSON.stringify(r)); assert.deepEqual(r.reasonCodes, ['DOCKER_RESOURCE_LIMIT']);
    assert.equal(r.execution?.cleanupConfirmed, true); assert.ok(!r.failureExcerpt.includes('UNEXPECTED-ALLOCATION-SUCCESS')); await absent(f, r.evidenceId!);
  } finally { await archiveFixture(f, 'memory-limit'); }
});

test('actual Docker rejects wrong daemon identity with no native Gate fallback', { timeout: 30000 }, async () => {
  const f = await dockerFixture(true); try {
    f.config.execution.backend!.daemonId = 'not-this-daemon';
    const r = await (await f.prepare()).verify({ gateId: 'unit' }); assert.equal(r.status, 'BLOCKED'); assert.deepEqual(r.reasonCodes, ['DOCKER_UNSUPPORTED_DAEMON']); assert.equal(r.execution?.spawned, false);
    const dir = path.join(f.state, 'runs', r.evidenceId!); await assert.rejects(fs.stat(path.join(dir, 'docker-operation.json')), { code: 'ENOENT' });
    const d=await diagnose({stateRoot:f.state,workspace:f.workspace,id:r.evidenceId!});assert.equal(d.effectReview.basis,'EXECUTION_UNCONFIRMED');
  } finally { await archiveFixture(f, 'daemon-mismatch'); }
});

test('actual commit response loss preserves journal, resources and BUSY; no orphan adoption/retry', { timeout: 60000 }, async t => {
  const f = await dockerFixture(true); const original = DockerClient.prototype.ok; let id: string | undefined;
  try {
    t.mock.method(DockerClient.prototype, 'ok', async function(this: DockerClient, args: string[], body?: Buffer) { const result = await original.call(this, args, body); if (args[0] === 'commit') throw Error('synthetic lost response'); return result; });
    const v = await f.prepare(); const r = await v.verify({ gateId: 'unit' }); id = r.evidenceId!;
    assert.equal(r.status, 'BLOCKED'); assert.equal(r.execution?.cleanupConfirmed, false); assert.deepEqual(r.reasonCodes, ['NEEDS_RECONCILIATION']);
    const { journal } = await artifacts(f, id); assert.equal(journal.phase, 'needs-reconciliation'); assert.equal(journal.imageId, null);
    const dir = path.join(f.state, 'runs', id), saved = await fs.readFile(path.join(dir, 'docker-operation.json'));
    const diagnostic = await diagnose({ stateRoot: f.state, workspace: f.workspace, id, configPath: f.configPath, backendCheck: true });
    assert.deepEqual(diagnostic.effectReview,{state:'EFFECT_UNRESOLVED',basis:'RUN_NOT_SETTLED',recoveryAuthority:'NONE'});
    assert.equal(diagnostic.backendObservation.state, 'OBSERVED'); assert.equal(diagnostic.docker?.imageId, null); assert.ok(diagnostic.docker?.unconfirmedNames.includes(journal.imageTag));
    assert.deepEqual(await fs.readFile(path.join(dir, 'docker-operation.json')), saved); await fs.writeFile(path.join(f.root, 'diagnosis.json'), JSON.stringify(diagnostic));
    assert.deepEqual((await v.verify({ gateId: 'unit' })).reasonCodes, ['BUSY']);
  } finally { t.mock.restoreAll(); if (id) await disposeFault(f, id); await archiveFixture(f, 'lost-commit-response'); }
});

test('actual task path uses Docker evidence and validates immutable materialization before history/status', { timeout: 60000 }, async () => {
  const f = await dockerFixture(true); try {
    const ctx = { workspace: f.workspace, stateRoot: f.state, configPath: f.configPath };
    const contract = await createTask(ctx, { id: 'docker-task', title: 'Docker', goal: 'fixed input', declaredModifyPaths: [], gateIds: ['unit'], maxAttempts: 3 });
    await approveTask(ctx, contract.id, contract.integrityDigest); const r = await runTask(ctx, contract.id);
    assert.equal(r.result.status, 'ACTUAL_PASS', JSON.stringify(r)); assert.equal((await taskStatus(ctx, contract.id)).completion, 'UNAVAILABLE');
    const { dir, manifest } = await artifacts(f, r.result.evidenceId!); manifest.entries[0].mode = 0o644;
    await fs.writeFile(path.join(dir, 'input-manifest.json'), JSON.stringify(manifest));
    await assert.rejects(new Store(f.state).read(r.result.evidenceId!)); await assert.rejects(taskStatus(ctx, contract.id));
  } finally { await archiveFixture(f, 'task-binding'); }
});

test('actual opt-in container watchdog stops Gate after controller SIGKILL but keeps uncertain records/resources',{timeout:60000},async()=>{
  const f=await dockerFixture(true);let child:ReturnType<typeof spawn>|undefined,id:string|undefined;
  try{
    await f.put('test/pass.test.mjs','setInterval(()=>{},1000);');f.config.gates.unit.timeoutMs=3000;f.config.execution.backend!.watchdog='container-gate-timeout-v1';await f.save();
    const p=await loadPlan(f.workspace,f.configPath);
    child=spawn(process.execPath,[cli,'verify','--workspace',f.workspace,'--config',f.configPath,'--state-dir',f.state,'--gate','unit','--approve',p.planDigest],{env:{PATH:process.env.PATH,HOME:f.root,TMPDIR:process.env.TMPDIR},stdio:'ignore'});
    const closed=new Promise(r=>child!.once('close',r));let running=false;
    for(let i=0;i<300;i++){try{[id]=await fs.readdir(path.join(f.state,'runs'));const {dir,journal}=await artifacts(f,id!);if(journal.phase==='starting'){
      const state=(await new DockerClient(dockerSettings(true),path.join(dir,'docker-client')).json(['container','inspect',journal.runnerId]))[0];if(state.State.Running){running=true;break;}
    }}catch{}await pause(20);}
    assert.ok(running);child.kill('SIGKILL');await closed;
    const {dir,journal}=await artifacts(f,id!),client=new DockerClient(dockerSettings(true),path.join(dir,'docker-client')),saved=await fs.readFile(path.join(dir,'docker-operation.json'));
    let state:any;for(let i=0;i<200;i++){state=(await client.json(['container','inspect',journal.runnerId]))[0];if(!state.State.Running)break;await pause(50);}
    assert.equal(state.State.Running,false);assert.equal(state.State.ExitCode,122);assert.equal(state.State.Status,'exited');
    assert.deepEqual(await fs.readFile(path.join(dir,'docker-operation.json')),saved);await assert.rejects(fs.stat(path.join(dir,'evidence.json')));
    const report=await diagnose({stateRoot:f.state,workspace:f.workspace,id:id!,configPath:f.configPath,backendCheck:true});
    assert.equal(report.backendObservation.state,'OBSERVED');assert.equal(report.backendObservation.objects.find(o=>o.id===journal.runnerId)?.exitCode,122);
    assert.deepEqual(report.effectReview,{state:'EFFECT_UNRESOLVED',basis:'RUN_NOT_SETTLED',recoveryAuthority:'NONE'});
    await fs.writeFile(path.join(f.root,'watchdog-observation.json'),JSON.stringify({runId:id,runnerId:journal.runnerId,status:state.State.Status,exitCode:state.State.ExitCode,method:'ACTUAL_INSPECT_AFTER_CONTROLLER_SIGKILL',recovery:'NOT_PERFORMED',effectReview:report.effectReview}));
    assert.deepEqual((await(await f.prepare()).verify({gateId:'unit'})).reasonCodes,['BUSY']);
  }finally{if(child?.exitCode===null)child.kill('SIGKILL');if(id)await disposeFault(f,id);await archiveFixture(f,'watchdog-parent-death');}
});

test('actual opt-in watchdog permits a normal passing Gate without changing result guarantees',{timeout:60000},async()=>{
  const f=await dockerFixture(true);try{f.config.execution.backend!.watchdog='container-gate-timeout-v1';const r=await(await f.prepare()).verify({gateId:'unit'});
    assert.equal(r.status,'ACTUAL_PASS',JSON.stringify(r));assert.equal(r.completion,'UNAVAILABLE');await absent(f,r.evidenceId!);
  }finally{await archiveFixture(f,'watchdog-pass');}
});

test('actual compiled CLI parent SIGKILL leaves owned container and reservation; no automatic rerun', { timeout: 60000 }, async () => {
  const f = await dockerFixture(true); let child: ReturnType<typeof spawn> | undefined; let id: string | undefined;
  try {
    await f.put('test/pass.test.mjs', 'setInterval(()=>{},1000);'); f.config.gates.unit.timeoutMs = 20000; await f.save(); const p = await loadPlan(f.workspace, f.configPath);
    child = spawn(process.execPath, [cli, 'verify', '--workspace', f.workspace, '--config', f.configPath, '--state-dir', f.state, '--gate', 'unit', '--approve', p.planDigest], { env: { PATH: process.env.PATH, HOME: f.root, TMPDIR: process.env.TMPDIR }, stdio: 'ignore' });
    const closed = new Promise(r => child!.once('close', r)); let running = false;
    for (let i = 0; i < 300; i++) {
      try { const ids = await fs.readdir(path.join(f.state, 'runs')); id = ids[0]; const { dir, journal } = await artifacts(f, id); if (journal.phase === 'starting') {
        const c = new DockerClient(dockerSettings(true), path.join(dir, 'docker-client')); const state = (await c.json(['container', 'inspect', journal.runnerId]))[0]; if (state.State.Running) { running = true; break; }
      } } catch { /* Wait only for this fixture's bounded publication. */ } await pause(20);
    }
    assert.ok(running); child.kill('SIGKILL'); await closed;
    const { dir, journal } = await artifacts(f, id!); const client = new DockerClient(dockerSettings(true), path.join(dir, 'docker-client'));
    assert.equal((await client.json(['container', 'inspect', journal.runnerId]))[0].State.Running, true);
    const saved = await fs.readFile(path.join(dir, 'docker-operation.json'));
    const diagnostic = await diagnose({ stateRoot: f.state, workspace: f.workspace, id: id!, configPath: f.configPath, backendCheck: true });
    assert.equal(diagnostic.backendObservation.state, 'OBSERVED'); assert.equal(diagnostic.backendObservation.objects.find(o => o.id === journal.runnerId)?.running, true);
    assert.equal(diagnostic.effectReview.state,'EFFECT_UNRESOLVED');assert.equal(diagnostic.effectReview.recoveryAuthority,'NONE');
    assert.equal(diagnostic.ownerLiveness, 'UNKNOWN'); assert.equal(diagnostic.workspaceLock, 'RECORDED_THIS_RUN'); assert.equal(diagnostic.evidence.state, 'ABSENT');
    assert.deepEqual(await fs.readFile(path.join(dir, 'docker-operation.json')), saved); await fs.writeFile(path.join(f.root, 'diagnosis.json'), JSON.stringify(diagnostic));
    assert.deepEqual((await (await f.prepare()).verify({ gateId: 'unit' })).reasonCodes, ['BUSY']);
    await assert.rejects(new Store(f.state).read(id!));
  } finally { if (child?.exitCode === null) child.kill('SIGKILL'); if (id) await disposeFault(f, id); await archiveFixture(f, 'parent-death'); }
});
