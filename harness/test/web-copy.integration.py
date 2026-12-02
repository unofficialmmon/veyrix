"""Browser rehearsal: an actual separate Pi Web and Docker; deterministic loopback model only.
python3 -I test/web-copy.integration.py [--restricted-project] /abs/auto.mjs /abs/docker /abs/socket DAEMON_ID /abs/chrome
--restricted-project checks the absent project tools in a disposable ordinary Web profile without granting trust.
No dependency installs; creates and preserves a private fixture under /tmp. No production account.
"""
import hashlib,json,os,re,shutil,signal,socket,subprocess,sys,tempfile,time,uuid
from pathlib import Path
restricted='--restricted-project' in sys.argv[1:]
if restricted:sys.argv.remove('--restricted-project')
assert __debug__ and os.getuid()!=0
os.umask(0o077);repo=Path(__file__).resolve().parents[1];auto,client,sock,daemon,chrome=sys.argv[1:];auto=Path(auto).resolve(strict=True);r=Path(tempfile.mkdtemp(prefix='vh-web-browser-'));print('fixture:',r,flush=True)
p=r/'project';hub=r/'hub';profile=r/'profile';state=r/'state';home=r/'home';
for d in [home,state,p,p/'src',p/'test',p/'.veyrix-harness',p/'node_modules',p/'node_modules/.bin']:d.mkdir()
source=p/'src/add.mjs';base=b'export const add=(a,b)=>a-b;\n';source.write_bytes(base);(p/'test/add.test.mjs').write_text("import test from 'node:test';import assert from 'node:assert/strict';import {add} from '../src/add.mjs';test('sum',()=>{assert.equal(add(2,3),5);assert.equal(add(0,-3),-3);}); // VH_PRIVATE_TEST_INPUT_MARKER\n");(p/'package.json').write_text(json.dumps({'scripts':{'test':'node --test test/add.test.mjs','build':'tsc --noEmit','typecheck':'tsc --noEmit'}}));(p/'tsconfig.json').write_text('{"compilerOptions":{"allowJs":true},"include":["src"]}');shutil.copytree(repo/'node_modules/typescript',p/'node_modules/typescript');(p/'node_modules/.bin/tsc').symlink_to('../typescript/bin/tsc')
c=json.loads((repo/'examples/atelier-verifier-config.json').read_text());c['execution']['trustedProjectCode']=True;c['gates']['node-unit']['argv']=['--test','--test-reporter=tap','test/add.test.mjs'];c['gates']['node-unit']['testExpectations']={'profile':'node-required-leaves-v1','requiredPaths':[['sum']]};cfg=p/'.veyrix-harness/config.json';cfg.write_text(json.dumps(c));raw=cfg.read_bytes()
def port():
 with socket.socket() as s:s.bind(('127.0.0.1',0));return s.getsockname()[1]
