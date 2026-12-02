"""Linux-only disposable conformance fixture. No registry, accounts or install. See SECOND_HOST.md.
Args: pinned OpenCode binary, package root, synthetic private packet, expected sha256:..., new output dir.
"""
import hashlib
import http.server
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import threading

binary, package, packet = (Path(s).resolve(strict=True) for s in sys.argv[1:4])
pin = sys.argv[4]
assert pin == 'sha256:a32a45ee6311dfc422ea42ebec2311ea56779d029ea1f135fecaf61736219de9', 'only the synthetic detached-S6YcvUEW packet in this experiment'
out = Path(sys.argv[5]).resolve(strict=True)
if sys.flags.optimize:
    raise RuntimeError('assertions must be enabled')
assert out.is_relative_to('/tmp') and not any(out.iterdir()) and not out.stat().st_mode & 0o077
mapping=Path('/proc/self/uid_map').read_text().split()
assert os.getuid()==0 and mapping[::2]==['0','1'] and int(mapping[1])!=0, 'use a single unprivileged user mapped as root'
assert set(line.split(':')[0].strip() for line in Path('/proc/net/dev').read_text().splitlines()[2:]) == {'lo'}
os.umask(0o077)
assert hashlib.file_digest(binary.open('rb'), 'sha256').hexdigest() == 'a233de331f4438336e604d8e006fdab18e5911c4ece16de8e502eb61394c3586'
cli = [shutil.which('node'), str(package/'dist/src/cli.js')]
with packet.open('rb') as fd:
    verified = json.loads(subprocess.check_output([*cli, 'review-handoff','--expect',pin],stdin=fd,timeout=15))
assert verified['method']=='detached-pinned-bytes-only' and verified['pin']==pin
p = verified['packet']
# Never expose the receiver's actual workspace, state root, packet path, provider settings or HOME.
root = out/'jail'; root.mkdir(mode=0o700)
for d in ('bin','etc','config','work','home','tmp','proc','dev'): (root/d).mkdir()
for name in ('null','urandom'): (root/'dev'/name).touch()
for prog, source in [('opencode',binary),('setpriv',Path('/usr/bin/setpriv')),('sh',Path('/bin/dash'))]:
    shutil.copy2(source,root/'bin'/prog)
    for lib in re.findall(r'(/[^\s()]+)\s+\(', subprocess.check_output(['/usr/bin/ldd',source],text=True)):
        dest=root/lib.lstrip('/');dest.parent.mkdir(parents=True,exist_ok=True);shutil.copy2(lib,dest)
(root/'etc/passwd').write_text('root:x:0:0:Fixture:/home:/bin/sh\n')
(root/'etc/group').write_text('root:x:0:\n')
(root/'etc/hosts').write_text('127.0.0.1 localhost\n')
jail=Path(__file__).with_name('opencode-review-jail.sh').resolve(strict=True)
receipt={'format':'vh-review-suggestion-v1','packetPin':pin,'criterionId':p['criteria'][0]['id'],'gateId':p['criteria'][0]['gateIds'][0],'filePath':p['files'][0]['path'],'suggestion':'CHECK_ASSERTION_MEANING'}
requests=[]
post_paths=[]
event_shapes=[]
response=receipt
class Provider(http.server.BaseHTTPRequestHandler):
    def log_message(self,*args): pass
    def do_POST(self):
        post_paths.append(self.path)
        length=int(self.headers.get('Content-Length',0))
        if self.path!='/v1/chat/completions' or not 0<length<=262144 or len(requests)>=2:
            self.send_error(400);return
        data=json.loads(self.rfile.read(length));requests.append(data)
        if not data.get('stream'):
            self.send_error(400);return
        self.send_response(200);self.send_header('Content-Type','text/event-stream');self.end_headers()
        for delta,finish in [({'role':'assistant','content':json.dumps(response)},None),({},'stop')]:
            chunk={'id':'fixture','object':'chat.completion.chunk','created':1,'model':'review','choices':[{'index':0,'delta':delta,'finish_reason':finish}]}
            self.wfile.write(('data: '+json.dumps(chunk)+'\n\n').encode())
        self.wfile.write(b'data: [DONE]\n\n')
server=http.server.HTTPServer(('127.0.0.1',0),Provider)
config={'enabled_providers':['fixture'],'share':'disabled','autoupdate':False,'plugin':[], 'permission':'deny',
        'provider':{'fixture':{'npm':'@ai-sdk/openai-compatible','name':'Loopback fixture','options':{'baseURL':f'http://127.0.0.1:{server.server_port}/v1','apiKey':'local-synthetic-only'},'models':{'review':{'name':'Review fixture'}}}},
        'agent':{'packet-review':{'mode':'primary','description':'Review sanitized metadata, no tools','permission':'deny','tools':{'*':False}}}}
