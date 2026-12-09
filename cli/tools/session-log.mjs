// Portable local session metadata, not a verification runner. Also usable as one standalone file.
import { createHash, randomUUID } from 'node:crypto';
import { closeSync, constants, fstatSync, fsyncSync, lstatSync, mkdirSync, openSync, readSync, readdirSync, realpathSync, renameSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, isAbsolute, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const hosts = ['pi', 'codex', 'claude'];
const findings = ['useful', 'rework', 'missed-requirement', 'unclear-output', 'environment-issue', 'inconclusive'];
const idPattern = /^(\d{13})-(pi|codex|claude)-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}(?![\s\S])/u;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[47][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}(?![\s\S])/u;
const limit = 50;
const help = `veyrix2 harness log — macOS/Linux 로컬 CLI 세션 기록 (Node 22+, Docker·Git·프로젝트 설정 불필요)
  eval "$(veyrix2 harness log shell)"           # zsh/Bash 현재 셸에서만 연결
  eval "$(veyrix2 harness log shell --pi-assist)" # 선택: 새 셸에서 Pi edit 실패 조언 및 원본 /veyrix-review 연결
  eval "$(veyrix2 harness log shell --assist)"  # 세 호스트, 검토만 요청의 직접 편집 방지. Codex는 /hooks 승인 필요
  veyrix2 harness log connect                  # 새 zsh 터미널부터 세 호스트 assist 자동 연결 (~/.zshrc에 표시된 블록 추가)
  veyrix2 harness log disconnect               # connect로 등록한 zsh 블록만 해제, 다음 터미널부터 적용
  shell --assist --excerpts                    # 선택: 요청·관측된 응답 발췌 최대 180자 로컬 저장
  veyrix2 harness log review [ID] [--json]     # 원본 요청별 개입·후속 응답, 기본은 최근 실행
  veyrix2 harness log review ID --original FILE [--json] # 선택한 Claude/Codex 원본 JSONL 한 파일의 도구 결과 대조
  veyrix2 harness log improvements              # 최근 50회 실행의 요청별 놓친 도움과 세션 의견
  veyrix2 harness log missed ID TURN            # 해당 원본 요청에 놓친 도움을 stdin 한 줄로 기록
  pi | codex | claude                          # 평소 CLI 그대로, 기존 인자·터미널 유지
  veyrix2 harness log history [--json]          # 같은 시작 폴더의 최근 ${limit}건
  veyrix2 harness log feedback ID FINDING [--note]  # 종료가 관측된 세션에 1회. --note일 때만 개선 메모 한 줄 입력
  FINDING: ${findings.join(' | ')}
  저장: ~/.veyrix-session-log/<시작 폴더 지문>/ · 전송 없음 · 검토자 미인증
  기본은 시작·종료 메타데이터만. --assist는 요청별 규칙·도구명·판정, --excerpts는 짧은 본문도 기록. 종료 0도 Gate PASS가 아닙니다.
  command codex 등으로 한 번 우회. connect로 자동 연결하지 않았다면 새 셸에서 다시 연결하세요.`;

const refuse = message => { throw new Error(message); };
const missing = e => e?.code === 'ENOENT';
const quote = s => "'" + s.replaceAll("'", "'\\''") + "'";
const self = fileURLToPath(import.meta.url);

