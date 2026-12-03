// Portable local session metadata, not a verification runner. Also usable as one standalone file.
import { createHash, randomUUID } from 'node:crypto';
import { closeSync, constants, fstatSync, fsyncSync, lstatSync, mkdirSync, openSync, readSync, readdirSync, realpathSync, renameSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, isAbsolute, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const hosts = ['pi', 'codex', 'claude'];
const findings = ['useful', 'rework', 'missed-requirement', 'unclear-output', 'environment-issue', 'inconclusive'];
const idPattern = /^(\d{13})-(pi|codex|claude)-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}(?![\s\S])/u;
const limit = 50;
const help = `veyrix2 harness log — macOS/Linux 로컬 CLI 세션 기록 (Node 22+, Docker·Git·프로젝트 설정 불필요)
  eval "$(veyrix2 harness log shell)"           # zsh/Bash 현재 셸에서만 연결
  pi | codex | claude                          # 평소 CLI 그대로, 기존 인자·터미널 유지
  veyrix2 harness log history [--json]          # 같은 시작 폴더의 최근 ${limit}건
  veyrix2 harness log feedback ID FINDING [--note]  # 종료가 관측된 세션에 1회. --note일 때만 개선 메모 한 줄 입력
  FINDING: ${findings.join(' | ')}
  저장: ~/.veyrix-session-log/<시작 폴더 지문>/ · 전송 없음 · 검토자 미인증
  시작·종료 코드·시각만 자동 기록. 대화/인자/출력/코드 미수집. 종료 0도 Gate PASS가 아닙니다.
  command codex 등으로 한 번 우회. 새 셸에서는 다시 연결해야 합니다.`;

const refuse = message => { throw new Error(message); };
const missing = e => e?.code === 'ENOENT';
const quote = s => "'" + s.replaceAll("'", "'\\''") + "'";
const self = fileURLToPath(import.meta.url);

// The shell, not a Node subprocess, launches the host. No PTY proxy, pipes, argv capture or signal forwarding.
function shell() {
  const logger = `${quote(process.execPath)} ${quote(self)}`;
  return hosts.map(host => `if command -v ${host} >/dev/null 2>&1 && ! alias ${host} >/dev/null 2>&1 && ! typeset -f ${host} >/dev/null 2>&1; then
  function ${host} {
    local _vx_id _vx_rc
    _vx_id=$(${logger} begin ${host}) || _vx_id=''
    if command ${host} "$@"; then _vx_rc=0; else _vx_rc=$?; fi
    if [ -n "$_vx_id" ]; then ${logger} end "$_vx_id" "$_vx_rc" || :; fi
    return "$_vx_rc"
  }
fi`).join('\n');
}

function privateDir(path, create) {
  if (create) {
    try { mkdirSync(path, { mode: 0o700 }); } catch (e) { if (e.code !== 'EEXIST') throw e; }
  }
  const st = lstatSync(path);
  if (!st.isDirectory() || st.uid !== process.getuid() || (st.mode & 0o077)) refuse('INSECURE_LOG_DIRECTORY');
}
function store(create) {
  const home = homedir();
  if (!isAbsolute(home)) refuse('INVALID_LOG_HOME');
  const base = realpathSync.native(home), st = lstatSync(base);
  if (dirname(base) === base || st.uid !== process.getuid() || (st.mode & 0o022)) refuse('INSECURE_LOG_HOME');
  const root = join(base, '.veyrix-session-log');
  const project = createHash('sha256').update(realpathSync.native(process.cwd())).digest('hex');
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
function record(path, id, kind) {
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
    let r; try { r = JSON.parse(buf.toString('utf8', 0, n)); } catch { refuse('INVALID_LOG_RECORD'); }
    if (r?.id !== id || typeof r.at !== 'number' || !Number.isSafeInteger(r.at) || r.at < 0 || r.at > 9999999999999) refuse('INVALID_LOG_RECORD');
    const noted = kind === 'feedback' && Object.hasOwn(r,'note');
    if (Object.keys(r).length !== (noted ? 4 : 3) || (noted && !validNote(r.note))) refuse('INVALID_LOG_RECORD');
    if (kind === 'exit' ? !Number.isInteger(r.code) || r.code < 0 || r.code > 255 : !findings.includes(r.finding)) refuse('INVALID_LOG_RECORD');
    return r;
  } finally { closeSync(fd); }
}
function history(json) {
  const dir = store(false), ids = dir ? readdirSync(dir).filter(id => idPattern.test(id)).sort().reverse() : [];
  const rows = ids.slice(0, limit).map(id => {
    const [, timestamp, host] = idPattern.exec(id), path = session(dir, id);
    const end = record(path, id, 'exit'), feedback = record(path, id, 'feedback');
    if (feedback && !end) refuse('INVALID_LOG_RECORD');
    return { id, host, startedAt:new Date(Number(timestamp)).toISOString(), endedAt:end ? new Date(end.at).toISOString() : null,
      exitCode:end?.code ?? null, observation:end ? 'EXIT_OBSERVED' : 'END_NOT_OBSERVED', finding:feedback?.finding ?? null, note:feedback?.note ?? null };
  });
  const summary = { total:ids.length, shown:rows.length, findings:Object.fromEntries(findings.map(f=>[f,rows.filter(r=>r.finding===f).length])) };
  console.log(json ? JSON.stringify({format:'veyrix-session-log-v1', scope:'launch-directory', verification:'NOT_RUN', completion:'UNAVAILABLE', summary, rows}) :
    [`로컬 CLI 세션 ${summary.shown}/${summary.total} · Harness 검증 NOT_RUN (종료 0 ≠ PASS)`,
      ...rows.map(r=>`${r.id}  ${r.startedAt}  ${r.host}  ${r.endedAt ? `exit ${r.exitCode}` : '종료 미관측'}  의견: ${r.finding ?? '미기록'}${r.note ? ` · ${r.note}` : ''}`)].join('\n'));
}
export async function sessionLog(args) {
  try {
    const [action, id, value] = args;
    if (!args.length || (args.length === 1 && action === '--help')) { console.log(help); return 0; }
    if (!['darwin','linux'].includes(process.platform)) refuse('SESSION_LOG_REQUIRES_MACOS_OR_LINUX');
    if (action === 'shell' && args.length === 1) { console.log(shell()); return 0; }
    if (action === 'history' && (args.length === 1 || (args.length === 2 && id === '--json'))) { history(!!id); return 0; }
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
