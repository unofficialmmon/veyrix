"""Fixed negative + changing-state probes; disposable task from run-host-link.sh only."""
import json, os, pathlib, subprocess as sp, signal
r=pathlib.Path(os.environ['R']);signal.alarm(30)
assert __debug__ and r.parent==pathlib.Path('/tmp') and r.name.startswith('vh-host-link-') and os.getuid()==0 and pathlib.Path('/proc/self/uid_map').read_text().split()[::2]==['0','1'] and not pathlib.Path('/home/lunardev').exists()
cmd=json.loads((r/'room/.mcp.json').read_text())['mcpServers']['veyrix_harness']; node=cmd['command'];tool,mode,*args=cmd['args'];assert mode=='serve' and args[:3]==[str(r/'project'),str(r/'state'),'link-test'];base=[node,tool]
def fail(a,e):
    res=sp.run(base+a,capture_output=True);assert res.returncode==2 and res.stdout==b'' and res.stderr.decode().strip()==e
fail(['config','unknown',*args],'INVALID_BINDING_ARGUMENTS');fail(['status',*args[:-1],'sha256:'+'0'*64],'CONTRACT_BINDING_MISMATCH');fail(['room',str(r/'room'),*args],'ROOM_EXISTS');fail(['room',str(r/'state/new'),*args],'PRIVATE_SEPARATE_ROOM_REQUIRED')
p=sp.Popen([*base,'serve',*args],stdin=sp.PIPE,stdout=sp.PIPE)
def send(m):p.stdin.write(json.dumps({'jsonrpc':'2.0',**m}).encode()+b'\n');p.stdin.flush()
def get(i,m,params={}):send({'id':i,'method':m,'params':params});resp=json.loads(p.stdout.readline());assert resp['id']==i;return resp
def call(i,params):return get(i,'tools/call',params)
ok={'name':'vh_task_status','arguments':{}}
assert 'error' in call(1,ok);assert 'result' in get(2,'initialize',{'protocolVersion':'2025-03-26'});send({'method':'notifications/initialized'});assert [t['name'] for t in get(3,'tools/list')['result']['tools']]==['vh_task_status']
for i,bad in enumerate([{'name':'vh_verify','arguments':{}},{**ok,'arguments':{'workspace':'/tmp'}},{**ok,'arguments':None},{**ok,'arguments':{'approval':True}},{**ok,'arguments':{'taskId':'other'}},{**ok,'argv':['run']}],4):assert call(i,bad)['error']['code']==-32602
assert get(20,'task/approve')['error']['code']==-32601
def result(i):return json.loads(call(i,ok)['result']['content'][0]['text'])
s=result(21);assert s['phase']=='DRAFT' and 'Withheld' not in str(s) and str(r) not in str(s) and s['executionAuthority']=='NONE' and s['freshness']=='UNKNOWN' and s['completion']=='UNAVAILABLE'
sp.run([node,r/'link/dist/src/cli.js','task','stop','--workspace',args[0],'--state-dir',args[1],'--id',args[2],'--json'],check=True,stdout=sp.DEVNULL);assert result(22)['phase']=='STOPPED'
contract,=(r/'state/tasks').glob('*/link-test/contract.json');contract.rename(contract.with_suffix('.withheld'));assert call(23,ok)['result']['isError'] is True # no last-known-good substitution
p.stdin.write(b'x'*32769);p.stdin.close();assert p.wait()==2;print('Protocol: config/binding/collision refusal; one no-arg tool; no approval, retarget or Gate; live DRAFT -> STOPPED -> unavailable; oversized frame refused')
