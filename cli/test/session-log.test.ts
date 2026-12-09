import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const cli = fileURLToPath(new URL('../src/cli.js',import.meta.url));
function fixture() {
  const base = mkdtempSync(join(tmpdir(),'vx-local-log-'));
  const home = join(base,'home'), project = join(base,'project'), bin = join(base,'bin');
  for (const d of [home,project,bin]) mkdirSync(d,{mode:0o700});
  writeFileSync(join(bin,'codex'), '#!/bin/sh\nprintf "<%s>\\n" "$@"\nprintf "host-stderr\\n" >&2\nexit 17\n',{mode:0o700});
  const env = {HOME:home, PATH:`${bin}:/usr/bin:/bin`, NODE:process.execPath, VX:cli};
  const run = (cmd:string,args:string[],input?:string,cwd=project) => spawnSync(cmd,args,{cwd,env,input,encoding:'utf8',timeout:15000});
  const log = (...args:string[]) => run(process.execPath,[cli,'harness','log',...args]);
  const rows = () => {const r=log('history','--json');assert.equal(r.status,0,r.stderr);return JSON.parse(r.stdout);};
  const root=join(home,'.veyrix-session-log');
  return {home,project,bin,run,log,rows,root,clean:()=>rmSync(base,{recursive:true,force:true})};
}
const posix = ['darwin','linux'].includes(process.platform);
for(const sh of process.platform==='darwin'?['/bin/bash','/bin/zsh']:['/bin/bash']) {
  test(`transparent shell logging, exit code, second activation, bypass and private feedback: ${sh}`,{skip:!posix},()=>{
    const f=fixture(); try {
      assert.equal(f.rows().summary.total,0); assert.equal(existsSync(f.root),false);
      const cmd='eval "$("$NODE" "$VX" harness log shell)"\neval "$("$NODE" "$VX" harness log shell)"\ncodex \'one two\' \'$(not-a-command)\' \'PRIVATE_ARG_MARKER\'';
      const r=f.run(sh,['-fc',cmd]); assert.equal(r.status,17,r.stderr); assert.equal(r.stdout,'<one two>\n<$(not-a-command)>\n<PRIVATE_ARG_MARKER>\n');assert.equal(r.stderr,'host-stderr\n');
      const h=f.rows();assert.equal(h.summary.total,1);assert.equal(h.verification,'NOT_RUN');assert.equal(h.completion,'UNAVAILABLE');
      const [s]=h.rows; assert.equal(s.host,'codex');assert.equal(s.assistObservation,'NOT_OBSERVED');assert.equal(s.exitCode,17);assert.equal(s.observation,'EXIT_OBSERVED');assert.equal(s.finding,null);
      assert.equal(f.run(sh,['-fc',cmd.replace('\ncodex ', '\ncommand codex ')]).status,17);assert.equal(f.rows().summary.total,1);
      const note=f.run(process.execPath,[cli,'harness','log','feedback',s.id,'rework','--note'],'Improve the acceptance test.\n');assert.equal(note.status,0,note.stderr);
      assert.equal(f.rows().rows[0].note,'Improve the acceptance test.');assert.equal(f.rows().summary.findings.rework,1);assert.equal(f.log('feedback',s.id,'useful').status,2);
      assert.equal(f.run(process.execPath,[cli,'harness','log','feedback',s.id,'useful'],undefined,f.bin).status,2);
      assert.deepEqual(readdirSync(f.project),[]);const stored=join(f.root,readdirSync(f.root)[0]!,s.id);
      for (const e of ['exit','feedback']) {
        const raw=readFileSync(join(stored,e,'record.json'),'utf8');for (const hidden of ['PRIVATE_ARG_MARKER','host-stderr',f.project]) assert.ok(!raw.includes(hidden));
      }
    } finally {f.clean();}
  });
}
test('no invented end; invalid or duplicate reviews are refused; recording errors do not block the host',{skip:!posix},()=>{
  const f=fixture();try {
    const id=f.log('begin','pi').stdout.trim();assert.equal(f.rows().rows[0].assistObservation,'NOT_OBSERVED');assert.equal(f.rows().rows[0].observation,'END_NOT_OBSERVED');assert.equal(f.rows().rows[0].exitCode,null);
    assert.equal(f.log('feedback',id,'useful').status,2);assert.equal(f.log('end',id,'0').status,0);assert.equal(f.log('end',id,'1').status,2);
    assert.equal(f.rows().rows[0].exitCode,0);assert.equal(f.rows().verification,'NOT_RUN');
    for(const [args,input] of [[['feedback',id,'unknown'],''],[['feedback',id,'rework','--note'],'x'.repeat(241)],[['feedback',id,'rework','--note'],'\u001b[2J'],[['end','../bad','0'],'']] as const) {
      assert.equal(f.run(process.execPath,[cli,'harness','log',...args],input).status,2);
    }
    const event=join(f.root,readdirSync(f.root)[0]!,id,'exit','record.json'); chmodSync(event,0o644);assert.equal(f.log('history').status,2);
    chmodSync(f.root,0o755);const failed=f.run('/bin/bash',['-fc','eval "$("$NODE" "$VX" harness log shell)"; codex hello']);assert.equal(failed.status,17);assert.equal(failed.stdout,'<hello>\n');assert.match(failed.stderr,/INSECURE_LOG_DIRECTORY/);
  } finally {f.clean();}
});
test('do not follow a log-root symlink or shadow an existing shell function',{skip:!posix},()=>{
  const f=fixture();try {
    symlinkSync(f.project,f.root);assert.equal(f.log('begin','claude').status,2);assert.deepEqual(readdirSync(f.project),[]);
    const r=f.run('/bin/bash',['-fc','codex() { echo existing; }; eval "$("$NODE" "$VX" harness log shell)"; codex']);
    assert.equal(r.status,0);assert.equal(r.stdout,'existing\n');assert.equal(r.stderr,'');
  } finally {f.clean();}
});
