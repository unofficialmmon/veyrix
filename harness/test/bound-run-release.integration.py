"""Two extracted releases, private empty logs. No provider or external project, known native Gate only."""
import hashlib, json, os, shutil, subprocess, sys, tempfile
from pathlib import Path
if sys.flags.optimize: raise RuntimeError('assertions required')
os.umask(0o077)
old,new,logs=(Path(arg).resolve(strict=True) for arg in sys.argv[1:]);assert old!=new and not any(logs.iterdir()) and logs.is_relative_to('/tmp')
node=shutil.which('node'); root=Path(tempfile.mkdtemp(prefix='vh-bound-compat-',dir=logs));w=root/'workspace';state=root/'state';(w/'.veyrix-harness').mkdir(parents=True);(w/'test').mkdir()
gate={'kind':'command','claimKind':'test','executable':'node','argv':['--test','--test-reporter=tap','test/count.test.mjs'],'cwd':'.','env':{},'envPassthrough':[],'home':'temp','parser':'node-test-tap-v1','minimumTests':1,'timeoutMs':5000,'maxOutputBytes':1048576,'waivable':False}
(w/'.veyrix-harness/config.json').write_text(json.dumps({'schemaVersion':1,'recordType':'verifier-config','projectId':'compat','execution':{'requiredControls':[],'trustedProjectCode':True},'gates':{'unit':gate}}));(w/'test/count.test.mjs').write_text("import{test}from'node:test';import{appendFileSync}from'node:fs';test('count',()=>appendFileSync('count','x'));\n")
def cmd(pkg,action,task,*args):return [node,pkg/'dist/src/cli.js','task',action,'--workspace',w,'--state-dir',state,'--id',task,*args]
def run(label,args,expected=0):
    p=subprocess.run(args,text=True,capture_output=True,timeout=30);(logs/(label+'.stdout')).write_text(p.stdout);(logs/(label+'.stderr')).write_text(p.stderr);assert p.returncode==expected,(label,p.stdout,p.stderr);return json.loads(p.stdout)
def approve(pkg,task):
    args=cmd(pkg,'approve',task);status=None;sent=False;output=''
    with subprocess.Popen([sys.executable,Path(__file__).with_name('pty-driver.py'),*args],stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True) as p:
        for line in p.stdout:
            ev=json.loads(line)
            if ev['type']=='output':
                output+=ev['text']
                if not sent and '[y/N]:' in output:
                    assert 'unit' in output and ('task-gate-run-v1' in output)==(task=='bound');p.stdin.write('{"input":"y\\n"}\n');p.stdin.flush();sent=True
            if ev['type']=='exit':status=ev['code']
        assert p.wait(timeout=5)==status==0 and sent
    (logs/(task+'-approval.stdout')).write_text(output)
def tree():return {str(p.relative_to(state)):(p.stat().st_mode,hashlib.sha256(p.read_bytes()).hexdigest() if p.is_file() else None) for p in state.rglob('*')}
args=['--goal','test binding','--gates','unit','--max-attempts','1','--json']
run('legacy-create',cmd(old,'create','legacy',*args));approve(old,'legacy');legacy=run('new-reader-v1-run',cmd(new,'run','legacy','--json'));assert legacy['result']['status']=='ACTUAL_PASS' and 'runBinding' not in legacy['task']
newstatus=run('v2-create',cmd(new,'create','bound',*args,'--run-binding','task-gate-run-v1'));assert newstatus['runBinding']=='task-gate-run-v1';approve(new,'bound');before=tree()
reject=run('old-writer-v2-refused',cmd(old,'run','bound','--json'),2);assert reject['reasonCodes']==['CORRUPT_TASK_RECORD'] and tree()==before and (w/'count').read_text()=='x'
result=run('new-writer-v2-run',cmd(new,'run','bound','--json'));rid=result['result']['evidenceId'];assert result['result']['status']=='ACTUAL_PASS' and result['attemptId']!=rid and (w/'count').read_text()=='xx';binding=json.loads((state/'runs'/rid/'task-run-owner.json').read_text())['binding'];assert binding['runId']==rid and binding['attemptId']==result['attemptId'] and binding['contractDigest']==result['task']['contractDigest']
before=tree();bad=run('model-binding-refused',[node,new/'dist/src/cli.js','verify','--gate','unit','--run-id',rid],2);assert bad['reasonCodes']==['INVALID_CLI_ARGUMENTS'] and tree()==before
print(json.dumps({'scope':'native disposable project; actual prior and current package','legacyTaskRun':'ACTUAL_PASS','priorWriterOnApprovedV2':'REFUSED_BEFORE_GATE','stateUnchangedOnRefusal':True,'newTaskRun':'ACTUAL_PASS','modelRunIdOverride':'NOT_ACCEPTED','markerWrites':2,'boundRunId':rid},indent=2))
