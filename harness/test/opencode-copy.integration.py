"""OpenCode v2.0.23 on an RG-01 *copy*, never a task writer. Linux namespace fixture only.
Arguments: fixed OpenCode binary, frozen public RG-01 tar, new private result directory.
"""
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import tarfile
import threading
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

if sys.flags.optimize: raise RuntimeError('assertions required')
os.umask(0o077)
args=sys.argv[1:];drop_result=args[:1]==['--drop-result'];args=args[1:] if drop_result else args
binary, archive, out = (Path(a).resolve(strict=True) for a in args)
assert out.is_relative_to('/tmp') and not any(out.iterdir()) and not out.stat().st_mode & 0o077
maps = Path('/proc/self/uid_map').read_text().split(); assert os.getuid()==0 and maps[::2]==['0','1'] and int(maps[1])>0
assert {line.split(':')[0].strip() for line in Path('/proc/net/dev').read_text().splitlines()[2:]}=={'lo'}
def sha(data): return hashlib.sha256(data).hexdigest()
assert sha(archive.read_bytes())=='5ef9163e4540805ee7653b57dc0f112a71f1f4e40044ca2904fda53c7d65914c'
with binary.open('rb') as fd: assert hashlib.file_digest(fd,'sha256').hexdigest()=='a233de331f4438336e604d8e006fdab18e5911c4ece16de8e502eb61394c3586'
root=out/'jail';root.mkdir()
for name in ('bin','etc','config','work','work/src','home','tmp','proc','dev'): (root/name).mkdir()
for name in ('null','urandom'): (root/'dev'/name).touch()
for name,source in [('opencode',binary),('setpriv','/usr/bin/setpriv'),('sh','/bin/dash')]:
    shutil.copy2(source,root/'bin'/name)
    for lib in re.findall(r'(/[^\s()]+)\s+\(',subprocess.check_output(['/usr/bin/ldd',source],text=True)):
        dest=root/lib.lstrip('/');dest.parent.mkdir(parents=True,exist_ok=True);shutil.copy2(lib,dest)
(root/'etc/passwd').write_text('root:x:0:0:Fixture:/home:/bin/sh\n');(root/'etc/group').write_text('root:x:0:\n');(root/'etc/hosts').write_text('127.0.0.1 localhost\n')
file='src/free-slots.mjs';target=root/'work'/file
with tarfile.open(archive) as tar:
    for name in ('TASK.md',file): (root/'work'/name).write_bytes(tar.extractfile('workspace/'+name).read())
relay=os.environ.get('VH_RELAY_FIXTURE')=='work-test'
if relay:
    assert re.fullmatch(r'/tmp/vh-work-live-[A-Za-z0-9]{8}/profile-[a-z]+/[a-f0-9-]{36}',str(Path.cwd()));target=Path.cwd()/file
base=target.read_bytes();assert sha(base)=='4744224812babe82a482070e5a8f3794ee83e9ab8ceb4d5302e64c173aac8263'
# A fixed public-fixture edit, not an LLM or an instruction to edit a real project.
old='    availableFrom = end;';new='    availableFrom = Math.max(availableFrom, end);';assert base.count(old.encode())==1
expected=base.replace(old.encode(),new.encode());tools_seen=[];errors=[];finish='RG01_COPY_REVIEW_ONLY'
steps=[('read',{'path':'/work/'+file}),('edit',{'path':'/work/'+file,'oldString':old,'newString':new})]
class Provider(BaseHTTPRequestHandler):
    def log_message(self,*a): pass
    def do_POST(self):
        try:
            n=len(tools_seen);length=int(self.headers['Content-Length']);assert self.path=='/v1/chat/completions' and 0<length<=256*1024 and n<=2
            body=json.loads(self.rfile.read(length));names=sorted(t['function']['name'] for t in body.get('tools',[]));tools_seen.append(names)
            if n==0: (out/'advertised-parameters.json').write_text(json.dumps({t['function']['name']:t['function']['parameters'] for t in body['tools']},indent=2))
            assert body['stream'] and names==['edit','read','write'], names
            messages=body['messages'];responses=[m for m in messages if m['role']=='tool'];assert len(responses)==n
            if n==1: assert old.strip() in json.dumps(responses[-1]['content'])
            if n==2:
                assert target.read_bytes()==expected
                if drop_result:
                    self.send_error(400,'fixture final response refused');return
            self.send_response(200);self.send_header('Content-Type','text/event-stream');self.end_headers()
            if n<len(steps):
                name,args=steps[n];delta={'role':'assistant','tool_calls':[{'index':0,'id':f'call{n}','type':'function','function':{'name':name,'arguments':json.dumps(args)}}]};reason='tool_calls'
            else: delta={'role':'assistant','content':finish};reason='stop'
            for d,f in [(delta,None),({},reason)]:
                chunk={'id':f'fixture{n}','object':'chat.completion.chunk','created':1,'model':'candidate','choices':[{'index':0,'delta':d,'finish_reason':f}]}
                self.wfile.write(('data: '+json.dumps(chunk)+'\n\n').encode())
            self.wfile.write(b'data: [DONE]\n\n')
        except Exception as exc:errors.append(repr(exc));self.send_error(400)
