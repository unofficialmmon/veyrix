"""Opt-in packaged CLI pilot against an explicit existing rootless Docker endpoint.

Args: installed veyrix2 bin (or prior standalone package directory), empty private evidence directory.
No original workspace, model, package install or interactive user required. PTY replies are synthetic.
"""
import json
import os
from pathlib import Path
import subprocess
import sys

if sys.flags.optimize: raise RuntimeError('assertions required')
os.umask(0o077)
target, log_dir = sys.argv[1:]
entry, logs = Path(target).absolute(), Path(log_dir).resolve(strict=True)
assert logs.is_dir() and not any(logs.iterdir()) and not logs.stat().st_mode & 0o077
node = 'node'  # Use the selected runtime on PATH; do not require a separate `which` program.
checks = []


def command(label, args, code=0, **kwargs):
    result = subprocess.run(args, text=True, capture_output=True, timeout=65, **kwargs)
    (logs / f'{label}.stdout').write_text(result.stdout)
    (logs / f'{label}.stderr').write_text(result.stderr)
    assert result.returncode == code, (label, result.returncode, result.stdout, result.stderr)
    return result.stdout


def check(name, predicate):
    assert predicate, name
    checks.append(name)


if entry.is_dir():  # Retain the standalone release comparison.
    cli = [node, entry / 'dist/src/cli.js']; kit = entry / 'examples/pilot'
else:
    cli = [entry, 'harness']; kit = Path(command('kit', [*cli, 'pilot', '--kit']).strip())
root = Path(command('prepare', [node, kit / 'prepare.mjs']).strip())
assert root.parent == Path('/tmp').resolve() and root.name.startswith('vh-pilot-') and root.is_dir()
workspace, state = root / 'workspace', root / 'state'
(logs / 'fixture-path.txt').write_text(f'{root}\n')
config = workspace / '.veyrix-harness/config.json'
remove_test = workspace / 'test/cart-remove.test.mjs'
update_test = workspace / 'test/cart-update.test.mjs'
source = workspace / 'src/cart.mjs'
pins_before = (config.read_bytes(), remove_test.read_bytes(), update_test.read_bytes())
source_before = source.read_bytes()


def task(action, *args, id='cart-pilot'):
    return [*cli, 'task', action, '--workspace', workspace, '--state-dir', state, '--id', id, *args]


def task_json(label, code, action, *args, id='cart-pilot'):
    return json.loads(command(label, task(action, *args, '--json', id=id), code))


def approve(label, answer, code, *args):
    driver = Path(__file__).with_name('pty-driver.py').resolve(strict=True)
    with subprocess.Popen([sys.executable, driver, *task(*args)], stdin=subprocess.PIPE,
                          stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True) as p:
        output, replied, exit_status = '', False, None
        for line in p.stdout:
            event = json.loads(line)
            if event['type'] == 'output':
                output += event['text']
                if not replied and '[y/N]:' in output:
                    p.stdin.write(json.dumps({'input': answer + '\n'}) + '\n')
                    p.stdin.flush()
                    replied = True
            if event['type'] == 'exit':
                exit_status = event['code']
                break
        (logs / f'{label}.stdout').write_text(output)
        (logs / f'{label}.stderr').write_text(p.stderr.read())
        assert p.wait(timeout=5) == 0 and replied and exit_status == code, output
    for item in ('remove-zero', 'positive-quantity', 'test/cart-remove.test.mjs', 'test/cart-update.test.mjs'):
        assert item in output, item
    return output


def report(label, *args):
    return task_json(label, 0, 'handoff', *args)


floor = task_json('missing-required-gate', 2, 'create', '--goal', 'must not omit a Gate',
                  '--gates', 'remove-zero', id='omit-floor')
check('minimum named/pinned Gate omission rejected', floor['reasonCodes'] == ['REQUIRED_TASK_GATES_MISSING'])
acceptance = {'profile': 'test-gate-claims-v1', 'criteria': [
    {'id': 'zero-removes', 'claim': '수량 0은 기존 항목을 제거한다', 'gateIds': ['remove-zero']},
    {'id': 'positive-stable', 'claim': '양수 수량 추가와 변경은 유지한다', 'gateIds': ['positive-quantity']},
]}
start = ['start', '--goal', '수량 0은 기존 항목을 제거하고 양수 동작은 유지한다', '--scope', 'src',
         '--gates', 'remove-zero,positive-quantity', '--max-attempts', '6', '--trust-profile', 'local-operator-v1',
         '--max-verification-ms', '120000', '--attempt-window-ms', '30000', '--acceptance-json', json.dumps(acceptance)]
check('piped agreement rejected without starting a task',
      'INTERACTIVE_TTY_REQUIRED' in command('piped-start', task(*start), 2, input='y\n'))
check('TTY refusal leaves a draft', 'APPROVAL_CANCELLED' in approve('declined', 'n', 2, *start))
check('declined draft has no Gate attempt', report('draft')['task']['attemptsUsed'] == 0)
check('TTY approval makes no execution reservation', 'APPROVED' in approve('approved', 'y', 0, 'approve')
      and report('approved-no-run')['task']['attemptsUsed'] == 0)


def gate(label, name, code, status):
    result = task_json(label, code, 'run', '--gate', name)['result']
    check(label, result['status'] == status and result['gateId'] == name and bool(result['evidenceId']))
    return result


