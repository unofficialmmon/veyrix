import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';
import path from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {fileURLToPath} from 'node:url';
import {fixture,testGate} from './helpers.ts';
import {fixtureTsx} from './tsx-fixture.ts';
import {parseNodeTap} from '../src/tap.ts';
import {expectationDigest,requiredLeafTracker,unobservedExpectations,validTestExpectations,validTestExpectationResult} from '../src/test-expectations.ts';
import type {TestExpectations} from '../src/test-expectations.ts';
import {validateConfig,loadPlan,digest} from '../src/config.ts';
import {Store} from '../src/store.ts';
import {createTask,approveTask,runTask,taskStatus} from '../src/tasks.ts';
import {formatPlan,formatResult} from '../src/terminal.ts';
const exec=promisify(execFile),cli=fileURLToPath(new URL('../dist/src/cli.js',import.meta.url));
const policy=(...requiredPaths:string[][]):TestExpectations=>({profile:'node-required-leaves-v1',requiredPaths});
const tap=(name='required')=>`TAP version 13\n# Subtest: ${name}\nok 1 - ${name}\n  ---\n  duration_ms: 1\n  type: 'test'\n  ...\n1..1\n# tests 1\n# suites 0\n# pass 1\n# fail 0\n# cancelled 0\n# skipped 0\n# todo 0\n# duration_ms 1\n`;
async function using(name:string,fn:(f:Awaited<ReturnType<typeof fixture>>)=>Promise<void>){const f=await fixture();try{await fn(f);}finally{
 if(process.env.VH_LOCAL_ARTIFACTS){const dir=path.join(process.env.VH_LOCAL_ARTIFACTS,'test-expectations-'+name);await fs.mkdir(path.dirname(dir),{recursive:true});await fs.cp(f.root,dir,{recursive:true});}await f.clean();
}}

test('fixed leaf paths are strict, bounded, case-sensitive, ordered and canonical-digest bound',()=>{
 const p=policy(['suite','leaf'],['another']);assert.equal(validTestExpectations(p),true);assert.equal(expectationDigest(p),digest(p));assert.notEqual(expectationDigest(p),expectationDigest(policy(['another'],['suite','leaf'])));
 for(const v of [{...p,allowMissing:true},policy(),policy([]),policy([' a']),policy(['a ']),policy(['a#SKIP']),policy(['a\\n']),policy(['\u0000']),policy(['é']),policy(['x'.repeat(201)]),policy(Array(9).fill('a')),policy(...Array(33).fill(['a'])),policy(['same'],['same']),policy(...Array.from({length:32},(_,i)=>[i+'x'.repeat(199),'x'.repeat(200)]))])assert.equal(validTestExpectations(v),false,JSON.stringify(v).slice(0,200));
});

test('assessor matches one exact passed leaf; duplicates/nonpassing and hierarchy changes never substitute',()=>{
 const p=policy(['suite','leaf'],['same']),a=requiredLeafTracker(p);a.observe(['suite','leaf'],true);a.observe(['same'],true);a.observe(['same'],true);a.observe(['leaf'],true);
 assert.deepEqual(a.result().unmet,[{index:1,reason:'AMBIGUOUS'}]);assert.equal(a.result().matched,1);
 const b=requiredLeafTracker(p);b.observe(['suite','leaf'],false);b.observe(['Same'],true);assert.deepEqual(b.result().unmet,[{index:0,reason:'NON_PASSING'},{index:1,reason:'MISSING'}]);
 const literal=requiredLeafTracker(policy(['leaf*']));literal.observe(['leaf'],true);assert.equal(literal.result().matched,0);literal.observe(['leaf*'],true);assert.equal(literal.result().state,'SATISFIED');
 assert.equal(validTestExpectationResult(unobservedExpectations(p)),true);
 for(const v of [{...a.result(),matched:2},{...a.result(),unmet:[{index:2,reason:'MISSING'}]},{...a.result(),state:'NOT_OBSERVED'},{...a.result(),unmet:[{index:1,reason:'MISSING'},{index:1,reason:'MISSING'}]}])assert.equal(validTestExpectationResult(v),false);
});

