"""Private loopback-only fixture. No settings or real providers; real Docker Gate."""
import hashlib,json,os,pty,select,shlex,shutil,subprocess,sys,time
from pathlib import Path
if not __debug__:raise RuntimeError('assertions required')
assert os.getuid()==0 and Path('/proc/self/uid_map').read_text().split()[::2]==['0','1'] and {l.split(':')[0].strip() for l in Path('/proc/net/dev').read_text().splitlines()[2:]}=={'lo'}
r=Path(os.environ['VH_AUTO_TEST']).resolve(strict=True);assert r.parent==Path('/tmp') and r.name.startswith('vh-auto-test-')
node=shutil.which('node');auto=Path(sys.argv[1]).resolve(strict=True);hub=r/'control';bin=r/'editors';bin.mkdir();w=r/'one';w.mkdir();(w/'src').mkdir();(w/'test').mkdir();n=w/'src/add.mjs';n.write_text('export const add=(a,b)=>a-b;\n');(w/'test/add.test.mjs').write_text("import test from 'node:test';import assert from 'node:assert/strict';import {add} from '../src/add.mjs';\ntest('add pair',()=>assert.equal(add(2,2),4));\n");(w/'package.json').write_text('{"name":"pair","scripts":{"test":"node --test"}}');
for args in [['init','-q','--object-format=sha1','--template='],['add','--','src','test','package.json']]:subprocess.run(['/usr/bin/git','-c','core.hooksPath=/dev/null',*args],cwd=w,check=True)
names=['claude','codex','pi','opencode']
for host in names:
 p=bin/host;p.write_text('''#!/bin/sh
set -eu
printf '%s\\n' "$PWD" >> "$MARKER"
case "$ACTION" in refine) if grep -q 'a-b' src/add.mjs; then printf 'export const add=(a,b)=>0;\\n' > src/add.mjs; else printf 'export const add=(a,b)=>a+b;\\n' > src/add.mjs; fi;; fix) printf 'export const add=(a,b)=>a+b;\\n' > src/add.mjs;; regress) printf 'export const add=(a,b)=>a-b;\\n' > src/add.mjs;; esac
''');p.chmod(0o700)
env={**os.environ,'PATH':str(bin)+':'+os.environ['PATH'],'XDG_STATE_HOME':str(r/'state'),'MARKER':str(r/'launches')};v=[node,auto];docker=['--docker','/home/lunardev/bin/docker','/run/user/1000/docker.sock','0efdea95-2506-4231-bb39-af9ede79d0ac'];subprocess.run(v+['setup',hub]+docker,cwd=r,env=env,check=True,stdout=subprocess.DEVNULL)
def tty(args,cwd,answers=(),action='none'):
 m,s=pty.openpty();proc=subprocess.Popen(args,cwd=cwd,env={**env,'ACTION':action},stdin=s,stdout=s,stderr=s,start_new_session=True);os.close(s);out=b'';sent=0
 try:
  end=time.monotonic()+120
  while time.monotonic()<end:
   if select.select([m],[],[],.1)[0]:
    try:b=os.read(m,65536)
    except OSError:break
    if not b:break
    out+=b
    if out.count(b'[y/N]:')+out.count('빈 입력은 취소):'.encode())>sent:
     assert sent<len(answers),out[-1800:];os.write(m,answers[sent].encode()+b'\n');sent+=1
  else:raise RuntimeError('timeout '+repr(out[-600:]))
  rc=proc.wait(timeout=3);assert sent==len(answers),(sent,out[-1800:]);return rc,out.decode(errors='replace')
 finally:
  os.close(m)
  if proc.poll() is None:proc.kill();proc.wait()
def launch(host,cwd,*a,action='none',rc=0,expect=''):
 code,out=tty(['/bin/bash','--noprofile','--norc','-ic',f'source {shlex.quote(str(hub/"activate.bash"))} && {host}'],cwd,a,action);assert code==rc and expect in out,(host,code,out[-1600:]);return out