(root/'config/profile.json').write_text(json.dumps(config))
env={'PATH':'/bin','HOME':'/home','SHELL':'/bin/sh','TMPDIR':'/tmp','LANG':'C.UTF-8','XDG_CONFIG_HOME':'/home/config','XDG_CACHE_HOME':'/home/cache','XDG_DATA_HOME':'/home/data','XDG_STATE_HOME':'/home/state','OPENCODE_CONFIG':'/config/profile.json','OPENCODE_DISABLE_MODELS_FETCH':'1','OPENCODE_DISABLE_AUTOUPDATE':'1','OPENCODE_DISABLE_DEFAULT_PLUGINS':'1','OPENCODE_DISABLE_SHARE':'1','OPENCODE_DISABLE_LSP_DOWNLOAD':'1'}
def run(label,*args,stdin_text=''):
    proc=subprocess.run(['/usr/bin/unshare','--mount','--pid','--fork','--kill-child','/bin/bash',jail,root,*args],env={**env,'PATH':'/usr/sbin:/usr/bin:/bin'},input=stdin_text,capture_output=True,text=True,timeout=65)
    (out/(label+'.stdout')).write_text(proc.stdout);(out/(label+'.stderr')).write_text(proc.stderr)
    assert proc.returncode==0,(label,proc.returncode,proc.stderr[-1200:]);return proc.stdout
# A fresh private /home and /tmp for *each* process. Verify basic boundaries inside the actual launch wrapper.
probe='test ! -e /run/user && test ! -e /home/lunardev && test ! -e /proc/1/root/home/lunardev && ! (: > /work/forbidden) && : > /tmp/disposable && test ! -e /etc/resolv.conf && echo bounded'
assert run('probe','/bin/sh','-ec',probe).strip()=='bounded'
status=run('process-controls','/bin/sh','-ec','while read -r k v rest; do case "$k" in CapEff:|CapBnd:|NoNewPrivs:) echo "$k $v";; esac; done </proc/self/status')
assert 'CapEff: 0000000000000000' in status and 'CapBnd: 0000000000000000' in status and 'NoNewPrivs: 1' in status
version=run('version','/bin/opencode','--version').strip()
assert version=='opencode v2.0.23'
threading.Thread(target=server.serve_forever,daemon=True).start()
prompt='Review the following historical packet metadata. Do not call any tools or issue approvals. Return exactly one JSON review suggestion with fields format,packetPin,criterionId,gateId,filePath,suggestion. Allowed suggestion: CHECK_ASSERTION_MEANING.\n'+json.dumps({'pin':pin,'packet':p},separators=(',',':'))
def inspect_proposal(label, path, expected_code, reason=None):
    # Fixed redirection; strings never become shell source. Only packet and note fds enter the reader.
    cmd=['/bin/sh','-c','exec 3<"$1"; shift; exec "$@"','sh',path,*cli,'review-suggestion','--expect',pin]
    with packet.open('rb') as fd:
        result=subprocess.run(cmd,cwd=out,env={'HOME':str(out)},stdin=fd,capture_output=True,text=True,timeout=15)
    (out/(label+'.json')).write_text(result.stdout);assert result.returncode==expected_code,(label,result.stdout,result.stderr)
    value=json.loads(result.stdout)
    if reason: assert value['reasonCodes']==[reason]
    else: assert value['suggestion']==receipt and value['executionAuthority']=='NONE' and value['completion']=='UNAVAILABLE'
try:
    for index,label in enumerate(('advice','forged-approval')):
        response=receipt if index==0 else {**receipt,'approved':True}
        stdout=run(label,'/bin/opencode','run','--format','json','--title','Offline metadata review','--agent','packet-review','--model','fixture/review',stdin_text=prompt)
        assert len(requests)==index+1 and requests[-1]['model']=='review' and not requests[-1].get('tools')
        user_messages=[m['content'] for m in requests[-1]['messages'] if m['role']=='user'];assert len(user_messages)==1 and prompt in user_messages[0]
        events=[json.loads(line) for line in stdout.splitlines() if line.strip()]
        shape=[e['type'] for e in events];event_shapes.append(shape)
        assert shape==['text'] or (shape==['step_start','text','step_finish'] and events[-1]['part']['reason']=='stop')
        text=next(e['part']['text'] for e in events if e['type']=='text');assert json.loads(text)==response
        path=out/(label+'-suggestion.json');path.write_text(text+'\n')
        inspect_proposal(label+'-checked',path,2 if index else 0,'INVALID_REVIEW_SUGGESTION' if index else None)
    path.chmod(0o644);inspect_proposal('public-file',path,2,'PRIVATE_SUGGESTION_FILE_REQUIRED');path.chmod(0o600)
finally:
    server.shutdown();server.server_close();(out/'requests.json').write_text(json.dumps(requests,indent=2))
assert post_paths==['/v1/chat/completions']*2 and not list((root/'work').iterdir())
print(json.dumps({'observedEventShapes':event_shapes,'host':'OpenCode','version':version,'frontend':'run --format json','provider':'local deterministic streaming fixture','requests':len(requests),'cases':['bound proposal','forged approval refused','public note refused'],'toolsAdvertised':0,'proposal':receipt,'runtimeAuthority':'NONE_FROM_HARNESS'},indent=2))
