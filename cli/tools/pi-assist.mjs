// Pi extension loaded only on opt-in. Source: Pi 1.7 docs/extensions.md (tool_result,
// message_end, appendEntry, registerCommand) and docs/session-format.md (getBranch).
import { randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { denyReason, mentionsReview, reviewOnly } from './review-intent.mjs';
const denied = (m,n)=>m?.role==='toolResult' && ['edit','write'].includes(m.toolName) && m.isError===true && m.content?.some(b=>b.type==='text' && b.text.includes(`${denyReason} [${n}]`));
const tag = 'veyrix-edit-advice-v1';
const advice = 'Veyrix: The edit failed. Inspect the reported error. For a text mismatch, read the current file before retrying a narrow edit. Do not bypass permissions or claim the change was applied.';
const hint = nonce => `${advice} [${nonce}]`;
const receipt = (m, id) => m?.role === 'toolResult' && m.toolName === 'edit' && m.isError === true && Array.isArray(m.content) && m.content.some(b=>b.type==='text' && b.text===hint(id));
const excerpt = (value,n=180) => typeof value !== 'string' ? '' : value.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]+/gu,' ').slice(0,n);
const contentText = m => excerpt(typeof m.content==='string' ? m.content : (m.content ?? []).filter(b=>b.type==='text').map(b=>b.text).join(' '));
const lastUser = entries => entries.findLast(e=>e.type==='message' && e.message.role==='user');

// Use only the explicitly opened native branch. Neither transcript nor tool arguments leave Pi.
export function review(entries) {
  const turns=[]; let start=entries.length, users=0;
  while(start>0 && users<5) {const e=entries[--start]; if(e.type==='message' && e.message.role==='user') users++;}
  for(const e of entries.slice(start)) {
    const m=e.type==='message' ? e.message : undefined;
    if(m?.role==='user') turns.push({id:e.id,steps:[`요청: ${contentText(m) || '(텍스트 없음)'}`], calls:new Map(), markers:new Map(), failed:[], delivered:0, ended:false});
    const t=turns.at(-1); if(!t) continue;
    if(e.type==='custom' && e.customType===tag && e.data?.request===t.id) {
      if(['advice','scope'].includes(e.data.kind)) t.markers.set(e.data.call,e.data);
      if(e.data.kind==='end') t.ended=true;
      if(e.data.kind==='missed') t.steps.push(`사용자 개선 의견(버그 미확정): ${excerpt(e.data.note)}`);
    }
    if(m?.role==='assistant') {
      const text=contentText(m); if(text) t.steps.push(`모델: ${text}`);
      for(const b of Array.isArray(m.content)?m.content:[]) if(b.type==='toolCall') {
        t.calls.set(b.id,{name:b.name,path:b.arguments?.path,after:t.delivered});
        const target=['read','edit','write'].includes(b.name) ? excerpt(b.arguments?.path,120) : '';
        t.steps.push(`모델 도구 요청: ${excerpt(b.name,60)}${target?' · '+target:''}`);
      }
    }
    if(m?.role!=='toolResult') continue;
    const c=t.calls.get(m.toolCallId), name=excerpt(m.toolName,60);
    t.steps.push(`도구 결과: ${name} ${m.isError?'실패':'성공'}`);
    if(!c || c.name!==m.toolName) continue;
    const marker=t.markers.get(m.toolCallId);
    if(marker?.kind==='scope' && denied(m,marker.nonce)) {t.delivered++;t.steps.push('Veyrix 개입 확인: 검토만 요청에서 직접 편집을 거절한 이유가 도구 결과에 남음');continue;}
    if(name!=='edit') continue;
    if(m.isError) {
      if(marker?.kind==='advice' && receipt(m,marker.nonce)) {
        t.delivered++; t.failed.push({path:c.path,n:t.delivered});
        t.steps.push('Veyrix 개입 확인: 실패한 edit 결과에 오류 확인·원본 읽기 후 재시도 안내가 남음');
      } else t.steps.push('개선 후보: edit 실패, 이 결과에서 Veyrix 안내를 확인하지 못함 (버그 판정 아님)');
    } else if(typeof c.path==='string' && t.failed.some(f=>f.path===c.path && f.n<=c.after)) {
      t.steps.push(`후속 관측: 안내 이후 모델이 같은 경로로 새 edit를 요청했고 도구가 성공을 보고함 · ${excerpt(c.path,120)}`);
    }
  }
  function displayed(steps) {
    if(steps.length<=24) return steps;
    const keep=new Set([0]);
    steps.forEach((line,i)=>{if(/^(Veyrix 개입|후속 관측|사용자 개선 의견|개선 후보)/u.test(line)) {keep.add(i-1);keep.add(i);}});
    const important=[...keep].sort((a,b)=>a-b).slice(-16);
    const indices=[...new Set([0,...important,...steps.map((_,i)=>i).slice(-7)])].filter(i=>i>=0).sort((a,b)=>a-b);
    return indices.flatMap((i,j)=>[...(j && indices[j-1]+1<i?['… 중간 단계 생략 …']:[]),steps[i]]);
  }
  return ['Pi 원본 · 현재 분기의 최근 요청 최대 5개 · Gate 미실행 / 작업 해결·인과 미판정',...turns.map(t=>
    [`[${excerpt(t.id,60)}] ${t.delivered ? `개입 확인 ${t.delivered}건` : t.ended?'확장 종료 훅 관측 · 확인된 개입 없음':'개입 미관측 (연결 여부 단정 불가)'}`,...displayed(t.steps)].join('\n'))].join('\n\n');
}

