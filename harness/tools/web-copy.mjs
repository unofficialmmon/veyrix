// Pi Web copy-only profile. No server/endpoints, native host launcher, project extension, or account configuration.
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {fileURLToPath} from 'node:url';
import {randomUUID} from 'node:crypto';
import {exact,digest,byteDigest,within,DOCKER_IMAGE} from '../dist/src/config.js';
import {redact} from '../dist/src/redact.js';
import {TaskStore} from '../dist/src/task-store.js';
import {discover,projectRoot,textFile,stat,fail} from './auto-plan.mjs';
import {filePin,settings} from './auto.mjs';
import {packageScope} from './package-plan.mjs';
import {packageRun,packageDir} from './package-run.mjs';
import {roots} from './package-files.mjs';

const tools=['vh_copy_plan','vh_copy_edit'];
const reply=(text,details={})=>({content:[{type:'text',text}],details});
const schema=props=>({type:'object',properties:props,required:Object.keys(props),additionalProperties:false});
const pin=s=>byteDigest(Buffer.from(s));
const modelId=ctx=>ctx.model?.provider&&ctx.model?.id?`${ctx.model.provider}/${ctx.model.id}`:fail('WEB_MODEL_REQUIRED');
const status=xs=>xs.map(x=>`${x.kind}/${x.id}: ${x.status}${x.tests?` (${x.tests.passed} pass, ${x.tests.failed} fail)`:''}`).join('\n');