// The shell, not a Node subprocess, launches the host. No PTY proxy, pipes, argv capture or signal forwarding.
async function shell(mode, excerpts) {
  const installed=mode==='--installed-assist', all=installed || mode==='--assist', piAssist=all || mode==='--pi-assist';
  const native=all ? await import('./native-assist.mjs') : null;
  const extension = quote(join(dirname(self),'pi-assist.mjs'));
  const logger = `${quote(process.execPath)} ${quote(self)}`;
  // A previous documented activation may run earlier in .zshrc. Upgrade only a
  // function emitted in *this shell* and still identical, never a user's replacement.
  const prior = host => installed ? ` || { [ -n "\${_veyrix_legacy_${host}-}" ] && [ "$(typeset -f ${host})" = "\${_veyrix_legacy_${host}-}" ]; }` : '';
  return hosts.map(host => `if command -v ${host} >/dev/null 2>&1 && ! alias ${host} >/dev/null 2>&1 && { ! typeset -f ${host} >/dev/null 2>&1${prior(host)}; }; then
  function ${host} {
    local _vx_id _vx_rc
    _vx_id=$(${logger} begin ${host}) || _vx_id=''
    ${piAssist && host==='pi' ? `if [ "$#" -eq 0 ] || { [ "$#" -eq 1 ] && { [ "$1" = -r ] || [ "$1" = --resume ]; }; } || { [ "$#" -eq 2 ] && [ "$1" = --session ]; }; then
      set -- -e ${extension} "$@"
      local -x VEYRIX_PI_LAUNCH="$_vx_id" VEYRIX_REVIEW_SCOPE=${all?'1':'0'}${all?' VEYRIX_ASSIST_LAUNCH="$_vx_id" VEYRIX_ASSIST_CWD="$PWD" VEYRIX_ASSIST_EXCERPTS='+(excerpts?'1':'0'):''}
    fi\n    ` : native && host!=='pi' ? `if [ "$#" -eq 0 ] || { [ "$#" -eq 2 ] && [ "$1" = ${host==='codex'?'resume':'--resume'} ]; }; then
      set -- ${native.hookArgs(host,self).map(quote).join(' ')} "$@"
      local -x VEYRIX_ASSIST_LAUNCH="$_vx_id" VEYRIX_ASSIST_CWD="$PWD" VEYRIX_ASSIST_EXCERPTS=${excerpts?'1':'0'}
    fi\n    ` : ''}if command ${host} "$@"; then _vx_rc=0; else _vx_rc=$?; fi
    if [ -n "$_vx_id" ]; then ${logger} end "$_vx_id" "$_vx_rc" || :; fi
    return "$_vx_rc"
  }${all ? '' : `\n  _veyrix_legacy_${host}=$(typeset -f ${host})`}
${all && !installed?`elif alias ${host} >/dev/null 2>&1 || typeset -f ${host} >/dev/null 2>&1; then
  printf '%s\\n' 'Veyrix: ${host}의 기존 별칭/함수를 유지했습니다. 연결 모드를 바꾸려면 시작 파일의 기존 활성화 줄을 바꾸고 새 셸을 여세요.' >&2
`:''}fi`).join('\n');
}