export default function(pi) {
  const pending=new Map();
  function project(ctx, event) {
    if(process.env.VEYRIX_REVIEW_SCOPE!=='1' || !process.env.VEYRIX_ASSIST_LAUNCH || !ctx.sessionManager.getSessionFile())return;
    const branch=ctx.sessionManager.getBranch(),u=lastUser(branch);if(!u)return;
    const c=u.message.content, prompt=typeof c==='string'?c:c?.filter(b=>b.type==='text').map(b=>b.text).join('\n');
    const data={...event,session_id:ctx.sessionManager.getSessionId(),prompt_id:u.id,reviewOnly:reviewOnly(prompt),mentionsReview:mentionsReview(prompt)};
    if(process.env.VEYRIX_ASSIST_EXCERPTS==='1') {
      data.prompt=excerpt(prompt);
      if(event.hook_event_name==='Stop') {const m=branch.slice(branch.lastIndexOf(u)+1).findLast(e=>e.type==='message' && e.message.role==='assistant');if(m)data.last_assistant_message=contentText(m.message);}
    }
    try {execFileSync(process.execPath,[fileURLToPath(new URL('./session-log.mjs',import.meta.url)),'host-hook','pi'],{input:JSON.stringify(data),stdio:['pipe','ignore','ignore'],timeout:3000});}
    catch {if(ctx.hasUI)ctx.ui.notify('Veyrix: 통합 이력 쓰기 실패. /veyrix-review에서 원본을 확인하세요.','warning');}
  }
  function index(ctx, nonce) {
    const launch=process.env.VEYRIX_PI_LAUNCH;
    if(!launch || !ctx.sessionManager.getSessionFile()) return;
    try { execFileSync(process.execPath,[fileURLToPath(new URL('./session-log.mjs',import.meta.url)), 'pi-observed',launch,ctx.sessionManager.getSessionId(),...(nonce?[nonce]:[])],{stdio:'ignore',timeout:3000}); }
    catch { if(ctx.hasUI) ctx.ui.notify('Veyrix: 원본 세션은 유지되지만 shell history 연결은 기록하지 못했습니다.','warning'); }
  }
  pi.on('session_start',(_e,ctx)=>{ pending.clear(); index(ctx); if(ctx.hasUI) ctx.ui.setStatus('veyrix-assist','Veyrix: 편집 조언 연결 · /veyrix-review'); });
  pi.on('tool_call',(e,ctx)=>{
    if(process.env.VEYRIX_REVIEW_SCOPE!=='1' || e.parentToolCallId || !['edit','write'].includes(e.toolName))return;
    const request=lastUser(ctx.sessionManager.getBranch());const content=request?.message?.content;
    const prompt=typeof content==='string'?content:content?.filter(b=>b.type==='text').map(b=>b.text).join('\n');
    if(!reviewOnly(prompt))return;
    const nonce=randomUUID();pi.appendEntry(tag,{kind:'scope',request:request.id,call:e.toolCallId,nonce});pending.set(e.toolCallId,nonce);
    if(ctx.hasUI)ctx.ui.notify('Veyrix: 검토만 요청이어서 직접 편집을 거절합니다.','info');
    return {block:true,reason:`${denyReason} [${nonce}]`};
  });
  pi.on('tool_result',(e,ctx)=>{
    if(pending.has(e.toolCallId) || e.parentToolCallId || e.toolName!=='edit' || e.isError!==true || !Array.isArray(e.content)) return;
    const request=lastUser(ctx.sessionManager.getBranch())?.id; if(!request) return;
    const nonce=randomUUID(); pi.appendEntry(tag,{kind:'advice',request,call:e.toolCallId,nonce}); pending.set(e.toolCallId,nonce);
    if(ctx.hasUI) ctx.ui.notify('Veyrix: 실패한 edit의 오류를 확인한 뒤 다시 읽도록 모델에 안내합니다.','info');
    return {content:[...e.content,{type:'text',text:hint(nonce)}],...(e.structuredContent!==undefined?{structuredContent:e.structuredContent}:{})};
  });
  pi.on('message_end',(e,ctx)=>{
    const m=e.message; if(m?.role!=='toolResult') return;
    const nonce=pending.get(m.toolCallId); pending.delete(m.toolCallId);
    if(nonce && (receipt(m,nonce)||denied(m,nonce))) index(ctx,nonce);
    if(['edit','write'].includes(m.toolName))project(ctx,{hook_event_name:'PiResult',tool_name:m.toolName,tool_use_id:m.toolCallId,decision:nonce && denied(m,nonce)?'DENIAL_IN_RESULT':nonce && receipt(m,nonce)?'ADVICE_IN_RESULT':'OBSERVED'});
  });
  pi.on('agent_end',(_e,ctx)=>{project(ctx,{hook_event_name:'Stop'});pending.clear(); const request=lastUser(ctx.sessionManager.getBranch())?.id; if(request) pi.appendEntry(tag,{kind:'end',request});});
  pi.registerCommand('veyrix-review',{description:'현재 Pi 원본의 요청·응답·도구·개입·개선 의견 (로컬 표시만)',handler:async(_args,ctx)=>{
    if(ctx.hasUI) ctx.ui.notify(review(ctx.sessionManager.getBranch()),'info');
  }});
  pi.registerCommand('veyrix-missed',{description:'최근 요청에서 놓친 도움을 원본에 로컬 의견으로 남김',handler:async(args,ctx)=>{
    const request=lastUser(ctx.sessionManager.getBranch())?.id, note=args.trim();
    if(!request || !note || note!==excerpt(note)) {if(ctx.hasUI) ctx.ui.notify('요청 후 /veyrix-missed 비민감 의견 한 줄 (최대 180자)','warning');return;}
    pi.appendEntry(tag,{kind:'missed',request,note});project(ctx,{hook_event_name:'PiMissed',note}); if(ctx.hasUI) ctx.ui.notify('최근 요청에 개선 의견을 남겼습니다. 모델에 전송하지 않습니다.','info');
  }});
}
