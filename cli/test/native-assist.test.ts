import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, readdirSync, readFileSync, writeFileSync, symlinkSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
const logger=fileURLToPath(new URL('../../tools/session-log.mjs',import.meta.url));
for(const host of ['codex','claude'])test(`${host}: decisions stay bound to one observed main request; no excerpts or tool input by default`,{skip:process.platform==='win32'},()=>{
  const home=mkdtempSync(join(tmpdir(),'vx-hook-'));try {
    const env:Record<string,string>={HOME:home,VEYRIX_ASSIST_CWD:home};const sid=randomUUID(),tid=randomUUID(),field=host==='codex'?'turn_id':'prompt_id';
    const run=(args:string[],input='',code=0)=>{const p=spawnSync(process.execPath,[logger,...args],{env,cwd:home,input,encoding:'utf8',timeout:5000});assert.equal(p.status,code,p.stderr);return p.stdout;};
    const id=run(['begin',host]).trim();env.VEYRIX_ASSIST_LAUNCH=id;
    const hook=(event:string,extra:object)=>run(['host-hook',host],JSON.stringify({session_id:sid,[field]:tid,hook_event_name:event,transcript_path:'/must/not/be/opened',...extra}));
    const edit={tool_name:host==='codex'?'apply_patch':'Write',tool_use_id:'call-1',tool_input:{content:'PRIVATE_SOURCE'}};
    assert.equal(hook('PreToolUse',edit),'');hook('UserPromptSubmit',{prompt:'리뷰만 해줘.\nPRIVATE_REQUEST'});
    for(const extra of [{[field]:randomUUID()},{session_id:randomUUID()},{agent_id:'worker'},{tool_name:'Bash'},{[field]:'../bad'}])assert.equal(hook('PreToolUse',{...edit,...extra}),'');
    const denial=JSON.parse(hook('PreToolUse',edit)).hookSpecificOutput;assert.equal(denial.permissionDecision,'deny');
    const original=join(home,'original.jsonl');
    function save(s:string,call:string,reason:string,quoted=false){const events=host==='claude'?[{sessionId:s,type:quoted?'assistant':'user',message:{role:quoted?'assistant':'user',content:[{type:'tool_result',tool_use_id:call,is_error:true,content:reason}]}}]:[{type:'session_meta',payload:{id:s}},{type:'response_item',payload:{type:quoted?'message':'custom_tool_call_output',call_id:call,output:reason}}];writeFileSync(original,events.map(e=>JSON.stringify(e)).join('\n'),{mode:0o600});}
    const check=(p=original)=>JSON.parse(run(['review',id,'--original',p,'--json'])).rows[0].tools[0].originalResult;
    save(sid,'call-1',denial.permissionDecisionReason);assert.equal(check(),'MATCHED');
    save(sid,'different-call',denial.permissionDecisionReason);assert.equal(check(),'NOT_CONFIRMED');
    save(sid,'call-1',denial.permissionDecisionReason,true);assert.equal(check(),'NOT_CONFIRMED');
    save(randomUUID(),'call-1',denial.permissionDecisionReason);run(['review',id,'--original',original],'',2);
    const link=join(home,'other.jsonl');symlinkSync(original,link);run(['review',id,'--original',link],'',2);
    hook('Stop',{last_assistant_message:'PRIVATE_RESPONSE'});
    const t2=randomUUID();hook('UserPromptSubmit',{[field]:t2,prompt:'Please review my fixture'});assert.equal(hook('PreToolUse',{...edit,[field]:t2}),'');
    const h=JSON.parse(run(['review',id,'--json']));assert.equal(h.rows.length,2);assert.equal(h.rows[0].tools.length,1);assert.equal(h.rows[0].tools[0].decision,'DENY_REQUESTED');assert.equal(h.rows[0].stopObserved,true);assert.equal(h.rows[1].candidate,'REVIEW_WITH_EDIT');assert.equal(h.rows[1].stopObserved,false);
    run(['missed',id,tid],'Explain the next action.\n');run(['missed',id,tid],'Duplicate\n',2);run(['missed',id,randomUUID()],'No target\n',2);
    const notes=run(['improvements']);assert.match(notes,/자동 검토 후보 1건/);assert.match(notes,/Explain the next action/);
    run(['end',id,'0']);run(['host-hook',host],JSON.stringify({session_id:sid,[field]:tid,hook_event_name:'Stop'}),2);
    const root=join(home,'.veyrix-session-log');for(const f of readdirSync(root,{recursive:true,encoding:'utf8'}))if(f.endsWith('record.json'))assert.doesNotMatch(readFileSync(join(root,f),'utf8'),/PRIVATE_|must\/not|my fixture|call-1/);
  } finally {rmSync(home,{recursive:true,force:true});}
});
