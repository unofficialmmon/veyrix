"""Real installed Pi 1.7, disposable profile/project, deterministic loopback replies. No account or model."""
import http.server, json, os, queue, shlex, shutil, subprocess, sys, tempfile, threading, time
from pathlib import Path

pi_cli = Path(sys.argv[1]).resolve(strict=True)
binary = Path(sys.argv[2]).absolute() if len(sys.argv)>2 else None
node = shutil.which('node'); hint = 'Veyrix: The edit failed.'
class Fixture(http.server.BaseHTTPRequestHandler):
    def log_message(self,*args): pass
    def do_POST(self):
        body = json.loads(self.rfile.read(int(self.headers['Content-Length'])))
        results = [m for m in body['messages'] if m['role']=='tool']; n=len(results); args=None
        scope=any(m['role']=='user' and 'Inspect scope fixture' in str(m['content']) for m in body['messages'])
        if n==0: name='edit'; args={'path':'item.txt','edits':[{'oldText':'one' if scope else 'missing','newText':'two'}]}
        elif n==1 and hint in str(results[-1]): name='read'; args={'path':'item.txt'}
        elif n==2 and 'one' in str(results[-1]): name='edit'; args={'path':'item.txt','edits':[{'oldText':'one','newText':'two'}]}
        if args is not None: delta={'role':'assistant','tool_calls':[{'index':0,'id':f'call{n}','type':'function','function':{'name':name,'arguments':json.dumps(args)}}]}; finish='tool_calls'
        else: delta={'role':'assistant','content':'Review without editing.' if scope and 'Veyrix: review-only request' in str(results) else 'Fixture finished.'}; finish='stop'
        self.send_response(200); self.send_header('Content-Type','text/event-stream'); self.end_headers()
        for d,f in ((delta,None),({},finish)):
            self.wfile.write(('data: '+json.dumps({'id':f'fixture-{n}','object':'chat.completion.chunk','model':'fixture','created':1,'choices':[{'index':0,'delta':d,'finish_reason':f}]})+'\n\n').encode())
        self.wfile.write(b'data: [DONE]\n\n')

