"""Pinned, offline Claude/Codex *scratch* producers for run-rg01-multihost.sh. No live account.
Only the fixture supervisor sees the tar and output directory; the CLI runs in a new minimal root.
"""
import hashlib, json, os, re, shutil, stat, subprocess, sys, tarfile, threading
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

HOSTS={'claude':('d75a18d2410ad9e4975803acf90135def745fa25a676baf84387265e82254bfe','2.1.339 (Claude Code)'),
       'codex':('ad83b94c093f0cdd8176a6bc8005a461bdf23a759863e157d40f562b8a9d664d','codex-cli 0.172.0')}
if sys.flags.optimize:raise RuntimeError('assertions required')
case,binary,archive,out=sys.argv[1:];regression=case=='codex-regression';drop=case in ('claude-interrupted','codex-interrupted');host=case.removesuffix('-regression').removesuffix('-interrupted')
binary,archive,out=(Path(x).resolve(strict=True) for x in (binary,archive,out))
assert __debug__ and host in HOSTS and out.parent.parent==Path('/tmp') and out.name=='copy-run' and not any(out.iterdir()) and not out.stat().st_mode&0o077
mapping=Path('/proc/self/uid_map').read_text().split();assert os.getuid()==0 and mapping[::2]==['0','1'] and int(mapping[1])>0
assert {x.split(':')[0].strip() for x in Path('/proc/net/dev').read_text().splitlines()[2:]}=={'lo'}
os.umask(0o077)
def sha(data):return hashlib.sha256(data).hexdigest()
def pin(file,expected):
    with file.open('rb') as f:assert hashlib.file_digest(f,'sha256').hexdigest()==expected
root=out/'jail';root.mkdir()
for d in ('bin','etc','work','work/src','proc','dev','home','tmp','.previous'): (root/d).mkdir()
for d in ('null','urandom','zero','random','full','tty'):(root/'dev'/d).touch()
def executable(source,name,expected=None):
    dest=root/name;dest.parent.mkdir(parents=True,exist_ok=True);shutil.copy2(source,dest)
    if expected:pin(dest,expected)
    scan=subprocess.run(['/usr/bin/ldd',dest],capture_output=True,text=True)
    for lib in re.findall(r'(/[^\s()]+)\s+\(',scan.stdout):
        d=root/lib.lstrip('/');d.parent.mkdir(parents=True,exist_ok=True);shutil.copy2(lib,d)
executable(binary,'bin/'+host,HOSTS[host][0]);executable('/usr/bin/setpriv','bin/setpriv');executable('/bin/dash','bin/sh')
executable('/usr/bin/umount','bin/umount')
if host=='codex':
    for name in ['.git','.codex','.agents','.aws']:(root/'work'/name).mkdir() # empty read-only mount points for the Codex fs helper (.aws since 0.172.0)
    executable('/usr/bin/unshare','bin/unshare')
    executable(binary.parents[1]/'codex-resources/bwrap','codex-resources/bwrap','512b7d47b27de10e13e86525a03d43c1a85422021b013bb15dc6384ae51f6425')
(root/'etc/passwd').write_text('root:x:0:0:Root:/home:/bin/sh\nfixture:x:1000:1000:Fixture:/home:/bin/sh\n');(root/'etc/group').write_text('root:x:0:\n');(root/'etc/hosts').write_text('127.0.0.1 localhost\n')
pin(archive,'5ef9163e4540805ee7653b57dc0f112a71f1f4e40044ca2904fda53c7d65914c');file='src/free-slots.mjs';target=root/'work'/file
with tarfile.open(archive) as tar:
    for name in ['TASK.md',file]:(root/'work'/name).write_bytes(tar.extractfile('workspace/'+name).read())
relay=os.environ.get('VH_RELAY_FIXTURE')=='work-test'
if relay:
    assert re.fullmatch(r'/tmp/vh-work-live-[A-Za-z0-9]{8}/profile-[a-z]+/[a-f0-9-]{36}',str(Path.cwd()));target=Path.cwd()/file
