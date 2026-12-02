"""Loopback deterministic test server, no credentials or external inference. Only use with public fixture inputs."""
import json,sys,time
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
class Handler(BaseHTTPRequestHandler):
 def do_POST(self):
  n=int(self.headers.get('Content-Length','0')); assert 0<n<262144
  body=json.loads(self.rfile.read(n));msgs=body['messages'];names=[t['function']['name'] for t in body.get('tools',[])];last=next((i for i in range(len(msgs)-1,-1,-1) if msgs[i]['role']=='user'),-1);turn=msgs[last:];results=[m for m in turn if m['role']=='tool'];src='export const add=(a,b)=>a-b;';contains=src in json.dumps(body,ensure_ascii=False);print(json.dumps({'tools':names,'toolResults':len(results),'sawFixtureSource':contains,'sawTestMarker':'VH_PRIVATE_TEST_INPUT_MARKER' in json.dumps(body)}),flush=True)
  self.send_response(200);self.send_header('Content-Type','text/event-stream');self.end_headers();id='chatcmpl-rehearsal';model=body['model'];
  def chunk(d,finish=None):self.wfile.write(('data: '+json.dumps({'id':id,'object':'chat.completion.chunk','created':int(time.time()),'model':model,'choices':[{'index':0,'delta':d,'finish_reason':finish}]})+'\n\n').encode());self.wfile.flush()
  prompt=str(turn[0].get('content','')) if turn else ''
  if set(names)!={'vh_copy_plan','vh_copy_edit'}:message='PROFILE TOOLS NOT AVAILABLE';fn=None
  elif 'QUESTION_ONLY' in prompt:fn=None;message='QUESTION_ONLY: no project action'
  elif not results:fn='vh_copy_plan';args={}
  elif len(results)==1 and src in str(results[-1].get('content','')):fn='vh_copy_edit';args={'oldText':'a-b','newText':'a*b' if 'RED_CANDIDATE' in prompt else 'a+b'}
  else:fn=None;message='Harness result: '+str(results[-1].get('content',''))[:1800]
  chunk({'role':'assistant'});
  if fn:chunk({'tool_calls':[{'index':0,'id':'call_'+str(len(results)),'type':'function','function':{'name':fn,'arguments':json.dumps(args)}}]});chunk({},'tool_calls')
  else:chunk({'content':message});chunk({},'stop')
  self.wfile.write(b'data: [DONE]\n\n')
ThreadingHTTPServer(('127.0.0.1',int(sys.argv[1])),Handler).serve_forever()
