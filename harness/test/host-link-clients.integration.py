"""Offline real-client probes. Run only via run-host-link.sh in its disposable namespace."""
import http.server, json, os, pathlib, signal, subprocess, threading

R=pathlib.Path(os.environ['R']); room=R/'room'; os.chdir(room)
assert __debug__ and R.parent==pathlib.Path('/tmp') and R.name.startswith('vh-host-link-')
assert os.getuid()==0 and pathlib.Path('/proc/self/uid_map').read_text().split()[::2]==['0','1'] and not pathlib.Path('/home/lunardev/.local').exists()
assert set(line.split(':')[0].strip() for line in pathlib.Path('/proc/net/dev').read_text().splitlines()[2:])=={'lo'}
assert pathlib.Path(os.environ['HOME'])==R/'home' and not os.environ.get('OPENAI_API_KEY') and not os.environ.get('ANTHROPIC_API_KEY')
signal.alarm(100)

def request(p,obj):
    p.stdin.write(json.dumps(obj)+'\n');p.stdin.flush()

def rpc(p,i,method,params):
    request(p,{'jsonrpc':'2.0','method':method,'id':i,'params':params})
    while True:
        msg=json.loads(p.stdout.readline());
        if msg.get('id')==i and 'method' not in msg:
            if 'error' in msg: raise RuntimeError((method,msg['error'].get('message','error')[:300]))
            return msg['result']

def expected():
    args=json.loads((room/'.mcp.json').read_text())['mcpServers']['veyrix_harness']['args']
    return json.loads(subprocess.check_output(['node',args[0],'status',*args[2:]]))

def codex():
    with (R/'logs/codex.stderr').open('w') as err:
        p=subprocess.Popen(['codex','app-server','--stdio'],stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=err,text=True)
        try:
            rpc(p,1,'initialize',{'clientInfo':{'name':'vh-fixture','version':'1.0'},'capabilities':{}});request(p,{'jsonrpc':'2.0','method':'initialized'})
            t=rpc(p,2,'thread/start',{'cwd':str(room),'ephemeral':True,'sandbox':'read-only','approvalPolicy':'never'})['thread']['id']
            servers=rpc(p,3,'mcpServerStatus/list',{'threadId':t})['data'];server=next(x for x in servers if x['name']=='veyrix_harness');assert set(server['tools'])=={'vh_task_status'}
            result=rpc(p,4,'mcpServer/tool/call',{'threadId':t,'server':'veyrix_harness','tool':'vh_task_status','arguments':{}});assert json.loads(result['content'][0]['text'])==expected()
            print('Codex: project config loaded; real app-server tool call matched direct status',flush=True)
        finally:
            p.stdin.close();p.terminate();p.wait(timeout=10)

def claude():
    # Fixed protocol transcript; no external provider, login or paid inference.
    seen=[];status=expected();name='mcp__veyrix_harness__vh_task_status'
    class Provider(http.server.BaseHTTPRequestHandler):
        def log_message(self,*a):pass
        def do_POST(self):
            if self.path.split('?')[0]!='/v1/messages':self.send_error(404);return
            size=int(self.headers['content-length']);assert 0<size<=1024*1024;body=json.loads(self.rfile.read(size))
            names=[t['name'] for t in body['tools']];assert name in names, names
            if not seen:
                content={'type':'tool_use','id':'toolu_fixture','name':name,'input':{}}; reason='tool_use'
            else:
                def contains(v):
                    if isinstance(v,list):return any(contains(x) for x in v)
                    if isinstance(v,dict):return any(contains(x) for x in v.values())
                    if isinstance(v,str):
                        try:return json.loads(v)==status
                        except ValueError:return False
                    return False
                assert len(seen)==1 and contains(body['messages'][-1]['content']), 'expected bound tool result';content={'type':'text','text':'Fixture read the recorded status.'};reason='end_turn'
            seen.append(reason);start={'id':'msg_fixture','type':'message','role':'assistant','model':body['model'],'content':[],'stop_reason':None,'stop_sequence':None,'usage':{'input_tokens':8,'output_tokens':1}}
            if body.get('stream'):
                events=[('message_start',{'message':start}),('content_block_start',{'index':0,'content_block':content if reason=='tool_use' else {'type':'text','text':''}})]
                if reason=='end_turn':events.append(('content_block_delta',{'index':0,'delta':{'type':'text_delta','text':content['text']}}))
                events.extend([('content_block_stop',{'index':0}),('message_delta',{'delta':{'stop_reason':reason,'stop_sequence':None},'usage':{'output_tokens':4}}),('message_stop',{})]);data=''.join('event: '+k+'\ndata: '+json.dumps({'type':k,**v})+'\n\n' for k,v in events).encode();ctype='text/event-stream'
            else:data=json.dumps({**start,'content':[content],'stop_reason':reason}).encode();ctype='application/json'
            self.send_response(200);self.send_header('Content-Type',ctype);self.send_header('Content-Length',str(len(data)));self.end_headers();self.wfile.write(data)
    with http.server.ThreadingHTTPServer(('127.0.0.1',0),Provider) as server:
        threading.Thread(target=server.serve_forever,daemon=True).start()
        env={**os.environ,'ANTHROPIC_API_KEY':'local-fixture','ANTHROPIC_BASE_URL':f'http://127.0.0.1:{server.server_port}','CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC':'1','ENABLE_TOOL_SEARCH':'false'}
        p=subprocess.run(['claude','--bare','--strict-mcp-config','--mcp-config',str(room/'.mcp.json'),'--tools','','--allowedTools',name,'--model','sonnet','--no-session-persistence','-p','Read the recorded status.'],capture_output=True,env=env,timeout=50);assert p.returncode==0 and seen==['tool_use','end_turn'],(p.returncode,seen,p.stderr[-300:],p.stdout[-300:]);server.shutdown()
    print('Claude Code: model requested the real MCP tool and received matching status (loopback fixture)',flush=True)