async function inspect(b){
  const s=await settings(b.hub,b.settingsPin),cwd=await exact(b.cwd,'directory');
  const managed=async d=>Boolean(await stat(path.join(packageDir(s.state,d),'pending.json'))||await stat(path.join(s.hub,'projects',digest(d).slice(7)))||await stat(path.join(s.state,'tasks',digest(d).slice(7))));
  const root=await projectRoot(cwd,os.homedir(),managed);
  if(!s.backend||root===os.homedir()||root===path.parse(root).root||[b.profile,s.state,s.hub].some(d=>within(root,d)||within(d,root))||within(root,s.backend.client))fail('WEB_PROJECT_NOT_ELIGIBLE');
  if(await managed(root)||(await new TaskStore(s.state,root).ids()).ids.length)fail('WEB_MANAGED_OR_PENDING');
  if(await filePin(s.backend.client)!==s.backend.clientPin)fail('DOCKER_CLIENT_CHANGED');
  const p=await discover(root,s.backend);if(p.mode!=='package-copy')fail('PACKAGE_COPY_REQUIRED');
  return {s,p,root,available:await packageScope(root,cwd)};
}
export function replaceLiteral(body,{oldText,newText}){
  const i=typeof oldText==='string'?body.indexOf(oldText):-1;
  if(!oldText||i<0||i!==body.lastIndexOf(oldText)||typeof newText!=='string')fail('WEB_UNIQUE_EDIT_REQUIRED');
  const next=body.slice(0,i)+newText+body.slice(i+oldText.length);
  if(Buffer.byteLength(next)>65536||next.includes('\0')||Buffer.from(next).toString()!==next)fail('UNSUPPORTED_ROOM_FILE');
  return next;
}
export function activate(pi,b){
  let lease=null,busy=false,epoch=0;
  function clear(){epoch++;lease=null;}
  function check(ctx){if(ctx.cwd!==b.sessionDir||!ctx.hasUI)fail('WEB_PROFILE_SESSION_REQUIRED');return ctx.sessionManager.getSessionId();}
  const restrict=()=>pi.setActiveTools(tools);
  pi.registerCommand('vh-copy-status',{description:'Show the copy-only profile binding; no approval or project execution.',handler:async(_args,ctx)=>{
    check(ctx);const {root}=await inspect(b);ctx.ui.notify(`Harness 사본 모드 · ${root} · 원본 미반영 · 실행 승인 아님`,'info');
  }});
  pi.on('session_start',()=>{clear();restrict();});pi.on('session_shutdown',clear);pi.on('model_select',clear);pi.on('agent_end',clear);
  pi.on('before_agent_start',event=>{restrict();return {systemPrompt:event.systemPrompt+'\nThis is the Veyrix copy-only profile. Answer ordinary questions without tools. For a code change, call vh_copy_plan first. After human approval use vh_copy_edit once with a unique literal replacement. Never claim a test passed unless the returned Harness report says so.'};});
  pi.on('tool_call',e=>{if(!tools.includes(e.toolName))return {block:true,reason:'WEB_COPY_ONLY'};});pi.on('user_bash',()=>({result:{output:'WEB_COPY_ONLY',exitCode:2,cancelled:false,truncated:false}}));
  pi.registerTool({name:tools[0],label:'Harness: 변경 계획',description:'For a change request only. Ask the operator to choose one file and approve exact copy-only checks. Returns its text only after approval.',parameters:schema({}),executionMode:'sequential',async execute(_id,_args,signal,_update,ctx){
    if(busy)fail('WEB_COPY_BUSY');busy=true;clear();const current=epoch;
    try{const session=check(ctx),model=modelId(ctx),{s,p,root,available}=await inspect(b);
      const file=available.length===1?available[0]:await ctx.ui.select('편집할 사본 파일 한 개',available);if(!available.includes(file))fail('WEB_APPROVAL_CANCELLED');
      const body=await textFile(path.join(root,file));if(redact(body,[])!==body)fail('ROOM_EXPORT_REFUSED');const basePin=pin(body);
      const planText=[`프로젝트: ${root}`,`모델: ${model}`,`전송·편집할 파일: ${file}`,basePin,'원본 미반영. 현재 턴에서 사본 수정 1회. 프로젝트 코드는 전후 각각 Docker에서 실행.',...p.gates.map(g=>`${g.id}: ${g.argv.join(' ')} (minimum ${g.minimumTests}, ${g.timeoutMs}ms)`),`npm test: ${p.scripts.test}`,`npm run build: ${p.scripts.build} · typecheck: ${p.scripts.typecheck}`,`검사 입력: ${roots.join(', ')} (존재하는 허용 경로, 개인 state에 최대 600 MiB 입력 사본 보존)`,`rootless Docker: ${s.backend.socket} · ${s.backend.daemonId} · ${DOCKER_IMAGE}`].join('\n');
      if(await ctx.ui.confirm('Harness: 사본 편집과 검사 승인',planText)!==true)fail('WEB_APPROVAL_CANCELLED');
      const reviewed=await inspect(b);
      if(signal?.aborted||current!==epoch||check(ctx)!==session||modelId(ctx)!==model||reviewed.root!==root||digest(reviewed.p)!==digest(p)||!reviewed.available.includes(file)||pin(await textFile(path.join(root,file)))!==basePin)fail('WEB_PLAN_CHANGED');
      lease={session,model,file,basePin,plan:digest(p),root};return reply(`${file}\n${body}`,{approved:true,file,basePin});
    }finally{busy=false;}
  }});
  pi.registerTool({name:tools[1],label:'Harness: 사본 수정 및 검사',description:'Apply one exact unique oldText → newText replacement to the approved file in a copy. Runs all displayed checks and returns results. No original write.',parameters:schema({oldText:{type:'string',minLength:1,maxLength:65536},newText:{type:'string',maxLength:65536}}),executionMode:'sequential',async execute(_id,args,signal,_update,ctx){
    if(busy)fail('WEB_COPY_BUSY');const l=lease;lease=null;const current=epoch;
    const bound=()=>!!l&&!signal?.aborted&&current===epoch&&check(ctx)===l.session&&modelId(ctx)===l.model;
    if(!bound())fail('WEB_APPROVAL_REQUIRED');busy=true;
    try{const {s,p,root}=await inspect(b);if(root!==l.root||digest(p)!==l.plan||!bound())fail('WEB_PLAN_CHANGED');
      const base=await textFile(path.join(root,l.file));if(pin(base)!==l.basePin)fail('WEB_BASE_CHANGED');const next=replaceLiteral(base,args);let result;
      const web={file:l.file,basePin:l.basePin,log:()=>{},approve:async(scope,plan)=>bound()&&scope.length===1&&scope[0]===l.file&&digest(plan)===l.plan,edit:async room=>{
        if(!bound())return 2;const target=path.join(room,l.file);if(pin(await textFile(target))!==l.basePin)return 2;
        // Publish by rename inside the private room; never open an existing destination for write.
        const tmp=path.join(path.dirname(target),'.vh-'+randomUUID());await fs.writeFile(tmp,next,{flag:'wx',mode:0o600});
        if(!bound())return 2;await fs.rename(tmp,target);return 0;
      },result:r=>{result=r;}};
      await packageRun({s,p,root,cwd:b.cwd,name:'pi-web-copy',host:{session:l.session,model:l.model},filePin,discover,web});
      if(!result)fail('WEB_REPORT_UNAVAILABLE');const changed=result.attempts.flatMap(a=>a.edits.map(e=>e.path));
      // Keep local storage paths out of model-visible tool output. The run id locates the private report.
      return reply(`Harness 사본 검사 · ${result.id}\n변경: ${changed.join(', ')||'NO_OBSERVED_EDIT'}\n기준:\n${status(result.before)}\n${changed.length?'수정 후':'추가 검사 없음 · 마지막 관측'}:\n${status(result.final)}\n원본 반영 0`,{runId:result.id,changed,before:result.before,final:result.final,harnessImports:0});
    }finally{busy=false;}
  }});
}
async function setup([profile,hub,settingsPin,cwd,mode,...extra]){
  if((mode!==undefined&&mode!=='--project-session')||extra.length||![profile,hub,cwd].every(v=>v&&path.isAbsolute(v)))fail('USAGE');const b={profile,hub,settingsPin,cwd,sessionDir:path.join(profile,'workspace')};
  const parent=await exact(path.dirname(profile),'directory'),st=await fs.stat(parent);if(st.uid!==process.getuid()||st.mode&0o022)fail('TRUSTED_PARENT_REQUIRED');
  const {s}=await inspect(b);if([s.hub,s.state].some(d=>within(d,profile)||within(profile,d)))fail('DIRECTORY_OVERLAP');
  await fs.mkdir(profile,{mode:0o700});await fs.mkdir(b.sessionDir,{mode:0o700});
  // Optional project-local loader inside the NEW neutral folder only. Pi controls trust.
  const agent=mode?path.join(b.sessionDir,'.pi'):path.join(profile,'agent'),ext=path.join(agent,'extensions');for(const d of [agent,ext])await fs.mkdir(d,{mode:0o700});
  await fs.writeFile(path.join(ext,'vh-web.ts'),`import {activate} from ${JSON.stringify(fileURLToPath(import.meta.url))};\nexport default pi=>activate(pi,${JSON.stringify(b)});\n`,{flag:'wx',mode:0o600});console.log(mode?`기존 Pi Web에서 새 세션 폴더 선택: ${b.sessionDir}\nPi가 확장을 로드한 뒤 /vh-copy-status로 확인하세요. 신뢰 설정은 변경하지 않았습니다.`:`PI_CODING_AGENT_DIR=${agent}\n새 Pi Web 세션 폴더: ${b.sessionDir}`);
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url))try{await setup(process.argv.slice(2));}catch(e){console.error('web-copy: '+(e.code??'INVALID_INPUT'));process.exitCode=2;}
