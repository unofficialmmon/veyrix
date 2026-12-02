#!/usr/bin/env python3
"""Local operator experiment: verify the microservice worktree on an offline disposable Linux VM. No host editing/import."""
import argparse, hashlib, json, os, re, stat, subprocess, sys
from pathlib import Path

WORKFLOW='2db3e520fc5bc8de9525ce8ae2bf5be0b91a85b5feed86e6250496ee62791e36'
MODULES=('platform-common','platform-starter','platform-core-api','workspace-api','modules/approval','modules/dms-kms','modules/calendar-hub');SPECIAL={'.env.example','.github/workflows/foundation.yml','archive/.env.example','platform-core-api/.mvn/wrapper/maven-wrapper.properties'}
def h(b):return hashlib.sha256(b).hexdigest()
def sha(p):
 with p.open('rb') as f:return hashlib.file_digest(f,'sha256').hexdigest()
def selected(s):
 p=Path(s)
 if s in SPECIAL:return True
 if any(v.startswith('.') or v in ('node_modules','target','dist') for v in p.parts):return False
 if s.startswith('archive/'):return s in ('archive/compose.yaml','archive/README.md') or p.suffix=='.md'
 return s.split('/')[0] in ('AGENTS.md','README.md','compose.dev.yaml','pom.xml','docs','tools','workspace-web') or any(s.startswith(m+'/') for m in MODULES)
def get(root,s):
 p=root/s
 if p.resolve()!=p or not p.is_file() or p.stat().st_nlink!=1 or p.stat().st_size>8000000:raise ValueError('UNSAFE_INPUT '+s)
 with os.fdopen(os.open(p,os.O_RDONLY|os.O_NOFOLLOW|os.O_NONBLOCK),'rb') as f:
  st=os.fstat(f.fileno());b=f.read(8000001);now=p.lstat()
 if len(b)!=st.st_size or (st.st_ino,st.st_ctime_ns)!=(now.st_ino,now.st_ctime_ns):raise ValueError('VOLATILE_INPUT')
 return b,st.st_mode&0o777

def scan(root,dest=None):
 env={'PATH':'/usr/bin:/bin','HOME':'/nonexistent','GIT_CONFIG_NOSYSTEM':'1','GIT_OPTIONAL_LOCKS':'0'}
 def git(*args):return subprocess.check_output(['/usr/bin/git','-c','core.fsmonitor=false','-c','core.untrackedCache=false','-C',root,'ls-files','-z',*args],env=env).decode().split('\0')[:-1]
 if any(selected(s) for s in git('--others','--exclude-standard')):raise ValueError('UNTRACKED_ACTIVE_INPUT')
 paths=[s for s in git('--cached') if selected(s)];manifest={};total=0
 for s in paths:
  if Path(s).is_absolute() or '..' in Path(s).parts or s.lower().endswith(('.pem','.p12','.pfx','.key','.jks','.keystore','.kdbx')):raise ValueError('UNSAFE_INPUT')
  b,mode=get(root,s);total+=len(b)
  if total>150000000:raise ValueError('COPY_LIMIT')
  manifest[s]=[h(b),mode];q=dest/s if dest else None
  if q:q.parent.mkdir(parents=True,exist_ok=True);q.write_bytes(b);q.chmod(mode)
 for n in ['products','gateway-bff','pms-core-api','contracts','deployment']:
  p=root/'archive'/n
  if p.resolve()!=p or not p.is_dir():raise ValueError('ARCHIVE_LAYOUT_CHANGED')
  if dest:(dest/'archive'/n).mkdir(exist_ok=True,parents=True)
 if manifest.get('.github/workflows/foundation.yml',[None])[0]!=WORKFLOW:raise ValueError('WORKFLOW_CHANGED')
 nm=root/'workspace-web/node_modules';assert nm.exists() and nm.resolve()==nm
 for base,dirs,files in os.walk(nm):
  dirs[:]=sorted(v for v in dirs if v not in ('.vite','.vite-temp','.vite-work-demo','.cache'))
  for name in dirs+sorted(files):
   p=Path(base)/name;s=p.relative_to(root).as_posix();q=dest/s if dest else None
   if p.is_symlink():
    l=os.readlink(p)
    if p.parent!=nm/'.bin' or Path(l).is_absolute() or not p.resolve().is_relative_to(nm) or not p.is_file():raise ValueError('DEPENDENCY_ALIAS')
    manifest[s]=['link',l];
    if q:q.symlink_to(l)
   elif p.is_dir():
    if q:q.mkdir(parents=True,exist_ok=True)
   else:
    if p.resolve()!=p or not p.is_file() or p.stat().st_nlink!=1 or p.stat().st_size>64000000:raise ValueError('UNSAFE_DEPENDENCY')
    total+=p.stat().st_size
    if total>650000000:raise ValueError('DEPENDENCY_LIMIT')
    b=p.read_bytes();manifest[s]=[h(b),p.stat().st_mode&0o777]
    if q:q.write_bytes(b);q.chmod(manifest[s][1])
 return json.dumps(manifest,sort_keys=True,separators=(',',':')).encode()

