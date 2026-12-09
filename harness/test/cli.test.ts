import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import * as fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fixture } from './helpers.ts';
import { loadPlan } from '../src/config.ts';
import { Store } from '../src/store.ts';
import { fixtureTsx } from './tsx-fixture.ts';
import { Rejected } from '../src/config.ts';
import { blockedError } from '../src/verifier.ts';

const cli = fileURLToPath(new URL('../dist/src/cli.js', import.meta.url));
const pause = (ms: number) => new Promise<void>(r=>setTimeout(r,ms));
function launch(args: string[]) {
  const child=spawn(process.execPath,[cli,...args],{env:{PATH:process.env.PATH,HOME:process.env.HOME,TMPDIR:process.env.TMPDIR},stdio:['ignore','pipe','pipe']});
  let stdout='',stderr=''; child.stdout.on('data',b=>stdout+=b);child.stderr.on('data',b=>stderr+=b);
  const closed=new Promise<{code:number|null;stdout:string;stderr:string}>(resolve=>child.once('close',code=>resolve({code,stdout,stderr})));
  return {child,closed};
}
test('compiled CLI inspect -> explicit approved verify -> report; exit 0/1/2', async()=>{
  const f=await fixture(); try {
    await f.save(); const common=['--workspace',f.workspace,'--config',f.configPath];
    const inspection=await launch(['inspect',...common]).closed; assert.equal(inspection.code,0,inspection.stderr);
    const plan=JSON.parse(inspection.stdout); assert.equal(plan.recordType,'verifier-plan');
    assert.match(plan.planDigestScope,/^Binds config bytes, executable identities, test file paths/); assert.match(plan.planDigestScope,/Source and test file contents are not included/);
    const args=['verify',...common,'--gate','unit','--state-dir',f.state];
    assert.equal((await launch(args).closed).code,2);
    const pass=await launch([...args,'--approve',plan.planDigest]).closed; assert.equal(pass.code,0,pass.stdout+pass.stderr);
    const result=JSON.parse(pass.stdout); const report=await launch(['report','--state-dir',f.state,'--id',result.evidenceId]).closed;
    assert.equal(report.code,0); assert.equal(JSON.parse(report.stdout).evidenceId,result.evidenceId);
    await f.put('test/pass.test.mjs',"import {test} from 'node:test';test('red',()=>{throw Error('fixture failure')});");
    assert.equal((await launch([...args,'--approve',plan.planDigest]).closed).code,1);
    assert.equal((await launch([...args,'--command','id']).closed).code,2);
    assert.equal((await launch(['report','--state-dir',f.state,'--id','../bad']).closed).code,2);
  } finally { await f.clean(); }
});
for (const [name, controls, trusted, reason] of [
  ['required control wins over trust', ['network-deny'], false, 'REQUIRED_CONTROLS_UNSUPPORTED'],
  ['untrusted', [], false, 'PROJECT_CODE_NOT_TRUSTED'],
  ['no static block is not admission', [], true, null],
] as const) test(`compiled inspect explains execution policy: ${name}`, async () => {
  const f = await fixture(); try {
    f.config.execution.requiredControls = [...controls]; f.config.execution.trustedProjectCode = trusted; await f.save();
    const common = ['--workspace', f.workspace, '--config', f.configPath];
    const inspection = await launch(['inspect', ...common]).closed;
    assert.equal(inspection.code, 0, inspection.stdout); const plan = JSON.parse(inspection.stdout);
    assert.deepEqual(plan.executionPrecheck, { scope: 'runtime-required-controls-project-trust',
      state: reason ? 'BLOCKED' : 'NO_STATIC_BLOCK', firstBlockReason: reason, admission: 'NOT_EVALUATED' });
    await assert.rejects(fs.stat(f.state), { code: 'ENOENT' });
    const run = await launch(['verify', ...common, '--gate', 'unit', '--state-dir', f.state,
      ...(reason ? ['--approve', plan.planDigest] : [])]).closed;
    assert.equal(run.code, 2); const result = JSON.parse(run.stdout);
    assert.deepEqual(result.reasonCodes, [reason ?? 'PLAN_NOT_APPROVED']); assert.equal(result.execution, null);
  } finally { await f.clean(); }
});
test('compiled inspect/verify/report expose and enforce required files without task API or waiver flags', async()=>{
  const f=await fixture();try{
    f.config.snapshot={profile:'workspace-observation-v1',readPaths:['data','test'],excludePaths:[],requiredFiles:['data/input.json']};await f.save();
    const common=['--workspace',f.workspace,'--config',f.configPath];
    const inspection=await launch(['inspect',...common]).closed;assert.equal(inspection.code,0);const plan=JSON.parse(inspection.stdout);
    assert.deepEqual(plan.snapshot.requiredFiles,['data/input.json']);await assert.rejects(fs.stat(f.state));
    const args=['verify',...common,'--gate','unit','--state-dir',f.state,'--approve',plan.planDigest];
    const missing=await launch(args).closed;assert.equal(missing.code,2);const blocked=JSON.parse(missing.stdout);
    assert.deepEqual(blocked.reasonCodes,['REQUIRED_INPUTS_UNOBSERVED']);assert.equal(blocked.execution,null);
    const report=await launch(['report','--id',blocked.evidenceId,'--state-dir',f.state]).closed;assert.equal(report.code,0);assert.equal(JSON.parse(report.stdout).status,'BLOCKED');
    assert.equal((await launch([...args,'--allow-missing','true']).closed).code,2);
    await f.put('data/input.json','{}');assert.equal((await launch(args).closed).code,0);
  }finally{await f.clean();}
});
test('CLI missing workspace/config/test paths have bounded actionable diagnostics', async()=>{
  const f=await fixture();try{
    await f.save();
    const missingTest=path.join(f.workspace,'test/missing.test.mjs');
    f.config.gates.unit.argv[2]='test/missing.test.mjs';await f.save();
    for(const [workspace,config,target] of [
      [path.join(f.root,'absent-workspace'),f.configPath,path.join(f.root,'absent-workspace')],
      [f.workspace,'absent.json',path.join(f.workspace,'absent.json')],
      [f.workspace,f.configPath,missingTest],
    ]){
      const call=await launch(['inspect','--workspace',workspace,'--config',config]).closed;
      const r=JSON.parse(call.stdout);assert.equal(call.code,2);assert.deepEqual(r.reasonCodes,['PATH_NOT_FOUND']);
      assert.equal(r.diagnostic.path,target);assert.ok(r.diagnostic.message);assert.equal(r.execution,null);assert.equal(call.stderr,'');
    }
  }finally{await f.clean();}
});
test('diagnostics scrub known forms and never expose arbitrary exception text',()=>{
  const r=blockedError(new Rejected('PATH_NOT_FOUND',{message:'token=synthetic-credential',path:'/tmp/'+('가'.repeat(3000))}));
  assert.ok(!r.diagnostic!.message.includes('synthetic-credential'));assert.ok(Buffer.byteLength(r.diagnostic!.path!)<=2048);
  const unknown=blockedError(new Error('private raw exception'));assert.equal(unknown.diagnostic,undefined);assert.ok(!JSON.stringify(unknown).includes('private raw'));
});
test('compiled CLI exposes and executes fixed tsx multi-file plan',async()=>{
  const f=await fixture();try{
    await fixtureTsx(f.workspace);
    await f.put('test/enum.test.ts',"import{test}from'node:test';enum E{Good=42}test('enum',()=>{if(E.Good!==42)throw Error('bad')});");
    f.config.gates.unit.argv=['--import','tsx','--test','--test-reporter=tap','test/enum.test.ts','test/pass.test.mjs'];
    f.config.gates.unit.minimumTests=2;await f.save();
    const common=['--workspace',f.workspace,'--config',f.configPath];const inspection=await launch(['inspect',...common]).closed;
    assert.equal(inspection.code,0,inspection.stdout);const plan=JSON.parse(inspection.stdout);
    assert.equal(plan.gates.unit.loader.version,'4.23.15');assert.ok(plan.gates.unit.resolvedArgv[1].startsWith('file:'));
    const call=await launch(['verify',...common,'--gate','unit','--approve',plan.planDigest,'--state-dir',f.state]).closed;
    assert.equal(call.code,0,call.stdout);assert.equal(JSON.parse(call.stdout).tests.passed,2);
  }finally{await f.clean();}
});
test('process death leaves durable dispatch reservation and BUSY; no PID-based takeover', async()=>{
  const f=await fixture(); let gatePid: number|undefined; let child: ReturnType<typeof launch>|undefined;
  try {
    f.config.gates.unit=await f.program('hang.mjs',"import fs from 'node:fs';fs.writeFileSync('gate.pid',String(process.pid));setInterval(()=>{},1000);");
    f.config.gates.unit.timeoutMs=10000; await f.save();const plan=await loadPlan(f.workspace,f.configPath);
    child=launch(['verify','--workspace',f.workspace,'--config',f.configPath,'--gate','unit','--approve',plan.planDigest,'--state-dir',f.state]);
    for(let i=0;i<150;i++){try{gatePid=Number(await fs.readFile(path.join(f.workspace,'gate.pid'),'utf8'));break;}catch{await pause(20);}}
    assert.ok(gatePid); child.child.kill('SIGKILL'); await child.closed;
    // Fixture-owned child only. The product does not infer safe cleanup from its parent's death.
    process.kill(-gatePid,'SIGKILL'); gatePid=undefined;
    const runs=await fs.readdir(path.join(f.state,'runs')); const state=JSON.parse(await fs.readFile(path.join(f.state,'runs',runs[0],'state.json'),'utf8'));
    assert.equal(state.phase,'dispatching'); await assert.rejects(new Store(f.state).read(runs[0]));
    const v=await f.prepare(); assert.deepEqual((await v.verify({gateId:'unit'})).reasonCodes,['BUSY']);
  } finally { if(gatePid)try{process.kill(-gatePid,'SIGKILL')}catch{} if(child?.child.exitCode===null)child.child.kill('SIGKILL');await f.clean(); }
});
test('evidence write failure cannot return PASS or silently release reservation',async()=>{
  const f=await fixture();const original=Store.prototype.save;
  try{
    const v=await f.prepare();Store.prototype.save=async()=>{throw Error('injected storage failure')};
    const r=await v.verify({gateId:'unit'});assert.equal(r.status,'BLOCKED');assert.equal(r.evidenceId,null);assert.deepEqual(r.reasonCodes,['EVIDENCE_OR_CLEANUP_FAILURE']);
    Store.prototype.save=original; assert.deepEqual((await v.verify({gateId:'unit'})).reasonCodes,['BUSY']);
  } finally {Store.prototype.save=original;await f.clean();}
});
test('owned surviving same-group descendant is killed, not accepted as completion',async()=>{
  const f=await fixture();let pid:number|undefined;
  try{
    f.config.gates.unit=await f.program('descendant.mjs',"import{spawn}from'node:child_process';import fs from'node:fs';const p=spawn(process.execPath,['-e','setInterval(()=>{},1000)'],{stdio:'ignore'});fs.writeFileSync('desc.pid',String(p.pid));p.unref();");
    const r=await (await f.prepare()).verify({gateId:'unit'}); pid=Number(await fs.readFile(path.join(f.workspace,'desc.pid'),'utf8'));
    assert.equal(r.status,'BLOCKED');assert.deepEqual(r.reasonCodes,['UNEXPECTED_DESCENDANTS']);assert.equal(r.execution?.cleanupConfirmed,true);
  }finally{if(pid)try{process.kill(pid,'SIGKILL')}catch{}await f.clean();}
});