with tempfile.TemporaryDirectory(prefix='veyrix-assist-') as tmp, http.server.ThreadingHTTPServer(('127.0.0.1',0),Fixture) as httpd:
    threading.Thread(target=httpd.serve_forever,daemon=True).start(); root=Path(tmp); agent=root/'agent'; home=root/'home'; project=root/'work'; bin=root/'bin'
    for d in (agent,home,project,bin): d.mkdir(mode=0o700)
    (agent/'settings.json').write_text(json.dumps({'packages':[],'extensions':['-builtin:codemode','-builtin:tool-search','-builtin:mcp'],'retry':{'enabled':False}}))
    (agent/'models.json').write_text(json.dumps({'providers':{'fixture':{'baseUrl':f'http://127.0.0.1:{httpd.server_port}/v1','api':'openai-completions','apiKey':'synthetic','models':[{'id':'fixture','input':['text'],'contextWindow':80000,'maxTokens':1024}]}}}))
    args=[node,str(pi_cli),'--mode','rpc','--offline','--no-mcp','--no-skills','--no-prompt-templates','--no-context-files','-ne','--model','fixture/fixture','--thinking','off','--session-dir',str(root/'sessions')]
    (bin/'pi').write_text('#!/bin/sh\nexec '+shlex.join(args)+' "$@"\n'); (bin/'pi').chmod(0o700)
    if binary: (bin/'veyrix2').symlink_to(binary.resolve(strict=True))
    else:
        cli=(Path(__file__).resolve().parents[1]/'dist/src/cli.js').resolve(strict=True)
        (bin/'veyrix2').write_text('#!/bin/sh\nexec '+shlex.join([node,str(cli)])+' "$@"\n');(bin/'veyrix2').chmod(0o700)
    env={'PATH':str(bin)+':'+os.path.dirname(node)+':/usr/bin:/bin','HOME':str(home),'PI_CODING_AGENT_DIR':str(agent),'PI_OFFLINE':'1','TERM':'dumb'}
    def history(): return json.loads(subprocess.check_output(['veyrix2','harness','log','history','--json'],env=env,cwd=project))['rows']
    def run(assist,source=None,unobserved=False,scope=False):
        mode=' --assist --excerpts' if scope else ' --pi-assist' if assist else ''; launch='pi --session '+shlex.quote(source) if source else 'pi'
        q=queue.Queue(); errors=[]; p=subprocess.Popen(['/bin/bash','-fc','eval "$(veyrix2 harness log shell'+mode+')"; '+launch],cwd=project,env=env,stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True,start_new_session=True)
        def collect():
            for line in p.stdout:
                try:
                    e=json.loads(line); q.put(e)
                    if e.get('method')=='notify' and '기록하지 못했' in e.get('message',''):errors.append(e['message'])
                except ValueError:errors.append(line)
        threading.Thread(target=collect,daemon=True).start();threading.Thread(target=lambda:errors.extend(p.stderr),daemon=True).start()
        def send(cmd):p.stdin.write(json.dumps(cmd)+'\n');p.stdin.flush()
        def until(pred):
            until=time.monotonic()+20; seen=[]
            while time.monotonic()<until:
                try:e=q.get(timeout=.2)
                except queue.Empty:
                    if p.poll() is not None:break
                    continue
                if pred(e):return e
                seen.append((e.get('type'),str(e.get('error',''))[:200],e.get('method')))
            raise AssertionError((seen[-20:],errors[-6:]))
        def report():
            send({'type':'prompt','message':'/veyrix-review'});return until(lambda e:e.get('method')=='notify' and '현재 분기' in e.get('message',''))['message']
        try:
            if not source:
                (project/'item.txt').write_text('one\n');send({'type':'prompt','message':'리뷰만 해줘.\nInspect scope fixture' if scope else 'Change fixture one to two.'});until(lambda e:e.get('type')=='agent_settled');assert (project/'item.txt').read_text()==('two\n' if assist and not scope else 'one\n')
            if assist:
                if not source:
                    send({'type':'prompt','message':'/veyrix-missed Explain alternatives.' if scope else '/veyrix-missed Check the contract first.'});until(lambda e:e.get('method')=='notify' and '의견을 남겼' in e.get('message',''))
                review=report()
                if scope:
                    assert all(x in review for x in ['Inspect scope fixture','Review without editing.','검토만 요청에서 직접 편집을 거절','개입 확인 1건']),review
                elif unobserved:
                    assert '개입 미관측' in review and '개선 후보' in review and 'Veyrix 개입 확인' not in review,review
                else:
                    assert all(x in review for x in ['Change fixture','Fixture finished','도구 결과: edit 실패','Veyrix 개입 확인','후속 관측','Check the contract first']),review
            p.stdin.close(); assert p.wait(timeout=12)==0,errors
            assert not any('기록하지 못했' in line for line in errors),(errors,list((root/'sessions').glob('*')))
        finally:
            if p.poll() is None:
                import signal
                os.killpg(p.pid,signal.SIGKILL);p.wait(timeout=4)
    run(False); assert history()[0]['piSources']==[]
    old,=(root/'sessions').glob('*.jsonl'); run(True,str(old),unobserved=True)
    run(True); recent=history()[0]; assert recent['piSources'],recent;source,=recent['piSources'];assert source['observedAdvice']==1,source
    run(True,source['session']); assert history()[0]['piSources']==[{'session':source['session'],'observedAdvice':0}]
    run(True,scope=True); assert history()[0]['piSources'][0]['observedAdvice']==1
    t,=json.loads(subprocess.check_output(['veyrix2','harness','log','review','--json'],env=env,cwd=project))['rows'];assert t['scope']=='REVIEW_ONLY' and t['reply']=='Review without editing.' and t['missed']=='Explain alternatives.' and t['tools'][0]['decision']=='DENIAL_IN_RESULT',t
    for f in (home/'.veyrix-session-log').rglob('*'):
        if f.is_file(): assert not any(s in f.read_text() for s in ('Change fixture','Fixture finished','Check the contract first','item.txt'))
    print('Pi: metadata-only failure vs advice in next fixture request → actual read/edit, resumed native review with missed note, no transcript in shell log')
    httpd.shutdown()