wport=port();mport=port();assert wport!=mport
node=shutil.which('node');ab=shutil.which('agent-browser');pw=shutil.which('pi-web');env={'PATH':os.environ['PATH'],'HOME':str(home),'XDG_STATE_HOME':str(state),'PI_WEB_SKIP_VERSION_CHECK':'1','HTTP_PROXY':'http://127.0.0.1:9','HTTPS_PROXY':'http://127.0.0.1:9','NO_PROXY':'localhost,127.0.0.1'}
def call(a,**kw):return subprocess.check_output(a,env=env,text=True,timeout=45,**kw)
setup=call([node,auto,'setup',hub,'--docker',client,sock,daemon]);pin=re.search(r'설정 pin: (sha256:[a-f0-9]{64})',setup)[1];call([node,auto.parent/'web-copy.mjs',profile,hub,pin,p,*(['--project-session'] if restricted else [])]);agent=profile/'agent';cwd=profile/'workspace';env['PI_CODING_AGENT_DIR']=str(agent)
if restricted:agent.mkdir()  # a fresh ordinary Web account; no trust records or global extensions
(agent/'models.json').write_text(json.dumps({'providers':{'rehearsal':{'api':'openai-completions','baseUrl':f'http://127.0.0.1:{mport}/v1','apiKey':'fixture-only','models':[{'id':'web-fixture','name':'Web fixture','contextWindow':65536,'maxTokens':2048}]}}}));(agent/'settings.json').write_text(json.dumps({'defaultProvider':'rehearsal','defaultModel':'web-fixture','defaultThinkingLevel':'off'}));id=str(uuid.uuid4());stamp='2026-01-01T00:00:00.000Z';d=agent/'sessions'/('--'+str(cwd).strip('/').replace('/','-')+'--');d.mkdir(parents=True);(d/(stamp.replace(':','-')+'_'+id+'.jsonl')).write_text(json.dumps({'type':'session','version':3,'id':id,'timestamp':stamp,'cwd':str(cwd)})+'\n'+json.dumps({'type':'session_info','id':'0123abcd','parentId':None,'timestamp':stamp,'name':'Harness rehearsal'})+'\n')
services=[];browser=[]
try:
 for args,log in [([sys.executable,'-I',str(repo/'test/web-copy-provider.py'),str(mport)],'provider.log'),([pw,'--hostname','127.0.0.1','--port',str(wport),'--no-open'],'web.log')]:
  with (r/log).open('wb') as out:services.append(subprocess.Popen(args,env=env,cwd=cwd,stdout=out,stderr=subprocess.STDOUT,start_new_session=True))
 for _ in range(200):
  assert all(s.poll() is None for s in services),'fixture failed to start'
  if 'Ready' in (r/'web.log').read_text():break
  time.sleep(.1)
 else:raise RuntimeError('fixture startup timeout')
 browser=[ab,'--session','vh'+uuid.uuid4().hex[:12]];call([*browser,'--executable-path',chrome,'--allowed-domains','127.0.0.1','open',f'http://127.0.0.1:{wport}']);
 def snap():return call(browser+['snapshot'])
 def send(text,plan=True):
  for _ in range(40):
   match=re.search(r'textbox "Message[^"\n]*" \[ref=(e\d+)\]',snap())
   if match:break
   time.sleep(.25)
  else:raise RuntimeError('missing idle composer: '+snap()[-1600:])
  call(browser+['fill','@'+match[1],text]);call(browser+['find','role','button','click','--name','Send','--exact']);
  if plan:call(browser+['wait','--text','Harness: 사본 편집과 검사 승인'])
 if restricted:
  send('Check which copy tools are available.',False);call(browser+['wait','--text','PROFILE TOOLS NOT AVAILABLE']);ui=snap();(r/'restricted.ui').write_text(ui)
  requests=[json.loads(x) for x in (r/'provider.log').read_text().splitlines() if x.startswith('{')];assert requests and all({'vh_copy_plan','vh_copy_edit'}.isdisjoint(q['tools']) and not q['sawFixtureSource'] for q in requests) and 'Restricted mode' in ui
  assert not list(state.rglob('plan.json')) and source.read_bytes()==base;print('BLOCKED (expected): restricted local project did not expose either copy tool; no trust granted, model fixture only');sys.exit(0)
 send('QUESTION_ONLY: What does a baseline mean?',False);call(browser+['wait','--text','QUESTION_ONLY: no project action']);assert not list(state.rglob('plan.json'))
 send('Fix the addition bug.');(r/'approval.ui').write_text(snap());call(browser+['find','role','button','click','--name','Cancel','--exact']);call(browser+['wait','--text','WEB_APPROVAL_CANCELLED']);assert not list(state.rglob('pending.json')) and not list(state.rglob('plan.json'));assert not any(json.loads(x)['sawFixtureSource'] for x in (r/'provider.log').read_text().splitlines() if x.startswith('{'))
 seen=set();red=['ACTUAL_FAIL','ACTUAL_FAIL','ACTUAL_PASS']
 for label,op,expected in [('RED_CANDIDATE',b'a*b',red),('GREEN_CANDIDATE',b'a+b',['ACTUAL_PASS']*3)]:
  send(label+': try a change on a copy and report checks.');call(browser+['find','role','button','click','--name','Confirm','--exact']);
  for _ in range(100):
   new=set(state.rglob('report.json'))-seen;ui=snap()
   if len(new)==1 and 'Harness result: Harness 사본 검사 · '+next(iter(new)).parent.name in ui:break
   time.sleep(.5)
  else:raise RuntimeError('no new bound browser result')
  report,=new;seen.add(report);run=report.parent;result=json.loads(report.read_text());attempt,=result['attempts'];edit,=attempt['edits'];candidate=run/'candidate/src/add.mjs'
  assert edit['after']=='sha256:'+hashlib.sha256(candidate.read_bytes()).hexdigest() and edit['before']=='sha256:'+hashlib.sha256(base).hexdigest() and candidate.read_bytes()==base.replace(b'a-b',op)
  assert [x['status'] for x in result['before']]==red and [x['status'] for x in result['final']]==expected and attempt['checks']==result['final'];assert result['harnessImports']==0 and not (run.parent/'pending.json').exists() and source.read_bytes()==base and cfg.read_bytes()==raw
  assert all(f"{x['kind']}/{x['id']}: {x['status']}" in ui.split('Harness result: Harness 사본 검사 · '+run.name)[-1].split('수정 후:')[-1] for x in result['final']);(r/(label+'.ui')).write_text(ui)
 # Same chat already contains approved source. A later refusal must still end the new attempt.
 log=r/'provider.log';prior=len(log.read_text().splitlines());send('LAST_DECLINE: consider another edit.');call(browser+['find','role','button','click','--name','Cancel','--exact']);
 for _ in range(40):
  events=[json.loads(x) for x in log.read_text().splitlines()[prior:] if x.startswith('{')];ui=snap()
  if len(events)>=2 and ui.count('Harness result: WEB_APPROVAL_CANCELLED')>=2:break
  time.sleep(.25)
 else:raise RuntimeError('later refusal not observed in chat')
 assert [e['toolResults'] for e in events]==[0,1] and set(state.rglob('report.json'))==seen and len(list(state.rglob('plan.json')))==len(seen) and not list(state.rglob('pending.json'))
 assert not any(json.loads(x)['sawTestMarker'] for x in log.read_text().splitlines() if x.startswith('{'))
 print('PASS: ordinary question, cancel/no source, red mutant rejected, green edit, later refusal, separate bound reports + original unchanged; provider=fixture')
finally:
 if browser:subprocess.run(browser+['close'],env=env,timeout=15,check=False)
 for proc in services:
  if proc.poll() is None:os.killpg(proc.pid,signal.SIGTERM);proc.wait(timeout=20)
