"""Opt-in installed draft-to-handoff rehearsal. Requires the pinned RG-01 PUBLIC tar, fresh private logs,
an explicitly selected rootless Docker endpoint and the existing fixed image. No model or private grader.
Usage: python3 draft-rg01.integration.py /prefix/bin/veyrix2 RG-01-public.tar PRIVATE_LOG_DIR [--retain-demo]
--retain-demo keeps this public fixture and its private local task store for a later installed CLI process.
"""
from contextlib import nullcontext
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys
import tarfile
import tempfile

if not __debug__: raise RuntimeError('assertions required')
os.umask(0o077)
assert sys.argv[4:] in ([],['--retain-demo'])
binary, archive, logs = (Path(p).absolute() for p in sys.argv[1:4])
assert logs.is_dir() and not logs.stat().st_mode & 0o077 and not any(logs.iterdir())

def sha(p): return 'sha256:'+hashlib.sha256(p.read_bytes()).hexdigest()
assert archive.stat().st_size == 10240 and sha(archive) == 'sha256:5ef9163e4540805ee7653b57dc0f112a71f1f4e40044ca2904fda53c7d65914c'
client, socket, daemon = (os.environ['VH_DOCKER_'+k] for k in ('CLIENT','SOCKET','DAEMON_ID'))
image = 'sha256:4e6b70dd6cbfc88c8157ba19aa3d9f9cce6ba4703576d55459e45efcbc9c5f5d'
cli = [binary,'harness']; source, test, ref = 'src/free-slots.mjs','test/free-slots.test.mjs','TASK.md'

def run(label, args, code=0, **kw):
    r = subprocess.run(args, capture_output=True, text=True, timeout=65, **kw)
    (logs/(label+'.stdout')).write_text(r.stdout); (logs/(label+'.stderr')).write_text(r.stderr)
    assert r.returncode == code, (label,r.returncode,r.stdout,r.stderr)
    return r.stdout