test('pinned parser only assesses complete cross-checked TAP and excludes file wrappers',()=>{
 const p=policy(['required']),ok=parseNodeTap(tap(),'test/unit.mjs','/workspace',p);assert.equal(ok.complete,true);if(ok.complete)assert.equal(ok.testExpectations?.state,'SATISFIED');
 const wrapper=parseNodeTap(tap('test/unit.mjs'),'test/unit.mjs','/workspace',policy(['test/unit.mjs']));assert.equal(wrapper.complete,true);if(wrapper.complete){assert.equal(wrapper.tests.passed,0);assert.equal(wrapper.testExpectations?.state,'UNSATISFIED');}
 for(const broken of [tap().slice(0,-20),tap().replace('# pass 1','# pass 2'),tap()+'trailing'])assert.equal(parseNodeTap(broken,'test/unit.mjs','/workspace',p).complete,false);
 const legacy=parseNodeTap(tap(),'test/unit.mjs','/workspace');if(legacy.complete)assert.equal('testExpectations' in legacy,false);
});

test('parent TODO cannot qualify its passed child as a required passing path',()=>{
 const output="TAP version 13\n# Subtest: parent\n    # Subtest: child\n    ok 1 - child\n      ---\n      duration_ms: 1\n      type: 'test'\n      ...\n    1..1\nok 1 - parent # TODO\n  ---\n  duration_ms: 2\n  type: 'test'\n  ...\n1..1\n# tests 2\n# suites 0\n# pass 1\n# fail 0\n# cancelled 0\n# skipped 0\n# todo 1\n# duration_ms 3\n";
 const parsed=parseNodeTap(output,'test/unit.mjs','/workspace',policy(['parent','child']));assert.equal(parsed.complete,true);if(parsed.complete){assert.equal(parsed.tests.passed,1);assert.deepEqual(parsed.testExpectations?.unmet,[{index:0,reason:'NON_PASSING'}]);}
});

test('config rejects unknown/empty/escaped profiles and check Gate expectations',()=>using('config',async f=>{
 for(const v of [{...policy(['works']),profile:'arbitrary'},policy(['line\nname']),policy()]){
  const c=structuredClone(f.config);c.gates.unit.testExpectations=v as TestExpectations;assert.throws(()=>validateConfig(c));
 }
 const g={...testGate('test/pass.test.mjs'),claimKind:'check' as const,parser:'exit-code-v1' as const,argv:['--check','test/pass.test.mjs'],testExpectations:policy(['works'])};delete g.minimumTests;
 assert.throws(()=>validateConfig({...f.config,gates:{unit:g}}));
}));

test('real native Gate blocks a substitute passing leaf even when numeric minimum remains satisfied',()=>using('substitute',async f=>{
 f.config.gates.unit.testExpectations=policy(['works']);const v=await f.prepare();const first=await v.verify({gateId:'unit'});assert.equal(first.status,'ACTUAL_PASS');assert.equal(first.testExpectations?.state,'SATISFIED');
 await f.put('test/pass.test.mjs',"import{test}from'node:test';test('replacement',()=>{});");const missing=await v.verify({gateId:'unit'});assert.equal(missing.tests?.passed,1);assert.equal(missing.status,'BLOCKED');assert.deepEqual(missing.reasonCodes,['REQUIRED_TESTS_UNSATISFIED']);assert.deepEqual(missing.testExpectations?.unmet,[{index:0,reason:'MISSING'}]);
 const saved=await new Store(f.state).read(missing.evidenceId!);assert.deepEqual(saved.testExpectations,missing.testExpectations);assert.match(formatResult(missing),/필수 leaf index \[0\]: MISSING/);
}));

test('nested suite/test paths are literal identities, not flat title or suite counts',()=>using('nested',async f=>{
 await f.put('test/pass.test.mjs',"import{describe,it}from'node:test';describe('cart',()=>{it('zero removes item',()=>{});it('positive keeps item',()=>{});});");
 f.config.gates.unit.testExpectations=policy(['cart','zero removes item'],['cart','positive keeps item']);const pass=await(await f.prepare()).verify({gateId:'unit'});assert.equal(pass.status,'ACTUAL_PASS',JSON.stringify(pass));assert.equal(pass.testExpectations?.matched,2);assert.equal(pass.tests?.passed,2);
 f.config.gates.unit.testExpectations=policy(['zero removes item'],['cart']);const absent=await(await f.prepare()).verify({gateId:'unit'});assert.equal(absent.status,'BLOCKED');assert.equal(absent.testExpectations?.matched,0);assert.ok(absent.testExpectations?.unmet.every(u=>u.reason==='MISSING'));
}));

