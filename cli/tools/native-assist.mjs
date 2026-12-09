// Host contracts: https://code.claude.com/docs/en/hooks and https://developers.openai.com/codex/hooks
// No transcript_path, tool_input, command, file contents or credentials are opened or saved.
import { createHash, randomUUID } from 'node:crypto';
import { closeSync, constants, fstatSync, openSync, readSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { denyReason, mentionsReview, reviewOnly } from './review-intent.mjs';

const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[47][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}(?![\s\S])/u;
const excerpt = s=>typeof s==='string'?Array.from(s.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]+/gu,' ')).slice(0,180).join(''):'';
const quote = s=>"'"+s.replaceAll("'","'\\''")+"'";
const edits = {claude:['Edit','Write'],codex:['apply_patch'],pi:['edit','write']};
const turnId=(host,id)=>host==='pi'?typeof id==='string' && /^[0-9a-f]{8}(?![\s\S])/u.test(id):uuid.test(id);
export function hookArgs(host, logger) {
  const command=`${quote(process.execPath)} ${quote(logger)} host-hook ${host}`;
  const matcher=host==='claude'?'Edit|Write':'apply_patch';
  const events={UserPromptSubmit:'',PreToolUse:matcher,PostToolUse:matcher,Stop:''};
  if(host==='claude') return ['--settings',JSON.stringify({hooks:Object.fromEntries(Object.entries(events).map(([e,m])=>[e,[{...(m?{matcher:m}:{}),hooks:[{type:'command',command,timeout:5}]}]]))})];
  return Object.entries(events).flatMap(([e,m])=>['-c',`hooks.${e}=[{${m?`matcher=${JSON.stringify(m)},`:''}hooks=[{type="command",command=${JSON.stringify(command)},timeout=5}]}]`]);
}
function dirs(base,pattern) {return readdirSync(base,{withFileTypes:true}).filter(e=>e.isDirectory() && pattern.test(e.name)).map(e=>e.name).sort();}
const once=(io,path,r)=>{try{io.publish(path,r);}catch(e){if(e.code!=='EEXIST') throw e;}};
async function payload() {const chunks=[];let n=0;for await(const b of process.stdin){n+=b.length;if(n>1024*1024)throw Error('HOOK_INPUT_TOO_LARGE');chunks.push(b);}return JSON.parse(Buffer.concat(chunks).toString('utf8'));}
export async function hook(host,io) {
  if(!Object.hasOwn(edits,host) || !process.env.VEYRIX_ASSIST_LAUNCH) return;
  const e=await payload(), sid=e.session_id, turn=host==='codex'?e.turn_id:e.prompt_id;
  if(e.agent_id || e.agent_type || !uuid.test(sid) || !turnId(host,turn)) return;
  if(!(host==='pi'?['PiResult','Stop','PiMissed']:['UserPromptSubmit','PreToolUse','PostToolUse','Stop']).includes(e.hook_event_name)) return;
  const base=io.launch(process.env.VEYRIX_ASSIST_LAUNCH,host,true), dir=join(base,'native-'+sid), t=join(dir,turn);
  const create=host==='pi' || e.hook_event_name==='UserPromptSubmit';
  try {io.privateDir(dir,create);io.privateDir(t,create);} catch(err) {if(!create && err.code==='ENOENT')return;throw err;}
  const saveText=process.env.VEYRIX_ASSIST_EXCERPTS==='1';
  if(host==='pi') {
    once(io,join(t,'request'),{at:Date.now(),reviewOnly:e.reviewOnly===true,mentionsReview:e.mentionsReview===true,...(saveText?{text:excerpt(e.prompt)}:{})});
    if(e.hook_event_name==='PiMissed') {if(!e.note || excerpt(e.note)!==e.note)throw Error('INVALID_REVIEW_NOTE');io.publish(join(t,'missed'),{at:Date.now(),note:e.note});return;}
  }
  if(e.hook_event_name==='UserPromptSubmit') {
    if(typeof e.prompt!=='string')return;
    once(io,join(t,'request'),{at:Date.now(),reviewOnly:reviewOnly(e.prompt),mentionsReview:mentionsReview(e.prompt),...(saveText?{text:excerpt(e.prompt)}:{})}); return;
  }
  const request=io.read(t,'request');
  if(!request) return; // Never use the last seen request or another session/agent's policy.
  if(e.hook_event_name==='Stop') {
    io.publish(join(t,'stop-'+randomUUID()),{at:Date.now(),...(saveText?{text:excerpt(e.last_assistant_message)}:{})});return;
  }
  if(!edits[host].includes(e.tool_name) || typeof e.tool_use_id!=='string' || !e.tool_use_id || e.tool_use_id.length>256) return;
  const blocked=request.reviewOnly===true;
  const key='tool-'+createHash('sha256').update(e.tool_use_id).digest('hex');
  if(e.hook_event_name==='PostToolUse') {
    if(io.read(t,key)) once(io,join(t,key.replace('tool-','post-')),{at:Date.now(),tool:e.tool_name});return;
  }
  if(host==='pi') {
    if(!['DENIAL_IN_RESULT','ADVICE_IN_RESULT','OBSERVED'].includes(e.decision))return;
    once(io,join(t,key),{at:Date.now(),tool:e.tool_name,decision:e.decision});return;
  }
  once(io,join(t,key),{at:Date.now(),tool:e.tool_name,decision:blocked?'DENY_REQUESTED':'OBSERVED',...(blocked?{nonce:randomUUID()}:{})});
  if(blocked){const record=io.read(t,key);if(record?.decision!=='DENY_REQUESTED' || !uuid.test(record.nonce))throw Error('INCOMPLETE_DENIAL_RECORD');
    console.log(JSON.stringify({hookSpecificOutput:{hookEventName:'PreToolUse',permissionDecision:'deny',permissionDecisionReason:`${denyReason} [${record.nonce}]`}}));}
}
// Explicitly selected local original only. Never open transcript_path from a hook or enumerate a host profile.
// This cross-check returns no source text, just (session, call, nonce) from native error/result envelopes.
export function originalReceipts(file,host) {
  if(!['claude','codex'].includes(host))throw Error('USE_PI_VEYRIX_REVIEW');
  const fd=openSync(file,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
  let raw;try {const s=fstatSync(fd);if(!s.isFile() || s.uid!==process.getuid() || s.nlink!==1 || (s.mode & 0o022) || s.size>16*1024*1024)throw Error('UNSAFE_OR_LARGE_ORIGINAL');
    const bytes=Buffer.alloc(s.size);let n=0;while(n<s.size){const k=readSync(fd,bytes,n,s.size-n,n);if(!k)throw Error('ORIGINAL_CHANGED');n+=k;}
    const end=fstatSync(fd);if(end.size!==s.size || end.mtimeMs!==s.mtimeMs)throw Error('ORIGINAL_CHANGED');raw=bytes.toString('utf8');
  }finally{closeSync(fd);}
  const sessions=new Set(),receipts=new Set();let codexSession;
  function remember(sid,call,content){if(!uuid.test(sid)||typeof call!=='string')return;
    const parts=typeof content==='string'?[content]:Array.isArray(content)?content.filter(b=>b?.type==='text'||b?.type==='input_text').map(b=>b.text):[];
    for(const text of parts){if(typeof text!=='string')continue;const i=text.indexOf(denyReason+' [');if(i<0)continue;const nonce=text.slice(i+denyReason.length+2,i+denyReason.length+38);
      if(uuid.test(nonce) && text[i+denyReason.length+38]===']')receipts.add(sid+':'+createHash('sha256').update(call).digest('hex')+':'+nonce);}}
  for(const line of raw.split('\n')){if(!line.trim())continue;let e;try{e=JSON.parse(line);}catch{throw Error('INVALID_ORIGINAL_JSONL');}
    if(host==='codex'){if(e?.type==='session_meta' && uuid.test(e.payload?.id)){codexSession=e.payload.id;sessions.add(codexSession);}
      if(e?.type==='response_item' && ['function_call_output','custom_tool_call_output'].includes(e.payload?.type))remember(codexSession,e.payload.call_id,e.payload.output);
    } else if(['assistant','user'].includes(e?.type) && uuid.test(e.sessionId) && !e.isSidechain){sessions.add(e.sessionId);
      if(e.type==='user' && e.message?.role==='user' && Array.isArray(e.message.content))for(const b of e.message.content)if(b?.type==='tool_result' && b.is_error===true)remember(e.sessionId,b.tool_use_id,b.content);}
  }
  if(sessions.size!==1)throw Error('ORIGINAL_SESSION_NOT_UNIQUE');return {session:[...sessions][0],receipts};
}
export function nativeReview(base,host,io,original) {
  const rows=[];
  for(const n of dirs(base,/^native-/u).filter(n=>uuid.test(n.slice(7)))) {
    const dir=join(base,n);io.privateDir(dir,false);
    for(const turn of dirs(dir,/.*/u).filter(id=>turnId(host,id))) {
      const t=join(dir,turn);io.privateDir(t,false);const req=io.read(t,'request');if(!req)continue;
      if(typeof req.reviewOnly!=='boolean'||!Number.isSafeInteger(req.at))throw Error('INVALID_ASSIST_RECORD');
      const tools=dirs(t,/^tool-[a-f0-9]{64}$/u).flatMap(k=>{
        const r=io.read(t,k);if(!r)return [];const post=io.read(t,k.replace('tool-','post-'));
        const inOriginal=original?.session===n.slice(7) && r.decision==='DENY_REQUESTED' && uuid.test(r.nonce) && original.receipts.has(n.slice(7)+':'+k.slice(5)+':'+r.nonce);
        return [{...r,inOriginal:!!inOriginal,postObserved:post?.tool===r.tool}];
      }).sort((a,b)=>a.at-b.at);
      if(tools.some(r=>!edits[host].includes(r.tool)||!(host==='pi'?['DENIAL_IN_RESULT','ADVICE_IN_RESULT','OBSERVED']:['DENY_REQUESTED','OBSERVED']).includes(r.decision)))throw Error('INVALID_ASSIST_RECORD');
      const finish=dirs(t,/^stop-/u).filter(k=>uuid.test(k.slice(5))).map(k=>io.read(t,k)).filter(Boolean).sort((a,b)=>a.at-b.at).at(-1), missed=io.read(t,'missed');
      rows.push({session:n.slice(7),turn,at:req.at,scope:req.reviewOnly?'REVIEW_ONLY':'NOT_MATCHED',candidate:!req.reviewOnly && req.mentionsReview===true && tools.some(e=>e.decision==='OBSERVED')?'REVIEW_WITH_EDIT':null,request:excerpt(req.text)||null,tools:tools.map(({at,tool,decision,postObserved,inOriginal})=>({at,tool,decision,postObserved,...(original?{originalResult:inOriginal?'MATCHED':'NOT_CONFIRMED'}:{})})),stopAt:finish?.at??null,stopObserved:!!finish,reply:excerpt(finish?.text)||null,missed:excerpt(missed?.note)||null});
    }
  }
  if(original && !rows.some(r=>r.session===original.session))throw Error('ORIGINAL_SESSION_MISMATCH');return rows.sort((a,b)=>a.at-b.at);
}
export const resume = (host,id)=>`${host==='codex'?'codex resume':host==='pi'?'pi --session':'claude --resume'} ${id}`;
export function report(rows,host) {
  if(!rows.length)return '원본 요청 훅 미관측. 미개입이나 성공을 뜻하지 않습니다.';
  return rows.map(r=>[`원본: ${resume(host,r.session)} · 요청 ${r.turn}`,`요청: ${r.request??'(본문 미수집)'} · ${r.scope==='REVIEW_ONLY'?'검토만 요청':'규칙 미일치'}`,
    ...r.tools.map(e=>`모델 도구 요청: ${e.tool} → ${({DENIAL_IN_RESULT:'Veyrix: 거절 이유가 원본 도구 결과에서 확인됨',ADVICE_IN_RESULT:'Veyrix: 편집 실패 조언이 원본 도구 결과에서 확인됨',DENY_REQUESTED:'Veyrix: 검토 전용 요청에 편집 거절 결정 (기본 기록은 결정까지)',OBSERVED:'Veyrix: 관측만 (허용 결정 아님)'})[e.decision]}${e.postObserved?' · 같은 호출의 실행 후 훅 관측':''}${e.originalResult==='MATCHED'?' · 원본 도구 결과에서 같은 거절 확인':e.originalResult?' · 원본 대조 미확정':''}`),
    `응답: ${r.stopObserved?'최근 종료 훅 관측':'종료 응답 미관측'}${r.reply?' · 모델: '+r.reply:''}`,...(r.candidate?['개선 후보: 검토 관련 요청에 편집 도구가 관측됨. 의도 위반인지 확인 필요.']:[]),`놓친 도움: ${r.missed??'의견 없음'}`].join('\n')).join('\n\n');
}
export function missed(base,host,turn,note,io) {
  if(!turnId(host,turn)) throw Error('UNKNOWN_ASSIST_TURN');
  const matches=dirs(base,/^native-/u).filter(n=>uuid.test(n.slice(7))).flatMap(n=>{const dir=join(base,n);io.privateDir(dir,false);if(!dirs(dir,/.*/u).includes(turn))return [];const t=join(dir,turn);io.privateDir(t,false);return io.read(t,'request')?[t]:[];});
  if(matches.length!==1)throw Error('UNKNOWN_ASSIST_TURN');io.privateDir(matches[0],false);
  if(!io.read(matches[0],'request'))throw Error('UNKNOWN_ASSIST_TURN');io.publish(join(matches[0],'missed'),{at:Date.now(),note});
}
