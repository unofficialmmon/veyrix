"""Four real native editors inside the reusable work relay. Test-only entry shims provide
confinement + loopback protocols; Claude/Codex/OpenCode use their automated CLI, Pi a bare TUI.
"""
import fcntl, hashlib, json, os, pty, re, select, shlex, shutil, struct, subprocess, sys, tarfile, termios, threading, time
from http.server import BaseHTTPRequestHandler,HTTPServer
from pathlib import Path
if not __debug__:raise RuntimeError('assertions required')
r=Path(os.environ['VH_LIVE']).resolve(strict=True);repo=Path.cwd();cli=repo/'dist/src/cli.js';node=Path(shutil.which('node'));bindir=r/'shims';bindir.mkdir()
assert os.getuid()==0 and Path('/proc/self/uid_map').read_text().split()[::2]==['0','1'] and re.fullmatch(r'/tmp/vh-work-live-[A-Za-z0-9]{8}',str(r))
assert {x.split(':')[0].strip() for x in Path('/proc/net/dev').read_text().splitlines()[2:]}=={'lo'}
public=repo/'evidence/room-gaps-zxZPMZnL/RG-01-public.tar';assert hashlib.sha256(public.read_bytes()).hexdigest()=='5ef9163e4540805ee7653b57dc0f112a71f1f4e40044ca2904fda53c7d65914c'
steps=[];errors=[];marker='VH_NATIVE_PI_EDIT_DONE';name='src/free-slots.mjs';old='    availableFrom = end;';new='    availableFrom = Math.max(availableFrom, end);'
class Provider(BaseHTTPRequestHandler):
    def log_message(self,*a):pass
    def do_POST(self):
        try:
            size=int(self.headers['Content-Length']);assert 0<size<=1024*1024 and self.path=='/v1/chat/completions';body=json.loads(self.rfile.read(size));n=len(steps);assert n<=1 and body['stream'];names=[t['function']['name'] for t in body['tools']];assert 'edit' in names
            if n==0:d={'role':'assistant','tool_calls':[{'index':0,'id':'call0','type':'function','function':{'name':'edit','arguments':json.dumps({'path':name,'edits':[{'oldText':old,'newText':new}]})}}]};reason='tool_calls';steps.append('edit')
            else:
                assert any(x['role']=='tool' for x in body['messages']);d={'role':'assistant','content':marker};reason='stop';steps.append('final')
            self.send_response(200);self.send_header('Content-Type','text/event-stream');self.end_headers()
            for delta,finish in [(d,None),({},reason)]:self.wfile.write(('data: '+json.dumps({'id':'pi','object':'chat.completion.chunk','model':'fixture','created':1,'choices':[{'index':0,'delta':delta,'finish_reason':finish}]})+'\n\n').encode())
            self.wfile.write(b'data: [DONE]\n\n')
        except Exception as e:errors.append(str(e));self.send_error(400)

def setup_pi(port):
    root=r/'pi-root';root.mkdir()
    for d in ['bin','work','proc','home','tmp','dev','settings/.pi/agent']:(root/d).mkdir(parents=True)
    for d in ['null','urandom']:(root/'dev'/d).touch()
    pkg=Path(shutil.which('pi')).resolve().parents[2];assert hashlib.sha256((pkg/'dist/bundle/cli.js').read_bytes()).hexdigest()=='e79626f2dd6f94aa45d30f3fa63cd84319a6eefcd150b353cfaf274366926774';shutil.copytree(pkg,root/'pi',symlinks=True)
    for source,dest in [(node,'node'),('/usr/bin/setpriv','setpriv'),('/bin/dash','sh')]:
        shutil.copy2(source,root/'bin'/dest)
        for lib in re.findall(r'(/[^\s()]+)\s+\(',subprocess.check_output(['ldd',source],text=True)):
            p=root/lib.lstrip('/');p.parent.mkdir(parents=True,exist_ok=True);shutil.copy2(lib,p)
    agent=root/'settings/.pi/agent';(agent/'models.json').write_text(json.dumps({'providers':{'fixture':{'api':'openai-completions','baseUrl':f'http://127.0.0.1:{port}/v1','apiKey':'local-fixture','models':[{'id':'fixture','name':'Veyrix offline fixture','reasoning':False,'input':['text'],'cost':dict(input=0,output=0,cacheRead=0,cacheWrite=0),'contextWindow':1000000,'maxTokens':1024}]}}}));(agent/'settings.json').write_text(json.dumps({'defaultProvider':'fixture','defaultModel':'fixture','theme':'dark','retry':{'enabled':False},'compaction':{'enabled':False}}))
    return ['/usr/bin/unshare','--mount','--pid','--fork','--kill-child','/bin/bash',repo/'test/work-pi-root.sh',root]