def frozen_scan(previous,pin,dest=None):
 # Explicit historical replay: never treat an old snapshot as today's worktree.
 if previous!=previous.resolve() or not previous.is_relative_to(Path.home()/'.local/state') or previous.stat().st_uid!=os.getuid() or previous.stat().st_mode&0o077:raise ValueError('PRIVATE_SNAPSHOT_REQUIRED')
 src=previous/'stage/project';raw=(previous/'inputs.json').read_bytes()
 if h(raw)!=pin:raise ValueError('SNAPSHOT_MANIFEST_CHANGED')
 expected=json.loads(raw);actual={};total=0
 for base,dirs,files in os.walk(src):
  if Path(base).resolve()!=Path(base):raise ValueError('SNAPSHOT_DIR_ALIAS')
  for name in dirs+files:
   p=Path(base)/name;k=p.relative_to(src).as_posix();q=dest/k if dest else None
   if p.is_symlink():
    link=os.readlink(p)
    if p.parent!=src/'workspace-web/node_modules/.bin' or Path(link).is_absolute() or not p.resolve().is_relative_to(src/'workspace-web/node_modules') or not p.is_file():raise ValueError('SNAPSHOT_ALIAS')
    actual[k]=['link',link]
    if q:q.symlink_to(link)
   elif p.is_dir():
    if q:q.mkdir(parents=True,exist_ok=True)
   else:
    if k not in expected or not p.is_file() or p.stat().st_nlink!=1 or p.stat().st_size>64000000:raise ValueError('SNAPSHOT_INPUT_REFUSED')
    b=p.read_bytes();total+=len(b)
    if total>650000000:raise ValueError('COPY_LIMIT')
    actual[k]=[h(b),p.stat().st_mode&0o777]
    if q:q.write_bytes(b);q.chmod(actual[k][1])
 if actual!=expected or actual['.github/workflows/foundation.yml'][0]!=WORKFLOW:raise ValueError('SNAPSHOT_BYTES_CHANGED')
 return raw

def validate_report(report,pin):
 if report.get('format')!='microservice-ci-v1' or report.get('input')!=pin:raise ValueError('REPORT_INPUT_MISMATCH')
 required={'layout','python-tests','web-ci','web-format','web-test','web-build','clock','maven','surefire-shutdown'}
 rows=report.get('checks',{});statuses={k:v['status'] for k,v in rows.items()}
 if not required.issubset(rows) or statuses['web-ci']!='NOT_RUN' or set(statuses.values())-{'ACTUAL_PASS','ACTUAL_FAIL','NOT_RUN','BLOCKED'}:raise ValueError('REPORT_INCOMPLETE')
 lane=required-{'web-ci'}|{'docker-load'}
 expected='ACTUAL_FAIL' if 'ACTUAL_FAIL' in statuses.values() else 'ACTUAL_PASS' if all(statuses.get(k)=='ACTUAL_PASS' for k in lane) else 'BLOCKED'
 if report.get('status')!=expected:raise ValueError('REPORT_STATUS_CONFLICT')
 if statuses['maven']=='ACTUAL_PASS' and (statuses['clock']!='ACTUAL_PASS' or statuses.get('docker-load')!='ACTUAL_PASS' or set(rows['maven'].get('modules',{}))!=set(MODULES)):raise ValueError('MAVEN_EVIDENCE_INCOMPLETE')

