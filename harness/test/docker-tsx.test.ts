import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';
import path from 'node:path';
import {dockerFixture} from './docker-fixture.ts';
import {fixtureTsx,dockerTsxConfig} from './tsx-fixture.ts';
import {digest,loadPlan,validateConfig} from '../src/config.ts';
import {materialize,validateManifest} from '../src/materialize.ts';
import {DockerClient} from '../src/docker-backend.ts';
import {RUNTIME_BINARY,RUNTIME_BINARY_BYTES,RUNTIME_BINARY_DIGEST,RUNTIME_ROOTS,inputFileLimit} from '../src/runtime-policy.ts';
import {observeInputs,domainReady,OBSERVATION_LIMITS} from '../src/observation.ts';
import {formatPlan} from '../src/terminal.ts';
const fails=(code:string)=>(e:any)=>e.code===code;
async function runtimeFixture(){
  const f=await dockerFixture();await fixtureTsx(f.workspace);dockerTsxConfig(f.config);
  await f.put('test/runtime.test.ts',"import{test}from'node:test';enum E{Answer=42}test('enum',()=>{if(E.Answer!==42)throw Error('bad')});");await f.save();return f;
}
const using=(fn:(f:Awaited<ReturnType<typeof runtimeFixture>>)=>Promise<void>)=>async()=>{const f=await runtimeFixture();try{await fn(f);}finally{await f.clean();}};

test('Docker tsx requires a new explicit runtime grant and all dependency roots, never scope inference',using(async f=>{
  validateConfig(f.config);
  for(const change of [(c:any)=>delete c.snapshot.runtime,(c:any)=>c.snapshot.runtime.profile='any',
    (c:any)=>c.snapshot.runtime.binary='/usr/bin/esbuild',(c:any)=>c.snapshot.dependencyRoots.pop(),
    (c:any)=>delete c.execution.backend,(c:any)=>c.gates.unit.argv=c.gates.unit.argv.slice(2),
    (c:any)=>c.gates.unit.env.ESBUILD_BINARY_PATH='/tmp/evil',(c:any)=>c.gates.unit.executable='/bin/node']){
    const c=structuredClone(f.config);change(c);assert.throws(()=>validateConfig(c));
  }
  const policy=f.config.snapshot!;
  assert.equal(OBSERVATION_LIMITS.fileBytes,8388608);assert.equal(inputFileLimit('other',policy.profile==='workspace-inputs-v2'?policy.runtime:undefined),8388608);
  assert.equal(inputFileLimit(RUNTIME_BINARY),8388608);
}));

test('runtime exclusions win before opening aliased or unreadable package content',using(async f=>{
  await fs.rename(path.join(f.workspace,'node_modules/esbuild'),path.join(f.root,'outside-esbuild'));
  await fs.symlink(path.join(f.root,'outside-esbuild'),path.join(f.workspace,'node_modules/esbuild'));
  for(const p of ['node_modules','node_modules/esbuild','node_modules/esbuild/lib/main.js']){
    f.config.snapshot!.excludePaths=[p];await f.save();await assert.rejects(loadPlan(f.workspace,f.configPath),fails('DOCKER_TSX_EXCLUDED'));
  }
}));

test('runtime inspection never imports loaders or binaries and binds every selected package byte',using(async f=>{
  await f.put('node_modules/tsx/dist/loader.mjs',"import fs from'node:fs';fs.writeFileSync('INSPECTION-EXECUTED','bad');");
  const p=await loadPlan(f.workspace,f.configPath);assert.ok(p.bindings.unit.tsx?.runtime);
  assert.equal(p.bindings.unit.executionArgv?.[1],'file:///vh-workspace/node_modules/tsx/dist/loader.mjs');
  await assert.rejects(fs.stat(path.join(f.workspace,'INSPECTION-EXECUTED')),{code:'ENOENT'});
  await fs.appendFile(path.join(f.workspace,'node_modules/esbuild/lib/main.js'),'\n// byte drift');
  assert.notEqual((await loadPlan(f.workspace,f.configPath)).planDigest,p.planDigest);
}));

for(const kind of ['missing','version','exports','dependency','binary-byte','binary-mode','nested','alias','hardlink','secret','oversize'] as const){
  test(`runtime package layout rejects ${kind} without install/import/global fallback`,using(async f=>{
    const pkg=path.join(f.workspace,'node_modules/esbuild/package.json');
    if(kind==='missing')await fs.rm(path.join(f.workspace,'node_modules/esbuild'),{recursive:true});
    if(['version','exports','dependency'].includes(kind)){const v=JSON.parse(await fs.readFile(pkg,'utf8'));if(kind==='version')v.version='0.28.1';if(kind==='exports')v.exports='./evil.js';if(kind==='dependency')v.dependencies={unexpected:'1'};await fs.writeFile(pkg,JSON.stringify(v));}
    if(kind==='binary-byte'){const file=await fs.open(path.join(f.workspace,RUNTIME_BINARY),'r+');try{await file.write(Buffer.from('BAD'),0,3,0);}finally{await file.close();}}
    if(kind==='binary-mode')await fs.chmod(path.join(f.workspace,RUNTIME_BINARY),0o644);
    if(kind==='nested')await f.put('node_modules/tsx/node_modules/esbuild/package.json','{}');
    if(kind==='alias'){await fs.rename(pkg,pkg+'.real');await fs.symlink('package.json.real',pkg);}
    if(kind==='hardlink')await fs.link(pkg,pkg+'.extra');
    if(kind==='secret')await f.put('node_modules/tsx/.env','SYNTHETIC-NOT-A-SECRET');
    if(kind==='oversize')await fs.writeFile(path.join(f.workspace,'node_modules/esbuild/too-big'),Buffer.alloc(8388609));
    await assert.rejects(loadPlan(f.workspace,f.configPath));
  }));
}

