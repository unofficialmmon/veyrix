import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {execFile as child} from 'node:child_process';
import {promisify} from 'node:util';
import {byteDigest} from '../dist/src/config.js';
import {activate,replaceLiteral} from '../tools/web-copy.mjs';
const exec=promisify(child);
async function fixture(t){
  const tmp=await fs.mkdtemp(path.join(os.tmpdir(),'vh-web-unit-'));t.after(()=>fs.rm(tmp,{recursive:true,force:true}));
  const hub=path.join(tmp,'hub'),cwd=path.join(tmp,'project'),profile=path.join(tmp,'control'),sessionDir=path.join(profile,'workspace');
  const state=path.join(tmp,'state');for(const rel of ['hub/projects','project/src','project/.veyrix-harness'])await fs.mkdir(path.join(tmp,rel),{mode:0o700,recursive:true});
  const cfg=JSON.parse(await fs.readFile(new URL('../examples/atelier-verifier-config.json',import.meta.url)));cfg.execution.trustedProjectCode=true;
  const configFile=path.join(cwd,'.veyrix-harness/config.json'),file=path.join(cwd,'src/a.js');await fs.writeFile(configFile,JSON.stringify(cfg));await fs.writeFile(path.join(cwd,'package.json'),JSON.stringify({scripts:{test:'node --test tests/a.test.js',build:'tsc --noEmit',typecheck:'tsc --noEmit'}}));await fs.writeFile(file,'export const a=42;');
  const client=await fs.realpath('/usr/bin/true'),backend={client,clientPin:byteDigest(await fs.readFile(client)),socket:'/fixture',daemonId:'fixture'};
  const raw=JSON.stringify({format:'vh-auto-v1',hub,state,backend});await fs.writeFile(path.join(hub,'settings.json'),raw,{mode:0o600});const b={profile,hub,cwd,settingsPin:byteDigest(Buffer.from(raw)),sessionDir};
  const events={},tools={},pi={on:(k,h)=>events[k]=h,registerTool:t=>tools[t.name]=t,registerCommand(){},setActiveTools(){}};activate(pi,b);
  const ctx={cwd:sessionDir,hasUI:true,sessionManager:{getSessionId:()=> 'one'},model:{provider:'local',id:'unit'},ui:{confirm:async()=>true}};
  const plan=()=>tools.vh_copy_plan.execute('id',{},undefined,undefined,ctx),edit=()=>tools.vh_copy_edit.execute('id',{oldText:'42',newText:'43'},undefined,undefined,ctx);
  return {tmp,file,b,ctx,events,plan,edit,configFile,state};
}
test('literal edits reject empty, ambiguous or oversize replacements; no regex interpretation',()=>{assert.equal(replaceLiteral('a.b',{oldText:'.',newText:'$&'}),'a$&b');for(const [o,n] of [['','x'],['a','x'],['z','x'],['b','x'.repeat(65536)]])assert.throws(()=>replaceLiteral('aab',{oldText:o,newText:n}));});
test('decline + non-UI + wrong cwd give no source or reusable approval',async t=>{const {ctx,edit,plan,file,state}=await fixture(t);await assert.rejects(edit,{code:'WEB_APPROVAL_REQUIRED'});ctx.ui.confirm=async()=>false;await assert.rejects(plan,{code:'WEB_APPROVAL_CANCELLED'});ctx.hasUI=false;await assert.rejects(plan,{code:'WEB_PROFILE_SESSION_REQUIRED'});ctx.hasUI=true;ctx.cwd=path.dirname(file);await assert.rejects(plan,{code:'WEB_PROFILE_SESSION_REQUIRED'});await assert.rejects(edit,{code:'WEB_APPROVAL_REQUIRED'});await assert.rejects(fs.stat(state),{code:'ENOENT'});});
test('approval belongs to session, model and current turn, and failed edit consumes it',async t=>{const {ctx,events,plan,edit}=await fixture(t);assert.equal((await plan()).details.approved,true);ctx.sessionManager.getSessionId=()=> 'other';await assert.rejects(edit,{code:'WEB_APPROVAL_REQUIRED'});await plan();ctx.model.id='two';await assert.rejects(edit,{code:'WEB_APPROVAL_REQUIRED'});for(const k of ['model_select','agent_end','session_shutdown']){await plan();events[k]();await assert.rejects(edit,{code:'WEB_APPROVAL_REQUIRED'});}assert.equal(events.tool_call({toolName:'bash'}).block,true);assert.equal(events.user_bash().result.exitCode,2);});
test('plan/config/source drift and interrupted dialog fail closed without dispatch',async t=>{const {ctx,events,plan,edit,file,configFile,state}=await fixture(t);await plan();await fs.appendFile(file,'\n');await assert.rejects(edit,{code:'WEB_BASE_CHANGED'});await assert.rejects(edit,{code:'WEB_APPROVAL_REQUIRED'});await plan();await fs.appendFile(configFile,' ');await assert.rejects(edit,{code:'WEB_PLAN_CHANGED'});ctx.ui.confirm=()=>{events.agent_end();return true;};await assert.rejects(plan,{code:'WEB_PLAN_CHANGED'});await assert.rejects(fs.stat(state),{code:'ENOENT'});});
test('project-session setup writes only a fresh neutral loader; never overwrites it',async t=>{const {b}=await fixture(t);const cmd=[new URL('../tools/web-copy.mjs',import.meta.url).pathname,b.profile,b.hub,b.settingsPin,b.cwd,'--project-session'];await exec(process.execPath,cmd);assert.equal((await fs.stat(path.join(b.sessionDir,'.pi/extensions/vh-web.ts'))).isFile(),true);await assert.rejects(fs.stat(path.join(b.cwd,'.pi')),{code:'ENOENT'});await assert.rejects(exec(process.execPath,cmd));});