with (nullcontext(tempfile.mkdtemp(prefix='demo-',dir=logs)) if sys.argv[4:] else tempfile.TemporaryDirectory(prefix='vh-draft-rg01-')) as temp:
    root = Path(temp); w = root/'workspace'; w.mkdir(); state = root/'state'
    with tarfile.open(archive) as tar:
        for p in (source,test,ref):
            f=w/p; f.parent.mkdir(exist_ok=True); f.write_bytes(tar.extractfile('workspace/'+p).read())
    git = ['/usr/bin/git','-c','core.hooksPath=/dev/null','-C',w]; env=dict(os.environ,GIT_CONFIG_GLOBAL='/dev/null',GIT_CONFIG_NOSYSTEM='1')
    run('init',[*git,'init','-q','--object-format=sha1','--template='],env=env)
    run('index',[*git,'add','--',ref,source,test],env=env)
    before = {str(p.relative_to(w)):sha(p) for p in w.rglob('*') if p.is_file()}
    plan = json.loads(run('draft', [*cli,'draft-config','--workspace',w,'--docker-client',client,'--docker-socket',socket,'--daemon-id',daemon,'--reference',ref],cwd=root))
    assert before == {str(p.relative_to(w)):sha(p) for p in w.rglob('*') if p.is_file()} and not state.exists()
    assert plan['execution']['trustedProjectCode'] is False and plan['snapshot']['readPaths']==plan['snapshot']['requiredFiles']==[source,test,ref]
    gate=plan['gates']['unit']; assert gate['argv']==['--test','--test-reporter=tap',test] and gate['minimumTests']==5
    assert gate['testInputs']['files']==[{'path':p,'digest':sha(w/p)} for p in (test,ref)]
    docker=plan['execution']['backend']; assert (docker['client'],docker['socket'],docker['daemonId'],docker['image'])==(client,socket,daemon,image)
    cfg=w/'.veyrix-harness/config.json'; cfg.parent.mkdir(); cfg.write_text(json.dumps(plan))
    inspect=[*cli,'inspect','--workspace',w]; assert json.loads(run('untrusted',inspect))['executionPrecheck']['firstBlockReason']=='PROJECT_CODE_NOT_TRUSTED'
    # Separate operator decision for this known public copy. Never activate arbitrary project bytes.
    plan['execution']['trustedProjectCode']=True; cfg.write_text(json.dumps(plan)); spec=json.loads(run('inspect',inspect))
    assert spec['executionPrecheck']['state']=='NO_STATIC_BLOCK'; cfg_digest=sha(cfg)
    claim={'profile':'test-gate-claims-v1','criteria':[{'id':'availability','claim':'Nested bookings must not release the room early','gateIds':['unit']}]}
    def task(action,*args): return [*cli,'task',action,'--workspace',w,'--state-dir',state,'--id','rg-01',*args]
    start=task('start','--scope',source,'--goal','RG-01 availability','--gates','unit','--max-attempts','2','--trust-profile','local-operator-v1','--max-verification-ms','60000','--attempt-window-ms','30000','--acceptance-json',json.dumps(claim))
    driver=Path(__file__).with_name('pty-driver.py')
    with subprocess.Popen([sys.executable,driver,*start],text=True,stdin=subprocess.PIPE,stdout=subprocess.PIPE) as proc:
        screen=''; answered=False; code=None
        for line in proc.stdout:
            event=json.loads(line)
            if event['type']=='output':
                screen+=event['text']
                if not answered and '[y/N]:' in screen:
                    assert all(p in screen for p in (source,test,ref,'unit')); proc.stdin.write('{"input":"y\\n"}\n'); proc.stdin.flush(); answered=True
            elif event['type']=='exit': code=event['code']
        (logs/'approval.stdout').write_text(screen); assert proc.wait(timeout=5)==code==0 and answered and 'APPROVED' in screen
    def gate_run(label,code): return json.loads(run(label,task('run','--gate','unit','--json'),code))['result']
    red=gate_run('red',1); assert red['gateId']=='unit' and red['status']=='ACTUAL_FAIL' and red['reasonCodes']==['TEST_FAILURE'] and (red['tests']['failed'],red['tests']['passed'])==(1,4)
    old=(w/source).read_bytes(); assert old.count(b'    availableFrom = end;')==1
    (w/source).write_bytes(old.replace(b'    availableFrom = end;',b'    availableFrom = Math.max(availableFrom, end);'))
    green=gate_run('green',0); assert green['gateId']=='unit' and green['status']=='ACTUAL_PASS' and green['testExpectations']['matched']==5
    for result in (red,green):
        backend=result['execution']['backend']; assert result['execution']['cleanupConfirmed'] and backend['containerId']
        assert (backend['profile'],backend['daemonId'],backend['baseImage'])==('docker-input-image-v1',daemon,image)
    assert red['evidenceId'] and green['evidenceId'] and red['evidenceId']!=green['evidenceId'] and sha(cfg)==cfg_digest
    h=json.loads(run('handoff',task('handoff','--current-inputs','observe','--json')))
    assert h['status']=='REVIEW_INPUTS_AVAILABLE' and h['planDigest']==spec['planDigest'] and h['task']['attemptsUsed']==2
    assert h['gates'][0]['evidenceId']==green['evidenceId'] and h['gates'][0]['scopedRequiredFiles']==[{'path':source,'materializedDigest':sha(w/source)}]
    assert h['acceptance']['criteria'][0]['gates'][0]['evidenceId']==green['evidenceId'] and h['completion']=='UNAVAILABLE' and h['claimTruth']=='NOT_ESTABLISHED'
    assert sha(w/test)==before[test] and sha(w/ref)==before[ref] and sha(w/'.git/index')==before['.git/index']
    hist=json.loads(run('history-before-feedback',task('history','--json')))
    assert [r['response']['evidenceId'] for r in hist['rows']]==[red['evidenceId'],green['evidenceId']] and hist['summary']['unreviewed']==2
    assert all(r['request']['criterionIds']==['availability'] and r['operatorFeedback'] is None for r in hist['rows'])
    recorded=json.loads(run('feedback-red',task('feedback','--evidence',red['evidenceId'],'--finding','useful','--json')))
    assert recorded['attemptId']==hist['rows'][0]['request']['attemptId'] and recorded['origin']=='local-cli-unverified'
    after=json.loads(run('history-after-feedback',task('history','--json')))
    assert after['summary']=={'settled':2,'unreviewed':1,'findings':{'useful':1}} and after['revision']==hist['revision']
    assert [r['gateReview']['status'] for r in after['rows']]==['ACTUAL_FAIL','ACTUAL_PASS'] and after['rows'][1]['operatorFeedback'] is None
    lines=run('history-screen',task('history')).splitlines()
    for evidence,counts,opinion in [(red,'4/5','useful'),(green,'5/5','미기록')]:
        row, = [line for line in lines if evidence['evidenceId'] in line]
        assert all(label in row for label in (evidence['status'],'기준: availability','테스트 통과 '+counts,'운영자 의견: '+opinion))
    assert json.loads(run('handoff-after-feedback',task('handoff','--current-inputs','observe','--json')))['gates']==h['gates']
    print('installed public RG-01: untrusted draft, reviewed unit Gate FAIL -> PASS, five leaves, corrected file and evidence linked in handoff')
