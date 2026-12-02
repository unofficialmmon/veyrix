// Project-scoped, operator-owned edit relay. Hosts get ordinary files, never a Harness handle.
import path from 'node:path';
import { constants, createReadStream } from 'node:fs';
import * as fs from 'node:fs/promises';
import { createHash, randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { byteDigest, digest, exact, loadPlan, Rejected, within, ID, DOCKER_IMAGE, validateConfig } from './config.ts';
import { codingPath, protectedCodingPath, assertRoomPlan, rejectVeyrix2Project } from './coding-policy.ts';
import { runCodingFile } from './coding.ts';
import { createTask, runTask, taskReview } from './tasks.ts';
import { TaskStore } from './task-store.ts';
import type { TaskContract } from './task-store.ts';
import { Store, stateRoot as defaultState } from './store.ts';
import { openLocalSession, closeLocalSession } from './local-session.ts';
import { localProfileDigest } from './local-profile.ts';
import type { HostBinding } from './local-policy.ts';
import { observeInputs, domainReady } from './observation.ts';
import type { InputObservation } from './observation.ts';
import { materializedEntries } from './materialize.ts';
import { approveGuided } from './task-cli.ts';
import { preview } from './terminal.ts';
import { redact } from './redact.ts';

const hosts = ['claude','codex','pi','opencode'] as const;
type Host = typeof hosts[number];
const textLimit=64*1024, totalLimit=2*1024*1024;
const help=`veyrix2 harness work config --id PROJECT --scope FILES --test TEST_FILES --leaf TEST_NAME --docker-client FILE --docker-socket FILE --daemon-id ID
  [--context FILES] [--inputs EXTRA_FILES] [--workspace PROJECT]  # prints a reviewable Node test template only
veyrix2 harness work init --profile NEW_PRIVATE_DIR --id TASK --goal TEXT --scope FILE[,FILE...] [--context FILE[,FILE...]]
  [--workspace PROJECT] [--config FILE] [--state-dir DIR] [--hosts claude,codex,pi,opencode]
  [--max-attempts N] [--max-mutations N] [--max-verification-ms MS] [--attempt-window-ms MS]
  Requires a reviewed Docker workspace-inputs-v2 config with pinned test inputs. Uses ALL configured Gates.
  Creates a NEW room-coding-v1 task; review before approving automatic original writes + verification.
  Source the generated activate.bash in Bash to route bare host commands ONLY at that project root.
veyrix2 harness work open --profile DIR --expect PROFILE_PIN --host claude|codex|pi|opencode
  Launches your own CLI interactively in a fresh scoped copy. After clean exit, compare, import changed
  existing files and verify. No automatic rollback, multi-file transaction, global hook or sandbox.`;
function refuse(code:string):never {throw new Rejected(code);}
const initKeys=['profile','id','goal','scope','context','workspace','config','state-dir','hosts','max-attempts','max-mutations','max-verification-ms','attempt-window-ms'];
function flags(args:string[],keys:string[]){const f:Record<string,string>=Object.create(null);for(let i=0;i<args.length;i+=2){const k=args[i].slice(2),v=args[i+1];if(!args[i].startsWith('--')||!keys.includes(k)||!v||v.startsWith('--')||k in f)refuse('INVALID_CLI_ARGUMENTS');f[k]=v;}return f;}
function number(v:string|undefined,fallback:number){if(v===undefined)return fallback;if(!/^[1-9][0-9]{0,8}$/.test(v))refuse('INVALID_CLI_ARGUMENTS');return Number(v);}
const list=(v:string|undefined)=>v===undefined?[]:v.split(',');
const quote=(s:string)=>"'"+s.replaceAll("'","'\\''")+"'";
const hashPattern=/^sha256:[a-f0-9]{64}$/;
interface Profile {format:'vh-work-v1';workspace:string;stateRoot:string;taskId:string;contractDigest:string;runtime:string;hosts:Partial<Record<Host,{file:string;hash:string}>>}
function validHost(s:string):s is Host{return hosts.includes(s as Host);}
async function binaryHash(file:string){await exact(file,'file');const st=await fs.stat(file);if(st.size>600*1024*1024||st.mode&0o022||!(st.mode&0o111))refuse('UNTRUSTED_HOST_PATH');const hash=createHash('sha256');for await(const b of createReadStream(file))hash.update(b);return 'sha256:'+hash.digest('hex');}
async function locate(name:Host,avoid:string[]){for(const dir of (process.env.PATH??'').split(path.delimiter)){if(!path.isAbsolute(dir))continue;let file;try{file=await fs.realpath(path.join(dir,name));}catch{continue;}if(avoid.some(root=>within(root,file)))refuse('UNTRUSTED_HOST_PATH');return {file,hash:await binaryHash(file)};}refuse('HOST_NOT_INSTALLED');}
async function privateDir(p:string){await exact(p,'directory');const s=await fs.stat(p);if(s.uid!==process.getuid?.()||(s.mode&0o077))refuse('PRIVATE_WORK_PROFILE_REQUIRED');}
async function bytes(file:string,limit:number,privateOnly=false){
  await exact(path.dirname(file),'directory');const f=await fs.open(file,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
  try{const s=await f.stat({bigint:true});if(!s.isFile()||s.nlink!==1n||s.size>BigInt(limit)||s.uid!==BigInt(process.getuid!())||(privateOnly&&!!(s.mode&0o077n)))refuse('UNSUPPORTED_ROOM_FILE');
    const b=Buffer.alloc(Number(s.size)+1);let n=0;while(n<b.length){const r=await f.read(b,n,b.length-n,n);if(!r.bytesRead)break;n+=r.bytesRead;}
    const a=await fs.lstat(file,{bigint:true});if(n!==Number(s.size)||s.dev!==a.dev||s.ino!==a.ino||s.ctimeNs!==a.ctimeNs||s.mtimeNs!==a.mtimeNs)refuse('ROOM_FILE_CHANGED');
    const data=b.subarray(0,n);if(data.includes(0)||!Buffer.from(data.toString('utf8')).equals(data))refuse('ROOM_TEXT_ONLY');return data;
  }finally{await f.close();}
}
/** Only the approved projection may be imported; reject unknown entries without following or opening them. */
export async function collectRoom(root:string,files:string[]){
  await privateDir(root);const wanted=new Set(files),dirs=new Set<string>();
  for(const p of files){codingPath(p);for(let d=path.dirname(p);d!=='.';d=path.dirname(d))dirs.add(d);}
  const data=new Map<string,Buffer>();let total=0;
  async function walk(dir:string){await exact(path.join(root,dir),'directory');const entries=await fs.opendir(path.join(root,dir));for await(const e of entries){const rel=path.join(dir,e.name);
    if(dirs.has(rel)&&e.isDirectory())await walk(rel);
    else if(wanted.has(rel)&&e.isFile()){const b=await bytes(path.join(root,rel),textLimit);if((total+=b.length)>totalLimit)refuse('ROOM_BYTE_LIMIT');data.set(rel,b);}
    else refuse('UNEXPECTED_ROOM_ENTRY');}}
  await walk('.');if(data.size!==wanted.size)refuse('ROOM_FILE_MISSING');return data;
}
function outside(o:InputObservation,scope:Set<string>){
  if(!domainReady(o)||o.entries.some(e=>e.kind!=='excluded' && (!['directory','file'].includes(e.kind)||e.issue||!e.contentDigest)))refuse('ROOM_INPUT_DOMAIN_UNOBSERVED');
  return digest({domain:o.domain,domainDigest:o.domainDigest,entries:o.entries.map(e=>scope.has(e.path)?{...e,size:null,contentDigest:null}:e)});
}
async function init(f:Record<string,string>,signal:AbortSignal){
  if(!f.profile||!f.id||!f.goal||!f.scope)refuse('WORK_INIT_ARGUMENTS_REQUIRED');
  const workspace=await exact(f.workspace??process.cwd(),'directory'),stateRoot=path.resolve(f['state-dir']??defaultState()),profile=path.resolve(f.profile);
  await rejectVeyrix2Project(workspace);
  await privateDir(path.dirname(profile));for(const x of [workspace,stateRoot])if(within(x,profile)||within(profile,x))refuse('WORK_PROFILE_OVERLAP');
  const configPath=f.config??'.veyrix-harness/config.json',ctx={workspace,stateRoot,configPath};const plan=await loadPlan(workspace,configPath),snap=plan.config.snapshot;
  if(!plan.config.execution.backend||snap?.profile!=='workspace-inputs-v2')refuse('ROOM_REQUIRES_DOCKER_INPUTS_V2');
  const scope=list(f.scope),context=list(f.context),all=[...scope,...context];if(new Set(all).size!==all.length||all.length>64)refuse('INVALID_ROOM_SCOPE');
  for(const p of all){codingPath(p);if(protectedCodingPath(p,scope.includes(p))||p.split('/').some(s=>s.startsWith('.'))||!snap.requiredFiles?.includes(p))refuse('ROOM_REQUIRES_EXPLICIT_REQUIRED_FILES');}
  const gates=Object.keys(plan.config.gates);
  const policy={profile:'room-coding-v1' as const,writePaths:scope,maxMutations:number(f['max-mutations'],20),roomContext:context};assertRoomPlan(plan,policy,gates);
  const selected=f.hosts?list(f.hosts):[...hosts];const installed:Profile['hosts']={};
  for(const name of selected){if(!validHost(name)||installed[name])refuse('INVALID_HOST');try{installed[name]=await locate(name,[workspace,stateRoot,profile]);}catch(e){if(f.hosts||!(e instanceof Rejected)||e.code!=='HOST_NOT_INSTALLED')throw e;}}
  if(!Object.keys(installed).length)refuse('HOST_NOT_INSTALLED');
  const runtime=await localProfileDigest('operator-cli');const budget=number(f['max-verification-ms'],300000);
  const windowMs=number(f['attempt-window-ms'],Math.min(Math.floor(budget/gates.length),60000)),attempts=number(f['max-attempts'],Math.max(gates.length*3,6));
  if(budget<windowMs*gates.length||attempts<gates.length)refuse('ROOM_BUDGET_INSUFFICIENT');
  await fs.mkdir(profile,{mode:0o700}); // exclusive; incomplete enrollment is not authority
  const c=await createTask(ctx,{id:f.id,title:Array.from(f.goal).slice(0,80).join(''),goal:f.goal,declaredModifyPaths:scope,gateIds:gates,maxAttempts:attempts,runBinding:'task-gate-run-v1',
    localPolicy:{profile:'local-operator-v1',maxVerificationMs:budget,attemptWindowMs:windowMs},
    codingPolicy:policy});
  if(c.planDigest!==plan.planDigest)refuse('PLAN_DRIFT');
  for(const [k,h] of Object.entries(installed))console.log(`host ${k}: ${preview(h.file)} ${h.hash}`);
  await approveGuided(ctx,c.id,signal);
  const binding:Profile={format:'vh-work-v1',workspace,stateRoot,taskId:c.id,contractDigest:c.integrityDigest,runtime,hosts:installed};
  const raw=JSON.stringify(binding)+'\n',pin=byteDigest(Buffer.from(raw)),cli=fileURLToPath(new URL('./cli'+path.extname(fileURLToPath(import.meta.url)),import.meta.url));
  const commands=Object.keys(installed);
  // Do not replace a user's alias/function. At an enrolled root unsupported arguments must not silently bypass the relay.
  const bash=['# Bash only. Source this trusted private file, not a file from the editor workspace.',
    '[[ -n ${BASH_VERSION:-} && $- == *i* && ${BASH_VERSINFO[0]} -ge 4 ]] || return 2',
    ...commands.map(k=>`if alias ${k} >/dev/null 2>&1 || { declare -F ${k} >/dev/null && [[ \${__vh_owned_${k}:-} != room_v1 ]]; }; then echo 'Existing ${k} alias/function: nothing activated' >&2; return 2; fi`),
    ...commands.flatMap(k=>{const a='__vh_'+k;return [
      ...Object.entries({root:workspace,profile,pin,node:process.execPath,cli}).map(([field,value])=>`${a}_${field}+=(${quote(value)})`),
      `__vh_owned_${k}=room_v1`,
      `function ${k} { local i; for (( i=\${#${a}_root[@]}-1; i>=0; i-- )); do [[ $PWD == "\${${a}_root[i]}" ]] || continue; if [[ $# != 0 ]]; then echo 'Managed launch takes no arguments (command ${k} explicitly bypasses Harness)' >&2; return 2; fi; command "\${${a}_node[i]}" "\${${a}_cli[i]}" work open --profile "\${${a}_profile[i]}" --expect "\${${a}_pin[i]}" --host ${k}; return $?; done; command ${k} "$@"; }`];})].join('\n')+'\n';
  await fs.writeFile(path.join(profile,'binding.json'),raw,{flag:'wx',mode:0o600});await fs.writeFile(path.join(profile,'activate.bash'),bash,{flag:'wx',mode:0o600});
  console.log(`등록됨 ${pin}\nBash: source ${quote(path.join(profile,'activate.bash'))}\n프로젝트 루트에서 등록한 CLI 이름만 실행하세요. 전역 설정·로그인을 변경하지 않았습니다.`);return 0;
}
async function launch(file:string,room:string,signal:AbortSignal){
  if(signal.aborted)refuse('WORK_CANCELLED');
  const child=spawn(file,[],{cwd:room,stdio:'inherit',shell:false});
  const abort=()=>{child.kill('SIGTERM');};signal.addEventListener('abort',abort,{once:true});
  try{await new Promise<void>((res,rej)=>{child.once('error',rej);child.once('exit',(code,sig)=>code===0&&!sig?res():rej(new Rejected('HOST_EXIT_UNSUCCESSFUL')));});}
  finally{signal.removeEventListener('abort',abort);}
}
async function open(f:Record<string,string>,signal:AbortSignal){
  if(!f.profile||!hashPattern.test(f.expect??'')||!validHost(f.host))refuse('WORK_OPEN_ARGUMENTS_REQUIRED');const profile=path.resolve(f.profile);await privateDir(profile);
  const raw=await bytes(path.join(profile,'binding.json'),32768,true);if(byteDigest(raw)!==f.expect)refuse('WORK_PROFILE_CHANGED');
  const p:Profile=JSON.parse(raw.toString('utf8'));const h=p.hosts[f.host];if(p.format!=='vh-work-v1'||!h||await binaryHash(h.file)!==h.hash)refuse('WORK_HOST_CHANGED');
  await rejectVeyrix2Project(p.workspace);
  const ctx={workspace:p.workspace,stateRoot:p.stateRoot},store=new TaskStore(ctx.stateRoot,ctx.workspace);
  const {contract:c,plan,approved}=await taskReview(ctx,p.taskId);const pol=c.codingPolicy;
  if(!approved||c.integrityDigest!==p.contractDigest||pol?.profile!=='room-coding-v1'||!c.localPolicy||!c.runBinding||!c.snapshotPolicy||c.usagePolicy)refuse('ROOM_CONTRACT_REQUIRED');
  if(p.runtime!==await localProfileDigest('operator-cli'))refuse('LOCAL_PROFILE_CHANGED');
  const host:HostBinding={host:'operator-cli',frontend:'cli',version:process.version,sessionId:randomUUID(),processId:process.pid,processNonce:randomUUID(),profileDigest:p.runtime,coding:{profile:'room-coding-v1',nativeDigest:p.runtime}};
  const handle=await openLocalSession(ctx,c.id,p.contractDigest,host,signal),coding={...ctx,host,handle,taskId:c.id,contractDigest:p.contractDigest};
  const room=path.join(profile,host.sessionId);const writes:{path:string;before:string;after:string}[]=[],gateRuns:{gateId:string;status:string;evidenceId:string}[]=[];
  let outcome='INTERRUPTED_OR_BLOCKED';
  try{
    const {state}=await store.read(c.id),baseline=await store.baseline(c,state.approval?.baselineId);if(!baseline||!state.coding)refuse('TASK_BASELINE_MISSING');
    const scope=new Set(pol.writePaths),all=[...scope,...pol.roomContext!];const invariant=outside(baseline.observation,scope);
    const expected=new Map(baseline.observation.entries.map(e=>[e.path,e.contentDigest]));
    for(const {id} of state.coding.operations){const op=await store.fileOperation(c,id);if(op.outcome==='written')expected.set(op.path,op.after?.contentDigest??null);}
    async function sample(){const o=await observeInputs(ctx.workspace,c.configPath,c.snapshotPolicy!,signal,c.configDigest);
      if(outside(o,scope)!==invariant)refuse('ROOM_OUTSIDE_SCOPE_CHANGED');
      for(const gate of Object.values(plan.config.gates))for(const ref of gate.testInputs?.files??[])if(o.entries.find(e=>e.path===ref.path)?.contentDigest!==ref.digest)refuse('TEST_INPUTS_CHANGED');
      for(const name of all){const e=o.entries.find(x=>x.path===name);if(!e||e.kind!=='file'||e.contentDigest!==expected.get(name))refuse('ROOM_ORIGINAL_CHANGED');}return o;}
    function capacity(used:number,charged:number,mutations:number,needed:number){if(c.maxAttempts-used<c.gateIds.length||c.localPolicy!.maxVerificationMs-charged<c.gateIds.length*c.localPolicy!.attemptWindowMs||pol!.maxMutations-mutations<needed)refuse('ROOM_BUDGET_INSUFFICIENT');}
    capacity(state.attempts.length,state.local!.chargedMs,state.coding.operations.length,1);await sample();
    await fs.mkdir(room,{mode:0o700});const known=Object.values(plan.config.gates).flatMap(g=>Object.values(g.env));let total=0;
    for(const name of all){let b:Buffer|undefined;const result=await runCodingFile(coding,'read',{path:name},signal,async(req,ops)=>{b=await ops.readFile(req.path);return {content:[]};});
      if(result.isError||!b||byteDigest(b)!==expected.get(name)||b.length>textLimit||(total+=b.length)>totalLimit||redact(b.toString('utf8'),known)!==b.toString('utf8'))refuse('ROOM_EXPORT_REFUSED');
      const dest=path.join(room,name);await fs.mkdir(path.dirname(dest),{mode:0o700,recursive:true});await fs.writeFile(dest,b,{flag:'wx',mode:scope.has(name)?0o600:0o400});}
    console.log(`Veyrix 작업방 ${preview(room)} · ${f.host}\n정상 종료 시 변경된 승인 파일을 원본에 반영한 뒤 모든 Gate를 실행합니다. Ctrl-C/실패 시 사본을 보존합니다.`);
    await launch(h.file,room,signal);if(signal.aborted)refuse('WORK_CANCELLED');
    const files=await collectRoom(room,all);const changed=all.filter(name=>byteDigest(files.get(name)!)!==expected.get(name));
    if(changed.some(name=>!scope.has(name)))refuse('ROOM_CONTEXT_CHANGED');await sample();
    if(!changed.length){outcome='NO_OBSERVED_EDIT';console.log('NO_OBSERVED_EDIT — 검증하지 않았습니다.');return 0;}
    capacity(state.attempts.length,state.local!.chargedMs,state.coding.operations.length,changed.length);
    // Freeze the returned bytes. Never execute scripts from the editor projection. Each write has
    // its own reservation and rechecks the original preimage inside the real guarded operation.
    for(const name of changed){const b=files.get(name)!;await sample();const result=await runCodingFile(coding,'write',{path:name,content:b.toString('utf8')},signal,async(req,ops)=>{
        if(byteDigest(await ops.readFile(req.path))!==expected.get(name))refuse('ROOM_ORIGINAL_CHANGED');await ops.writeFile(req.path,req.content!);return {content:[]};});
      if(result.isError)refuse('ROOM_WRITE_NOT_CONFIRMED');writes.push({path:name,before:expected.get(name)!,after:byteDigest(b)});expected.set(name,byteDigest(b));}
    let failed=false;
    for(const id of c.gateIds){const before=await sample();const r=await runTask(ctx,c.id,id,signal,p.contractDigest,handle);const ev=r.result.evidenceId;if(!ev||r.result.status==='BLOCKED')refuse('ROOM_GATE_BLOCKED');
      const {manifest}=await new Store(ctx.stateRoot).readWithManifest(ev);const after=await sample();const identity=digest(materializedEntries(before));
      const obsId=(o:InputObservation)=>{const {capturedAt:_,...rest}=o;return digest(rest);};
      const a=(await store.read(c.id)).state.attempts.find(x=>x.id===r.attemptId);const obs=a?await store.observation(c,a):null;
      if(!manifest||!obs||obs.afterPlan.state!=='MATCH'||[before,after,obs.before,obs.after].some(o=>obsId(o)!==manifest.observationDigest)||manifest.planDigest!==c.planDigest||identity!==digest(manifest.entries)||identity!==digest(materializedEntries(after)))refuse('ROOM_GATE_INPUT_MISMATCH');
      gateRuns.push({gateId:id,status:r.result.status,evidenceId:ev});console.log(`${id}: ${r.result.status} (${ev})`);failed ||= r.result.status!=='ACTUAL_PASS';}
    outcome=failed?'GATE_FAILED':'GATES_PASSED';console.log(JSON.stringify({changed,gates:gateRuns,freshness:'UNKNOWN',completion:'UNAVAILABLE',isolation:'none'}));return failed?1:0;
  }catch(e){console.error(`작업방 ${preview(room)} · 확인한 원본 쓰기 ${writes.length}개. 자동 복구·재적용하지 않습니다. task status/handoff로 실제 기록을 확인하세요.`);throw e;}
  finally{
    await closeLocalSession(ctx,c.id,handle); // Never free an ambiguous reservation to recover this report.
    const report={format:'vh-work-session-v1',taskId:c.id,contractDigest:p.contractDigest,admissionId:handle.admissionId,host:f.host,entryDigest:h.hash,outcome,confirmedWrites:writes,matchedGateRuns:gateRuns,origin:'local-operator-assumed',freshness:'UNKNOWN',completion:'UNAVAILABLE',isolation:'none'};
    const fd=await fs.open(`${room}.json`,'wx',0o600);try{await fd.writeFile(JSON.stringify(report)+'\n');await fd.sync();}finally{await fd.close();}
  }
}
async function template(f:Record<string,string>){
  if(!ID.test(f.id??'')||!f.scope||!f.test||!f.leaf||!f['daemon-id']||!path.isAbsolute(f['docker-client']??'')||!path.isAbsolute(f['docker-socket']??''))refuse('WORK_CONFIG_ARGUMENTS_REQUIRED');
  const workspace=await exact(f.workspace??process.cwd(),'directory'),tests=list(f.test),scope=list(f.scope),context=list(f.context),paths=[...new Set([...scope,...context,...tests,...list(f.inputs)])];
  if(paths.length>64||tests.some(t=>scope.includes(t)))refuse('INVALID_ROOM_SCOPE');
  for(const p of paths){codingPath(p);if(protectedCodingPath(p,scope.includes(p))||p.split('/').some(s=>s.startsWith('.')))refuse('INVALID_ROOM_SCOPE');await exact(path.join(workspace,p),'file');}
  const files=[];for(const t of tests)files.push({path:t,digest:byteDigest(await bytes(path.join(workspace,t),textLimit))});
  console.log(JSON.stringify(validateConfig({schemaVersion:1,recordType:'verifier-config',projectId:f.id,execution:{trustedProjectCode:false,requiredControls:[],backend:{profile:'docker-input-image-v1',client:f['docker-client'],socket:f['docker-socket'],daemonId:f['daemon-id'],image:DOCKER_IMAGE,platform:'linux/amd64',watchdog:'container-gate-timeout-v1'}},snapshot:{profile:'workspace-inputs-v2',readPaths:paths,requiredFiles:paths,excludePaths:[],dependencyRoots:[],outputPaths:[]},taskGatePolicy:{profile:'required-test-gates-v1',requiredGateIds:['unit']},gates:{unit:{kind:'command',claimKind:'test',executable:'node',argv:['--test','--test-reporter=tap',...tests],cwd:'.',env:{},envPassthrough:[],home:'temp',parser:'node-test-tap-v1',minimumTests:1,timeoutMs:10000,maxOutputBytes:1048576,waivable:false,testExpectations:{profile:'node-required-leaves-v1',requiredPaths:[[f.leaf]]},testInputs:{profile:'fixed-test-inputs-v1',files}}}}),null,2));return 0;
}
export async function workMain(argv:string[]){if(argv.length===0||(argv.length===1&&argv[0]==='--help')){console.log(help);return 0;}
  if(argv[0]==='config')return await template(flags(argv.slice(1),['id','scope','context','inputs','test','leaf','docker-client','docker-socket','daemon-id','workspace']));
  if(!process.stdin.isTTY||!process.stdout.isTTY)refuse('INTERACTIVE_TTY_REQUIRED');const ctr=new AbortController();const abort=()=>ctr.abort();process.once('SIGINT',abort);process.once('SIGTERM',abort);
  try{const [action,...args]=argv;if(action==='init')return await init(flags(args,initKeys),ctr.signal);if(action==='open')return await open(flags(args,['profile','expect','host']),ctr.signal);refuse('INVALID_CLI_ARGUMENTS');}
  finally{process.removeListener('SIGINT',abort);process.removeListener('SIGTERM',abort);}}