for(const kind of ['skip','todo'] as const)test(`real ${kind} required leaf cannot be replaced by another pass`,()=>using(kind,async f=>{
 await f.put('test/pass.test.mjs',`import{test}from'node:test';test.${kind}('required',()=>{});test('other',()=>{});`);f.config.gates.unit.testExpectations=policy(['required']);
 const r=await(await f.prepare()).verify({gateId:'unit'});assert.equal(r.status,'BLOCKED',JSON.stringify(r));assert.equal(r.tests?.passed,1);assert.deepEqual(r.reasonCodes,['REQUIRED_TESTS_UNSATISFIED']);assert.deepEqual(r.testExpectations?.unmet,[{index:0,reason:'NON_PASSING'}]);
}));

test('same full leaf path across multiple files is ambiguous even when all duplicates pass',()=>using('duplicate',async f=>{
 for(const p of ['test/pass.test.mjs','test/second.test.mjs'])await f.put(p,"import{test}from'node:test';test('duplicate',()=>{});");
 f.config.gates.unit.argv.push('test/second.test.mjs');f.config.gates.unit.minimumTests=2;f.config.gates.unit.testExpectations=policy(['duplicate']);
 const r=await(await f.prepare()).verify({gateId:'unit'});assert.equal(r.status,'BLOCKED');assert.equal(r.tests?.passed,2);assert.deepEqual(r.testExpectations?.unmet,[{index:0,reason:'AMBIGUOUS'}]);
}));

test('assertion failure is still ACTUAL_FAIL and unrelated failures cannot be hidden by satisfied names',()=>using('failure',async f=>{
 await f.put('test/pass.test.mjs',"import{test}from'node:test';test('required',()=>{});test('other',()=>{throw Error('red')});");f.config.gates.unit.testExpectations=policy(['required']);const r=await(await f.prepare()).verify({gateId:'unit'});
 assert.equal(r.status,'ACTUAL_FAIL');assert.deepEqual(r.reasonCodes,['TEST_FAILURE']);assert.equal(r.testExpectations?.state,'SATISFIED');assert.equal(r.tests?.failed,1);
}));

test('empty and interrupted tests never create a satisfied inventory; old count floor is preserved',()=>using('unobserved',async f=>{
 f.config.gates.unit.testExpectations=policy(['required']);await f.put('test/pass.test.mjs','// empty');let r=await(await f.prepare()).verify({gateId:'unit'});assert.equal(r.status,'BLOCKED');assert.deepEqual(r.reasonCodes,['INSUFFICIENT_ELIGIBLE_TESTS']);assert.equal(r.testExpectations?.state,'UNSATISFIED');
 await f.put('test/pass.test.mjs',"import{test}from'node:test';test('required',()=>new Promise(()=>{}));setInterval(()=>{},1000);");f.config.gates.unit.timeoutMs=200;r=await(await f.prepare()).verify({gateId:'unit'});assert.equal(r.status,'ACTUAL_FAIL');assert.deepEqual(r.reasonCodes,['TIMEOUT']);assert.equal(r.testExpectations?.state,'NOT_OBSERVED');assert.equal(r.tests,null);
}));

test('satisfied required names never waive the separate eligible numeric minimum',()=>using('minimum',async f=>{
 f.config.gates.unit.testExpectations=policy(['works']);f.config.gates.unit.minimumTests=2;
 const r=await(await f.prepare()).verify({gateId:'unit'});assert.equal(r.status,'BLOCKED');assert.deepEqual(r.reasonCodes,['INSUFFICIENT_ELIGIBLE_TESTS']);assert.equal(r.testExpectations?.state,'SATISFIED');assert.equal((await new Store(f.state).read(r.evidenceId!)).status,'BLOCKED');
}));

test('native tsx enum transformation retains required leaf identity without alternate preload or argv',()=>using('tsx',async f=>{
 await fixtureTsx(f.workspace);await f.put('test/runtime.test.ts',"import{test}from'node:test';enum E{Answer=42}test('typed requirement',()=>{if(E.Answer!==42)throw Error('bad')});");
 f.config.gates.unit.argv=['--import','tsx','--test','--test-reporter=tap','test/runtime.test.ts'];f.config.gates.unit.testExpectations=policy(['typed requirement']);const r=await(await f.prepare()).verify({gateId:'unit'});assert.equal(r.status,'ACTUAL_PASS',JSON.stringify(r));assert.equal(r.testExpectations?.matched,1);
}));

