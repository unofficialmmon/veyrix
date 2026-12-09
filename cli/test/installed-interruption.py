"""Linux install test: lose the native Gate's parent, then hand off without replay."""
import hashlib
import json
import os
from pathlib import Path
import pty
import select
import signal
import subprocess
import sys
import tempfile
import time

if sys.flags.optimize:
    raise RuntimeError('assertions required')
binary = Path(sys.argv[1]).absolute()
with tempfile.TemporaryDirectory(prefix='veyrix-interrupt-') as tmp:
    root = Path(tmp); workspace = root/'workspace'; state = root/'private state'; home = root/'home'
    workspace.mkdir(); home.mkdir(); (workspace/'.veyrix-harness').mkdir()
    env = dict(PATH=os.environ['PATH'], HOME=str(home), GIT_CONFIG_GLOBAL='/dev/null', GIT_CONFIG_NOSYSTEM='1', LANG='C.UTF-8')
    where = ['--workspace', workspace, '--state-dir', state]
    def task(action, *args):
        return [binary, 'harness', 'task', action, *where, '--id', 'interrupt', *args]
    def run(argv, code=0, stderr_json=None):
        p = subprocess.run(argv, cwd=workspace, env=env, capture_output=True, text=True, timeout=60)
        assert p.returncode == code, (p.returncode, p.stdout[-1024:], p.stderr[-1024:])
        if stderr_json is not None: assert json.loads(p.stderr) == stderr_json
        return p.stdout
    def snapshot():
        # Include names, modes and file bytes (not access times) in both private trees.
        return {p.relative_to(root): (p.stat().st_mode, hashlib.sha256(p.read_bytes()).digest() if p.is_file() else None)
                for parent in (workspace, state) for p in parent.rglob('*')}

    # This disposable native Gate records a test-only witness outside the observed workspace.
    # It exits on release or on its own deadline, even after its parent has been killed.
    (workspace/'gate.mjs').write_text("""import {appendFileSync,existsSync,statSync} from 'node:fs';
appendFileSync('../calls','x');
if (statSync('../calls').size === 2) {
  const end=Date.now()+30000;
  const timer=setInterval(()=>{if (existsSync('../release') || Date.now()>=end) clearInterval(timer)},25);
}
""")
    gate = dict(kind='command', claimKind='check', executable='node', argv=['gate.mjs'], cwd='.', env={}, envPassthrough=[],
                home='temp', parser='exit-code-v1', timeoutMs=30000, maxOutputBytes=1024, waivable=False)
    cfg = dict(schemaVersion=1, recordType='verifier-config', projectId='interrupt', gates={'unit':gate},
               execution={'trustedProjectCode':True,'requiredControls':[]},
               snapshot=dict(profile='workspace-inputs-v2', readPaths=['.'], excludePaths=[], dependencyRoots=[], outputPaths=[]))
    (workspace/'.veyrix-harness/config.json').write_text(json.dumps(cfg))
    run(['git','init','-q','--object-format=sha1','--template=']); run(['git','add','--','gate.mjs'])
    args = task('start','--goal','test interrupted handoff','--gates','unit','--max-attempts','3',
                '--run-binding','task-gate-run-v1','--trust-profile','local-operator-v1','--max-verification-ms','90000','--attempt-window-ms','30000')
    master, slave = pty.openpty()
    with subprocess.Popen(args, cwd=workspace, env=env, stdin=slave, stdout=slave, stderr=slave) as approval:
        os.close(slave)
        try:
            screen=b''; deadline=time.monotonic()+60
            while b'[y/N]:' not in screen and time.monotonic()<deadline and approval.poll() is None:
                if select.select([master],[],[],0.2)[0]: screen += os.read(master,8192)
            assert all(s in screen for s in [b'[y/N]:',b'task-gate-run-v1',b'local-operator-v1',str(workspace).encode(),str(state).encode()])
            os.write(master,b'y\n'); assert approval.wait(timeout=60)==0
        finally:
            if approval.poll() is None: approval.kill()
            os.close(master)

    first = json.loads(run(task('run','--json'))); assert first['result']['status']=='ACTUAL_PASS'
    with subprocess.Popen(task('run','--json'), cwd=workspace, env=env, stdout=subprocess.DEVNULL) as parent:
        try:
            deadline=time.monotonic()+60
            while (root/'calls').read_bytes()==b'x' and time.monotonic()<deadline and parent.poll() is None: time.sleep(.025)
            assert (root/'calls').read_bytes()==b'xx' and parent.poll() is None
            parent.kill(); assert parent.wait(timeout=10)==-signal.SIGKILL
        finally:
            (root/'release').touch()
            if parent.poll() is None: parent.kill()

    before=snapshot(); h=json.loads(run(task('handoff','--current-inputs','observe','--json')))
    assert h['status']=='INCOMPLETE' and h['task']['phase']=='OPERATION_PENDING' and h['task']['attemptsUsed']==2
    assert h['completion']=='UNAVAILABLE' and h['claimTruth']=='NOT_ESTABLISHED' and h['currentInputs']['capturedAt'] is None
    previous=first['result']['evidenceId']; assert h['gates'][0]['status']=='ACTUAL_PASS' and h['gates'][0]['evidenceId']==previous
    hint=h['pendingInvestigation']; assert hint['basis']=='MATCHED_GATE_RESERVATION' and hint['target']['command']=='diagnose'
    rid=hint['target']['runId']; assert rid not in (previous,h['task']['pendingGateAttempt'])
    history=json.loads(run(task('history','--json'))); assert history['summary']=={'settled':1,'unreviewed':1,'findings':{}}
    assert history['pending']['attemptId']==h['task']['pendingGateAttempt'] and history['rows'][0]['response']['evidenceId']==previous
    for pending_id in (rid,history['pending']['attemptId']):
        assert json.loads(run(task('feedback','--evidence',pending_id,'--finding','useful','--json'),code=2))['reasonCodes']==['FEEDBACK_REQUIRES_SETTLED_EVIDENCE']
    human=run(task('handoff')); assert 'OPERATION_PENDING' in human and previous in human
    line='veyrix2 harness diagnose --id '+rid+' --workspace "${WORKSPACE:?}" --state-dir "${STATE_DIR:?}"'
    assert line in human.splitlines()
    diagnosis=json.loads(run([binary,'harness','diagnose',*where,'--id',rid]))
    assert diagnosis['evidence']['state']=='ABSENT' and diagnosis['effectReview']==dict(state='EFFECT_UNRESOLVED',basis='RUN_NOT_SETTLED',recoveryAuthority='NONE')
    assert diagnosis['ownerLiveness']=='UNKNOWN' and diagnosis['backendObservation']['state']=='NOT_RUN'
    assert run(task('export-review','--current-inputs','observe'),code=2,stderr_json=['PENDING_REVIEW_NOT_PORTABLE'])==''
    assert snapshot()==before
    refused=json.loads(run(task('run','--json'),code=2)); assert refused['reasonCodes']==['TASK_BUSY_OR_UNRECONCILED']
    assert snapshot()==before and (root/'calls').read_bytes()==b'xx'
    print('installed interrupted handoff: previous PASS distinct, effect unresolved, no replay or state/workspace changes')