launch('claude',w/'src','n',rc=2);assert not (w/'.veyrix-harness').exists() and not any((hub/'projects').iterdir())
launch('claude',w/'src','y','y',action='fix',expect='ACTUAL_PASS');assert 'a+b' in n.read_text()
launch('codex',w/'test',action='regress',rc=1,expect='ACTUAL_FAIL');assert 'a-b' in n.read_text()
launch('pi',w,action='fix',expect='ACTUAL_PASS');launch('opencode',w/'src',expect='NO_OBSERVED_EDIT')
rooms=(r/'launches').read_text().splitlines();assert len(set(rooms))==4 and all(Path(p).is_relative_to(hub/'projects') for p in rooms)
# Changing native workspace inputs cannot downgrade an established managed route.
n.write_text('external\n');launch('codex',w,rc=2,expect='ROOM_ORIGINAL_CHANGED');assert (r/'launches').read_text().splitlines()==rooms
# Another independently configured project uses its existing policy; no test-argv rewrite.
w2=r/'two';shutil.copytree(w,w2);cfg=w2/'.veyrix-harness/config.json';before=cfg.read_bytes();launch('pi',w2/'src','y','y',expect='NO_OBSERVED_EDIT');assert cfg.read_bytes()==before
# Unknown frameworks: opt-in to a normal host in the requested cwd, no automatic project commands.
py=r/'python';py.mkdir();(py/'src').mkdir();(py/'pytest.ini').write_text('[pytest]\n');launch('codex',py/'src','n',rc=2,expect='PYTHON_PROJECT');launch('codex',py/'src','y',expect='Harness 검증: NOT_RUN');assert (r/'launches').read_text().splitlines()[-1]==str(py/'src') and not (py/'.veyrix-harness').exists()
# A tracked file outside the proposed domain must not be automatically read/copied or enrolled.
unknown=r/'unreviewed';shutil.copytree(w,unknown,ignore=shutil.ignore_patterns('.veyrix-harness'));(unknown/'.env').write_text('fixture only');subprocess.run(['/usr/bin/git','add','--','.env'],cwd=unknown,check=True);launch('pi',unknown,'n',rc=2,expect='TRACKED_SCOPE_REQUIRES_REVIEW');assert not (unknown/'.veyrix-harness').exists()
# A different hub with the same state root does not grant a new task, even if there is no route in that hub.
hub2=r/'second-hub';subprocess.run(v+['setup',hub2,'--no-docker'],cwd=r,env=env,check=True,stdout=subprocess.DEVNULL);code,out=tty(['/bin/bash','--noprofile','--norc','-ic',f'source {shlex.quote(str(hub2/"activate.bash"))} && pi'],w/'src');assert code==2 and 'EXISTING_TASK_SELECT_PROFILE' in out,out
# Legacy trusted Gate + two native checks. No new config, source import or dependency install.
pkg=r/'package';shutil.copytree(w,pkg,ignore=shutil.ignore_patterns('.git','.veyrix-harness'));orig=b'export const add=(a,b)=>a-b;\n';(pkg/'src/add.mjs').write_bytes(orig)
(pkg/'package.json').write_text(json.dumps({'scripts':{'test':'node --test test/add.test.mjs','build':'tsc --noEmit','typecheck':'tsc --noEmit'}}));(pkg/'tsconfig.json').write_text('{"compilerOptions":{"allowJs":true},"include":["src"]}');(pkg/'node_modules/.bin').mkdir(parents=True);shutil.copytree(Path.cwd()/'node_modules/typescript',pkg/'node_modules/typescript');(pkg/'node_modules/.bin/tsc').symlink_to('../typescript/bin/tsc')
base=json.loads(before);gate=base['gates']['unit'];del gate['testInputs'];base['execution'].pop('backend');base.pop('snapshot');base.pop('taskGatePolicy');(pkg/'.veyrix-harness').mkdir();config=pkg/'.veyrix-harness/config.json';raw=json.dumps(base);config.write_text(raw);(pkg/'.env').write_text('excluded fixture')
launch('codex',pkg/'src','',rc=2);launch('codex',pkg/'src','1','n',rc=2);assert not list((r/'state').rglob('candidate.json'))
launch('codex',pkg/'src','1','y','y',action='refine',expect='correction npm-build/build: ACTUAL_PASS');reports=[json.loads(q.read_text()) for q in (r/'state').rglob('package-copies/*/*/report.json')];assert len(reports)==1
report=reports[0];assert [[x['status'] for x in rows] for rows in [report['before'],*[a['checks'] for a in report['attempts']]]]==[['ACTUAL_FAIL','ACTUAL_FAIL','ACTUAL_PASS']]*2+[['ACTUAL_PASS']*3];assert report['harnessImports']==0 and (pkg/'src/add.mjs').read_bytes()==orig and config.read_text()==raw
# Broken configuration is not an unmanaged route, and a registered host replacement never launches.
other=r/'invalid';(other/'.veyrix-harness').mkdir(parents=True);(other/'.veyrix-harness/config.json').write_text('{}');launch('pi',other,rc=2,expect='SELECTED_BACKEND_MISMATCH');size=(r/'launches').stat().st_size
with (bin/'pi').open('a') as f:f.write('# changed entry\n')
launch('pi',w2,rc=2,expect='WORK_HOST_CHANGED');assert (r/'launches').stat().st_size==size
print(json.dumps({'managed':['fresh nested registration','red candidate fixed','different host regression','repeat repair','no-op','external drift rejected','existing config unchanged'],'unmanaged':['decline','opt-in cwd preserves NOT_RUN'],'rejected':['out-of-domain tracked input','existing task in second hub','backend mismatch','host entry changed'],'hostExecutables':'fixture','verification':'real pinned Docker'},indent=2))
