// Copy-only verification lane. It does not import changes, approve a task, or settle TaskStore records.
import fs from 'node:fs/promises';
import path from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {randomUUID} from 'node:crypto';
import {createInterface} from 'node:readline';
import {exact,byteDigest,digest,DOCKER_IMAGE,within} from '../dist/src/config.js';
import {validateDaemon,validateImage} from '../dist/src/docker-backend.js';
import {parseNodeTap} from '../dist/src/tap.js';
import {redact} from '../dist/src/redact.js';
import {confirm,preview} from '../dist/src/terminal.js';
import {collectEditor,roots,snapshot} from './package-files.mjs';
import {packageScope} from './package-plan.mjs';
import {textFile} from './auto-plan.mjs';

const exec=promisify(execFile),reject=code=>{throw Object.assign(new Error(code),{code});};
const json=(file,v)=>fs.writeFile(file,JSON.stringify(v,null,2)+'\n',{flag:'wx',mode:0o600});
async function privateFolder(dir){try{await fs.mkdir(dir,{mode:0o700});}catch(e){if(e.code!=='EEXIST')throw e;}
  await exact(dir,'directory');const s=await fs.stat(dir);if(s.uid!==process.getuid()||(s.mode&0o077))reject('PRIVATE_DIRECTORY_REQUIRED');}