test('missing trust/unsupported controls/injection still block without execution or satisfaction',()=>using('controls',async f=>{
 f.config.gates.unit.testExpectations=policy(['works']);f.config.execution.requiredControls=['secret-isolation'];let v=await f.prepare(),r=await v.verify({gateId:'unit'});assert.deepEqual(r.reasonCodes,['REQUIRED_CONTROLS_UNSUPPORTED']);assert.equal(r.testExpectations?.state,'NOT_OBSERVED');assert.equal(r.execution,null);
 f.config.execution.requiredControls=[];f.config.execution.trustedProjectCode=false;v=await f.prepare();r=await v.verify({gateId:'unit'});assert.deepEqual(r.reasonCodes,['PROJECT_CODE_NOT_TRUSTED']);assert.equal(r.testExpectations?.state,'NOT_OBSERVED');
 f.config.execution.trustedProjectCode=true;v=await f.prepare();r=await v.verify({gateId:'unit',testExpectations:{requiredPaths:[]}});assert.deepEqual(r.reasonCodes,['INVALID_REQUEST']);assert.equal(r.execution,null);
}));

test('expectation policy changes plan identity and cannot update an existing approved task in place',()=>using('binding',async f=>{
 f.config.gates.unit.testExpectations=policy(['works']);await f.save();const before=await loadPlan(f.workspace,f.configPath),ctx={workspace:f.workspace,stateRoot:f.state,configPath:f.configPath};
 const c=await createTask(ctx,{id:'fixed',title:'fixed leaf',goal:'preserve exact requirement',declaredModifyPaths:[],gateIds:['unit'],maxAttempts:3});await approveTask(ctx,c.id,c.integrityDigest);
 const a=await runTask(ctx,c.id);assert.equal(a.result.testExpectations?.state,'SATISFIED');const status=await taskStatus(ctx,c.id,false);assert.equal(status.history[0].testExpectations?.matched,1);assert.equal(status.gates[0].testExpectations?.state,'SATISFIED');assert.equal(status.completion,'UNAVAILABLE');
 f.config.gates.unit.testExpectations=policy(['other']);await f.save();assert.notEqual((await loadPlan(f.workspace,f.configPath)).planDigest,before.planDigest);await assert.rejects(approveTask(ctx,c.id,c.integrityDigest),/PLAN_DRIFT/);await assert.rejects(runTask(ctx,c.id),/PLAN_DRIFT/);
}));

for(const mutate of ['state','counts','indices','extra','no-tests'] as const)test(`stored expectation ${mutate} corruption is rejected even with a recomputed checksum`,()=>using('corrupt-'+mutate,async f=>{
 f.config.gates.unit.testExpectations=policy(['works']);const r=await(await f.prepare()).verify({gateId:'unit'}),p=path.join(f.state,'runs',r.evidenceId!,'evidence.json'),v=JSON.parse(await fs.readFile(p,'utf8'));delete v.integrityDigest;
 if(mutate==='state')v.testExpectations.state='NOT_OBSERVED';if(mutate==='counts')v.testExpectations.matched=0;if(mutate==='indices')v.testExpectations.unmet=[{index:1,reason:'MISSING'}];if(mutate==='extra')v.testExpectations.approved=true;if(mutate==='no-tests')v.tests=null;
 await fs.writeFile(p,JSON.stringify({...v,integrityDigest:digest(v)}));await assert.rejects(new Store(f.state).read(r.evidenceId!),/CORRUPT_EVIDENCE/);
}));

test('operator plan displays fixed indexed paths; reports persist digests and indices, not full names',()=>using('report',async f=>{
 const label='REGRESSION-MARKER-NOT-SERIALIZED-IN-ASSESSMENT';await f.put('test/pass.test.mjs',`import{test}from'node:test';test(${JSON.stringify(label)},()=>{});`);f.config.gates.unit.testExpectations=policy([label]);const v=await f.prepare(),p=await loadPlan(f.workspace,f.configPath);
 assert.ok(formatPlan(p,'unit',f.state).includes(label));const r=await v.verify({gateId:'unit'});assert.ok(!JSON.stringify(r.testExpectations).includes(label));
 const reported=JSON.parse((await exec(process.execPath,[cli,'report','--state-dir',f.state,'--id',r.evidenceId!],{env:{PATH:process.env.PATH,HOME:f.root,TMPDIR:process.env.TMPDIR}})).stdout);assert.deepEqual(reported.testExpectations,r.testExpectations);
}));