test('same-buffer materialization includes pinned ELF and runtime identity, with unchanged global limits',using(async f=>{
  const p=await loadPlan(f.workspace,f.configPath),m=await materialize(p);validateManifest(m.manifest);
  const binary=m.manifest.entries.find(e=>e.path===RUNTIME_BINARY)!;
  assert.equal(binary.size,RUNTIME_BINARY_BYTES);assert.equal(binary.digest,RUNTIME_BINARY_DIGEST);assert.equal(binary.mode,0o755);
  assert.deepEqual(m.manifest.runtime,p.bindings.unit.tsx?.runtime);
  const o=await observeInputs(f.workspace,f.configPath,f.config.snapshot!,undefined,p.configDigest);
  assert.equal(domainReady(o),true,JSON.stringify(o.issues));assert.ok(o.bytesRead>8388608&&o.bytesRead<=33554432);
  assert.ok(formatPlan(p,'unit',f.state).includes('tsx-esbuild-linux-x64-v1'));
}));

test('runtime and normal files do not gain a general large-file exception',using(async f=>{
  await f.put('large-data','');await fs.writeFile(path.join(f.workspace,'large-data'),Buffer.alloc(8388609));
  const p=await loadPlan(f.workspace,f.configPath);await assert.rejects(materialize(p),fails('INPUT_DOMAIN_UNOBSERVED'));
  await fs.unlink(path.join(f.workspace,'large-data'));delete (f.config.snapshot as any).runtime;f.config.gates.unit.argv=f.config.gates.unit.argv.slice(2);await f.save();
  const old=await loadPlan(f.workspace,f.configPath);await assert.rejects(materialize(old),fails('INPUT_DOMAIN_UNOBSERVED'));
}));

test('post-plan package drift and missing captured runtime buffers never materialize an unapproved runtime',using(async f=>{
  const p=await loadPlan(f.workspace,f.configPath);
  await fs.appendFile(path.join(f.workspace,'node_modules/esbuild/lib/main.js'),'\n// drift');
  await assert.rejects(materialize(p),fails('DOCKER_TSX_RUNTIME_CHANGED'));
}));

test('runtime manifest cannot widen binary path/bytes/identity or silently omit its opt-in',using(async f=>{
  const m=(await materialize(await loadPlan(f.workspace,f.configPath))).manifest;
  for(const mutate of [(v:any)=>delete v.runtime,(v:any)=>v.runtime.profile='other',(v:any)=>v.runtime.env={},
    (v:any)=>v.entries.find((e:any)=>e.path===RUNTIME_BINARY).digest='sha256:'+'0'.repeat(64),
    (v:any)=>v.entries.find((e:any)=>e.path===RUNTIME_BINARY).path='other-binary',
    (v:any)=>v.entries.find((e:any)=>e.path===RUNTIME_BINARY).mode=0o644,
    (v:any)=>v.runtime.packageDigest='sha256:'+'0'.repeat(64)]){
    const v=structuredClone(m);mutate(v);assert.throws(()=>validateManifest(v));
  }
}));

test('tsx required controls, no-trust, injection, and runtime plan drift block before Docker dispatch',async t=>{
  const f=await runtimeFixture();let calls=0;t.mock.method(DockerClient.prototype,'call',()=>{calls++;throw Error('must not contact Docker');});
  try{
    f.config.execution.requiredControls=['secret-isolation'];let v=await f.prepare();assert.deepEqual((await v.verify({gateId:'unit'})).reasonCodes,['REQUIRED_CONTROLS_UNSUPPORTED']);
    f.config.execution.requiredControls=[];f.config.execution.trustedProjectCode=false;v=await f.prepare();assert.deepEqual((await v.verify({gateId:'unit'})).reasonCodes,['PROJECT_CODE_NOT_TRUSTED']);
    f.config.execution.trustedProjectCode=true;v=await f.prepare();assert.deepEqual((await v.verify({gateId:'unit',runtime:{profile:'none'}})).reasonCodes,['INVALID_REQUEST']);
    await fs.appendFile(path.join(f.workspace,'node_modules/esbuild/lib/main.js'),'\n// drift');assert.deepEqual((await v.verify({gateId:'unit'})).reasonCodes,['PLAN_DRIFT']);assert.equal(calls,0);
    assert.ok(RUNTIME_ROOTS.length===3);assert.notEqual(digest(f.config), '');
  }finally{await f.clean();}
});
