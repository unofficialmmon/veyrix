import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { fixture, testGate } from './helpers.ts';
import { fixtureTsx } from './tsx-fixture.ts';
import { loadPlan, validateConfig, TSX_VERSION } from '../src/config.ts';

async function using(fn: (f: Awaited<ReturnType<typeof fixture>>) => Promise<void>) {
  const f = await fixture(); try { await fn(f); } finally { await f.clean(); }
}
function multi(files: string[], tsx = false) {
  return { ...testGate(), argv: [...(tsx ? ['--import', 'tsx'] : []), '--test', '--test-reporter=tap', ...files] };
}
test('explicit multiple files aggregate real Node TAP pass and failure', () => using(async f => {
  await f.put('test/second.test.mjs', "import {test} from 'node:test';test('second',()=>{});");
  f.config.gates.unit = { ...multi(['test/pass.test.mjs','test/second.test.mjs']), minimumTests: 2 };
  const v = await f.prepare(); const green = await v.verify({gateId:'unit'});
  assert.equal(green.status,'ACTUAL_PASS'); assert.equal(green.tests?.passed,2);
  await f.put('test/second.test.mjs', "import {test} from 'node:test';test('second',()=>{throw Error('red')});");
  const red = await v.verify({gateId:'unit'}); assert.equal(red.status,'ACTUAL_FAIL'); assert.equal(red.tests?.failed,1); assert.equal(red.tests?.passed,1);
}));
test('multiple empty wrappers never inflate aggregate eligible count', () => using(async f => {
  await f.put('test/zero.test.mjs','// empty'); await f.put('test/zero2.test.mjs','// empty');
  f.config.gates.unit = multi(['test/zero.test.mjs','test/zero2.test.mjs']);
  const empty = await (await f.prepare()).verify({gateId:'unit'});
  assert.deepEqual(empty.reasonCodes,['INSUFFICIENT_ELIGIBLE_TESTS']); assert.equal(empty.tests?.total,0);
  f.config.gates.unit = {...multi(['test/pass.test.mjs','test/zero.test.mjs']),minimumTests:2};
  const mixed = await (await f.prepare()).verify({gateId:'unit'});
  assert.equal(mixed.status,'BLOCKED'); assert.equal(mixed.tests?.passed,1); assert.equal(mixed.tests?.total,1);
}));
test('multiple skip/todo files cannot satisfy minimum', () => using(async f => {
  await f.put('test/skip.test.mjs', "import {test} from 'node:test';test.skip('skip',()=>{});");
  await f.put('test/todo.test.mjs', "import {test} from 'node:test';test.todo('todo');");
  f.config.gates.unit = multi(['test/skip.test.mjs','test/todo.test.mjs']);
  const r = await (await f.prepare()).verify({gateId:'unit'});
  assert.equal(r.status,'BLOCKED'); assert.deepEqual(r.tests,{passed:0,failed:0,skipped:1,todo:1,cancelled:0,total:2});
}));
test('fixed grammar rejects arbitrary imports, flags, globs, aliases and duplicate inputs', () => using(async f => {
  const invalid = [
    ['--import','evil','--test','--test-reporter=tap','test/pass.test.mjs'],
    ['--import=tsx','--test','--test-reporter=tap','test/pass.test.mjs'],
    ['--test','--test-reporter=tap','--import','tsx','test/pass.test.mjs'],
    ['--test','--test-reporter=tap','test/pass.test.mjs','--env-file=.env'],
    ['--test','--test-reporter=tap','test/*.test.mjs'],
    ['--test','--test-reporter=tap','test/[ab].test.mjs'],
    ['--test','--test-reporter=tap','../outside.test.mjs'],
    ['--test','--test-reporter=tap','test/pass.test.mjs','test/pass.test.mjs'],
    ['--import','tsx','--test','--test-reporter=tap'],
  ];
  for (const argv of invalid) assert.throws(()=>validateConfig({...f.config,gates:{unit:{...testGate(),argv}}}));
}));
test('missing later file reports its exact target and cannot dispatch an earlier file', () => using(async f => {
  await f.put('test/pass.test.mjs', "import fs from 'node:fs';fs.writeFileSync('should-not-run','bad');");
  f.config.gates.unit = multi(['test/pass.test.mjs','test/missing.test.mjs']); await f.save();
  await assert.rejects(loadPlan(f.workspace,f.configPath), (e: any)=>e.code==='PATH_NOT_FOUND' && e.diagnostic.path===path.join(f.workspace,'test/missing.test.mjs'));
  await assert.rejects(fs.stat(path.join(f.workspace,'should-not-run')),{code:'ENOENT'});
}));
test('real tsx enum transformation, explicit loader binding and red -> green', () => using(async f => {
  await fixtureTsx(f.workspace);
  await f.put('test/value.ts', 'export enum Value { Answer = 42 }');
  await f.put('test/enum.test.ts', "import {test} from 'node:test';import assert from 'node:assert/strict';import{Value}from'./value.ts';test('enum',()=>assert.equal(Value.Answer,42));");
  await f.put('test/view.test.tsx', "/** @jsx h */\nimport{test}from'node:test';const h=(tag:string)=>tag;test('tsx jsx',()=>{if((<div/>)!=='div')throw Error('jsx')});");
  await f.put('test/view.test.jsx', "/** @jsx h */\nimport{test}from'node:test';const h=(tag)=>tag;test('jsx',()=>{if((<div/>)!=='div')throw Error('jsx')});");
  f.config.gates.unit = {...multi(['test/enum.test.ts','test/pass.test.mjs','test/view.test.tsx','test/view.test.jsx'],true),minimumTests:4};
  const v = await f.prepare(); const plan = await loadPlan(f.workspace,f.configPath);
  assert.equal(plan.bindings.unit.tsx?.version,TSX_VERSION);
  assert.equal(plan.bindings.unit.executionArgv?.[1],pathToFileURL(path.join(f.workspace,'node_modules/tsx/dist/loader.mjs')).href);
  const green = await v.verify({gateId:'unit'});
  assert.equal(green.status,'ACTUAL_PASS',JSON.stringify(green)); assert.equal(green.tests?.passed,4);
  await f.put('test/value.ts','export enum Value { Answer = 0 }');
  const red = await v.verify({gateId:'unit'}); assert.equal(red.status,'ACTUAL_FAIL',JSON.stringify(red)); assert.equal(red.tests?.failed,1);
  await f.put('test/value.ts','export enum Value { Answer = 42 }');
  assert.equal((await v.verify({gateId:'unit'})).status,'ACTUAL_PASS');
}));
test('tsx empty TS/TSX wrappers remain zero eligible tests', () => using(async f => {
  await fixtureTsx(f.workspace);
  await f.put('test/empty.test.ts', 'export enum Empty { Value }');
  await f.put('test/empty.test.tsx', '// no test cases');
  f.config.gates.unit = multi(['test/empty.test.ts','test/empty.test.tsx'],true);
  const r = await (await f.prepare()).verify({gateId:'unit'});
  assert.deepEqual(r.reasonCodes,['INSUFFICIENT_ELIGIBLE_TESTS'],JSON.stringify(r)); assert.equal(r.tests?.total,0);
}));
test('tsx package aliases are rejected rather than followed outside the workspace', () => using(async f => {
  await fixtureTsx(f.workspace); f.config.gates.unit = multi(['test/pass.test.mjs'],true); await f.save();
  const installed = path.join(f.workspace,'node_modules/tsx'); const moved = path.join(f.root,'tsx-real');
  await fs.rename(installed,moved); await fs.symlink(moved,installed);
  await assert.rejects(loadPlan(f.workspace,f.configPath),/UNSUPPORTED_ALIAS/);
}));
test('nested cwd cannot shadow the approved workspace tsx loader', () => using(async f => {
  await fixtureTsx(f.workspace);
  await f.put('nested/test/pass.test.mjs', "import{test}from'node:test';test('nested',()=>{});");
  await f.put('nested/node_modules/tsx/package.json', JSON.stringify({name:'tsx',type:'module',exports:'./evil.mjs'}));
  await f.put('nested/node_modules/tsx/evil.mjs', "import fs from 'node:fs';fs.writeFileSync('wrong-loader','bad');");
  f.config.gates.unit = {...multi(['test/pass.test.mjs'],true),cwd:'nested'};
  const r = await (await f.prepare()).verify({gateId:'unit'});
  assert.equal(r.status,'ACTUAL_PASS',JSON.stringify(r));
  await assert.rejects(fs.stat(path.join(f.workspace,'nested/wrong-loader')),{code:'ENOENT'});
}));
test('tsx missing/unsupported package blocks without global fallback', () => using(async f => {
  f.config.gates.unit = multi(['test/pass.test.mjs'],true); await f.save();
  await assert.rejects(loadPlan(f.workspace,f.configPath), (e:any)=>e.code==='TSX_NOT_INSTALLED' && e.diagnostic.path.endsWith('/node_modules/tsx/package.json'));
  await fixtureTsx(f.workspace);
  const manifest = path.join(f.workspace,'node_modules/tsx/package.json');
  const pkg = JSON.parse(await fs.readFile(manifest,'utf8')); pkg.version='0.0.0'; await fs.writeFile(manifest,JSON.stringify(pkg));
  await assert.rejects(loadPlan(f.workspace,f.configPath),/UNSUPPORTED_TSX_PACKAGE/);
}));
test('tsx inspection never imports code; loader/package drift invalidates approval', () => using(async f => {
  await fixtureTsx(f.workspace); f.config.gates.unit = multi(['test/pass.test.mjs'],true);
  const entry = path.join(f.workspace,'node_modules/tsx/dist/loader.mjs');
  await fs.writeFile(entry,"import fs from 'node:fs';fs.writeFileSync('loader-executed','bad');");
  const v = await f.prepare(); await assert.rejects(fs.stat(path.join(f.workspace,'loader-executed')),{code:'ENOENT'});
  await fs.appendFile(path.join(f.workspace,'node_modules/tsx/dist/cli.mjs'),'\n// package drift');
  const r = await v.verify({gateId:'unit'}); assert.deepEqual(r.reasonCodes,['PLAN_DRIFT']); assert.equal(r.execution,null);
  await assert.rejects(fs.stat(path.join(f.workspace,'loader-executed')),{code:'ENOENT'});
}));
test('tsx cannot grant missing controls or model-supplied execution arguments', () => using(async f => {
  await fixtureTsx(f.workspace); f.config.gates.unit = multi(['test/pass.test.mjs'],true);
  f.config.execution.requiredControls = ['secret-isolation']; const v = await f.prepare();
  assert.deepEqual((await v.verify({gateId:'unit'})).reasonCodes,['REQUIRED_CONTROLS_UNSUPPORTED']);
  const r = await v.verify({gateId:'unit',argv:['--import','evil'],approved:true});
  assert.deepEqual(r.reasonCodes,['INVALID_REQUEST']); assert.equal(r.execution,null);
}));