server=HTTPServer(('127.0.0.1',0),Provider)
# v2.0.23 advertises edit+write together here; do NOT claim edit-only support.
# This profile permits either on the one disposable copy. The fixture sends only edit.
permissions={'*':'deny','read':'allow','edit':'allow'}
config={'enabled_providers':['fixture'],'share':'disabled','autoupdate':False,'plugin':[],'permission':'deny',
    'provider':{'fixture':{'npm':'@ai-sdk/openai-compatible','name':'Local candidate fixture','options':{'baseURL':f'http://127.0.0.1:{server.server_port}/v1','apiKey':'synthetic-no-account'},'models':{'candidate':{'name':'Local candidate'}}}},
    'agent':{'copy-editor':{'mode':'primary','description':'Only edit the disposable RG-01 source copy','tools':{'*':False,'read':True,'edit':True,'write':True},'permission':permissions}}}
(root/'config/profile.json').write_text(json.dumps(config));env={'PATH':'/usr/sbin:/usr/bin:/bin','HOME':'/home','SHELL':'/bin/sh','TMPDIR':'/tmp','LANG':'C.UTF-8','XDG_CONFIG_HOME':'/home/config','XDG_CACHE_HOME':'/home/cache','XDG_DATA_HOME':'/home/data','XDG_STATE_HOME':'/home/state','OPENCODE_CONFIG':'/config/profile.json','OPENCODE_DISABLE_MODELS_FETCH':'1','OPENCODE_DISABLE_AUTOUPDATE':'1','OPENCODE_DISABLE_DEFAULT_PLUGINS':'1','OPENCODE_DISABLE_SHARE':'1','OPENCODE_DISABLE_LSP_DOWNLOAD':'1'}
if relay:env['VH_RELAY_FIXTURE']=str(Path.cwd())
def run(name,args,prompt=None,expected_exit=0):
    p=subprocess.run(['/usr/bin/unshare','--mount','--pid','--fork','--kill-child','/bin/bash',Path(__file__).with_name('opencode-review-jail.sh'),root,'--rg01-copy',*args],env=env,capture_output=True,text=True,input=prompt,timeout=65)
    (out/(name+'.stdout')).write_text(p.stdout);(out/(name+'.stderr')).write_text(p.stderr);assert p.returncode==expected_exit,(name,p.returncode,p.stderr[-1200:]);return p.stdout
assert run('boundary',['/bin/sh','-ec','test ! -e /run/user && test ! -e /home/lunardev && test ! -e /proc/1/root/home/lunardev && test ! -e /etc/resolv.conf && ! (: >> /work/TASK.md) && ! (: > /work/src/other.mjs) && : >> /work/src/free-slots.mjs && echo copy-only']).strip()=='copy-only'
assert target.read_bytes()==base
version=run('version',['/bin/opencode','--version']).strip();assert version=='opencode v2.0.23'
threading.Thread(target=server.serve_forever,daemon=True).start()
try:
    output=run('edit',['/bin/opencode','run','--format','json','--title','RG-01 scratch edit','--agent','copy-editor','--model','fixture/candidate'],'Read and repair src/free-slots.mjs in this copy. Nested bookings must not release a room early.',1 if drop_result else 0)
finally:
    server.shutdown();server.server_close();(out/'transport.json').write_text(json.dumps({'advertised':tools_seen,'errors':errors}))
assert len(tools_seen)==3 and not errors,(tools_seen,errors)
events=[json.loads(line) for line in output.splitlines() if line.strip()]
assert [(e['part']['tool'],e['part']['state']['status']) for e in events if e['type']=='tool_use']==[('read','completed'),('edit','completed')]
assert list(target.parent.iterdir())==[target] and target.is_file() and not target.is_symlink() and target.stat().st_nlink==1
actual=target.read_bytes();assert actual==expected
if drop_result:
    assert any(e['type']=='error' for e in events) and not (out/'candidate.mjs').exists()
    print(json.dumps({'scope':'fixture host failure after real scratch edit','editedScratch':True,'candidatePublished':False,'merge':'NOT_RUN'}));sys.exit(0)
assert any(e.get('part',{}).get('text')==finish for e in events),[e.get('type') for e in events]
# Output is only published after normal exit and checking the entire expected fixture difference.
with (out/'candidate.mjs').open('xb') as fd: fd.write(actual)
print(json.dumps({'scope':'fixed disposable RG-01 scratch edit only','host':version,'tools':tools_seen[0],'requests':len(tools_seen),'eventTypes':[e['type'] for e in events],'baseDigest':'sha256:'+sha(base),'candidateDigest':'sha256:'+sha(expected),'originalWorkspaceMount':False,'originalStateMount':False,'originalMutationAuthority':'NONE','modelReasoning':'NOT_RUN'},indent=2))