base=target.read_bytes();old='    availableFrom = end;';new='    availableFrom = Math.max('+('end' if regression else 'availableFrom')+', end);'
assert base.count(old.encode())==1 and sha(base)=='4744224812babe82a482070e5a8f3794ee83e9ab8ceb4d5302e64c173aac8263';expected=base.replace(old.encode(),new.encode());marker='RG01_SCRATCH_RETURNED'
env={'PATH':'/usr/sbin:/usr/bin:/bin','HOME':'/home','TMPDIR':'/tmp','SHELL':'/bin/sh','LANG':'C.UTF-8'}
if relay:env['VH_RELAY_FIXTURE']=str(Path.cwd())
def run(args,extra=None):
    return subprocess.run(['/usr/bin/unshare','--mount','--pid','--fork','--kill-child','/bin/bash',Path(__file__).with_name('rg01-editor-root.sh'),root,*args],env={**env,**(extra or {})},start_new_session=True,stdin=subprocess.DEVNULL,capture_output=True,text=True,timeout=55)
probe=run(['/bin/sh','-ec','test ! -e /run/user && test ! -e /home/lunardev && test ! -e /proc/1/root/home/lunardev && ! (: > /work/extra) && ! (: >> /work/TASK.md) && : >> /work/src/free-slots.mjs']);assert probe.returncode==0 and target.read_bytes()==base,probe.stderr[-800:]
caps=run(['/bin/sh','-ec','while read -r name value rest; do case "$name" in CapEff:|CapBnd:|CapAmb:|NoNewPrivs:) echo "$name $value";; esac; done </proc/self/status']);assert caps.returncode==0 and dict(line.split() for line in caps.stdout.splitlines())=={'CapEff:':'0000000000000000','CapBnd:':'0000000000000000','CapAmb:':'0000000000000000','NoNewPrivs:':'1'}
version=run(['/bin/'+host,'--version']);assert version.stdout.strip()==HOSTS[host][1],version.stderr
steps=[];errors=[]
class Provider(BaseHTTPRequestHandler):
    def log_message(self,*a):pass
    def event(self,k,data):self.wfile.write(('event: '+k+'\ndata: '+json.dumps({'type':k,**data})+'\n\n').encode())
    def start(self):self.send_response(200);self.send_header('Content-Type','text/event-stream');self.end_headers()
    def do_POST(self):
        try:
            if steps and steps[-1]=='refused':self.send_error(400,'fixture final response still refused');return
            size=int(self.headers['Content-Length']);assert 0<size<=1024*1024;req=json.loads(self.rfile.read(size));assert req['stream'];n=len(steps)
            if host=='claude':
                assert self.path.split('?')[0]=='/v1/messages' and n<=2;names=[t['name'] for t in req['tools']];assert set(names)=={'Read','Edit'},names
                if n:
                    blocks=req['messages'][-1]['content'];assert any(b.get('type')=='tool_result' and b.get('tool_use_id')=='toolu_'+str(n-1) and not b.get('is_error') for b in blocks), ('tool result missing or failed',str(blocks)[:850])
                if n==0:k,args='Read',{'file_path':'/work/'+file}
                elif n==1:
                    assert old.strip() in str(blocks);k,args='Edit',{'file_path':'/work/'+file,'old_string':old,'new_string':new}
                else:k='final'
                if k=='final' and drop:
                    self.send_error(400,'fixture response refused after tool result');steps.append('refused');return
                steps.append(k);self.start();self.event('message_start',{'message':{'type':'message','id':'msg_'+str(n),'role':'assistant','model':req['model'],'content':[],'stop_reason':None,'stop_sequence':None,'usage':{'input_tokens':10,'output_tokens':1}}});editing=k!='final'
                block={'type':'tool_use','id':'toolu_'+str(n),'name':k,'input':{}} if editing else {'type':'text','text':''};self.event('content_block_start',{'index':0,'content_block':block});self.event('content_block_delta',{'index':0,'delta':{'type':'input_json_delta','partial_json':json.dumps(args)} if editing else {'type':'text_delta','text':marker}});self.event('content_block_stop',{'index':0});self.event('message_delta',{'delta':{'stop_reason':'tool_use' if editing else 'end_turn','stop_sequence':None},'usage':{'output_tokens':8}});self.event('message_stop',{})
            else:
                assert self.path.split('?')[0]=='/v1/responses' and n<=1,(self.path,n);names=[(t.get('type'),t.get('name')) for t in req['tools']];assert ('custom','apply_patch') in names,names
                if n==0:
                    patch='*** Begin Patch\n*** Update File: '+file+'\n@@\n-'+old+'\n+'+new+'\n*** End Patch';item={'id':'ctc_1','type':'custom_tool_call','name':'apply_patch','call_id':'call_1','input':patch};k='apply_patch'
                else:
                    outputs=[x for x in req['input'] if x.get('call_id')=='call_1' and x['type']=='custom_tool_call_output'];assert len(outputs)==1 and 'Failed' not in str(outputs[0]['output']),('patch not successful',str(outputs)[:1000]);item={'type':'message','id':'msg_1','role':'assistant','content':[{'type':'output_text','text':marker,'annotations':[]}]};k='final'
                if k=='final' and drop:
                    self.send_error(400,'fixture response refused after tool result');steps.append('refused');return
                steps.append(k);self.start();rid='resp_'+str(n);self.event('response.created',{'response':{'id':rid,'status':'in_progress','output':[]}});self.event('response.output_item.done',{'output_index':0,'item':item});self.event('response.completed',{'response':{'id':rid,'status':'completed','output':[item],'usage':{'input_tokens':10,'output_tokens':10,'total_tokens':20}}})
        except Exception as e:
            errors.append(str(e)[:1200]);self.send_error(400)
