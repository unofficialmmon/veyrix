import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {discover} from '../tools/auto-plan.mjs';
import {packageChecks,packageScope} from '../tools/package-plan.mjs';
import {snapshot,collectEditor} from '../tools/package-files.mjs';
import {checkOutcome} from '../tools/package-run.mjs';
const script={test:'node --test tests/a.test.js',typecheck:'tsc --noEmit',build:'tsc --noEmit'};
const config=()=>({schemaVersion:1,recordType:'verifier-config',projectId:'pkg',execution:{trustedProjectCode:true,requiredControls:[]},gates:{unit:{kind:'command',claimKind:'test',executable:'node',argv:['--test','--test-reporter=tap','tests/b.test.js'],cwd:'.',env:{},envPassthrough:[],home:'temp',parser:'node-test-tap-v1',minimumTests:2,timeoutMs:1000,maxOutputBytes:16384,waivable:false}}});
async function folder(t){const dir=await fs.mkdtemp(path.join(os.tmpdir(),'vh-package-copy-'));t.after(()=>fs.rm(dir,{recursive:true,force:true}));return dir;}
const checks=(scripts=script,cfg=config(),pkg={})=>packageChecks(JSON.stringify(cfg),JSON.stringify({scripts,...pkg}));
test('native test and existing Gate retain independent argv, minima, time and output limits',()=>{
  const p=checks();assert.deepEqual(p.tests,['tests/a.test.js']);assert.deepEqual(p.gates,[{id:'unit',argv:['node',...config().gates.unit.argv],files:['tests/b.test.js'],minimumTests:2,timeoutMs:1000,maxOutputBytes:16384}]);
  for(const extra of [{pretest:'x'},{postbuild:'x'},{pretypecheck:'x'},{test:'node --test tests/a.test.js && true'},{test:'node --test tests/../a.test.js'},{test:'node --test tests/a.test.js tests/a.test.js'},{build:'npm install'}])assert.throws(()=>checks({...script,...extra}));assert.throws(()=>checks(script,config(),{workspaces:['src']}));
});
test('unsupported project control never becomes permission for copy checks or unmanaged host',async t=>{
  const d=await folder(t);await fs.mkdir(path.join(d,'.veyrix-harness'));await fs.writeFile(path.join(d,'package.json'),JSON.stringify({scripts:script}));const c=config(),file=path.join(d,'.veyrix-harness/config.json');await fs.writeFile(file,JSON.stringify(c));assert.equal((await discover(d,{})).mode,'package-copy');await assert.rejects(discover(d,null));c.execution.trustedProjectCode=false;await fs.writeFile(file,JSON.stringify(c));await assert.rejects(discover(d,{}),{code:'PROJECT_CODE_NOT_TRUSTED'});
});
test('staging excludes hidden/credential inputs, preserves only bounded internal dependency links, detects added entries',async t=>{
  const root=await folder(t),stage=await folder(t);for(const d of ['src','node_modules/.bin','node_modules/example'])await fs.mkdir(path.join(root,d),{recursive:true});for(const f of ['src/task.js','src/.env','node_modules/example/auth.json','node_modules/example/tool.js'])await fs.writeFile(path.join(root,f),'example');await fs.symlink('../example/tool.js',path.join(root,'node_modules/.bin/tool'));const s=await snapshot(root,stage);assert.equal((await snapshot(stage,undefined,{staged:true})).id,s.id);assert.deepEqual(s.entries.filter(x=>x[1]==='file').map(x=>x[0]),['src/task.js','node_modules/example/tool.js']);await fs.writeFile(path.join(stage,'src/.env'),'unexpected');await assert.rejects(snapshot(stage,undefined,{staged:true}),{code:'PACKAGE_STAGE_EXTRA_ENTRY'});await fs.symlink(root+'/src/task.js',path.join(root,'node_modules/bad'));await assert.rejects(snapshot(root),{code:'PACKAGE_DEPENDENCY_ALIAS'});
});
test('scope is bounded to the source subtree; missing and unselected returned files block',async t=>{
  const d=await folder(t);await fs.mkdir(path.join(d,'src/sub'),{recursive:true});await fs.writeFile(path.join(d,'src/sub/code.ts'),'ok');const scope=await packageScope(d,path.join(d,'src/sub'));assert.deepEqual(scope,['src/sub/code.ts']);assert.equal((await collectEditor(d,scope)).size,1);await assert.rejects(packageScope(d,path.dirname(d)),{code:'START_FROM_SOURCE_DIRECTORY'});await fs.writeFile(path.join(d,'unexpected'),'x');await assert.rejects(collectEditor(d,scope),{code:'UNEXPECTED_ROOM_ENTRY'});await fs.unlink(path.join(d,'unexpected'));await fs.unlink(path.join(d,'src/sub/code.ts'));await assert.rejects(collectEditor(d,scope),{code:'ROOM_FILE_MISSING'});
});
test('a zero exit cannot rescue invalid TAP, insufficient passes, or missing required leaves',()=>{
  const c={minimumTests:2},p={complete:true,tests:{passed:2,failed:0,cancelled:0}};assert.equal(checkOutcome(1,{complete:false},c),'BLOCKED');assert.equal(checkOutcome(0,{...p,tests:{...p.tests,passed:1}},c),'BLOCKED');assert.equal(checkOutcome(0,p,{...c,expectations:{}}),'BLOCKED');assert.equal(checkOutcome(137,p,c),'BLOCKED');assert.equal(checkOutcome(1,p,c),'ACTUAL_FAIL');assert.equal(checkOutcome(0,p,c),'ACTUAL_PASS');assert.equal(checkOutcome(0,null,{}),'ACTUAL_PASS');
});