export const packageDir=(state,root)=>path.join(state,'package-copies',digest(root).slice(7));
// Fixed shell script, all project arguments are separate argv elements. Nothing from the project is sourced.
const bootstrap='set -u; cp -a /inputs/. /job/ && cp -R /overlay/. /job/ && cd /job && mkdir -p .local /tmp/home || exit 125; exec "$@"';
export function checkOutcome(rc,parsed,check,oom=false){
  if(oom||[124,125,126,127,137].includes(rc)||parsed?.complete===false)return 'BLOCKED';
  if(rc!==0||parsed?.tests.failed||parsed?.tests.cancelled)return 'ACTUAL_FAIL';
  if(parsed&&(parsed.tests.passed<check.minimumTests||(check.expectations&&parsed.testExpectations?.state!=='SATISFIED')))return 'BLOCKED';
  return 'ACTUAL_PASS';
}
async function verify(ctx,phase,overlay,inputsId,edits=[]){
  async function assertInputs(){
    if((await snapshot(ctx.inputs,undefined,{staged:true})).id!==ctx.baseId)reject('PACKAGE_SNAPSHOT_CHANGED');
    const observed=await collectEditor(overlay,edits.map(x=>x.path));
    if(edits.some(e=>byteDigest(observed.get(e.path))!==e.after))reject('PACKAGE_OVERLAY_CHANGED');
  }
  await assertInputs();
  const {run,container,call,plan}=ctx,checks=[...plan.gates.map(g=>({...g,kind:'configured-test'})),
    {id:'test',kind:'npm-test',argv:['npm','--silent','test'],files:plan.tests,minimumTests:1},
    {id:'build',kind:'npm-build',argv:['npm','--silent','run','build']}];const rows=[];
  for(const [i,c] of checks.entries()){
    const ms=c.timeoutMs??120000,max=c.maxOutputBytes??2097152,label=randomUUID();
    const opts=['create','--pull=never','--log-driver=none','--platform=linux/amd64','--label',`io.veyrix.package-copy=${label}`,'--read-only','--network=none','--cap-drop=ALL','--security-opt=no-new-privileges','--pids-limit=160','--memory=1536m','--memory-swap=1536m','--cpus=2','--tmpfs','/job:rw,exec,nosuid,nodev,mode=0700,size=896m','--tmpfs','/tmp:rw,nosuid,nodev,mode=1777,size=96m',
      '--mount',`type=bind,src=${ctx.inputs},dst=/inputs,readonly`,'--mount',`type=bind,src=${overlay},dst=/overlay,readonly`,
      '--env','HOME=/tmp/home','--env','TZ=UTC','--env','NPM_CONFIG_OFFLINE=true','--env','NPM_CONFIG_IGNORE_SCRIPTS=true','--env','NPM_CONFIG_AUDIT=false','--env','NPM_CONFIG_FUND=false',...(c.kind==='npm-test'?['--env','NODE_OPTIONS=--test-reporter=tap']:[]),
      '--entrypoint','/usr/bin/timeout',DOCKER_IMAGE,'--kill-after=1s',`${ms/1000}s`,'/bin/sh','-c',bootstrap,'sh',...c.argv];
    await json(path.join(run,`${phase}-${i}-intent.json`),{label,kind:c.kind,id:c.id,inputsId,image:DOCKER_IMAGE,daemonId:container.daemonId});
    validateDaemon(JSON.parse((await call(['info','--format','{{json .}}'])).stdout),container);
    ctx.uncertain=true;
    const id=(await call(opts)).stdout.trim();if(!/^[a-f0-9]{64}$/.test(id))reject('PACKAGE_CONTAINER_UNCONFIRMED');
    const [created]=JSON.parse((await call(['container','inspect',id])).stdout),h=created?.HostConfig;
    const mounts=created?.Mounts?.filter(m=>m.Type!=='tmpfs')??[];
    if(created?.Id!==id||created.Image!==DOCKER_IMAGE||created.Config?.Labels?.['io.veyrix.package-copy']!==label||created.State?.Status!=='created'||h?.Privileged||!h?.ReadonlyRootfs||h.NetworkMode!=='none'||h.CapDrop?.join()!=='ALL'||h.SecurityOpt?.join()!=='no-new-privileges'||h.LogConfig?.Type!=='none'||h.Memory!==1610612736||h.PidsLimit!==160||h.NanoCpus!==2000000000||mounts.length!==2||![[ctx.inputs,'/inputs'],[overlay,'/overlay']].every(([src,dst])=>mounts.some(m=>m.Type==='bind'&&m.Source===src&&m.Destination===dst&&!m.RW)))reject('PACKAGE_CONTAINER_UNCONFIRMED');
    let output='',errors='',attach=0;try{({stdout:output,stderr:errors}=await call(['start','-a',id],ms+30000,max));}catch(e){if(!Number.isInteger(e.code)||e.killed)throw e;attach=e.code;output=e.stdout??'';errors=e.stderr??'';}
    const [info]=JSON.parse((await call(['inspect',id])).stdout);if(info.Id!==id||info.Image!==DOCKER_IMAGE||info.Config.Labels?.['io.veyrix.package-copy']!==label||info.State.Status!=='exited'||info.State.Error||![0,info.State.ExitCode].includes(attach))reject('PACKAGE_EXIT_UNCONFIRMED');
    const rc=info.State.ExitCode;await call(['rm',id]);ctx.uncertain=false;
    const parsed=c.files?parseNodeTap(output,c.files,'/job',c.expectations):null;
    await assertInputs();
    const status=Buffer.byteLength(output)+Buffer.byteLength(errors)>max?'BLOCKED':checkOutcome(rc,parsed,c,info.State.OOMKilled);
    const row={kind:c.kind,id:c.id,status,exitCode:rc,tests:parsed?.complete?parsed.tests:null,parser:parsed?(parsed.complete?'complete':'incomplete'):'exit-code',inputsId,label};rows.push(row);await json(path.join(run,`${phase}-${i}.json`),row);
    console.log(`${phase} ${c.kind}/${c.id}: ${status}${row.tests?` (pass ${row.tests.passed}, fail ${row.tests.failed})`:''}`);
  }return rows;
}
export async function packageRun({s,root,cwd,name,p,host,command,filePin,discover,web}){
  // web is supplied only by the installed extension, never by model tool arguments.
  const log=web?web.log:console.log;
  const available=await packageScope(root,cwd),backend=s.backend;
  if([s.hub,s.state].some(d=>within(root,d)||within(d,root))||within(root,backend.client)||await filePin(backend.client)!==backend.clientPin)reject('PACKAGE_BINDING_INVALID');
  if(/[,\x00-\x1f]/.test(s.state))reject('UNSUPPORTED_PACKAGE_STATE_PATH');
  log('편집 후보 (파일명만): '+available.map((rel,i)=>`${i+1}: ${preview(rel)}`).join(', '));
  const indexes=web?String(available.indexOf(web.file)+1):await new Promise(resolve=>{const rl=createInterface({input:process.stdin,terminal:false});rl.once('line',s=>{resolve(s.trim());rl.close();});rl.once('close',()=>resolve(''));process.stdout.write('호스트에 제공할 파일 번호 (공백 구분, 빈 입력은 취소): ');});
  if(!indexes)return 2;
  if(!/^[1-9]\d?(?: [1-9]\d?)*$/.test(indexes))reject('INVALID_FILE_SELECTION');
  const scope=indexes.split(' ').map(i=>available[Number(i)-1]);if(scope.includes(undefined)||new Set(scope).size!==scope.length)reject('INVALID_FILE_SELECTION');
  log(`사본 검증 (원본 반영 없음): ${preview(root)}\n편집기/provider에 보일 파일: ${scope.map(x=>preview(x)).join(', ')}\n검증용 사본만: ${roots.join(', ')} (있는 항목만, 숨김/보호 파일 제외). 기존 node_modules 필요. 설치 없음.`);
  for(const g of p.gates)log(`기존 Gate ${g.id}: ${g.argv.map(x=>preview(x)).join(' ')} (최소 ${g.minimumTests}, ${g.timeoutMs}ms)`);
  log(`npm test: ${preview(p.scripts.test)}\nnpm run build: ${preview(p.scripts.build)} · typecheck: ${preview(p.scripts.typecheck)}\nDocker: ${preview(backend.socket)} · ${preview(backend.daemonId)} · ${DOCKER_IMAGE}\n편집 전/후 각각 검사. DB 검사·설치·배포 없음. 실패한 변경은 확인 후 같은 방에서 1회 더 수정 가능합니다. Harness는 프로젝트에 반영하지 않습니다. 매 실행 최대 600 MiB 입력 사본/기록을 개인 state에 보존. 호스트 자체는 사용자 권한입니다.`);
  if(web){if(!await web.approve(scope,p))reject('WEB_APPROVAL_NOT_BOUND');}
  else if(!await confirm(new AbortController().signal,'이 파일 범위 및 복사본의 프로젝트 코드 실행을 이번 1회 승인할까요?'))return 2;
  async function planMatches(){if(digest(await discover(root,backend))!==digest(p)||digest(await packageScope(root,cwd))!==digest(available))reject('PROJECT_PLAN_CHANGED');}
  await planMatches();await privateFolder(s.state);await privateFolder(path.join(s.state,'package-copies'));const dir=packageDir(s.state,root);await privateFolder(dir);
  const id=randomUUID(),lock=path.join(dir,'pending.json');await json(lock,{id});const run=path.join(dir,id);let ctx,unresolved=false;
  try{
    await fs.mkdir(run,{mode:0o700});const inputs=path.join(run,'inputs'),room=path.join(run,'editor'),empty=path.join(run,'empty'),candidate=path.join(run,'candidate'),dockerCfg=path.join(run,'docker-config');for(const d of [inputs,room,empty,candidate,dockerCfg])await fs.mkdir(d,{mode:0o700});
    await json(path.join(run,'plan.json'),{id,project:root,host:name,entry:host,plan:p,scope,backend,mode:'package-copy-v1'});
    const call=async(args,timeout=15000,maxBuffer=262144)=>{if(await filePin(backend.client)!==backend.clientPin)reject('DOCKER_CLIENT_CHANGED');return exec(backend.client,['--config',dockerCfg,'--host','unix://'+backend.socket,...args],{cwd:dockerCfg,env:{HOME:dockerCfg,PATH:'/usr/bin:/bin'},timeout,maxBuffer});};ctx={run,inputs,call,plan:p,container:backend,uncertain:false};
    const sock=await fs.lstat(backend.socket);if(!sock.isSocket()||sock.uid!==process.getuid()||await fs.realpath(backend.socket)!==backend.socket)reject('LOCAL_SOCKET_UNCONFIRMED');
    const info=JSON.parse((await call(['info','--format','{{json .}}'])).stdout);
    validateDaemon(info,backend);validateImage(JSON.parse((await call(['image','inspect',DOCKER_IMAGE])).stdout)[0],DOCKER_IMAGE);
    const snap=await snapshot(root,inputs);ctx.baseId=snap.id;const files=new Map(snap.entries.filter(x=>x[1]==='file').map(x=>[x[0],x[3]]));if(files.get('package.json')!==p.packagePin||[...p.tests,...p.gates.flatMap(g=>g.files),...(p.scripts.test.startsWith('node --import tsx ')||p.gates.some(g=>g.argv[1]==='--import')?['node_modules/tsx/package.json']:[])].some(x=>!files.has(x)))reject('REQUIRED_PACKAGE_INPUT_MISSING');
    await planMatches();await json(path.join(run,'manifest.json'),{id:snap.id,entries:snap.entries});const expected=new Map();
    for(const rel of scope){const data=await textFile(path.join(inputs,rel));if(redact(data,[])!==data||byteDigest(Buffer.from(data))!==files.get(rel))reject('ROOM_EXPORT_REFUSED');await fs.mkdir(path.dirname(path.join(room,rel)),{recursive:true,mode:0o700});await fs.writeFile(path.join(room,rel),data,{mode:0o600,flag:'wx'});expected.set(rel,files.get(rel));}
    await collectEditor(room,scope);if(web&&files.get(web.file)!==web.basePin)reject('WEB_BASE_CHANGED');log(`검사 기록: ${preview(run)}`);const before=await verify(ctx,'before',empty,snap.id);
    if(before.some(x=>x.status==='BLOCKED'))reject('BASELINE_CHECK_BLOCKED');
    const attempts=[];let previous=digest([]),final=before;
    for(let i=0;i<2;i++){
      await planMatches();if(!web&&await filePin(host.file)!==host.pin)reject('WORK_HOST_CHANGED');
      log(`편집 사본: ${preview(room)} (${name})`);unresolved=true;const rc=web?await web.edit(room):await command(host.file,[],room);unresolved=false;if(rc)reject('HOST_EXIT_UNSUCCESSFUL');
      const returned=await collectEditor(room,scope);await planMatches();
      const edits=[];for(const [rel,data] of returned){const after=byteDigest(data);if(after!==expected.get(rel))edits.push({path:rel,before:expected.get(rel),after});}
      edits.sort((a,b)=>a.path.localeCompare(b.path));const next=digest(edits),folder=i?'correction':'candidate',overlay=i?path.join(run,folder):candidate;
      if(next===previous){console.log('NO_OBSERVED_EDIT (추가 검사 없음)');attempts.push({edits,overlay:null,outcome:'NO_OBSERVED_EDIT',checks:[]});break;}
      if(i)await fs.mkdir(overlay,{mode:0o700});for(const {path:rel} of edits){await fs.mkdir(path.dirname(path.join(overlay,rel)),{recursive:true,mode:0o700});await fs.writeFile(path.join(overlay,rel),returned.get(rel),{flag:'wx',mode:0o600});}
      final=await verify(ctx,i?'correction':'after',overlay,digest({base:snap.id,edits}),edits);previous=next;
      const attempt={edits,overlay:folder,outcome:'CHECKED',checks:final};attempts.push(attempt);await json(path.join(run,folder+'.json'),attempt);console.log(`기준 대비 변경 파일 ${edits.length}개 · 검사한 변경분: ${preview(overlay)} · Harness 원본 반영 0개`);
      if(i||final.some(x=>x.status==='BLOCKED')||!final.some(x=>x.status==='ACTUAL_FAIL')||web||!await confirm(new AbortController().signal,'같은 범위와 검사로 이 사본을 한 번 더 수정할까요?'))break;
    }
    await json(path.join(run,'report.json'),{format:'vh-package-copy-report-v1',planDigest:digest(p),baseInputs:snap.id,before,attempts,final,harnessImports:0,modelIdentity:'NOT_ATTESTED',completion:'UNAVAILABLE',freshness:'UNKNOWN'});
    if(web)web.result({id,before,final,attempts,report:path.join(run,'report.json')});
    return final.some(x=>x.status==='BLOCKED')?2:final.some(x=>x.status==='ACTUAL_FAIL')?1:0;
  }finally{if(ctx?.uncertain||unresolved)console.error('PACKAGE_EFFECT_UNCONFIRMED: pending.json 유지. 자동 재시도하지 않습니다.');else if(JSON.parse(await textFile(lock,1024,true)).id===id)await fs.unlink(lock);}
}