with HTTPServer(('127.0.0.1',0),Provider) as server:
    url=f'http://127.0.0.1:{server.server_port}';threading.Thread(target=server.serve_forever,daemon=True).start()
    if host=='claude':
        args=['/bin/claude','--bare','--strict-mcp-config','--tools','Read,Edit','--allowedTools','Read,Edit','--no-session-persistence','--permission-mode','dontAsk','--model','sonnet','-p','Update the nested booking fixture in src/free-slots.mjs.'];options={'ANTHROPIC_API_KEY':'local-fixture','ANTHROPIC_BASE_URL':url,'CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC':'1','ENABLE_TOOL_SEARCH':'false'}
    else:
        args=['/bin/codex','exec','--ephemeral','--json','--ignore-user-config','--skip-git-repo-check','-s','workspace-write','-c','model_provider="fixture"','-c','model_providers.fixture.name="Fixture"','-c',f'model_providers.fixture.base_url="{url}/v1"','-c','model_providers.fixture.wire_api="responses"','-c','model_providers.fixture.request_max_retries=0','-c','model_providers.fixture.stream_max_retries=0','-m','gpt-5.5','Update the nested booking fixture in src/free-slots.mjs.'];options={}
    try:p=run(args,options)
    finally:server.shutdown()
(out/'transport.json').write_text(json.dumps({'steps':steps,'errors':errors,'exit':p.returncode}));(out/'fixture.stderr').write_text(p.stderr);(out/'fixture.stdout').write_text(p.stdout)
last='refused' if drop else 'final'
assert (p.returncode!=0 if drop else p.returncode==0) and not errors and steps==(['Read','Edit',last] if host=='claude' else ['apply_patch',last]) and (marker in p.stdout)==(not drop),(steps,errors,p.returncode,p.stderr[-1000:],p.stdout[-600:])
if host=='codex':
    events=[json.loads(line) for line in p.stdout.splitlines()];changes=[e['item'] for e in events if e['type']=='item.completed' and e.get('item',{}).get('type')=='file_change'];assert len(changes)==1 and changes[0]['status']=='completed' and changes[0]['changes']==[{'path':'/work/'+file,'kind':'update'}]
# Recover only after the session exited; publish the bytes actually read, not the fixture oracle.
assert sorted(x.name for x in target.parent.iterdir())==[target.name]
with os.fdopen(os.open(target,os.O_RDONLY|os.O_NOFOLLOW|os.O_NONBLOCK),'rb') as f:
    st=os.fstat(f.fileno());assert stat.S_ISREG(st.st_mode) and st.st_nlink==1 and st.st_size<=65536;actual=f.read(65537)
assert actual==expected
if drop:
    assert not (out/'candidate.mjs').exists()
    print(json.dumps({'host':version.stdout.strip(),'steps':steps,'hostExit':p.returncode,'scratchChanged':True,'candidatePublished':False,'merge':'NOT_RUN','executionAuthority':'NONE'}));sys.exit(0)
with (out/'candidate.mjs').open('xb') as f:f.write(actual)
print(json.dumps({'host':version.stdout.strip(),'scope':'RG-01 disposable copy only','steps':steps,'candidateDigest':'sha256:'+sha(actual),'baseDigest':'sha256:'+sha(base),'executionAuthority':'NONE','modelReasoning':'NOT_RUN','regressionControl':regression}))