def main():
 ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('project',type=Path);ap.add_argument('appliance',type=Path);ap.add_argument('appliance_pin');ap.add_argument('new_run',type=Path);ap.add_argument('--java-only',action='store_true',help='Diagnostic only: no full-lane PASS');ap.add_argument('--historical-snapshot',nargs=2,metavar=('PRIOR_PRIVATE_RUN','INPUT_SHA256'));a=ap.parse_args();os.umask(0o077);root=a.project.resolve();base=a.appliance.resolve();d=a.new_run.resolve();env={'HOME':'/nonexistent','PATH':'/usr/sbin:/usr/bin:/bin','LC_ALL':'C','TMPDIR':str(d)}
 if not __debug__ or not d.is_relative_to(Path.home()/'.local/state') or root!=Path.home()/'development/private/microservice' or root.is_relative_to(d) or d.is_relative_to(root) or ',' in str(base) or ',' in str(d):raise ValueError('PATH_REFUSED')
 if not a.historical_snapshot and any((root/n).exists() for n in ['.veyrix-harness','products','gateway-bff','pms-core-api','shared-business','shared-view','compose.yaml','contracts','deployment']):raise ValueError('SCOPE_REVIEW_REQUIRED')
 if sha(base/'manifest.json')!=a.appliance_pin:raise ValueError('APPLIANCE_PIN_CHANGED')
 manifest=json.loads((base/'manifest.json').read_bytes());assert set(manifest)=={'base.raw','kernel'}
 if any(sha(base/n)!=v for n,v in manifest.items()):raise ValueError('APPLIANCE_CHANGED')
 observe=(lambda dest=None:frozen_scan(Path(a.historical_snapshot[0]),a.historical_snapshot[1],dest)) if a.historical_snapshot else (lambda dest=None:scan(root,dest))
 d.mkdir(mode=0o700);stage=d/'stage';p=stage/'project';p.mkdir(parents=True);s=observe(p);pin=h(s);(d/'inputs.json').write_bytes(s);(stage/'input.pin').write_text(pin);image=d/'job.raw';
 if a.java_only:(stage/'java-only').write_text('DIAGNOSTIC_ONLY\n')
 with image.open('xb') as f:f.truncate(4*1024**3)
 subprocess.run(['/usr/sbin/mkfs.ext4','-q','-F','-d',stage,image],check=True,env=env)
 args=['/usr/bin/qemu-system-x86_64','-nodefaults','-no-user-config','-machine','q35,accel=kvm','-cpu','host','-smp','2','-m','4608','-kernel',base/'kernel','-append','root=/dev/vda init=/init console=ttyS0 panic=-1 loglevel=4','-drive',f'file={base}/base.raw,format=raw,if=virtio,snapshot=on','-drive',f'file={image},format=raw,if=virtio','-nic','none','-display','none','-monitor','none','-serial','stdio','-no-reboot']
 with (d/'console.log').open('wb') as f:vm=subprocess.run(args,env=env,stdin=subprocess.DEVNULL,stdout=f,stderr=subprocess.STDOUT,timeout=2700)
 if vm.returncode!=0:raise ValueError('GUEST_EXIT_UNCONFIRMED')
 def extract(n):
  subprocess.run(['/usr/sbin/debugfs','-R',f'dump /results/{n} {n}',image],cwd=d,env=env,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,check=True)
 for n in ('report.json','partial.json','clock.log','layout.log','python-tests.log','web-format.log','web-test.log','web-build.log','dockerd.log','docker-load.log','maven.log','surefire-shutdown.log'):extract(n)
 report=json.loads((d/'report.json').read_bytes());validate_report(report,pin)
 if observe()!=s:raise ValueError('OBSERVED_INPUTS_CHANGED')
 result={'status':report['status'],'vmExit':vm.returncode,'input':pin,'observedFiles':len(json.loads(s)),'after':'MATCH','observation':'HISTORICAL_SNAPSHOT_ONLY' if a.historical_snapshot else 'SELECTED_WORKTREE_INPUTS','appliance':a.appliance_pin,'reportSha256':sha(d/'report.json'),'harnessImports':0};(d/'result.json').write_text(json.dumps(result,indent=2)+'\n');print(json.dumps(result));return 0 if result['status']=='ACTUAL_PASS' else 1
if __name__=='__main__':sys.exit(main())
