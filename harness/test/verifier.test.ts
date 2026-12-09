import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';
import path from 'node:path';
import { fixture, testGate } from './helpers.ts';
import { Store } from '../src/store.ts';
import { loadPlan, validateConfig } from '../src/config.ts';
import { byteTail, failureTail, redact } from '../src/redact.ts';

async function using(fn: (f: Awaited<ReturnType<typeof fixture>>) => Promise<void>) {
  const f = await fixture(); try { await fn(f); } finally { await f.clean(); }
}
test('real pass, immutable evidence, UNKNOWN freshness and unavailable completion', () => using(async f => {
  const v = await f.prepare(); const r = await v.verify({ gateId: 'unit' });
  assert.equal(r.status, 'ACTUAL_PASS'); assert.equal(r.tests?.passed, 1); assert.equal(r.freshness, 'UNKNOWN'); assert.equal(r.completion, 'UNAVAILABLE');
  const store = new Store(f.state); const e = await store.read(r.evidenceId!); assert.equal(e.origin, 'runner'); assert.ok(!Object.hasOwn(e, 'freshness'));
  const before = JSON.stringify(e); await v.verify({ gateId: 'unit' }); assert.equal(JSON.stringify(await store.read(e.id)), before);
  const mode = (await fs.stat(path.join(f.state, 'runs', e.id, 'evidence.json'))).mode & 0o777; assert.equal(mode, 0o600);
}));
test('red -> green without changing approved fixed command; previous failure survives', () => using(async f => {
  f.config.gates.unit = testGate('test/fail.test.mjs'); const v = await f.prepare();
  const red = await v.verify({ gateId: 'unit' }); assert.equal(red.status, 'ACTUAL_FAIL'); assert.equal(red.tests?.failed, 1);
  await f.put('test/fail.test.mjs', "import {test} from 'node:test';test('now works',()=>{});");
  const green = await v.verify({ gateId: 'unit' }); assert.equal(green.status, 'ACTUAL_PASS'); assert.equal((await new Store(f.state).read(red.evidenceId!)).status, 'ACTUAL_FAIL');
}));
test('no approval, unknown ID, extra command/argv/approval/capability fields never dispatch', () => using(async f => {
  const no = await f.prepare('sha256:wrong'); assert.deepEqual((await no.verify({ gateId: 'unit' })).reasonCodes, ['PLAN_NOT_APPROVED']);
  const v = await f.prepare();
  for (const key of ['command','argv','approved','requiredControls','allowedStatuses','__proto__']) {
    const input = JSON.parse(`{"gateId":"unit","${key}":true}`); const r = await v.verify(input);
    assert.equal(r.status, 'BLOCKED'); assert.equal(r.execution, null); assert.deepEqual(r.reasonCodes, ['INVALID_REQUEST']);
  }
  for (const input of [null, [], 'unit', {gateId:'../unit'}, {gateId:'missing'}]) assert.equal((await v.verify(input)).status, 'BLOCKED');
}));
test('requiredControls and untrusted project code block before marker execution', () => using(async f => {
  f.config.gates.unit = await f.program('marker.mjs', "import fs from 'node:fs';fs.writeFileSync('unauthorized','bad');");
  for (const control of ['filesystem-readonly','network-deny','secret-isolation','unknown-control']) {
    f.config.execution.requiredControls = [control]; const v = await f.prepare(); const r = await v.verify({gateId:'unit'});
    assert.deepEqual(r.reasonCodes, ['REQUIRED_CONTROLS_UNSUPPORTED']); assert.equal(r.execution, null);
  }
  f.config.execution.requiredControls = []; f.config.execution.trustedProjectCode = false;
  assert.deepEqual((await (await f.prepare()).verify({gateId:'unit'})).reasonCodes, ['PROJECT_CODE_NOT_TRUSTED']);
  await assert.rejects(fs.stat(path.join(f.workspace, 'unauthorized')), {code:'ENOENT'});
}));
test('config and executable/Node launcher drift revoke the plan', () => using(async f => {
  const v = await f.prepare(); f.config.gates.unit.argv[2] = 'test/fail.test.mjs'; await f.save();
  assert.deepEqual((await v.verify({gateId:'unit'})).reasonCodes, ['PLAN_DRIFT']);
  f.config.gates.unit = await f.program('check.mjs','process.exit(0);'); const second = await f.prepare(); await fs.appendFile(f.config.gates.unit.executable, '\n// change');
  assert.deepEqual((await second.verify({gateId:'unit'})).reasonCodes, ['PLAN_DRIFT']);
  await f.put('launcher.mjs','process.exit(0);'); f.config.gates.unit = {...testGate(), claimKind:'check', parser:'exit-code-v1', minimumTests:undefined, argv:['launcher.mjs']};
  const third = await f.prepare(); await f.put('launcher.mjs','process.exit(1);'); assert.deepEqual((await third.verify({gateId:'unit'})).reasonCodes,['PLAN_DRIFT']);
}));
test('zero-file wrapper, skip and todo cannot meet eligible minimum', () => using(async f => {
  for (const source of ['// no cases', "import {test} from 'node:test';test.skip('skip',()=>{});test.todo('todo');"]) {
    await f.put('test/pass.test.mjs', source); const r = await (await f.prepare()).verify({gateId:'unit'});
    assert.deepEqual(r.reasonCodes, ['INSUFFICIENT_ELIGIBLE_TESTS']); assert.equal(r.tests?.passed, 0);
  }
}));
test('nested suite and parent tests count eligible leaves only', () => using(async f => {
  await f.put('test/pass.test.mjs', "import {test,describe} from 'node:test';describe('suite',()=>{test('a',()=>{});test.skip('b',()=>{});});test('parent',async t=>{await t.test('child',()=>{});});");
  const r = await (await f.prepare()).verify({gateId:'unit'}); assert.equal(r.status,'ACTUAL_PASS'); assert.deepEqual(r.tests,{passed:2,failed:0,skipped:1,todo:0,cancelled:0,total:3});
}));
test('cancelled Node leaf is failure, not eligible pass', () => using(async f => {
  await f.put('test/pass.test.mjs', "import {test} from 'node:test';test('unfinished',{timeout:50},()=>new Promise(()=>{}));");
  const r = await (await f.prepare()).verify({gateId:'unit'}); assert.equal(r.status,'ACTUAL_FAIL'); assert.equal(r.tests?.cancelled,1);
}));
test('check success is explicitly not test coverage', () => using(async f => {
  f.config.gates.unit = await f.program('check.mjs', 'process.exit(0);'); const r = await (await f.prepare()).verify({gateId:'unit'});
  assert.equal(r.status,'ACTUAL_PASS'); assert.equal(r.tests,null); assert.equal(r.claimKind,'check'); assert.equal((await new Store(f.state).read(r.evidenceId!)).claimKind,'check');
}));
test('actual spawn failure is blocked (missing shebang interpreter)', () => using(async f => {
  f.config.gates.unit = await f.program('broken.mjs',''); await fs.writeFile(f.config.gates.unit.executable,'#!/definitely-not-a-real-interpreter\n');
  const r = await (await f.prepare()).verify({gateId:'unit'}); assert.equal(r.status,'BLOCKED'); assert.deepEqual(r.reasonCodes,['SPAWN_ERROR']); assert.equal(r.execution?.outcome,'spawn-error');
}));
test('timeout and cancellation terminate owned process group; pre-abort does not dispatch', () => using(async f => {
  f.config.gates.unit = await f.program('hang.mjs', 'setInterval(()=>{},1000);'); f.config.gates.unit.timeoutMs = 200;
  const v = await f.prepare(); const r = await v.verify({gateId:'unit'}); assert.deepEqual(r.reasonCodes,['TIMEOUT']); assert.equal(r.execution?.cleanupConfirmed,true);
  const before = new AbortController(); before.abort(); const skipped = await v.verify({gateId:'unit'},before.signal); assert.equal(skipped.execution,null);
  f.config.gates.unit.timeoutMs = 5000; const second = await f.prepare(); const c = new AbortController(); const promise = second.verify({gateId:'unit'},c.signal); setTimeout(()=>c.abort(),200);
  const cancelled = await promise; assert.deepEqual(cancelled.reasonCodes,['CANCELLED']); assert.equal(cancelled.execution?.cleanupConfirmed,true); assert.ok(cancelled.execution!.durationMs<2500);
}));
test('output limit is BLOCKED, bounded and never partial TAP pass', () => using(async f => {
  f.config.gates.unit = await f.program('flood.mjs', "process.stdout.write('Z'.repeat(200000));"); f.config.gates.unit.maxOutputBytes = 1024;
  const r = await (await f.prepare()).verify({gateId:'unit'}); assert.equal(r.status,'BLOCKED'); assert.deepEqual(r.reasonCodes,['INCOMPLETE_OUTPUT']); assert.equal(r.failureExcerpt,'[output omitted: capture limit]');
}));
test('separate verifier instances for the same workspace/store cannot overlap', () => using(async f => {
  f.config.gates.unit = await f.program('slow.mjs', 'setTimeout(()=>{},350);');
  const a = await f.prepare(), b = await f.prepare(); const results = await Promise.all([a.verify({gateId:'unit'}),b.verify({gateId:'unit'})]);
  assert.equal(results.filter(r=>r.status==='ACTUAL_PASS').length,1); assert.equal(results.filter(r=>r.reasonCodes.includes('BUSY')).length,1);
}));
test('long TAP output keeps an early failing test in the stored log and the failure excerpt', () => using(async f => {
  await f.put('test/many.test.mjs', "import {test} from 'node:test'; import assert from 'node:assert/strict';\n" +
    "test('early-failure-marker', () => assert.equal(1, 2));\n" +
    "for (let i = 0; i < 400; i++) test('passing case with a long enough name to push the failure out of any tail ' + i, () => {});\n");
  f.config.gates.unit = testGate('test/many.test.mjs'); const r = await (await f.prepare()).verify({ gateId: 'unit' });
  assert.equal(r.status, 'ACTUAL_FAIL'); assert.equal(r.tests?.failed, 1);
  const e = await new Store(f.state).read(r.evidenceId!); assert.ok(Buffer.byteLength(e.log) <= 16384); assert.ok(Buffer.byteLength(r.failureExcerpt) <= 4096);
  for (const text of [e.log, r.failureExcerpt]) { assert.match(text, /not ok \d+ - early-failure-marker/); assert.match(text, /passing case .* 399/); }
}));
test('failureTail stays within the byte limit and falls back to the plain tail', () => {
  const block = (n: number) => `not ok ${n} - 한글 실패 ${n}\n  ---\n  error: |-\n    ${'스택'.repeat(400)}\n  ...`;
  const tap = Array.from({ length: 30 }, (_, i) => block(i + 1)).join('\n') + '\n' + 'ok 99 - tail line\n'.repeat(500);
  for (const limit of [512, 4096, 16384]) {
    const out = failureTail(tap, limit); assert.ok(Buffer.byteLength(out) <= limit, String(limit));
    assert.match(out, /^\[failing tests\]\nnot ok 1 - 한글 실패 1/); assert.match(out, /\[output tail\]\n/); assert.ok(out.endsWith('ok 99 - tail line\n'));
  }
  const plain = 'x'.repeat(10000); assert.equal(failureTail(plain, 4096), byteTail(plain, 4096));
  assert.equal(failureTail('not ok 1 - short', 4096), 'not ok 1 - short');
});
test('private logs scrub split secrets and keep UTF-8 failure excerpt <=4096 bytes', () => using(async f => {
  const secret='opaque-fixture-value-12345'; f.config.gates.unit = await f.program('secret.mjs', `process.stdout.write('한'.repeat(6000));process.stdout.write(process.env.CREDENTIAL.slice(0,7));setTimeout(()=>{console.log(process.env.CREDENTIAL.slice(7));console.error('Authorization: Bearer synthetic-token-abc');process.exitCode=1;},20);`);
  f.config.gates.unit.env={CREDENTIAL:secret}; const r=await (await f.prepare()).verify({gateId:'unit'}); assert.equal(r.status,'ACTUAL_FAIL');
  const e=await new Store(f.state).read(r.evidenceId!); assert.ok(!e.log.includes(secret)); assert.ok(!e.log.includes('synthetic-token-abc')); assert.ok(Buffer.byteLength(r.failureExcerpt)<=4096);
  assert.ok(e.log.includes('[REDACTED]')); assert.ok(!(await fs.readFile(path.join(f.state,'runs',e.id,'evidence.json'),'utf8')).includes(secret));
}));
test('inherited process secrets and HOME are not passed to gate', () => using(async f => {
  process.env.VH_TEST_AMBIENT='ambient-not-for-child';
  f.config.gates.unit = await f.program('env.mjs', "if(process.env.VH_TEST_AMBIENT || !process.env.HOME.includes('vh-home-')) process.exitCode=1;");
  try { assert.equal((await (await f.prepare()).verify({gateId:'unit'})).status,'ACTUAL_PASS'); } finally { delete process.env.VH_TEST_AMBIENT; }
}));
test('trusted subprocess can read/write workspace: not a sandbox claim', () => using(async f => {
  await f.put('.env','SYNTHETIC_ONLY'); await f.put('.agents/skills/marker','before');
  f.config.gates.unit = await f.program('authority.mjs', "import fs from 'node:fs';if(fs.readFileSync('.env','utf8')!=='SYNTHETIC_ONLY')process.exit(1);fs.writeFileSync('.agents/skills/marker','after');");
  const r=await (await f.prepare()).verify({gateId:'unit'}); assert.equal(r.status,'ACTUAL_PASS'); assert.equal(r.assurance,'advisory'); assert.equal(await fs.readFile(path.join(f.workspace,'.agents/skills/marker'),'utf8'),'after');
}));
test('symlink/hardlink config, traversal cwd, weak schema and parser substitutions rejected', () => using(async f => {
  await f.save(); await fs.symlink(f.configPath,path.join(f.workspace,'alias.json'));
  await assert.rejects(loadPlan(f.workspace,'alias.json'),/UNSUPPORTED_ALIAS/);
  await fs.link(f.configPath,path.join(f.workspace,'linked.json')); await assert.rejects(loadPlan(f.workspace,f.configPath),/UNSUPPORTED_FILE_TYPE/);
  for(const patch of [{schemaVersion:2},{recordType:'project-config'},{approved:true},{gates:{}}]) assert.throws(()=>validateConfig({...f.config,...patch}));
  for(const patch of [{cwd:'../outside'},{home:'inherit'},{envPassthrough:['TOKEN']},{parser:'exit-code-v1'},{minimumTests:0},{env:{NODE_OPTIONS:'--import bad'}}]) assert.throws(()=>validateConfig({...f.config,gates:{unit:{...testGate(),...patch}}}));
}));
test('corrupt evidence and unsafe state roots never yield pass', () => using(async f => {
  const r=await (await f.prepare()).verify({gateId:'unit'}); const file=path.join(f.state,'runs',r.evidenceId!,'evidence.json');
  const e=JSON.parse(await fs.readFile(file,'utf8')); e.status='BLOCKED'; await fs.writeFile(file,JSON.stringify(e)); await assert.rejects(new Store(f.state).read(r.evidenceId!),/CORRUPT_EVIDENCE/);
  await assert.rejects(new Store(path.join(f.workspace,'state')).initialize(f.workspace),/STORE_OVERLAPS_WORKSPACE/);
  await assert.rejects(new Store(f.state).read('../bad'),/INVALID_EVIDENCE_ID/);
}));
test('redaction patterns and UTF-8 boundaries',()=>{
  for(const secret of ['password=abc','api_key: xyz','Authorization: Bearer abcd','https://user:pass@example.test','-----BEGIN PRIVATE KEY-----\nabc\n-----END PRIVATE KEY-----']) assert.ok(redact(secret).includes('[REDACTED'));
  assert.ok(Buffer.byteLength(byteTail('가'.repeat(10000),4096))<=4096);
});
test('long logs/control sequences do not trigger unbounded key scanning or recursive replacement',()=>{
  const text='A'.repeat(1048576);assert.equal(redact(text),text);
  assert.equal(redact('AA',['A','R','E','D','C','T']),'[REDACTED][REDACTED]');
  assert.ok(!redact('pass\x1b[31mword=opaque value with spaces\x1b[0m').includes('opaque'));
  assert.equal(redact('safe\x1b]unterminated confidential tail'),'safe');
});
test('timeout with an incomplete stdout secret prefix suppresses that tail',()=>using(async f=>{
  f.config.gates.unit=await f.program('partial.mjs',"process.stdout.write(process.env.CREDENTIAL.slice(0,8));setInterval(()=>{},1000);");
  f.config.gates.unit.env={CREDENTIAL:'opaque-prefix-private'};f.config.gates.unit.timeoutMs=250;
  const r=await(await f.prepare()).verify({gateId:'unit'});assert.deepEqual(r.reasonCodes,['TIMEOUT']);assert.ok(!r.failureExcerpt.includes('opaque-p'));
}));
