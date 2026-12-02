"""Fixed CI commands for microservice-ci-v1. Only invoked by the isolated VM's init."""
import json,os,re,subprocess,sys,time,xml.etree.ElementTree as ET
from pathlib import Path
P=Path('/job/project');W=P/'workspace-web';OUT=Path('/job/results')
MODULES=['platform-common','platform-starter','platform-core-api','workspace-api','modules/approval','modules/dms-kms','modules/calendar-hub']
PASS='ACTUAL_PASS';FAIL='ACTUAL_FAIL';BLOCK='BLOCKED';rows={}
def record(k,s,**fields):
 rows[k]={'status':s,**fields};(OUT/'partial.json').write_text(json.dumps(rows));print('VH_STAGE',k,s,flush=True);return s==PASS
def run(k,argv,cwd=P,timeout=300,validate=None):
 start=time.monotonic();log=OUT/(k+'.log');meta={}
 try:
  with log.open('wb') as f:p=subprocess.run(['/usr/bin/timeout','-k','3',str(timeout),*argv],cwd=cwd,stdout=f,stderr=subprocess.STDOUT)
  s=PASS if p.returncode==0 else BLOCK if p.returncode in [124,125,126,127,137] else FAIL
  if s==PASS and validate:
   try:meta=validate(log);assert meta is not None
   except (OSError,ValueError,AssertionError,KeyError,TypeError,ET.ParseError):s=BLOCK;meta={'reason':'EVIDENCE_INCOMPLETE'}
  return record(k,s,exit=p.returncode,seconds=round(time.monotonic()-start,2),**meta)
 except OSError:return record(k,BLOCK,reason='EXEC_UNAVAILABLE')
def pytests(log):
 m=re.search(rb'Ran (\d+) tests? in [\d.]+s\s+OK\s*$',log.read_bytes());assert m and int(m[1])>0;return {'tests':int(m[1])}
def clock(log):
 j=json.loads(log.read_text());assert j['status']==PASS and j['samples']>=2 and j['observed_seconds']>=40;return {'samples':j['samples'],'observedSeconds':j['observed_seconds']}
def java(log):
 counts={}
 for m in MODULES:
  files=list((P/m/'target/surefire-reports').glob('TEST-*.xml'));assert files;count=0;skips=0
  for f in files:
   root=ET.parse(f).getroot();assert root.tag=='testsuite' and int(root.attrib['errors'])==int(root.attrib['failures'])==0
   count+=int(root.attrib['tests']);skips+=int(root.attrib.get('skipped',0))
  assert count>skips;counts[m]={'executed':count-skips,'skipped':skips}
 return {'modules':counts}
def vitest(log):
 b=re.sub(rb'\x1b\[[0-9;]*m',b'',log.read_bytes());m=re.search(rb'Tests\s+(\d+) passed\s+\((\d+)\)',b);assert m and int(m[1])==int(m[2])>0;return {'passed':int(m[1])}
def main():
 if not __debug__ or os.getppid()!=1 or set(os.listdir('/sys/class/net'))!={'lo'} or 'init=/init' not in Path('/proc/cmdline').read_text().split() or not P.is_dir():raise SystemExit('DEDICATED_VM_REQUIRED')
 OUT.mkdir();os.environ.update(HOME='/root',JAVA_HOME='/opt/jdk',JAVA_TOOL_OPTIONS='-XX:ActiveProcessorCount=2 -Xmx768m',PATH='/opt/jdk/bin:/usr/bin:/bin',LANG='C.UTF-8',LC_ALL='C.UTF-8',NPM_CONFIG_CACHE='/job/npm-cache',NPM_CONFIG_OFFLINE='true',MAVEN_SKIP_RC='true',CI='true',TZ='UTC')
 record('web-ci','NOT_RUN',reason='NO_INSTALL_USE_COPIED_DEPENDENCIES')
 if Path('/job/java-only').is_file():
  for k in ['layout','python-tests','web-format','web-test','web-build']:record(k,'NOT_RUN',reason='JAVA_DIAGNOSTIC_ONLY')
 else:
  run('layout',['python3','tools/check-layout.py']);run('python-tests',['python3','-m','unittest','discover','-s','tools/tests','-p','test_*.py'],validate=pytests)
  for k,args,v in [('web-format',['run','format:check'],None),('web-test',['test'],vitest),('web-build',['run','build'],None)]:
   if (W/'node_modules/.bin/vitest').is_file():run(k,['npm',*args],W,600,v)
   else:record(k,'NOT_RUN',reason='INSTALL_INCOMPLETE')
 c=run('clock',['python3','tools/check-auth-clock.py','--duration','40'],timeout=50,validate=clock);ready=False
 if c:
  with (OUT/'dockerd.log').open('wb') as f:
   subprocess.Popen(['dockerd','--host=unix:///run/docker.sock','--storage-driver=overlay2','--feature=containerd-snapshotter=false'],stdout=f,stderr=subprocess.STDOUT,start_new_session=True)
  for _ in range(40):
   if subprocess.run(['docker','info'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,timeout=8).returncode==0:break
   time.sleep(.5)
  else:record('docker-load',BLOCK,reason='GUEST_DAEMON_UNAVAILABLE')
  if 'docker-load' not in rows:ready=run('docker-load',['docker','load','-i','/opt/images.tar'])
 if ready:
  # Classic Docker returns the platform config digest; the host pins the OCI index.
  expected={'postgres:16-alpine':'sha256:4278d7b1e3deb3193ddc803158f6532963f059fc25a2eefaee4b5a9e71741873','testcontainers/ryuk:0.12.0':'sha256:a926383422af308b62b39b3c3527fb4af09cb99fcae506e07c6b6429b513792d'}
  ready=all(subprocess.check_output(['docker','image','inspect','--format','{{.Id}}',t],text=True).strip()==p for t,p in expected.items())
  record('docker-identity',PASS if ready else BLOCK)
 if ready:run('maven',['./platform-core-api/mvnw','-o','-B','-f','pom.xml','-Papproval,content,calendar','clean','verify'],timeout=1500,validate=java);run('surefire-shutdown',['python3','tools/check-test-shutdown.py'])
 else:record('maven','NOT_RUN',reason='CLOCK_OR_PRIVATE_DAEMON_UNCONFIRMED');record('surefire-shutdown','NOT_RUN',reason='MAVEN_NOT_RUN')
 keys=['layout','python-tests','web-format','web-test','web-build','clock','docker-load','maven','surefire-shutdown'];status=FAIL if any(r['status']==FAIL for r in rows.values()) else PASS if all(rows.get(k,{}).get('status')==PASS for k in keys) else BLOCK
 (OUT/'report.json').write_text(json.dumps({'format':'microservice-ci-v1','input':Path('/job/input.pin').read_text().strip(),'status':status,'scope':'copy regression with preinstalled dependencies, not CI installation parity','checks':rows},indent=2)+'\n');os.sync()
if __name__=='__main__':main()
