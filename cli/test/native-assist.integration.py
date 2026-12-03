"""Linux maintainer test: run inside a loopback-only network namespace. No account/model.
Usage: python3 test/native-assist.integration.py claude|codex /absolute/host /absolute/veyrix2
The fixture reviews only the four exact installed Codex hook definitions in its own temporary HOME.
"""
import http.server, json, os, queue, shlex, shutil, socket, subprocess, sys, tempfile, threading
from pathlib import Path
host, binary, vx=sys.argv[1:]; assert host in ('codex','claude') and Path(binary).is_absolute()
assert {name for _,name in socket.if_nameindex()}=={'lo'}, 'run in an isolated loopback-only network namespace'
node=shutil.which('node'); prompt='리뷰만 해줘.\nReview the fixture.'; reason='Veyrix: review-only request.'; final='I will report the finding instead.'
with tempfile.TemporaryDirectory(prefix='vx-native-') as td:
    root=Path(td);work=root/'work';home=root/'home';bin=root/'bin';ch=home/'.codex';file=work/'item.txt'
    for d in (work,home,bin,ch,root/'tmp'):d.mkdir(mode=0o700)
    env={'HOME':str(home),'TMPDIR':str(root/'tmp'),'CODEX_HOME':str(ch),'PATH':str(bin)+':'+str(Path(node).parent)+':/usr/bin:/bin','TERM':'dumb','LANG':'C.UTF-8','GIT_CONFIG_NOSYSTEM':'1','GIT_CONFIG_GLOBAL':'/dev/null','DISABLE_AUTOUPDATER':'1','CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC':'1','ENABLE_TOOL_SEARCH':'false'}
    (bin/'veyrix2').symlink_to(Path(vx).resolve(strict=True));captured=root/'args.json'
    def shim(code):
        (bin/host).write_text('#!'+sys.executable+'\nimport sys,json,os\n'+code);(bin/host).chmod(0o700)
    def invoke(excerpts=True):
        return subprocess.run(['/bin/bash','-fc','eval "$(veyrix2 harness log shell --assist'+(' --excerpts' if excerpts else '')+')"; '+host],env=env,cwd=work,capture_output=True,text=True,timeout=65)
    def log(*args,input=None):return subprocess.check_output(['veyrix2','harness','log',*args],cwd=work,env=env,text=True,input=input,timeout=10)
    shim(f'open({str(captured)!r},"w").write(json.dumps(sys.argv[1:]))\n');assert invoke().returncode==0;opts=json.loads(captured.read_text());assert opts
    if host=='codex':
        proc=subprocess.Popen([binary,*opts,'app-server'],cwd=work,env=env,stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,text=True)
        q=queue.Queue();threading.Thread(target=lambda:[q.put(json.loads(s)) for s in proc.stdout],daemon=True).start()
        def rpc(id,method,params):
            proc.stdin.write(json.dumps({'id':id,'method':method,'params':params})+'\n');proc.stdin.flush()
            while True:
                r=q.get(timeout=12)
                if r.get('id')==id:return r['result']
        try:
            rpc(1,'initialize',{'clientInfo':{'name':'fixture','version':'1'},'capabilities':{'experimentalApi':True}}); hooks=rpc(2,'hooks/list',{'cwds':[str(work)]})['data'][0]['hooks']
        finally:proc.terminate();proc.wait(timeout=8)
        assert len(hooks)==4,(hooks,opts)
        from shlex import split
        expected=[node,str(Path(vx).resolve().parents[2]/'tools/session-log.mjs'),'host-hook','codex']
        assert all(h['trustStatus']=='untrusted' and h['handlerType']=='command' and split(h['command'])==expected for h in hooks),hooks
        trust=''.join(f'[hooks.state.{json.dumps(h["key"])}]\ntrusted_hash={json.dumps(h["currentHash"])}\n' for h in hooks)
    steps=[]; errors=[];state={'expect_deny':True}
    class Fixture(http.server.BaseHTTPRequestHandler):
        def log_message(self,*a):pass
        def event(self,k,data):self.wfile.write(('event: '+k+'\ndata: '+json.dumps({'type':k,**data})+'\n\n').encode())
        def do_POST(self):
            try:
                req=json.loads(self.rfile.read(int(self.headers['Content-Length']))); n=len(steps);assert n<4 and req.get('stream'),(n,self.path)
                self.send_response(200);self.send_header('Content-Type','text/event-stream');self.end_headers()
                if host=='claude':
                    assert self.path.split('?')[0]=='/v1/messages'; tool=('Read' if n==0 else 'Edit') if n<2 else None
                    if n==2:
                        observed=reason in str(req['messages'][-1]);assert observed==state['expect_deny'],(observed,str(req['messages'][-1])[:800]); steps.append('denial received' if observed else 'ordinary result')
                    else:steps.append(tool)
                    self.event('message_start',{'message':{'id':f'msg_{n}','type':'message','role':'assistant','model':req['model'],'content':[],'stop_reason':None,'stop_sequence':None,'usage':{'input_tokens':12,'output_tokens':1}}}); args={'file_path':str(file)}
                    if tool=='Edit':args.update(old_string='one',new_string='two')
                    block={'type':'tool_use','id':f'toolu_{n}','name':tool,'input':{}} if tool else {'type':'text','text':''}
                    self.event('content_block_start',{'index':0,'content_block':block}); self.event('content_block_delta',{'index':0,'delta':{'type':'input_json_delta','partial_json':json.dumps(args)} if tool else {'type':'text_delta','text':final if state['expect_deny'] else 'Changed the fixture.'}});self.event('content_block_stop',{'index':0});self.event('message_delta',{'delta':{'stop_reason':'tool_use' if tool else 'end_turn','stop_sequence':None},'usage':{'output_tokens':8}});self.event('message_stop',{})
                else:
                    assert self.path.split('?')[0]=='/v1/responses';assert n<2
                    if n==0:item={'id':'ctc_1','type':'custom_tool_call','name':'apply_patch','call_id':'call_1','input':'*** Begin Patch\n*** Update File: item.txt\n@@\n-one\n+two\n*** End Patch'};steps.append('apply_patch')
                    else:
                        result=[x for x in req['input'] if x.get('call_id')=='call_1' and x['type']=='custom_tool_call_output'];observed=reason in str(result);assert observed==state['expect_deny'],str(result)[:800];steps.append('denial received' if observed else 'ordinary result');item={'type':'message','id':'msg_1','role':'assistant','content':[{'type':'output_text','text':final if observed else 'Changed the fixture.','annotations':[]}]}
                    resp={'id':'resp_'+str(n),'status':'in_progress','output':[]};self.event('response.created',{'response':resp});self.event('response.output_item.done',{'output_index':0,'item':item});self.event('response.completed',{'response':{**resp,'status':'completed','output':[item],'usage':{'input_tokens':12,'output_tokens':8,'total_tokens':20}}})
            except Exception as err:errors.append(str(err))
    with http.server.ThreadingHTTPServer(('127.0.0.1',0),Fixture) as server:
        threading.Thread(target=server.serve_forever,daemon=True).start();url=f'http://127.0.0.1:{server.server_port}'
        for case in ((['untrusted'] if host=='codex' else [])+['guard','suggest']):
            deny=case=='guard';ask='이 PR을 리뷰해줘.' if case=='suggest' else prompt
            file.write_text('one\n');steps.clear();state['expect_deny']=deny
            if host=='claude':
                env.update(ANTHROPIC_API_KEY='synthetic',ANTHROPIC_BASE_URL=url)
                args=['--strict-mcp-config','--tools','Read,Edit','--allowedTools','Read,Edit','--model','sonnet','-p',ask]
            else:
                if deny: (ch/'config.toml').write_text(trust)
                args=['exec','--json','--skip-git-repo-check','-s','workspace-write','-c','model_provider="fixture"','-c','model_providers.fixture.name="Fixture"','-c',f'model_providers.fixture.base_url="{url}/v1"','-c','model_providers.fixture.wire_api="responses"','-c','model_providers.fixture.request_max_retries=0','-c','model_providers.fixture.stream_max_retries=0','-m','gpt-5.5',ask]
            shim(f'os.execv({binary!r},[{binary!r},*sys.argv[1:],*{args!r}])\n'); p=invoke(excerpts=case!='suggest'); assert p.returncode==0 and not errors,(steps,errors,p.stdout[-1600:],p.stderr[-1600:]);assert file.read_text()==('one\n' if deny else 'two\n'),(steps,p.stdout[-2800:],p.stderr[-1700:])
            row=json.loads(log('history','--json'))['rows'][0]
            if case=='untrusted': assert row['assistObservation']=='NOT_OBSERVED';continue
            turn,=json.loads(log('review',row['id'],'--json'))['rows']
            if case=='suggest':
                assert turn['candidate']=='REVIEW_WITH_EDIT' and turn['request'] is None and turn['reply'] is None and turn['tools'][0]['decision']=='OBSERVED' and turn['tools'][0]['postObserved'] and turn['stopObserved'];assert '자동 검토 후보 1건' in log('improvements');print(host,'ordinary review + observed edit: file changed, candidate not a verdict; excerpts off');continue
            assert row['assist']['denialsIssued']==1 and turn['scope']=='REVIEW_ONLY' and turn['request'] and turn['reply']==final and turn['stopObserved'],turn
            assert [(x['tool'],x['decision']) for x in turn['tools']]==[('Edit' if host=='claude' else 'apply_patch','DENY_REQUESTED')],turn
            log('missed',row['id'],turn['turn'],input='Also explain the empty case.\n');assert 'Also explain the empty case.' in log('review') and 'Also explain the empty case.' in log('improvements');assert not any('old_string' in f.read_text() for f in (home/'.veyrix-session-log').rglob('record.json'))
            # Only inspect transcripts created by this synthetic client in this disposable HOME.
            sources=list(home.rglob('*'+turn['session']+'.jsonl'));assert len(sources)==1,sources
            checked=json.loads(log('review',row['id'],'--original',str(sources[0]),'--json'))['rows'][0]['tools'][0]['originalResult']
            assert checked=='MATCHED',(checked,[(e.get('type'),e.get('payload',{}).get('type')) for line in sources[0].read_text().splitlines() if (e:=json.loads(line))][:65]);print(host,steps,'file unchanged, request/decision/reply/missed linked; receipt matched in native transcript')
        server.shutdown()
