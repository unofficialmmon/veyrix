import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { codingFixture } from './managed-fixture.ts';
import { checkCodingWorkspace } from '../src/coding-policy.ts';
import { closeLocalSession } from '../src/local-session.ts';
import { observeProjectState } from '../src/managed-ownership.ts';
import { runTask } from '../src/tasks.ts';

const exec = promisify(execFile), profile = 'veyrix2-project-state-v1';
const producer = fileURLToPath(new URL('../../cli/dist/src/cli.js', import.meta.url));
for (const shared of [false, true]) test(`opt-in binds actual v2 ${shared ? 'shared copies' : 'personal symlinks'}; ordinary source only`, async () => {
  const f = await codingFixture({profile});
  try {
    const home = path.join(f.root, 'home'), library = path.join(f.root, 'library');
    const env = {PATH: '/usr/bin:/bin', HOME: home, VEYRIX_HOME:path.join(home,'.veyrix'), VEYRIX_USER_HOME:home, GIT_CONFIG_NOSYSTEM:'1', GIT_CONFIG_GLOBAL:'/dev/null'};
    const write = async (p:string, data:string) => { await fs.mkdir(path.dirname(p),{recursive:true}); await fs.writeFile(p,data); };
    const skill = '---\nname: demo\ndescription: Test fixture\n---\n';
    await write(path.join(library,'skills/demo/SKILL.md'),skill);
    const args = (a:string[]) => exec(process.execPath,[producer,...a,'--project',f.workspace,'--yes','--json'],{env});
    if (shared) {
      await write(path.join(env.VEYRIX_HOME,'machine.json'),JSON.stringify({schema:1,agents:['claude'],mode:'work',library,linkMode:'copy',sync:'none'}));
      await write(path.join(library,'projects/local__workspace.json'),JSON.stringify({schema:1,key:'local/workspace',agentsOff:[],kits:[],skills:['demo']}));
      assert.equal(JSON.parse((await args(['share'])).stdout).shared,true);
    } else assert.equal(JSON.parse((await args(['apply','--library',library,'--skill','demo','--mode','personal','--link-mode','symlink','--agent','claude'])).stdout).applied,true);
    const at = (p:string) => path.join(f.workspace,p);
    const signature = async () => Promise.all(['.git/index','.git/info/exclude','.veyrix/state.json','.agents/skills/demo/SKILL.md',...(shared?['veyrix.json','.claude/skills/demo/SKILL.md']:['.claude/skills/demo'])].map(async p=>{
      const s=await fs.lstat(at(p)); return [p,s.mode,s.isSymbolicLink()?await fs.readlink(at(p)):await fs.readFile(at(p))];
    }));
    const before = await signature(), statePath=at('.veyrix/state.json');
    const bytes=await fs.readFile(statePath,'utf8'); const inspect=()=>observeProjectState(f.workspace,f.config.snapshot!,'.veyrix-harness/config.json');
    await assert.rejects(checkCodingWorkspace(f.workspace),/CODING_MANAGED_OWNERSHIP_UNSUPPORTED/);
    const taskCLI=fileURLToPath(new URL('../dist/src/cli.js',import.meta.url));
    const created=await exec(process.execPath,[taskCLI,'task','create','--id','via-cli','--goal','source only','--workspace',f.workspace,'--state-dir',f.state,'--trust-profile','local-operator-v1','--coding-scope','src','--coding-ownership',profile,'--json'],{env});
    assert.equal(JSON.parse(created.stdout).coding.ownership.binding.profile,profile);
    const c=await f.create(); assert.equal(c.codingOwnership?.profile,profile); assert.deepEqual(c.snapshotPolicy?.readPaths,['src','test']);
    await fs.appendFile(statePath,'\n');
    await assert.rejects(f.approve(c),/CODING_OWNERSHIP_CHANGED/);
    await fs.writeFile(statePath,bytes); await f.approve(c);
    await fs.appendFile(statePath,'\n');
    await assert.rejects(f.open(c),/CODING_OWNERSHIP_CHANGED/);
    await fs.writeFile(statePath,bytes); const s=await f.open(c);
    await assert.rejects(s.call('read',{path:'.veyrix/state.json'}),/CODING_PATH_DENIED/);
    await assert.rejects(s.call('write',{path:'.agents/skills/demo/SKILL.md',content:'no'}),/CODING_PATH_DENIED/);
    await s.call('write',{path:'src/value.mjs',content:'export const value = 2;\n'});
    assert.equal(await fs.readFile(at('src/value.mjs'),'utf8'),'export const value = 2;\n');
    assert.deepEqual(await signature(),before);
    await fs.appendFile(statePath,'\n'); await assert.rejects(s.call('write',{path:'src/value.mjs',content:'no'}),/CODING_OWNERSHIP_CHANGED/);
    await assert.rejects(runTask(f.context,c.id,'unit',undefined,c.integrityDigest,s.handle),/CODING_OWNERSHIP_CHANGED/);
    await closeLocalSession(f.context,c.id,s.handle);
    await fs.writeFile(statePath,bytes); f.config.snapshot!.excludePaths=['.veyrix'];await assert.rejects(inspect(),/CODING_OWNERSHIP_READ_DENIED/); f.config.snapshot!.excludePaths=[];
    await f.put('veyrix.yml','opaque'); await assert.rejects(inspect(),/CODING_OWNERSHIP_AMBIGUOUS/);await fs.unlink(at('veyrix.yml'));
    for (const change of [{linkMode:'junction'}, {schema:2}, {future:true}, {files:{'src/value.mjs':'a'.repeat(64)}}, {links:{'.zcode/skills/demo':'unrecognized'}}, {exclude:[]}]) {
      await fs.writeFile(statePath,JSON.stringify({...JSON.parse(bytes),...change}));await assert.rejects(inspect());
    }
    await fs.unlink(statePath);await assert.rejects(inspect());
  } finally {await f.clean();}
});