def opencode():
    # This is the explicit workspace command, NOT an OpenCode MCP success.
    seen=[];errors=[];pin=expected()['contractDigest']
    class Provider(http.server.BaseHTTPRequestHandler):
        def log_message(self,*a):pass
        def do_POST(self):
            try:
                size=int(self.headers['Content-Length']);assert 0<size<=256*1024 and self.path=='/v1/chat/completions'
                body=json.loads(self.rfile.read(size));assert [t['function']['name'] for t in body['tools']]==['shell'];n=len(seen);seen.append(n)
                if n==0:d={'role':'assistant','tool_calls':[{'index':0,'id':'call1','type':'function','function':{'name':'shell','arguments':json.dumps({'command':'./vh-status'})}}]};finish='tool_calls'
                else:
                    results=[m for m in body['messages'] if m['role']=='tool'];assert n==1 and len(results)==1 and pin in str(results[0]['content']) and 'NOT_OBSERVED' in str(results[0]['content']);d={'role':'assistant','content':'Read status.'};finish='stop'
                self.send_response(200);self.send_header('Content-Type','text/event-stream');self.end_headers()
                for delta,reason in [(d,None),({},finish)]:self.wfile.write(('data: '+json.dumps({'id':'test','object':'chat.completion.chunk','model':'local','created':1,'choices':[{'index':0,'delta':delta,'finish_reason':reason}]})+'\n\n').encode())
                self.wfile.write(b'data: [DONE]\n\n')
            except Exception as e:errors.append(repr(e));self.send_error(400)
    with http.server.ThreadingHTTPServer(('127.0.0.1',0),Provider) as s:
        threading.Thread(target=s.serve_forever,daemon=True).start();profile={'enabled_providers':['fixture'],'share':'disabled','autoupdate':False,'plugin':[],'permission':'deny','agent':{'observer':{'mode':'primary','description':'Read fixture status','permission':{'*':'deny','shell':'allow'},'tools':{'*':False,'shell':True}}},'provider':{'fixture':{'npm':'@ai-sdk/openai-compatible','name':'Fixture','options':{'baseURL':f'http://127.0.0.1:{s.server_port}/v1','apiKey':'fixture'},'models':{'local':{'name':'Fixture'}}}}};p=R/'profile.json';p.write_text(json.dumps(profile))
        run=subprocess.run(['opencode','run','--format','json','--title','Fixture','--agent','observer','--model','fixture/local'],env={**os.environ,'SHELL':'/bin/sh','OPENCODE_CONFIG':str(p),'OPENCODE_DISABLE_AUTOUPDATE':'1','OPENCODE_DISABLE_MODELS_FETCH':'1'},input='Read the recorded status.',text=True,capture_output=True,timeout=25);s.shutdown()
    assert not errors and seen==[0,1] and run.returncode==0,(errors,seen,run.returncode);print('OpenCode: native shell ./vh-status returned bound status',flush=True)

if __name__=='__main__':
    import sys
    for key in sys.argv[1:]: {'claude':claude,'codex':codex,'opencode':opencode}[key]()
