"""Fixture-only receiving editor. Use test/run-rg01-multihost.sh, never a real task or account."""
import json, os, subprocess, sys, threading, time
from pathlib import Path
from http.server import BaseHTTPRequestHandler, HTTPServer
import shutil
import re,hashlib
if sys.flags.optimize:raise RuntimeError('assertions required')
r=Path(os.environ['R']).resolve(strict=True); w=r/'workspace'; l=r/'logs'; agent=r/'agent'
mapping=Path('/proc/self/uid_map').read_text().split();assert mapping[::2]==['0','1'] and int(mapping[1])>0 and os.getuid()==0
assert r.parent==Path('/tmp') and re.fullmatch('vh-rg01-multihost-[a-zA-Z0-9]{8}',r.name) and Path(os.environ['HOME'])==r/'home' and not any(agent.iterdir())
assert {line.split(':')[0].strip() for line in Path('/proc/net/dev').read_text().splitlines()[2:]}=={'lo'}
pinned={'.veyrix-harness/config.json':'3f5a9125d0b14676a2fd1f000d8aa75c478544062e1c313fe80b129cfa43e82e','TASK.md':'4dfccd413c44320524d213a3bb4d89fa38d0dcf58624192dcb006a3bfe4bf1de','src/free-slots.mjs':'4744224812babe82a482070e5a8f3794ee83e9ab8ceb4d5302e64c173aac8263','test/free-slots.test.mjs':'113fb27221d0197cb83b079778efca2d97d81f67ec1044d5d5bf225da3082090'}
for name,pin in pinned.items():
    assert hashlib.sha256((w/name).read_bytes()).hexdigest()==pin
os.chdir(w)
node=shutil.which('node'); cli=[node,r/'release/package/dist/src/cli.js']; pi=Path(node).parents[1]/'lib/node_modules/@earendil-works/pi-coding-agent/dist/bundle/cli.js'
scope=['--workspace',w,'--state-dir',r/'state','--id','rg-01']; task=lambda a:[*cli,'task',a,*scope]; results=[]
def save(name,obj):
    with (l/name).open('x') as fd: json.dump(obj,fd,indent=2);fd.write('\n')
def status():return json.loads(subprocess.check_output([*task('status'),'--json'],timeout=10))
def send(p,s):p.stdin.write(json.dumps({'input':s})+'\n');p.stdin.flush()
def check(p,msg):
    if not p:raise ValueError(msg)
start=status();check(not start['approved'] and start['coding']['writePaths']==['src/free-slots.mjs'] and start['coding']['maxMutations']==1 and start['maxAttempts']==2 and start['runBinding']=='task-gate-run-v1','unexpected draft')
# Fixed independently reviewed fixture diff, NOT a product-side approval or task writer.
h=lambda data:'sha256:'+hashlib.sha256(data).hexdigest(); review=r/'receiver'; inspected=json.loads((review/'inspection.json').read_bytes()); receipt=inspected['candidate']; src=w/'src/free-slots.mjs'; base=(review/'current.mjs').read_bytes(); proposed=(review/'candidate.mjs').read_bytes()
check(h(base)==receipt['baseDigest']==h(src.read_bytes()) and receipt['contractDigest']==start['contractDigest'] and receipt['file']=='src/free-slots.mjs','receiver base/binding')
regression=os.environ.get('PRODUCER')=='codex-regression';post='ACTUAL_FAIL' if regression else 'ACTUAL_PASS'
expected='sha256:'+('e322cdc3bec6c04666493568c28d021e76ab721f06cc09287843d22b2b7dfd5b' if regression else 'fd9454cbfd0cf0f4adf4fade55751ac767a1f99da08516a7658c1acc9a495e25')
check(h(proposed)==receipt['candidateDigest']==expected and inspected['executionAuthority']=='NONE','reviewed candidate changed')
with subprocess.Popen([sys.executable,r/'drivers/pty-driver.py',*task('approve')],stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True) as p:
    out='';sent=False;code=None
    for line in p.stdout:
        ev=json.loads(line)
        if ev['type']=='output':
            out+=ev['text']
            if not sent and '[y/N]:' in out:
                check(all(x in out for x in ('src/free-slots.mjs','public-slots','task-gate-run-v1','test/free-slots.test.mjs')), 'unexpected approval display');send(p,'y\n');sent=True
        elif ev['type']=='exit':code=ev['code']
    check(p.wait(timeout=3)==0 and sent and code==0,'approval refused')
