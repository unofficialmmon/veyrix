// Explicit global install option only. Never execute the user's startup file at install time.
import { constants as C, closeSync, fstatSync, fsyncSync, lstatSync, linkSync, mkdtempSync, openSync, readFileSync, realpathSync, renameSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { dirname, isAbsolute, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const self = fileURLToPath(import.meta.url);
const marker = '# >>> veyrix2 managed zsh assist';
const end = '# <<< veyrix2 managed zsh assist';
const fail = code => { throw new Error(code); };
const quote = path => "'" + path.replaceAll("'", "'\\''") + "'";
const max = 1024 * 1024;
const digest = (origin,bytes) => createHash('sha256').update(origin+'\n').update(bytes).digest('hex');

// Persist only a real executable/module in a root- or user-controlled path. A
// sticky root-owned temp ancestor is OK above a private test/installation directory.
function trustedPath(path) {
  const real = realpathSync(path);
  for (let p=real; ; p=dirname(p)) {
    const st=lstatSync(p), stickyParent=p!==real && dirname(real)!==p && st.isDirectory() && st.uid===0 && (st.mode & 0o1000);
    if (!(p===real ? st.isFile() : st.isDirectory()) || ![0,process.getuid()].includes(st.uid) || ((st.mode & 0o022) && !stickyParent)) fail('UNSAFE_INSTALL_PATH');
    if (dirname(p)===p) break;
  }
  return real;
}
function registration(created) {
  const node = process.execPath, log = join(dirname(self), 'session-log.mjs');
  if ([node,log].some(p => !isAbsolute(p) || /[\x00-\x1f\x7f]/u.test(p))) fail('UNSAFE_INSTALL_PATH');
  // Pin both executables. Never resolve veyrix2/node from the project or the startup PATH.
  const body = `if [ -x ${quote(node)} ] && [ -f ${quote(log)} ]; then\n  builtin eval "$(${quote(node)} ${quote(log)} shell --installed-assist)"\nfi\n`;
  const origin = created ? 'new' : 'existing';
  return Buffer.from(`\n${marker} v1 ${origin} ${digest(origin,body)}\n${body}${end}\n`);
}
function snapshot(rc) {
  let fd;
  try { fd = openSync(rc, C.O_RDONLY | C.O_NOFOLLOW | C.O_NONBLOCK); }
  catch (e) { if (e.code === 'ENOENT') return null; throw e; }
  try {
    const stat = fstatSync(fd, {bigint:true});
    if (!stat.isFile() || stat.uid !== BigInt(process.getuid()) || stat.nlink !== 1n || (stat.mode & 0o022n) || stat.size > BigInt(max)) fail('UNSAFE_ZSHRC');
    const bytes = readFileSync(fd); if (bytes.length > max) fail('UNSAFE_ZSHRC');
    return {stat, bytes};
  } finally { closeSync(fd); }
}
function unchanged(rc, before) {
  const now = snapshot(rc);
  if (now?.stat.ino !== before?.stat.ino || now?.stat.ctimeNs !== before?.stat.ctimeNs || (now && !now.bytes.equals(before.bytes))) fail('ZSHRC_CHANGED');
}

export function updateRegistration(enable) {
  if (!['darwin','linux'].includes(process.platform) || !process.getuid()) fail('USER_ZSH_INSTALL_REQUIRED');
  if (!isAbsolute(process.env.HOME || '')) fail('UNSAFE_ZSH_HOME');
  const home = realpathSync(process.env.HOME), st = lstatSync(home);
  if (home === '/' || !st.isDirectory() || st.uid !== process.getuid() || (st.mode & 0o022)) fail('UNSAFE_ZSH_HOME');
  if (process.env.ZDOTDIR !== undefined && (!isAbsolute(process.env.ZDOTDIR) || realpathSync(process.env.ZDOTDIR) !== home)) fail('CUSTOM_ZDOTDIR_UNSUPPORTED');
  if (enable) {
    if (process.execPath !== trustedPath(process.execPath) || join(dirname(self),'session-log.mjs') !== trustedPath(join(dirname(self),'session-log.mjs'))) fail('UNSAFE_INSTALL_PATH');
    if (lstatSync(dirname(self)).uid !== process.getuid()) fail('USER_OWNED_INSTALL_REQUIRED');
  }
  const rc = join(home, '.zshrc'), old = snapshot(rc), bytes = old?.bytes ?? Buffer.alloc(0);
  const start = bytes.indexOf(marker), stop = bytes.indexOf(end);
  let result, removeFile = false;
  if (start !== -1 || stop !== -1) {
    const line = bytes.indexOf(10,start), after = stop+end.length+1;
    const header = /^ v1 (new|existing) ([0-9a-f]{64})$/u.exec(bytes.subarray(start+marker.length,line).toString('utf8'));
    if (start<1 || bytes[start-1]!==10 || !header || stop<=line || bytes[after-1]!==10 || bytes.lastIndexOf(marker)!==start || bytes.lastIndexOf(end)!==stop || digest(header[1],bytes.subarray(line+1,stop))!==header[2]) fail('ZSHRC_BLOCK_CONFLICT');
    const created = header[1]==='new', replacement = enable ? registration(created) : Buffer.alloc(0);
    if (enable && bytes.subarray(start-1,after).equals(replacement)) return 'ALREADY_REGISTERED';
    result = Buffer.concat([bytes.subarray(0,start-1), replacement, bytes.subarray(after)]);
    removeFile = !enable && result.length === 0 && created;
  } else {
    if (!enable) return 'NOT_REGISTERED';
    result = Buffer.concat([bytes, registration(!old)]);
  }
  if (result.length > max) fail('UNSAFE_ZSHRC');
  if (removeFile) { unchanged(rc,old); unlinkSync(rc); }
  else {
    const dir = mkdtempSync(join(home,'.veyrix-zsh-install-')), tmp = join(dir,'rc');
    try {
      // Native cp -p retains file mode and ACLs on macOS. Refuse a failed copy.
      if (old) execFileSync('/bin/cp',['-p',rc,tmp],{stdio:'ignore'});
      const fd = openSync(tmp, old ? C.O_WRONLY | C.O_TRUNC | C.O_NOFOLLOW : C.O_CREAT | C.O_WRONLY | C.O_EXCL, 0o600);
      try { writeFileSync(fd,result); fsyncSync(fd); } finally { closeSync(fd); }
      unchanged(rc,old);
      if (old) renameSync(tmp,rc); else linkSync(tmp,rc); // no clobber on first registration
    } finally { rmSync(dir,{recursive:true,force:true}); }
  }
  return enable ? 'REGISTERED' : 'DISCONNECTED';
}

if (process.argv[1] && realpathSync(process.argv[1]) === self && process.env.VEYRIX_INSTALL_ASSIST === 'zsh') {
  try {
    const prefix = process.env.npm_config_global_prefix;
    if (process.env.npm_lifecycle_event !== 'postinstall' || process.env.npm_command !== 'install' || process.env.npm_config_global !== 'true' || !prefix ||
        join(realpathSync(prefix),'lib/node_modules/veyrix-cli/tools/install-assist.mjs') !== self) fail('GLOBAL_PACKAGED_INSTALL_REQUIRED');
    console.log(`Veyrix zsh: ${updateRegistration(true)} · 새 터미널부터 자동 연결 (본문 발췌 꺼짐). Codex 훅 신뢰는 별도입니다.`);
  } catch (e) {
    const code = e.code || e.message;
    console.error('Veyrix zsh: '+(/^[A-Z0-9_]{1,64}$/u.test(code) ? code : 'REGISTRATION_FAILED')); process.exitCode = 2;
  }
}