red = gate('red-remove', 'remove-zero', 1, 'ACTUAL_FAIL')
check('red comes from the assertion (1 fail, 1 pass)', red['reasonCodes'] == ['TEST_FAILURE']
      and red['tests']['failed'] == red['tests']['passed'] == 1)
base_positive = gate('base-positive', 'positive-quantity', 0, 'ACTUAL_PASS')
git = ['/usr/bin/git', '-c', 'core.hooksPath=/dev/null', '-C', workspace]
git_env = dict(os.environ, GIT_CONFIG_NOSYSTEM='1', GIT_CONFIG_GLOBAL='/dev/null')
command('patch-check', [*git, 'apply', '--check', '--', kit / 'repair.patch'], env=git_env)
command('patch-apply', [*git, 'apply', '--', kit / 'repair.patch'], env=git_env)
diff = command('patch-diff', [*git, 'diff', '--'], env=git_env)
check('patch changes only src/cart.mjs; fixed tests/config unchanged', source_before != source.read_bytes()
      and diff.startswith('diff --git a/src/cart.mjs b/src/cart.mjs\n') and diff.count('diff --git') == 1
      and pins_before == (config.read_bytes(), remove_test.read_bytes(), update_test.read_bytes()))
fixed_remove = gate('fixed-remove', 'remove-zero', 0, 'ACTUAL_PASS')
mixed = report('handoff-mixed', '--current-inputs', 'observe')
check('two PASS records from different inputs remain incomplete', mixed['status'] == 'INCOMPLETE'
      and {g['status'] for g in mixed['gates']} == {'ACTUAL_PASS'} and 'GATES_USED_DIFFERENT_INPUTS' in mixed['reasonCodes'])
fixed_positive = gate('fixed-positive', 'positive-quantity', 0, 'ACTUAL_PASS')
record_only = report('handoff-record-only')
check('default handoff is record-only', record_only['status'] == 'INCOMPLETE'
      and 'CURRENT_INPUTS_NOT_REQUESTED' in record_only['reasonCodes'])
final = report('handoff-final', '--current-inputs', 'observe')
check('verified input comparison prepares review, not completion', final['status'] == 'REVIEW_INPUTS_AVAILABLE'
      and final['executionInputAgreement'] == 'MATCHED_RECORDED_INPUTS' and final['currentInputs']['comparison'] == 'MATCHED_OBSERVATIONS'
      and final['claimTruth'] == 'NOT_ESTABLISHED' and final['completion'] == 'UNAVAILABLE' and final['freshness'] == 'UNKNOWN'
      and final['task']['attemptsUsed'] == 4 and final['currentInputs']['outsideScopeChanges'] == []
      and final['barriers'] == {'taskOperation': False, 'workspace': 'ABSENT', 'session': 'ABSENT'}
      and all(g['testExpectationState'] == 'SATISFIED' for g in final['gates']))
text = command('handoff-final-text', task('handoff', '--current-inputs', 'observe'))
if not entry.is_dir():
    lines = text.splitlines()
    for criterion, result in zip(acceptance['criteria'], (fixed_remove, fixed_positive), strict=True):
        header = f'  {criterion["id"]}: "{criterion["claim"]}" — ALL_LATEST_PASS'
        i = lines.index(header)
        check('text links ' + criterion['id'] + ' to its post-edit Gate result',
              lines[i + 1].startswith(f'    {result["gateId"]}: ACTUAL_PASS; 기록 {result["evidenceId"]};')
              and 'claimTruth NOT_ESTABLISHED' in text)

# Fault injection only into this disposable fixture after preserving the final report.
# Even the non-selected Gate's test bytes remain pinned.
with update_test.open('ab') as out:
    out.write(b'\n// drift injected by pilot-release.integration.py\n')
drift = gate('pinned-test-drift', 'remove-zero', 2, 'BLOCKED')
check('test drift blocks before the Docker journal or Gate execution', drift['execution'] is None
      and 'TEST_INPUTS_CHANGED' in drift['reasonCodes']
      and not (state / 'runs' / drift['evidenceId'] / 'docker-operation.json').exists())
update_test.write_bytes(pins_before[2])
check('restoring bytes does not fall back to an older PASS', 'LATEST_GATE_NOT_PASS' in
      report('handoff-after-block', '--current-inputs', 'observe')['reasonCodes'])

runs = (red, base_positive, fixed_remove, fixed_positive)
backend = json.loads(pins_before[0])['execution']['backend']
check('each executed Gate used the selected daemon and base image, not the native runner',
      all(r['execution']['cleanupScope'] == 'owned-docker-resources-only' and r['execution']['cleanupConfirmed']
          and r['execution']['backend']['profile'] == backend['profile']
          and r['execution']['backend']['daemonId'] == backend['daemonId']
          and r['execution']['backend']['baseImage'] == backend['image'] for r in runs))
check('handoff refers to both post-edit evidence records',
      {g['gateId']: g['evidenceId'] for g in final['gates']} == {r['gateId']: r['evidenceId'] for r in (fixed_remove, fixed_positive)})
ids = [r['evidenceId'] for r in runs]
print(json.dumps({'status': 'ACTUAL_PASS', 'scope': 'packaged CLI + fixture Docker; operator patch, no model',
                  'checkCount': len(checks), 'checks': checks, 'dockerExecutionEvidenceIds': ids}, indent=2))