(l/'approval.txt').write_text(out);s=status();check(s['approved'] and s['attemptsUsed']==0 and not s['local']['admission'],'invalid post-approval');save('approved.json',s)
steps=[('read',{'path':'TASK.md'}),('read',{'path':'src/free-slots.mjs'}),('vh_verify',{'gateId':'public-slots'}),('edit',{'path':'src/free-slots.mjs','edits':[{'oldText':base.decode(),'newText':proposed.decode()}]}),('vh_verify',{'gateId':'public-slots'})]
errors=[];done=threading.Event(); marker='RG01_REHEARSAL_FINISHED'
class Provider(BaseHTTPRequestHandler):
    def log_message(self,*args):pass
    def do_POST(self):
        try:
            n=len(results);check(n<=len(steps) and self.path=='/v1/chat/completions','unexpected model request');size=int(self.headers['content-length']);check(0<size<=512*1024,'input size')
            body=json.loads(self.rfile.read(size));tools=sorted(t['function']['name'] for t in body['tools']);check(tools==['edit','read','vh_verify','write'],str(tools))
            msgs=body['messages'];outputs=[m for m in msgs if m['role']=='tool'];check(len(outputs)==n,'unexpected tool result history')
            content=json.dumps(outputs[-1]['content'],ensure_ascii=False) if outputs else ''
            if n==1:check('RG-01' in content,'task read failed')
            if n==2:check('availableFrom = end;' in content,'source mismatch')
            if n==3:
                check('ACTUAL_FAIL' in content and 'TEST_FAILURE' in content and src.read_bytes()==base,'no red or changed original base')
            if n==4:check(src.read_bytes()==proposed and not any(e in content for e in ['CODING_','REJECTED','not find','Validation failed']),'not the reviewed candidate')
            if n==5:check(post in content and ('TEST_FAILURE' if regression else 'SATISFIED') in content,'unexpected post-edit outcome')
            step=steps[n] if n<len(steps) else None;results.append({'turn':n+1,'tools':tools,'returned':step[0] if step else 'text','target':(step[1].get('path') or step[1].get('gateId')) if step else None})
            self.send_response(200);self.send_header('Content-Type','text/event-stream');self.end_headers()
            def push(delta,reason=None):self.wfile.write(('data: '+json.dumps({'id':f'fixture-{n}','object':'chat.completion.chunk','created':1,'model':'fixture','choices':[{'index':0,'delta':delta,'finish_reason':reason}]})+'\n\n').encode())
            if step:
                push({'role':'assistant','tool_calls':[{'index':0,'id':f'call-{n}','type':'function','function':{'name':step[0],'arguments':json.dumps(step[1])}}]});push({},'tool_calls')
            else:push({'role':'assistant','content':marker});push({},'stop')
            self.wfile.write(b'data: [DONE]\n\n');self.wfile.flush()
            if not step:done.set()
        except Exception as exc:
            errors.append(str(exc));self.send_error(400);done.set()
server=HTTPServer(('127.0.0.1',0),Provider);threading.Thread(target=server.serve_forever,daemon=True).start()
(agent/'models.json').write_text(json.dumps({'providers':{'fixture':{'baseUrl':f'http://127.0.0.1:{server.server_port}/v1','api':'openai-completions','apiKey':'synthetic-no-account','models':[{'id':'fixture','name':'RG-01 deterministic rehearsal','reasoning':False,'input':['text'],'cost':dict(input=0,output=0,cacheRead=0,cacheWrite=0),'contextWindow':1000000,'maxTokens':1024}]}}}));(agent/'settings.json').write_text(json.dumps({'packages':[],'extensions':['-builtin:codemode','-builtin:tool-search','-builtin:mcp'],'compaction':{'enabled':False},'retry':{'enabled':False}}))
p=subprocess.Popen([sys.executable,r/'drivers/pi-tui-driver.py',*cli,'code',*scope,'--pi',pi,'--agent-dir',agent,'--model','fixture/fixture'],stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True);terminal=[]
def drain():
    for line in p.stdout:terminal.append(json.loads(line))
