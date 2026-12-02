import assert from 'node:assert/strict';
import {test} from 'node:test';
import * as fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { randomUUID } from 'node:crypto';
import { collectRoom } from '../src/work.ts';
import { validateCodingPolicy, writable } from '../src/coding-policy.ts';
import { validateTaskInput, TaskStore } from '../src/task-store.ts';
import { validateHostBinding } from '../src/local-policy.ts';
import type { HostBinding } from '../src/local-policy.ts';
import { localProfileDigest } from '../src/local-profile.ts';
import { openLocalSession } from '../src/local-session.ts';
import { createTask,approveTask } from '../src/tasks.ts';
import { dockerFixture } from './docker-fixture.ts';
const policy={profile:'room-coding-v1' as const,writePaths:['src/a'],roomContext:['test/unit.test.mjs'],maxMutations:2};
const local={profile:'local-operator-v1' as const,maxVerificationMs:30000,attemptWindowMs:20000};

test('room task is exact-file, v2-only, cannot consume Pi usage or promote another policy',()=>{
  const input={id:'room',title:'one',goal:'change a',declaredModifyPaths:['src/a'],gateIds:['unit'],maxAttempts:2,localPolicy:local,codingPolicy:policy};
  assert.throws(()=>validateTaskInput(input),/INVALID_ROOM_CONTRACT/);assert.throws(()=>validateTaskInput({...input,runBinding:'task-gate-run-v1',usagePolicy:{profile:'pi-live-usage-v1',maxSamples:1}}),/INVALID_ROOM_CONTRACT/);
  assert.doesNotThrow(()=>validateTaskInput({...input,runBinding:'task-gate-run-v1'}));assert(!writable('src/a/child',policy));
  for(const p of ['.claude/settings.json','opencode.json','src/.foo','../other','auth.json'])assert.throws(()=>validateCodingPolicy({...policy,writePaths:[p]}));
  assert.throws(()=>validateCodingPolicy({...policy,roomContext:['src/a']}));assert.throws(()=>validateCodingPolicy({...policy,profile:'pi-coding-v1'}));
});
test('room import cannot open from a Pi approval or claim a Pi frontend',async()=>{
  const f=await dockerFixture();try{const ctx={workspace:f.workspace,stateRoot:f.state};const c=await createTask({...ctx,configPath:f.configPath},{id:'old',title:'old',goal:'old',declaredModifyPaths:['src'],gateIds:['unit'],maxAttempts:2,localPolicy:local,codingPolicy:{profile:'pi-coding-v1',writePaths:['src'],maxMutations:2}});
    await approveTask(ctx,c.id,c.integrityDigest,undefined,{channel:'operator-cli',processNonce:randomUUID()});const profileDigest=await localProfileDigest('operator-cli');
    const host:HostBinding={host:'operator-cli',frontend:'cli',version:process.version,coding:{profile:'room-coding-v1',nativeDigest:profileDigest},profileDigest,sessionId:randomUUID(),processNonce:randomUUID(),processId:process.pid};
    assert.throws(()=>validateHostBinding({...host,frontend:'rpc'}));assert.throws(()=>validateHostBinding({...host,host:'pi-cli',version:'1.4.0',frontend:'tui'}));
    await assert.rejects(openLocalSession(ctx,c.id,c.integrityDigest,host),/CODING_POLICY_REQUIRED/);assert.equal((await new TaskStore(f.state,f.workspace).read(c.id)).state.local!.epoch,0);
  }finally{await f.clean();}
});
test('returned projection refuses extras, missing, alias, large or binary content; only known bounded data is read',async()=>{
  const room=await fs.mkdtemp(path.join(os.tmpdir(),'vh-work-unit-'));try{await fs.mkdir(path.join(room,'src'));const a=path.join(room,'src/a');await fs.writeFile(a,'ready');const read=()=>collectRoom(room,['src/a']);assert.equal((await read()).get('src/a')!.toString(),'ready');
    await fs.symlink('/not-followed',path.join(room,'extra'));await assert.rejects(read(),/UNEXPECTED_ROOM_ENTRY/);await fs.unlink(path.join(room,'extra'));await fs.unlink(a);await assert.rejects(read(),/ROOM_FILE_MISSING/);
    await fs.symlink('/not-followed',a);await assert.rejects(read(),/UNEXPECTED_ROOM_ENTRY/);await fs.unlink(a);await fs.writeFile(a,Buffer.alloc(65537));await assert.rejects(read(),/UNSUPPORTED_ROOM_FILE/);await fs.writeFile(a,Buffer.from([0]));await assert.rejects(read(),/ROOM_TEXT_ONLY/);
  }finally{await fs.rm(room,{recursive:true});}
});