def tty(args,cwd,env,approve=False,pi=False):
    m,s=pty.openpty();fcntl.ioctl(s,termios.TIOCSWINSZ,struct.pack('HHHH',35,130,0,0));p=subprocess.Popen(args,cwd=cwd,env=env,stdin=s,stdout=s,stderr=s,start_new_session=True);os.close(s);out=b'';sent=False;closed=False;confirmed=0
    try:
        deadline=time.monotonic()+90
        while time.monotonic()<deadline:
            if select.select([m],[],[],.1)[0]:
                try:b=os.read(m,65536)
                except OSError:break
                if not b:break
                out+=b
                if confirmed<int(approve) and out.count(b'[y/N]:')>confirmed:os.write(m,b'y\n');confirmed+=1
                if pi and confirmed==int(approve) and not sent and b'fixture' in out:time.sleep(.4);os.write(m,b'Repair nested bookings in src/free-slots.mjs.\r');sent=True
                if pi and not closed and marker.encode() in out:time.sleep(.3);os.write(m,b'\x04');closed=True
        else:raise RuntimeError(('fixture timeout',out[-1800:]))
        assert p.wait(timeout=3)==0 and confirmed==int(approve),out[-2000:];assert not pi or (sent and closed),out[-1000:]
    finally:
        os.close(m)
        if p.poll() is None:p.kill();p.wait()
    return out

with HTTPServer(('127.0.0.1',0),Provider) as server:
    threading.Thread(target=server.serve_forever,daemon=True).start()
    import tempfile
    for h in sys.argv[1:]:
        assert h in ['pi','codex','claude','opencode'];w=r/('project-'+h);w.mkdir();profile=r/('profile-'+h);state=r/('state-'+h)
        with tarfile.open(public) as t:
            for n in ['TASK.md',name,'test/free-slots.test.mjs']:
                dest=w/n;dest.parent.mkdir(parents=True,exist_ok=True);dest.write_bytes(t.extractfile('workspace/'+n).read())
        fresh=os.environ.get('VH_CLIENT_MODE')=='new-pi';assert not fresh or h=='pi'
        if not fresh:(w/'.veyrix-harness').mkdir();shutil.copy2(repo/'studies/room-gaps/operator/harness-config.local.json',w/'.veyrix-harness/config.json')
        for a in [['init','-q','--object-format=sha1','--template='],['add','--','TASK.md','src','test']]:subprocess.run(['/usr/bin/git','-c','core.hooksPath=/dev/null',*a],cwd=w,check=True)
        if h=='pi':args=setup_pi(server.server_port)
        else:
            out=Path(tempfile.mkdtemp(prefix='vh-work-producer-',dir='/tmp'))/'copy-run';out.mkdir();binary=Path(os.environ['VH_'+h.upper()+'_BINARY']).resolve(strict=True)
            if h!='opencode':args=[sys.executable,'-I','-B',repo/'test/rg01-editor-copy.integration.py',h,binary,public,out]
            else:args=[sys.executable,'-I','-B',repo/'test/opencode-copy.integration.py',binary,public,out]
        entry=bindir/h;entry.write_text('#!/bin/sh\nexec '+shlex.join([str(x) for x in args])+'\n');entry.chmod(0o700)
        env={**os.environ,'PATH':str(bindir)+':'+os.environ['PATH'],'VH_RELAY_FIXTURE':'work-test','TERM':'xterm-256color'}
        if os.environ.get('VH_CLIENT_MODE') in ('auto','new-pi'):env['XDG_STATE_HOME']=str(state);state=state/'veyrix-harness'
        if not fresh:tty([node,cli,'work','init','--profile',profile,'--state-dir',state,'--id','native','--goal','Fix overlapping bookings','--scope',name,'--context','TASK.md','--hosts',h],w,env,approve=True)
        activation=profile;start=w
        if os.environ.get('VH_CLIENT_MODE')=='auto':
            auto=repo/'tools/auto.mjs';activation=r/('hub-'+h);pin=lambda f:'sha256:'+hashlib.sha256(f.read_bytes()).hexdigest()
            subprocess.run([node,auto,'setup',activation,'--no-docker'],env=env,cwd=r,stdout=subprocess.DEVNULL,check=True)
            subprocess.run([node,auto,'attach',activation,pin(activation/'settings.json'),profile,pin(profile/'binding.json')],env=env,cwd=r,check=True);start=w/'src'
        if fresh:
            activation=r/'hub-pi';start=w/'src';subprocess.run([node,repo/'tools/auto.mjs','setup',activation,'--docker','/home/lunardev/bin/docker','/run/user/1000/docker.sock','0efdea95-2506-4231-bb39-af9ede79d0ac'],env=env,cwd=r,check=True)
            assert not (w/'.veyrix-harness').exists()
        tty(['/bin/bash','--noprofile','--norc','-ic',f'source {shlex.quote(str(activation/"activate.bash"))} && {h}'],start,env,approve=2 if fresh else 0,pi=h=='pi')
        if fresh:profile,=list((activation/'projects').glob('*/work'))
        report,=[p for p in profile.glob('*.json') if p.name!='binding.json'];j=json.loads(report.read_bytes());assert j['outcome']=='GATES_PASSED' and j['confirmedWrites']==[{'path':name,'before':'sha256:4744224812babe82a482070e5a8f3794ee83e9ab8ceb4d5302e64c173aac8263','after':'sha256:fd9454cbfd0cf0f4adf4fade55751ac767a1f99da08516a7658c1acc9a495e25'}] and len(j['matchedGateRuns'])==1,j
        assert 'sha256:'+hashlib.sha256((w/name).read_bytes()).hexdigest()==j['confirmedWrites'][0]['after'];print(json.dumps(j),flush=True)
    server.shutdown()
    if 'pi' in sys.argv:assert steps==['edit','final'] and not errors,(steps,errors)
