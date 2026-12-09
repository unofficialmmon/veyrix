import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {discover,draftConfig,projectRoot,textFile} from '../tools/auto-plan.mjs';
const backend={client:'/tmp/approved-docker',socket:'/tmp/approved.sock',daemonId:'fixture'};
async function fixture(t){const root=await fs.mkdtemp(path.join(os.tmpdir(),'vh-auto-plan-'));t.after(()=>fs.rm(root,{recursive:true}));
 const put=async(p,data)=>{const f=path.join(root,p);await fs.mkdir(path.dirname(f),{recursive:true});await fs.writeFile(f,data);};
 const header=Buffer.from('444952430000000200000000','hex');await put('.git/index',Buffer.concat([header,createHash('sha1').update(header).digest()]));await put('lib/add.js','export const add=(a,b)=>a+b;');await put('tests/add.test.js',"test('add',()=>{});\n");return {root,put};}
test('explicit node test argv keeps selection and order; package lifecycle or ambiguous names do not run',async t=>{
 const {root,put}=await fixture(t);await put('tests/other.test.js',"test('other',()=>{});\n");await put('package.json',JSON.stringify({scripts:{test:'node --test tests/other.test.js tests/add.test.js'}}));let p=await discover(root,backend);assert.deepEqual(p.context,['tests/other.test.js','tests/add.test.js']);assert.deepEqual(p.scope,['lib/add.js']);assert.deepEqual(p.leaves,['other','add']);assert.deepEqual(p.inputs,['package.json']);
 for(const scripts of [{test:'node --test',pretest:'never execute'},{test:'node --test && npm run other'},{test:'node --test ./unresolved.test.js'}]){await put('package.json',JSON.stringify({scripts}));assert.equal((await discover(root,backend)).mode,'native');}
 await put('package.json','{}');await put('tests/other.test.js',"test('add',()=>{});\n");assert.equal((await discover(root,backend)).reason,'AMBIGUOUS_TEST_NAMES');
});
test('unsupported or oversized input and control metadata never become an inferred permission',async t=>{
 const {root,put}=await fixture(t);await put('package.json','invalid');assert.equal((await discover(root,backend)).reason,'UNREADABLE_PACKAGE_MANIFEST');await put('package.json','{}');await put('lib/large.js','x'.repeat(65537));assert.equal((await discover(root,backend)).reason,'ROOM_FILE_LIMIT');await fs.unlink(path.join(root,'lib/large.js'));await fs.symlink('/nonexistent',path.join(root,'tests/link.test.js'));assert.equal((await discover(root,backend)).mode,'native');await assert.rejects(textFile(path.join(root,'tests/link.test.js')));
 await put('.veyrix-harness/config.json','{}');await assert.rejects(discover(root,backend),{code:'SELECTED_BACKEND_MISMATCH'});await put('.veyrix-harness/config.json','not json');await assert.rejects(discover(root,backend));
});
test('nested package picks its own context; never use nested git to drop an enclosing enrollment',async t=>{
 const {root,put}=await fixture(t);await put('sub/package.json','{}');await put('sub/deep/marker','x');const sub=path.join(root,'sub'),cwd=path.join(sub,'deep');assert.equal(await projectRoot(cwd,os.homedir()),sub);assert.equal(await projectRoot(cwd,os.homedir(),async d=>d===root),root);
 await put('sub/.git/index','x');await assert.rejects(projectRoot(cwd,os.homedir(),async d=>d===root),{code:'NESTED_MANAGED_PROJECT'});
});
test('v2 projects never reach automatic routing, including configured, nested or registered roots',async t=>{
 const {root,put}=await fixture(t);
 await put('veyrix.json','{}');
 const blocked={code:'CODING_MANAGED_OWNERSHIP_UNSUPPORTED'};
 await assert.rejects(discover(root,backend),blocked);
 await put('.veyrix-harness/config.json','not parsed');await assert.rejects(discover(root,backend),blocked);
 await put('sub/package.json','{}');const sub=path.join(root,'sub');
 for(const registered of [root,sub])await assert.rejects(projectRoot(sub,os.homedir(),async d=>d===registered),blocked);
});
test('a draft proposes explicit argv, file scope, leaves and byte pins, but not trust',async t=>{
 const {root,put}=await fixture(t);await put('tests/unused.test.js',"test('not selected',()=>{});\n");
 await put('package.json',JSON.stringify({scripts:{test:'node --test tests/add.test.js'}}));
 const c=await draftConfig(root,backend),g=c.gates.unit;
 assert.equal(c.execution.trustedProjectCode,false);assert.deepEqual(c.taskGatePolicy.requiredGateIds,['unit']);
 assert.deepEqual(c.snapshot.requiredFiles,['lib/add.js','tests/add.test.js','package.json']);assert.deepEqual(c.snapshot.readPaths,c.snapshot.requiredFiles);
 assert.deepEqual(g.argv,['--test','--test-reporter=tap','tests/add.test.js']);assert.deepEqual(g.testExpectations.requiredPaths,[['add']]);
 assert.deepEqual(g.testInputs.files,[{path:'tests/add.test.js',digest:'sha256:'+createHash('sha256').update(await fs.readFile(path.join(root,'tests/add.test.js'))).digest('hex')}]);
 assert.equal(await fs.stat(path.join(root,'.veyrix-harness')).catch(e=>e.code),'ENOENT');
 await assert.rejects(draftConfig(root,backend,'TASK.md'),{code:'DRAFT_REFERENCE_NOT_IN_INPUTS'});
 await assert.rejects(draftConfig(root,backend,'../TASK.md'),{code:'UNSUPPORTED_DRAFT_REFERENCE'});
 await assert.rejects(draftConfig(root,{...backend,client:path.join(root,'docker')}),{code:'INVALID_DOCKER_ENDPOINT'});
 await assert.rejects(draftConfig('.',backend),{code:'DRAFT_REQUIRES_PROJECT_ROOT'});
});
test('draft refuses existing or enclosing policies and never substitutes a native run',async t=>{
 const {root,put}=await fixture(t);
 await put('package.json',JSON.stringify({scripts:{test:'npm exec other'}}));
 await assert.rejects(draftConfig(root,backend),{code:'PROJECT_TEST_REQUIRES_NATIVE_TOOLCHAIN'});
 await put('.veyrix-harness/config.json','invalid; do not read');await assert.rejects(draftConfig(root,backend),{code:'DRAFT_CONFIG_ALREADY_EXISTS'});
 await assert.rejects(draftConfig(path.join(root,'.agents/project'),backend),{code:'DRAFT_REQUIRES_STANDALONE_PROJECT'});
 await put('sub/file','');await assert.rejects(draftConfig(path.join(root,'sub'),backend),{code:'DRAFT_REQUIRES_STANDALONE_PROJECT'});
 await put('veyrix.json','');await assert.rejects(draftConfig(root,backend),{code:'CODING_MANAGED_OWNERSHIP_UNSUPPORTED'});
 await assert.rejects(draftConfig(path.join(root,'sub'),backend),{code:'CODING_MANAGED_OWNERSHIP_UNSUPPORTED'});
});
test('pytest / cargo / go are hints, never project-controlled commands',async t=>{
 for(const [f,reason] of [['pytest.ini','PYTHON_PROJECT'],['go.mod','GO_PROJECT'],['Cargo.toml','RUST_PROJECT']]){const {root,put}=await fixture(t);await put(f,'dummy');assert.deepEqual([(await discover(root,backend)).mode,(await discover(root,backend)).reason],['native',reason]);}
});
