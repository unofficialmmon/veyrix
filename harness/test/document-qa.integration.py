"""Opt-in document QA. Args: installed veyrix2 bin (or standalone package), fresh private log directory."""
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys

if sys.flags.optimize: raise RuntimeError('assertions required')
os.umask(0o077)
entry, logs = (Path(arg).absolute() for arg in sys.argv[1:])
assert logs.is_dir() and not any(logs.iterdir()) and not logs.stat().st_mode & 0o077, 'use a new private evidence directory'
node = shutil.which('node')
checks = []


def check(name, value):
    assert value, name
    checks.append(name)


def command(label, args, code=0, **kwargs):
    result = subprocess.run(args, capture_output=True, text=True, timeout=65, **kwargs)
    (logs / f'{label}.stdout').write_text(result.stdout)
    (logs / f'{label}.stderr').write_text(result.stderr)
    assert result.returncode == code, (label, result.returncode, result.stdout, result.stderr)
    return result.stdout


def sha(p):
    return 'sha256:' + hashlib.sha256(p.read_bytes()).hexdigest()


if entry.is_dir():
    package = entry.resolve(strict=True); kit = package/'examples/document-qa'
    cli = [node, package/'dist/src/cli.js']
else:
    cli = [entry, 'harness']; kit = Path(command('kit', [*cli, 'pilot', 'document-qa', '--kit']).strip())
    # Only the test-only Node permission probe needs the package read allowlist.
    package = entry.resolve(strict=True).parents[2]
root = Path(command('prepare', [node, kit / 'prepare.mjs']).strip()).resolve(strict=True)
assert root.parent == Path('/tmp').resolve() and root.name.startswith('vh-document-qa-')
w, state = root / 'workspace', root / 'state'
notice, source = w / 'notice/customer.md', w / 'source/change.json'
original = sha(notice)
fixed = [source, w / '.veyrix-harness/config.json', *sorted((w / 'test').glob('*.mjs'))]
pins = [sha(p) for p in fixed]


def task(action, *flags):
    return [*cli, 'task', action, '--workspace', w, '--state-dir', state, '--id', 'customer-notice', *flags]


start = task('start', '--goal', '점검 안내문의 서울 일시와 기능별 영향 정정', '--scope', 'notice/customer.md',
             '--gates', 'window,impact', '--max-attempts', '5', '--trust-profile', 'local-operator-v1',
             '--max-verification-ms', '120000', '--attempt-window-ms', '30000', '--acceptance-json', (kit / 'criteria.json').read_text())
driver = Path(__file__).with_name('pty-driver.py')
with subprocess.Popen([sys.executable, driver, *start], text=True, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE) as proc:
    output, answered, code = '', False, None
    for line in proc.stdout:
        event = json.loads(line)
        if event['type'] == 'output':
            output += event['text']
            if not answered and '[y/N]:' in output:
                check('approval shows notice, fixed facts and both test files', all(s in output for s in ('notice/customer.md', 'source/change.json', 'test/window.test.mjs', 'test/impact.test.mjs')))
                proc.stdin.write(json.dumps({'input':'y\n'}) + '\n'); proc.stdin.flush(); answered = True
        elif event['type'] == 'exit':
            code = event['code']
    (logs / 'approval.stdout').write_text(output)
    assert proc.wait(timeout=5) == code == 0 and answered and 'APPROVED' in output, output


def run(label, gate, status):
    r = json.loads(command(label, task('run', '--gate', gate, '--json'), {'ACTUAL_FAIL':1, 'ACTUAL_PASS':0, 'BLOCKED':2}[status]))['result']
    assert r['status'] == status and r['gateId'] == gate and r['evidenceId']
    return r


def report(label, observe=False):
    return json.loads(command(label, task('handoff', *(['--current-inputs', 'observe'] if observe else []), '--json')))


for gate in ('window','impact'):
    red = run('red-'+gate, gate, 'ACTUAL_FAIL')
    check('draft fails '+gate+' on its named assertion', red['reasonCodes']==['TEST_FAILURE'] and red['tests']['failed']==1)
rejected = report('handoff-red')
check('both rejected Gate copies identify the original document', all(g['scopedRequiredFiles']==[{'path':'notice/customer.md','materializedDigest':original}] for g in rejected['gates']))
git = ['/usr/bin/git','-c','core.hooksPath=/dev/null','-C',w]
env = dict(os.environ,GIT_CONFIG_NOSYSTEM='1',GIT_CONFIG_GLOBAL='/dev/null')
command('apply-check', [*git,'apply','--check','--',kit/'correction.patch'],env=env)
command('apply', [*git,'apply','--',kit/'correction.patch'],env=env)
check('only the customer notice changed', command('diff', [*git,'diff','--name-only','--'],env=env).strip()=='notice/customer.md' and [sha(p) for p in fixed]==pins and sha(notice)!=original)
green = {gate:run('green-'+gate, gate, 'ACTUAL_PASS')['evidenceId'] for gate in ('window','impact')}
h = report('review',True); accepted = sha(notice)
check('both referenced Gates identify the corrected notice', len(h['gates'])==2 and all(g['evidenceId']==green[g['gateId']] and g['scopedRequiredFiles']==[{'path':'notice/customer.md','materializedDigest':accepted}] for g in h['gates']))
check('both claim mappings have latest PASS, not completion', len(h['acceptance']['criteria'])==2 and all(c['recordedGateCoverage']=='ALL_LATEST_PASS' for c in h['acceptance']['criteria']) and h['status']=='REVIEW_INPUTS_AVAILABLE' and h['completion']=='UNAVAILABLE' and h['claimTruth']=='NOT_ESTABLISHED' and h['freshness']=='UNKNOWN')
(logs/'reviewed-customer.md').write_bytes(notice.read_bytes())
# Detached review in a fresh directory. Node's test-only permission flags deny reads of
# the source workspace/state: only the extracted package is on the read allowlist.
export_args = task('export-review','--current-inputs','observe')
receiver = logs/'receiver'; receiver.mkdir(mode=0o700)
payload = receiver/'packet.json'
with payload.open('xb') as output, (logs/'export.stderr').open('xb') as pin_output:
    subprocess.run(export_args, stdout=output, stderr=pin_output, check=True, timeout=65)