t=threading.Thread(target=drain,daemon=True);t.start()
try:
    deadline=time.monotonic()+18
    while time.monotonic()<deadline and p.poll() is None:
        st=status();adm=st['local']['admission'];
        if adm and adm['host']['frontend']=='tui' and any('fixture' in ev.get('text','') for ev in terminal):break
        time.sleep(.15)
    else:raise RuntimeError('dedicated TUI not admitted')
    time.sleep(.25);send(p,'RG-01: Read TASK.md, reproduce with public-slots, edit only the allowed file and rerun the same Gate.\r');check(done.wait(45),'turn timeout');check(not errors,repr(errors))
    deadline=time.monotonic()+5
    while not any(marker in ev.get('text','') for ev in terminal) and time.monotonic()<deadline:time.sleep(.05)
    check(any(marker in ev.get('text','') for ev in terminal),'final response not rendered')
finally:
    if p.poll() is None:
        send(p,'\x04')
        try:p.wait(timeout=8)
        except subprocess.TimeoutExpired:p.terminate();p.wait(timeout=8)
    t.join(timeout=3);server.shutdown();server.server_close();save('turns.json',{'mode':'scripted-loopback-not-LLM','requests':results,'errors':errors});(l/'tui-private.json').write_text(json.dumps(terminal));p.stdin.close()
check(terminal[-1]=={'type':'terminal_exit','code':0},'TUI did not exit normally');s=status();save('settled.json',s);check(s['local']['admission'] is None and s['coding']['mutationsUsed']==1 and [h['status'] for h in s['history']]==['ACTUAL_FAIL',post],'history not settled')
for action in ('handoff','workflow'):
    result=json.loads(subprocess.check_output([*task(action),'--current-inputs','observe','--json'],timeout=20));save(action+'.json',result)
    if action=='handoff':
        check(result['status']==('INCOMPLETE' if regression else 'REVIEW_INPUTS_AVAILABLE') and result['gates'][0]['scopedRequiredFiles']==[{'path':receipt['file'],'materializedDigest':h(proposed)}] and result['completion']=='UNAVAILABLE','handoff not bound to candidate')
        if regression:check('LATEST_GATE_NOT_PASS' in result['reasonCodes'],'regression missing from handoff')
    else:check(result['focus']==('REVIEW_EXHAUSTED_ATTEMPTS' if regression else 'HUMAN_ARTIFACT_REVIEW') and result['attemptSlots']==0,'unexpected workflow')
check(src.read_bytes()==proposed and subprocess.check_output(['/usr/bin/git','diff','--name-only','--'],text=True).splitlines()==[receipt['file']],'scope or submission changed')
# git diff --name-only alone omits untracked files. Check all fixture entries outside .git,
# both manifests and the protected inputs in addition to the parent view.
entries={p.relative_to(w).as_posix():p for p in w.rglob('*') if '.git' not in p.relative_to(w).parts}
check(set(entries)==set(pinned)|{'src','test','.veyrix-harness'} and all(not p.is_symlink() for p in entries.values()),'unexpected fixture tree')
for name,pin in pinned.items():
    check(h(entries[name].read_bytes())==(h(proposed) if name==receipt['file'] else 'sha256:'+pin),'unexpected fixture bytes')
audited=[]
for i,entry in enumerate(s['history']):
    rid=entry['evidenceId'];run=r/'state/runs'/rid;read=lambda name:json.loads((run/name).read_bytes())
    owner=read('task-run-owner.json')['binding'];e=read('evidence.json');journal=read('docker-operation.json')
    check(owner['contractDigest']==start['contractDigest'] and owner['attemptId']==entry['attemptId'] and owner['runId']==e['id']==journal['runId']==rid and owner['gateId']==e['gateId']=='public-slots','run identity mismatch')
    files={a['path']:a['digest'] for a in read('input-manifest.json')['entries'] if a['kind']=='file'}
    check(files=={path:('sha256:'+pin if i==0 or path!=receipt['file'] else h(proposed)) for path,pin in pinned.items() if not path.startswith('.veyrix-harness/')},'materialized bytes mismatch')
    good=i==1 and not regression;tests=e['tests'];check(tests==dict(passed=5 if good else 4,failed=0 if good else 1,total=5,skipped=0,todo=0,cancelled=0),'unexpected test counts')
    check(e['execution']['spawned'] and e['execution']['cleanupConfirmed'] and journal['phase']=='cleaned' and read('state.json')['phase']=='finished','unsettled execution')
    audited.append(dict(run=rid,status=e['status'],tests=tests,sourceDigest=files[receipt['file']],journal=journal['phase']))
save('recheck.json',{'contract':start['contractDigest'],'candidateDigest':h(proposed),'tree':'only expected fixture entries outside .git','runs':audited,'semanticCompletion':'UNAVAILABLE'})