function privateDir(path, create) {
  if (create) {
    try { mkdirSync(path, { mode: 0o700 }); } catch (e) { if (e.code !== 'EEXIST') throw e; }
  }
  const st = lstatSync(path);
  if (!st.isDirectory() || st.uid !== process.getuid() || (st.mode & 0o077)) refuse('INSECURE_LOG_DIRECTORY');
}
function store(create,cwd=process.cwd()) {
  const home = homedir();
  if (!isAbsolute(home)) refuse('INVALID_LOG_HOME');
  const base = realpathSync.native(home), st = lstatSync(base);
  if (dirname(base) === base || st.uid !== process.getuid() || (st.mode & 0o022)) refuse('INSECURE_LOG_HOME');
  const root = join(base, '.veyrix-session-log');
  const project = createHash('sha256').update(realpathSync.native(cwd)).digest('hex');
  const dir = join(root, project);
  try { privateDir(root, create); privateDir(dir, create); }
  catch (e) { if (!create && missing(e)) return null; throw e; }
  return dir;
}
function session(dir, id) {
  if (!idPattern.test(id) || !dir) refuse('UNKNOWN_LOG_SESSION');
  const path = join(dir, id); privateDir(path, false); return path;
}
function publish(path, data) {
  // Reserve once, publish complete bytes only. A killed writer's missing record is not an observed event.
  mkdirSync(path, { mode: 0o700 });
  const tmp = join(path, 'pending');
  const fd = openSync(tmp, 'wx', 0o600);
  try { writeFileSync(fd, JSON.stringify(data)+'\n'); fsyncSync(fd); } finally { closeSync(fd); }
  renameSync(tmp, join(path,'record.json'));
}
const validNote = s => typeof s === 'string' && !!s.trim() && Buffer.byteLength(s) <= 240 && !/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(s);
async function readNote() {
  // Explicit stdin only: notes need not enter shell history or the OS process list.
  if (process.stdin.isTTY) process.stderr.write('개선 메모 한 줄 (최대 240 UTF-8 bytes, 비밀·고객정보 제외): ');
  // A TTY can be nonblocking after Node initializes stdin. Wait for input instead of polling fd 0.
  const buf = Buffer.alloc(240); let n = 0;
  for await (const chunk of process.stdin) {
    const newline = chunk.indexOf(10), size = newline === -1 ? chunk.length : newline;
    if (size > buf.length - n) refuse('INVALID_REVIEW_NOTE');
    chunk.copy(buf, n, 0, size); n += size;
    if (newline !== -1) break;
  }
  let s; try { s = new TextDecoder('utf-8',{fatal:true}).decode(buf.subarray(0,n)); } catch { refuse('INVALID_REVIEW_NOTE'); }
  if (!validNote(s)) refuse('INVALID_REVIEW_NOTE'); return s;
}
function readEvent(path, kind) {
  let fd;
  try {
    const event = join(path,kind); privateDir(event,false);
    fd = openSync(join(event,'record.json'), constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  }
  catch (e) { if (missing(e)) return null; throw e; }
  try {
    const st = fstatSync(fd);
    if (!st.isFile() || st.uid !== process.getuid() || st.nlink !== 1 || (st.mode & 0o077) || st.size > 1024) refuse('UNSAFE_LOG_RECORD');
    const buf = Buffer.alloc(1025); const n = readSync(fd, buf, 0, buf.length, 0);
    if (!n || n !== st.size) refuse('INVALID_LOG_RECORD');
    let obj;try {obj=JSON.parse(buf.toString('utf8',0,n));}catch{refuse('INVALID_LOG_RECORD');}
    if(!obj || typeof obj!=='object' || Array.isArray(obj))refuse('INVALID_LOG_RECORD'); return obj;
  } finally { closeSync(fd); }
}
function record(path,id,kind) {
    const r=readEvent(path,kind); if(r===null)return null;
    if (r?.id !== id || typeof r.at !== 'number' || !Number.isSafeInteger(r.at) || r.at < 0 || r.at > 9999999999999) refuse('INVALID_LOG_RECORD');
    const noted = kind === 'feedback' && Object.hasOwn(r,'note');
    if (Object.keys(r).length !== (noted ? 4 : 3) || (noted && !validNote(r.note))) refuse('INVALID_LOG_RECORD');
    if (kind === 'exit' ? !Number.isInteger(r.code) || r.code < 0 || r.code > 255 : !findings.includes(r.finding)) refuse('INVALID_LOG_RECORD');
    return r;
}
const io={privateDir,publish,read:readEvent,launch(id,host,active){
  if(!host || host!==idPattern.exec(id)?.[2])refuse('UNKNOWN_LOG_SESSION');
  const path=session(store(false,active?process.env.VEYRIX_ASSIST_CWD:undefined),id);
  if(active && record(path,id,'exit'))refuse('LOG_SESSION_ALREADY_ENDED');return path;
}};
const launches=dir=>dir?readdirSync(dir).filter(id=>idPattern.test(id)).sort().reverse():[];
async function history(json) {
  const dir = store(false), ids = launches(dir), rows=[];
  for(const id of ids.slice(0,limit)) {
    const [, timestamp, host] = idPattern.exec(id), path = session(dir, id);
    const end = record(path, id, 'exit'), feedback = record(path, id, 'feedback');
    if (feedback && !end) refuse('INVALID_LOG_RECORD');
    const piSources = host !== 'pi' ? [] : readdirSync(path).filter(n=>n.startsWith('pi-') && uuid.test(n.slice(3))).map(n=>{
      const dir=join(path,n); privateDir(dir,false);
      return {session:n.slice(3), observedAdvice:readdirSync(dir,{withFileTypes:true}).filter(e=>e.isDirectory() && uuid.test(e.name)).length};
    });
    const nativeSeen=readdirSync(path,{withFileTypes:true}).some(e=>e.isDirectory()&&e.name.startsWith('native-')&&uuid.test(e.name.slice(7)));
    const assistObservation=nativeSeen?'NATIVE_HOOK_OBSERVED':piSources.length?'PI_HOOK_OBSERVED':'NOT_OBSERVED';
    const turns=nativeSeen?(await import('./native-assist.mjs')).nativeReview(path,host,io):[];
    const assist=turns.length?{requests:turns.length,denialsIssued:turns.reduce((n,t)=>n+t.tools.filter(e=>e.decision==='DENY_REQUESTED').length,0),inResult:turns.reduce((n,t)=>n+t.tools.filter(e=>['DENIAL_IN_RESULT','ADVICE_IN_RESULT'].includes(e.decision)).length,0),candidates:turns.filter(t=>t.candidate).length,missed:turns.filter(t=>t.missed).length}:null;
    rows.push({ id, host, assistObservation, assist, piSources, startedAt:new Date(Number(timestamp)).toISOString(), endedAt:end ? new Date(end.at).toISOString() : null,
      exitCode:end?.code ?? null, observation:end ? 'EXIT_OBSERVED' : 'END_NOT_OBSERVED', finding:feedback?.finding ?? null, note:feedback?.note ?? null });
  }
  const summary = { total:ids.length, shown:rows.length, findings:Object.fromEntries(findings.map(f=>[f,rows.filter(r=>r.finding===f).length])) };
  console.log(json ? JSON.stringify({format:'veyrix-session-log-v1', scope:'launch-directory', verification:'NOT_RUN', completion:'UNAVAILABLE', summary, rows}) :
    [`로컬 CLI 세션 ${summary.shown}/${summary.total} · Harness 검증 NOT_RUN (종료 0 ≠ PASS)`,
      ...rows.map(r=>`${r.id}  ${r.startedAt}  ${r.host}  ${r.endedAt ? `exit ${r.exitCode}` : '종료 미관측'}  의견: ${r.finding ?? '미기록'}${r.note ? ` · ${r.note}` : ''}  ${r.assistObservation==='NATIVE_HOOK_OBSERVED'?`${r.assist?`요청 ${r.assist.requests} · 거절 결정 ${r.assist.denialsIssued} · 도구 결과 확인 ${r.assist.inResult} · 개선 후보 ${r.assist.candidates} · 놓친 도움 의견 ${r.assist.missed}`:'훅만 관측 · 요청 미관측'} · veyrix2 harness log review ${r.id}`:r.piSources.length ? r.piSources.map(s=>`Pi 연결 · 개입 결과 확인 ${s.observedAdvice}건 · pi --session ${s.session} → /veyrix-review`).join('; ') : '내부 개입 미관측 · 미개입 판정 불가'}`)].join('\n'));
}
export async function sessionLog(args) {
  try {
    const [action, id, value] = args;
    if (!args.length || (args.length === 1 && action === '--help')) { console.log(help); return 0; }
    if (!['darwin','linux'].includes(process.platform)) refuse('SESSION_LOG_REQUIRES_MACOS_OR_LINUX');
    if (action === 'connect' && args.length === 1) { console.log('Veyrix zsh: '+(await import('./install-assist.mjs')).updateRegistration(true)+' · 새 터미널부터 자동 연결 (본문 발췌 꺼짐). Codex 훅 신뢰는 별도입니다.'); return 0; }
    if (action === 'disconnect' && args.length === 1) { console.log('Veyrix zsh: '+(await import('./install-assist.mjs')).updateRegistration(false)); return 0; }
    if (action === 'shell' && id === '--installed-assist' && args.length === 2) { console.log(await shell(id,false)); return 0; }
    if (action === 'shell' && (args.length===1 || (args.length===2 && ['--pi-assist','--assist'].includes(id)) || (args.length===3 && id==='--assist' && value==='--excerpts'))) {console.log(await shell(id,!!value));return 0;}
    if(action==='host-hook' && args.length===2) {await (await import('./native-assist.mjs')).hook(id,io);return 0;}
    if(action==='improvements' && args.length===1) {
      const dir=store(false), ids=launches(dir).slice(0,limit), a=await import('./native-assist.mjs'), notes=[],candidates=[];let observed=0;
      for(const key of ids){const base=session(dir,key),host=idPattern.exec(key)[2], f=record(base,key,'feedback');
        if(f)notes.push(`${key} · 세션 의견 ${f.finding}${f.note?' · '+f.note:''}`);
        for(const r of a.nativeReview(base,host,io)){observed++;if(r.candidate)candidates.push(`${key} · 요청 ${r.turn} · 검토 관련 표현 + 편집 도구 관측`);if(r.missed)notes.push(`${key} · 요청 ${r.turn} · ${r.missed}`);}}
      console.log([`최근 실행 ${ids.length}건 · 연결된 요청 ${observed}건 · 운영자 의견 ${notes.length}건 · 자동 검토 후보 ${candidates.length}건 (버그 판정 아님)`,...notes,...candidates].join('\n'));return 0;
    }
    const original=action==='review' && value==='--original' && (args.length===4 || (args.length===5 && args[4]==='--json'));
    if((action==='review' && (args.length===1 || args.length===2 || (args.length===3 && value==='--json') || original)) || (action==='missed' && args.length===3)) {
      const key=id && id!=='--json'?id:launches(store(false))[0];if(!key)refuse('NO_SESSION_IN_LAUNCH_DIRECTORY');const host=idPattern.exec(key)?.[2];const base=io.launch(key,host,false);
      const a=await import('./native-assist.mjs');
      if(action==='missed') {a.missed(base,host,value,await readNote(),io);console.log('원본 요청에 로컬 개선 의견을 남겼습니다.');}
      else {const rows=a.nativeReview(base,host,io,original?a.originalReceipts(args[3],host):undefined);console.log(args.at(-1)==='--json'?JSON.stringify({id:key,host,rows,verification:'NOT_RUN'}):`${key}\n${a.report(rows,host)}${host==='pi'?'\nPi 원본 상세: /veyrix-review':host==='codex' && !rows.length?'\nCodex에서 /hooks를 열어 Veyrix 훅의 연결·승인 상태를 확인하세요. 신뢰 검사를 우회하지 마세요.':''}`);}return 0;
    }
    if (action === 'pi-observed' && (args.length===3 || (args.length===4 && uuid.test(args[3]))) && idPattern.exec(id)?.[2]==='pi' && uuid.test(value)) {
      const path=session(store(false),id); if(record(path,id,'exit')) refuse('LOG_SESSION_ALREADY_ENDED');
      const source=join(path,'pi-'+value); privateDir(source,true);
      if(args.length===4) privateDir(join(source,args[3]),true);
      return 0;
    }
    if (action === 'history' && (args.length === 1 || (args.length === 2 && id === '--json'))) { await history(!!id); return 0; }
    if (action === 'begin' && args.length === 2 && hosts.includes(id)) {
      const dir = store(true), key = `${Date.now()}-${id}-${randomUUID()}`;
      mkdirSync(join(dir, key), {mode:0o700}); console.log(key); return 0;
    }
    const withNote = action === 'feedback' && args.length === 4 && args[3] === '--note';
    if ((action === 'end' || action === 'feedback') && (args.length === 3 || withNote) && idPattern.test(id)) {
      if (action === 'end' ? !/^(?:0|[1-9]\d{0,2})(?![\s\S])/u.test(value) || Number(value)>255 : !findings.includes(value)) refuse('INVALID_LOG_ARGUMENTS');
      const path = session(store(false), id), at = Date.now();
      if (action === 'end') publish(join(path,'exit'), {id, at, code:Number(value)});
      else {
        if (!record(path,id,'exit')) refuse('SESSION_END_NOT_OBSERVED');
        publish(join(path,'feedback'), {id, at, finding:value, ...(withNote ? {note:await readNote()} : {})}); console.log(`${id}: ${value} (로컬 의견, 검증 아님)`);
      }
      return 0;
    }
    refuse('INVALID_LOG_ARGUMENTS');
  } catch (e) {
    // Never echo filesystem paths, argv, project data or malformed stored content to the caller.
    const code = e?.code || e?.message;
    console.error('Veyrix session log: '+(/^[A-Z_]{1,64}$/u.test(code) ? code : 'LOG_UNAVAILABLE')); return 2;
  }
}
if (process.argv[1] && realpathSync.native(process.argv[1]) === self) process.exitCode = await sessionLog(process.argv.slice(2));