pin = (logs/'export.stderr').read_text().removesuffix('\n'); raw = payload.read_text()
check('sender pin covers exact bytes and packet excludes original locations, claim prose and source', pin==sha(payload) and all(x not in raw for x in (str(w),str(state),'processNonce',json.loads((kit/'criteria.json').read_text())['criteria'][0]['claim'],notice.read_text().splitlines()[0])))
reader = cli[1:] if entry.is_dir() else [entry.resolve(strict=True),'harness']
review_cli = [node,'--permission','--allow-fs-read='+str(package),*reader,'review-handoff','--expect',pin]
probe = "const fs=require('node:fs');for(const p of process.argv.slice(1)){try{fs.readdirSync(p);process.exit(3)}catch(e){if(e.code!=='ERR_ACCESS_DENIED')throw e}}console.log('DENIED')"
check('receiver test process cannot list original workspace or state root', command('receiver-read-probe',review_cli[:3]+['-e',probe,w,state],cwd=receiver,env={'HOME':str(receiver)}).strip()=='DENIED')
with payload.open('rb') as input_file:
    seen = json.loads(command('detached',review_cli,cwd=receiver,env={'HOME':str(receiver)},stdin=input_file))
check('package-only receiver sees the reviewed artifact and historical claims without workspace or session', seen['pin']==pin and seen['packet']['files']==[{'path':'notice/customer.md','materializedDigest':accepted}] and {g['gateId']:g['evidenceId'] for g in seen['packet']['gates']}==green and {c['id'] for c in seen['packet']['criteria']}=={'local-window','service-impact'} and seen['origin']=='NOT_AUTHENTICATED' and seen['evidenceRecheck']=='NOT_RUN' and seen['packet']['executionAuthority']=='NONE' and list(receiver.iterdir())==[payload])
packet = seen['packet']
check('historical claim digests and criterion-to-Gate links match the local handoff', packet['criteria'] == [
    dict(id=c['id'],claimDigest='sha256:'+hashlib.sha256(c['claim'].encode()).hexdigest(),gateIds=[g['gateId'] for g in c['gates']])
    for c in h['acceptance']['criteria']])
check('same task and contracts, no current observation or completion claim', all(packet[k]==h[k] for k in ('taskId','contractDigest','planDigest','completion','claimTruth')) and seen['currentInputs']=='NOT_OBSERVED')
with payload.open('rb') as input_file:
    denied = json.loads(command('wrong-pin',review_cli[:-1]+['sha256:'+'0'*64],2,cwd=receiver,stdin=input_file))
check('wrong receiver pin refused', denied['reasonCodes']==['REVIEW_PIN_MISMATCH'])
payload.chmod(0o644)
with payload.open('rb') as input_file:
    denied = json.loads(command('public-input',review_cli,2,cwd=receiver,stdin=input_file))
payload.chmod(0o600)
check('public input refused', denied['reasonCodes']==['PRIVATE_REVIEW_FILE_REQUIRED'])
# Deliberate post-review faults in this private copy only; no reapproval or pin refresh.
notice.write_bytes(notice.read_bytes()+b'\n'); drift = report('notice-drift',True)
check('a later edit cannot borrow either earlier file digest', drift['status']=='INCOMPLETE' and 'CURRENT_INPUTS_DIFFER' in drift['reasonCodes'] and all(g['scopedRequiredFiles'][0]['materializedDigest']==accepted!=sha(notice) for g in drift['gates']))
check('drifted notice cannot produce a new packet', command('refused-export',export_args,2)=='' and 'REVIEW_INPUTS_REQUIRED' in (logs/'refused-export.stderr').read_text())
source.write_bytes(source.read_bytes()+b'\n'); blocked=run('source-drift','impact','BLOCKED')
check('changed source-of-truth bytes block dispatch', 'TEST_INPUTS_CHANGED' in blocked['reasonCodes'] and blocked['execution'] is None and not (state/'runs'/blocked['evidenceId']/'docker-operation.json').exists())
last=report('after-block')
check('blocked Gate has no materialized digest or older-PASS fallback', next(g for g in last['gates'] if g['gateId']=='impact')['scopedRequiredFiles']==[{'path':'notice/customer.md','materializedDigest':None}])
print(json.dumps({'status':'ACTUAL_PASS','scope':'local document QA fixture; no model, publishing or external services','checks':checks,'reviewedFileDigest':accepted,'gateEvidence':green},indent=2))
