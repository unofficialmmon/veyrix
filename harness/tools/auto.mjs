#!/usr/bin/env node
// Optional interactive Bash router. Authority and verification stay in veyrix2 harness work, not here.
import fs from 'node:fs/promises';
import {createReadStream} from 'node:fs';
import {createHash} from 'node:crypto';
import path from 'node:path';
import os from 'node:os';
import {spawn,execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {fileURLToPath} from 'node:url';
import {exact,digest,byteDigest,within,DOCKER_IMAGE,validateConfig} from '../dist/src/config.js';
import {stateRoot} from '../dist/src/store.js';
import {TaskStore} from '../dist/src/task-store.js';
import {confirm,preview} from '../dist/src/terminal.js';
import {packageRun,packageDir} from './package-run.mjs';
import {rejectVeyrix2Project} from '../dist/src/coding-policy.js';
import {discover,projectRoot,textFile,fail,stat} from './auto-plan.mjs';
const self=fileURLToPath(import.meta.url),cli=fileURLToPath(new URL('../dist/src/cli.js',import.meta.url));
const names=['claude','codex','pi','opencode'];const sha=b=>byteDigest(Buffer.from(b)),quote=s=>"'"+s.replaceAll("'","'\\''")+"'";
const out=s=>console.log(s),pinOk=s=>/^sha256:[a-f0-9]{64}$/.test(s??'');
const privateDir=async d=>{await exact(d,'directory');const s=await fs.stat(d);if(s.uid!==process.getuid()||s.mode&0o077)fail('PRIVATE_DIRECTORY_REQUIRED');};
const put=(file,s)=>fs.writeFile(file,s,{flag:'wx',mode:0o600});
export async function filePin(file){await exact(file,'file');const s=await fs.stat(file);if(s.mode&0o022||!(s.mode&0o111)||s.size>600*1024*1024)fail('UNTRUSTED_EXECUTABLE');const hash=createHash('sha256');for await(const b of createReadStream(file))hash.update(b);return 'sha256:'+hash.digest('hex');}
async function selected(name){for(const d of process.env.PATH.split(path.delimiter)){if(!path.isAbsolute(d))continue;const p=path.join(d,name);if(!await stat(p))continue;const file=await fs.realpath(p);return {file,pin:await filePin(file)};}}
function command(file,args,cwd,env=process.env){return new Promise((res,rej)=>{const p=spawn(file,args,{cwd,env,stdio:'inherit',shell:false});p.once('error',rej);p.once('exit',(c,s)=>res(s?2:c??2));});}
async function localBackend(){
  const socket=`/run/user/${process.getuid()}/docker.sock`,st=await stat(socket);
  if(!process.stdin.isTTY||!process.stdout.isTTY||!st?.isSocket()||st.uid!==process.getuid())return null;
  const docker=await selected('docker');if(!docker)return null;
  out(`로컬 Docker 후보: ${preview(docker.file)} ${docker.pin} · ${preview(socket)}\n고정 이미지 유무와 daemon ID만 확인합니다. pull/build/실행하지 않습니다.`);
  if(!await confirm(new AbortController().signal,'이 로컬 Docker를 검증에 연결할까요?'))return null;
  const tmp=await fs.mkdtemp(path.join(os.tmpdir(),'vh-auto-probe-'));
  try{const probe=async args=>(await promisify(execFile)(docker.file,['--config',tmp,'--host','unix://'+socket,...args],{cwd:tmp,env:{HOME:tmp,PATH:'/usr/bin:/bin'},timeout:10000,maxBuffer:8192})).stdout.trim();
    const daemonId=await probe(['info','--format','{{.ID}}']);if(!/^[-a-zA-Z0-9:]{1,128}$/.test(daemonId)||await probe(['image','inspect','--format','{{.Id}}',DOCKER_IMAGE])!==DOCKER_IMAGE)fail('LOCAL_BACKEND_NOT_READY');
    return {client:docker.file,clientPin:docker.pin,socket,daemonId};
  }catch{fail('LOCAL_BACKEND_NOT_READY');}finally{await fs.rmdir(tmp).catch(()=>{});}
}
async function setup(hub,args){
  const parent=path.dirname(hub);await exact(parent,'directory');const st=await fs.stat(parent);if(st.uid!==process.getuid()||st.mode&0o022)fail('TRUSTED_PARENT_REQUIRED');
  if(await stat(hub))fail('AUTO_DIRECTORY_EXISTS');
  let backend=null;if(!args.length)backend=await localBackend();else if(args.length!==1||args[0]!=='--no-docker'){if(args.length!==4||args[0]!=='--docker'||!path.isAbsolute(args[1])||!path.isAbsolute(args[2])||!/^[-a-zA-Z0-9:]{1,128}$/.test(args[3]))fail('USAGE');backend={client:await exact(args[1],'file'),clientPin:await filePin(args[1]),socket:args[2],daemonId:args[3]};}
  if(!backend)out('Docker 미연결: 새 프로젝트의 자동 Gate 실행은 사용하지 않습니다.');
  const hosts={};for(const n of names){const h=await selected(n);if(h)hosts[n]=h;}
  if(!Object.keys(hosts).length)fail('HOST_NOT_INSTALLED');const state=path.resolve(stateRoot());if(within(hub,state)||within(state,hub))fail('DIRECTORY_OVERLAP');
  const config=JSON.stringify({format:'vh-auto-v1',hub,state,hosts,backend})+'\n';const pin=sha(config);
  await fs.mkdir(hub,{mode:0o700});for(const d of ['bin','projects'])await fs.mkdir(path.join(hub,d),{mode:0o700});
  const keys=Object.keys(hosts);for(const [n,h] of Object.entries(hosts)){out(`${n}: ${preview(h.file)} ${h.pin}`);await fs.symlink(h.file,path.join(hub,'bin',n));}
  await put(path.join(hub,'settings.json'),config);
  const script=['# Source from an interactive Bash. No project files are sourced.', '[[ -n ${BASH_VERSION:-} && $- == *i* ]] || return 2',
    ...keys.map(n=>`if alias ${n} >/dev/null 2>&1 || declare -F ${n} >/dev/null; then echo 'Existing ${n} alias/function; auto not activated' >&2; return 2; fi`),
    ...keys.map(n=>`function ${n} { if (( $# )); then echo 'Managed launch takes no arguments; use command ${n} explicitly for native options.' >&2; return 2; fi; command ${[process.execPath,self,'run',hub,pin,n].map(quote).join(' ')}; }`)].join('\n')+'\n';
  await put(path.join(hub,'activate.bash'),script);out(`설정 pin: ${pin}\nBash: source ${quote(path.join(hub,'activate.bash'))}\n이 줄을 원할 때 개인 Bash 시작 파일에 추가하세요. 자동 변경하지 않았습니다.`);
}
const key=root=>digest(root).slice(7);
const routeDir=(hub,root)=>path.join(hub,'projects',key(root));
export async function settings(hub,pin){if(!pinOk(pin))fail('EXPECTED_SETTINGS_PIN_REQUIRED');await privateDir(hub);const raw=await textFile(path.join(hub,'settings.json'),32768,true);if(sha(raw)!==pin)fail('AUTO_SETTINGS_CHANGED');const s=JSON.parse(raw);if(s.format!=='vh-auto-v1'||s.hub!==hub)fail('INVALID_SETTINGS');await privateDir(path.join(hub,'projects'));return s;}
async function binding(profile,pin){await privateDir(profile);const raw=await textFile(path.join(profile,'binding.json'),32768,true);if(sha(raw)!==pin)fail('WORK_PROFILE_CHANGED');const b=JSON.parse(raw);if(b.format!=='vh-work-v1')fail('INVALID_BINDING');return b;}
async function openRoute(s,root,name){
  const dir=routeDir(s.hub,root);await privateDir(dir);if(!await stat(path.join(dir,'route.json')))fail('AUTO_ENROLLMENT_INCOMPLETE');
  const r=JSON.parse(await textFile(path.join(dir,'route.json'),16384,true));const b=await binding(r.profile,r.pin);if(b.workspace!==root||b.stateRoot!==s.state||b.hosts[name]?.file!==s.hosts[name].file||b.hosts[name]?.hash!==s.hosts[name].pin)fail('ROUTE_BINDING_MISMATCH');
  out(`관리 작업: ${preview(root)} · ${b.taskId} · ${name}`);return command(process.execPath,[cli,'work','open','--profile',r.profile,'--expect',r.pin,'--host',name],root);
}
async function reserve(s,root){const dir=routeDir(s.hub,root);await fs.mkdir(dir,{mode:0o700});return dir;}
async function attach(s,profile,pin){const b=await binding(profile,pin);if(b.stateRoot!==s.state||await exact(b.workspace,'directory')!==b.workspace)fail('STATE_OR_ROOT_MISMATCH');await rejectVeyrix2Project(b.workspace);const dir=await reserve(s,b.workspace);await put(path.join(dir,'route.json'),JSON.stringify({profile,pin}));}
function template(p,backend){const paths=[...p.scope,...p.context,...p.inputs],{client,socket,daemonId}=backend;return validateConfig({schemaVersion:1,recordType:'verifier-config',projectId:'auto-project',execution:{trustedProjectCode:true,requiredControls:[],backend:{profile:'docker-input-image-v1',client,socket,daemonId,image:DOCKER_IMAGE,platform:'linux/amd64',watchdog:'container-gate-timeout-v1'}},snapshot:{profile:'workspace-inputs-v2',readPaths:paths,requiredFiles:paths,excludePaths:[],dependencyRoots:[],outputPaths:[]},taskGatePolicy:{profile:'required-test-gates-v1',requiredGateIds:['unit']},gates:{unit:{kind:'command',claimKind:'test',executable:'node',argv:['--test','--test-reporter=tap',...p.context],cwd:'.',env:{},envPassthrough:[],home:'temp',parser:'node-test-tap-v1',minimumTests:p.leaves.length,timeoutMs:10000,maxOutputBytes:1048576,waivable:false,testExpectations:{profile:'node-required-leaves-v1',requiredPaths:p.leaves.map(n=>[n])},testInputs:{profile:'fixed-test-inputs-v1',files:p.pins}}}});}
async function run(s,name){
  if(!process.stdin.isTTY||!process.stdout.isTTY)fail('INTERACTIVE_TTY_REQUIRED');if(!Object.hasOwn(s.hosts,name))fail('HOST_NOT_REGISTERED');
  const cwd=await exact(process.cwd(),'directory'),signal=new AbortController().signal;
  if(within(s.hub,cwd)||within(s.state,cwd))fail('CONTROL_DIRECTORY');
  const existing=async d=>Boolean(await stat(path.join(packageDir(s.state,d),'pending.json'))||await stat(routeDir(s.hub,d))||await stat(path.join(s.state,'tasks',key(d))));
  const root=await projectRoot(cwd,os.homedir(),existing);if(root===os.homedir()||root===path.parse(root).root)fail('PROJECT_DIRECTORY_REQUIRED');
  const h=s.hosts[name];if(within(root,h.file))fail('HOST_INSIDE_PROJECT');if(await filePin(h.file)!==h.pin)fail('WORK_HOST_CHANGED');
  if(await stat(path.join(packageDir(s.state,root),'pending.json')))fail('PACKAGE_COPY_PENDING');
  if(await stat(routeDir(s.hub,root)))return openRoute(s,root,name);
  if((await new TaskStore(s.state,root).ids()).ids.length)fail('EXISTING_TASK_SELECT_PROFILE');
  const p=await discover(root,s.backend);
  out(`프로젝트: ${preview(root)} · ${name}`);
  if(p.mode==='package-copy')return packageRun({s,root,cwd,name,p,host:h,command,filePin,discover});
  if(p.mode==='native'){
    out(`자동 검증 안 됨: ${p.reason}${p.hint?' · '+p.hint:''}. 일반 CLI는 원본을 직접 수정할 수 있고 Harness는 이를 통제하지 않습니다.`);
    if(!await confirm(signal,'이번에만 검증 없이 일반 CLI를 열까요?'))return 2;
    const code=await command(h.file,[],cwd);out('Harness 검증: NOT_RUN');return code;
  }
  if(!s.backend||within(root,s.backend.client)||await filePin(s.backend.client)!==s.backend.clientPin)fail('DOCKER_CLIENT_CHANGED');
  if(within(root,s.hub)||within(root,s.state)||within(s.hub,root)||within(s.state,root))fail('DIRECTORY_OVERLAP');
  const c=p.mode==='proposed'?JSON.stringify(template(p,s.backend),null,2)+'\n':null;
  out(`추천 수정 파일: ${p.scope.map(x=>preview(x)).join(', ')}\n호스트에 제공할 문맥: ${p.context.map(x=>preview(x)).join(', ')||'없음'}\nGate: ${p.gates.map(x=>preview(x)).join(', ')} · ${c?'기존 파일을 덮어쓰지 않고 .veyrix-harness/config.json 생성':'기존 프로젝트 설정 유지'}`);
  if(c)out(`설정에 trustedProjectCode: true를 기록합니다. 기존 npm 스크립트 전체 대신 아래 파일·이름을 대상으로 하는 Gate입니다.\n고정 Node 테스트: ${p.leaves.map(x=>preview(x)).join(', ')}\nDocker: ${preview(s.backend.client)} · ${preview(s.backend.socket)} · ${preview(s.backend.daemonId)} · ${DOCKER_IMAGE}\nGate 전용 추가 입력: ${p.inputs.join(', ')||'없음'}`);
  if(!await confirm(signal,'이 범위로 새 작업을 준비할까요? 다음 승인에서 원본 자동 반영 계획을 확인합니다.'))return 2;
  if(digest(await discover(root,s.backend))!==digest(p))fail('PROJECT_PLAN_CHANGED');
  const dir=await reserve(s,root),profile=path.join(dir,'work');
  if(c){await fs.mkdir(path.join(root,'.veyrix-harness'),{mode:0o700});await put(path.join(root,'.veyrix-harness/config.json'),c);}
  const taskId='auto-'+key(root).slice(0,16);
  const argv=[cli,'work','init','--id',taskId,'--goal','이 프로젝트에서 승인한 파일을 편집하고 고정 테스트를 재실행','--scope',p.scope.join(','),'--workspace',root,'--profile',profile,'--state-dir',s.state,'--hosts',Object.keys(s.hosts).join(',')];if(p.context.length)argv.push('--context',p.context.join(','));
  const code=await command(process.execPath,argv,root,{...process.env,PATH:path.join(s.hub,'bin')+':'+process.env.PATH});if(code)return code;
  const raw=await textFile(path.join(profile,'binding.json'),32768,true),b=JSON.parse(raw);
  const {contract,state}=await new TaskStore(s.state,root).read(taskId);
  if(!state.approval||contract.configDigest!==(c?sha(c):p.configPin)||contract.integrityDigest!==b.contractDigest||b.taskId!==taskId||b.workspace!==root||b.stateRoot!==s.state||digest(contract.codingPolicy.writePaths)!==digest(p.scope)||digest(contract.codingPolicy.roomContext)!==digest(p.context))fail('ENROLLMENT_BINDING_MISMATCH');
  await put(path.join(dir,'route.json'),JSON.stringify({profile,pin:sha(raw)}));return openRoute(s,root,name);
}
async function main([action,dir,...args]){
  if(!action||action==='--help'){out('auto.mjs setup NEW_DIR [--no-docker | --docker CLIENT SOCKET DAEMON_ID]\nauto.mjs attach DIR SETTINGS_PIN WORK_PROFILE PROFILE_PIN\nsource NEW_DIR/activate.bash; cd PROJECT_OR_SUBDIR; claude | codex | pi | opencode');return 0;}
  if(!dir)fail('USAGE');const hub=path.resolve(dir);if(action==='setup'){await setup(hub,args);return 0;}
  if(action==='run'&&args.length===2)return run(await settings(hub,args[0]),args[1]);
  if(action==='attach'&&args.length===3){await attach(await settings(hub,args[0]),path.resolve(args[1]),args[2]);return 0;}fail('USAGE');
}
const helpOnError={EXISTING_TASK_SELECT_PROFILE:'기존 작업이 있습니다. 새 작업을 만들지 않았습니다. 승인된 work 프로필과 원래 pin으로 attach 하세요.',AUTO_ENROLLMENT_INCOMPLETE:'등록이 끝나지 않았습니다. 원래 작업의 status를 확인하세요. 새 승인으로 우회하거나 불명 기록을 해제하지 않습니다.',SELECTED_BACKEND_MISMATCH:'프로젝트 설정의 Docker가 개인 설정과 일치하지 않습니다. 원래 설정과 승인한 endpoint를 확인하세요.',PROJECT_CODE_NOT_TRUSTED:'프로젝트 실행이 승인되지 않았습니다. 설정을 자동으로 변경하지 않습니다.',WORK_HOST_CHANGED:'선택한 CLI 실행 파일 지문이 바뀌었습니다. 새 파일을 자동 신뢰하지 않습니다.'};
if(process.argv[1]&&path.resolve(process.argv[1])===self)try{process.exitCode=await main(process.argv.slice(2));}catch(e){const code=typeof e.code==='string'&&/^[A-Z0-9_]+$/.test(e.code)?e.code:'INVALID_AUTO_INPUT';console.error('Veyrix auto: '+code+(helpOnError[code]?' · '+helpOnError[code]:''));process.exitCode=2;}
