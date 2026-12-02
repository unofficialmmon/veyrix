import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseNodeTap } from '../src/tap.ts';

const tap=(name='leaf')=>`TAP version 13\n# Subtest: ${name}\nok 1 - ${name}\n  ---\n  duration_ms: 1\n  type: 'test'\n  ...\n1..1\n# tests 1\n# suites 0\n# pass 1\n# fail 0\n# cancelled 0\n# skipped 0\n# todo 0\n# duration_ms 10\n`;
test('pinned complete TAP only, with footer counts cross-checked',()=>{
  const parsed=parseNodeTap(tap(),'/workspace/test/unit.mjs','/workspace');assert.equal(parsed.complete,true);if(parsed.complete)assert.equal(parsed.tests.passed,1);
  for(const broken of [tap().slice(0,-20),tap()+'# pass 999\n',tap().replace('# pass 1','# pass 0'),tap().replace('1..1','1..2'),tap().replace("type: 'test'","type: 'other'"),tap().replace('ok 1','ok 2'),tap().replace('TAP version 13','TAP version 14'),'Bail out!\n',tap().replace('  ...\n','')]) assert.equal(parseNodeTap(broken,'/workspace/test/unit.mjs','/workspace').complete,false);
});
test('absolute and relative file wrappers are never eligible tests',()=>{
  for(const name of ['/workspace/test/unit.mjs','test/unit.mjs']){
    const parsed=parseNodeTap(tap(name),'/workspace/test/unit.mjs','/workspace');assert.equal(parsed.complete,true);if(parsed.complete)assert.equal(parsed.tests.total,0);
  }
});
