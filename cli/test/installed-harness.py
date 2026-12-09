"""Linux/Node 24.15.0 smoke test for `npm run build:integrated`. Never installs into the user's prefix."""
import hashlib
import json
import os
import pty
import select
import signal
import subprocess
import sys
import tarfile
import tempfile
import time
from pathlib import Path

cli = Path(__file__).resolve().parents[1]
with tempfile.TemporaryDirectory(prefix='veyrix-pack-') as work:
    root = Path(work)
    home, project, prefix = (root / p for p in ['home', 'project', 'prefix'])
    home.mkdir(); project.mkdir()
    env = {k: v for k, v in os.environ.items() if k in ('PATH', 'npm_config_cache', 'npm_config_offline', 'npm_config_logs_dir', 'LANG')}
    env.update(HOME=str(home), VEYRIX_HOME=str(home/'.veyrix'), VEYRIX_USER_HOME=str(home), GIT_CONFIG_GLOBAL='/dev/null', GIT_CONFIG_NOSYSTEM='1', TERM='xterm-256color', CI='0')

    def run(*argv, cwd=project, code=0, **kwargs):
        p = subprocess.run(argv, cwd=cwd, env=env, capture_output=True, timeout=120, **kwargs)
        assert p.returncode == code, (argv, p.returncode, p.stdout[-1024:], p.stderr[-1024:])
        return p.stdout

    if sys.argv[1:]:
        asset, = sys.argv[1:]; tarball = Path(asset).resolve(strict=True)
    else:
        run('npm', 'pack', '--ignore-scripts', '--pack-destination', root, cwd=cli)
        tarball, = root.glob('*.tgz')
    with tarfile.open(tarball) as tar:
        manifest = json.load(tar.extractfile('package/package.json'))
        assert manifest['bin'] == {'veyrix2': 'dist/src/cli.js'}
        assert {'package/tools/session-log.mjs','package/dist/LICENSE'} <= set(tar.getnames())
        assert not any('/node_modules/' in p or '/test/' in p and not '/examples/' in p for p in tar.getnames())
    run('npm', 'install', '--global', '--prefix', prefix, '--ignore-scripts', '--no-audit', '--no-fund', tarball)
    binary = prefix/'bin/veyrix2'
    assert list((prefix/'bin').iterdir()) == [binary]
    assert run(binary, '--version').decode().strip() == manifest['version']
    assert run(binary) and json.loads(run(binary, 'status', '--json'))

    master, slave = pty.openpty()
    with subprocess.Popen([binary], cwd=project, env=env, stdin=slave, stdout=slave, stderr=slave) as tui:
        os.close(slave)
        try:
            deadline = time.monotonic() + 12; screen = b''
            while time.monotonic() < deadline and 'Veyrix 설정'.encode() not in screen:
                if select.select([master], [], [], 0.2)[0]:
                    screen += os.read(master, 8192)
            assert 'Veyrix 설정'.encode() in screen, screen[-1024:]
        finally:
            tui.send_signal(signal.SIGTERM); os.close(master)

    def harness(*args, **kwargs): return run(binary, 'harness', *args, **kwargs)
    assert b'Veyrix Harness' in harness('--help')
    assert json.loads(harness('--version', code=2))['reasonCodes'] == ['USAGE_INSPECT_VERIFY_REPORT']
    installed = binary.resolve().parents[2]
    staged = installed/'dist/harness'
    # Discover the installed guide and kit from an unrelated cwd. No Docker or project needed.
    before = set(project.iterdir()); kit = Path(harness('pilot', '--kit').decode().strip())
    assert kit == staged/'examples/pilot' and (kit/'prepare.mjs').is_file() and (kit/'repair.patch').is_file()
    assert harness('pilot') == harness('pilot', '--help') == (staged/'PILOT.md').read_bytes()
    assert json.loads(harness('pilot', '--kit', '--yes', code=2))['reasonCodes'] == ['INVALID_CLI_ARGUMENTS']
    doc_kit = Path(harness('pilot', 'document-qa', '--kit').decode().strip())
    assert doc_kit == staged/'examples/document-qa' and (doc_kit/'criteria.json').is_file() and (doc_kit/'correction.patch').is_file()
    assert harness('pilot', 'document-qa') == harness('pilot', 'document-qa', '--help') == (staged/'DOCUMENT_QA.md').read_bytes()
    assert harness('review-handoff', '--help') == (staged/'DETACHED_REVIEW.md').read_bytes()
    for args in [('pilot', '../document-qa'), ('pilot', 'document-qa', '--kit', '--yes'), ('review-handoff', '--help', '--expect', 'ignored')]:
        assert json.loads(harness(*args, code=2))['reasonCodes'] == ['INVALID_CLI_ARGUMENTS']
    assert set(project.iterdir()) == before
    # Probe from outside the project, with no socket or Docker executable to call.
    assert b'draft-config --workspace' in harness('draft-config', '--help')
    w = root/'existing'; (w/'src').mkdir(parents=True); (w/'test').mkdir()
    marker = root/'executed'
    (w/'src/only.js').write_text('export const x=1;')
    selected = w/'test/only.test.js'
    selected.write_text(f"import fs from 'node:fs';fs.writeFileSync({json.dumps(str(marker))},'ran');\ntest('selected',()=>{{}});\n")
    ref = w/'TASK.md'; ref.write_bytes(b'\xef\xbb\xbfreviewed\r\n')
    run('git','init','-q','--object-format=sha1','--template=',cwd=w)
    run('git','-c','core.hooksPath=/dev/null','add','--','src','test','TASK.md',cwd=w)
    def snapshot():
        return [(p.relative_to(w),p.stat().st_mode,p.read_bytes() if p.is_file() else None) for p in sorted(w.rglob('*'))]
    initial = snapshot()
    args = ('draft-config','--workspace',w,'--docker-client',root/'no-client','--docker-socket',root/'no-socket','--daemon-id','uncontacted','--reference','TASK.md')
    draft = json.loads(harness(*args))
    assert draft['execution']['trustedProjectCode'] is False and draft['snapshot']['requiredFiles']==['src/only.js','test/only.test.js','TASK.md']
    gate = draft['gates']['unit']
    assert gate['testInputs']['files']==[{'path':p.relative_to(w).as_posix(),'digest':'sha256:'+hashlib.sha256(p.read_bytes()).hexdigest()} for p in (selected,ref)]
    assert gate['testExpectations']['requiredPaths']==[['selected']] and gate['argv']==['--test','--test-reporter=tap','test/only.test.js']
    with open('/dev/full','wb') as full:
        failed = subprocess.run([binary,'harness',*args],cwd=project,env=env,stdout=full,stderr=subprocess.PIPE,timeout=15)
    assert failed.returncode==2 and json.loads(failed.stderr)['reasonCodes']==['DRAFT_OUTPUT_FAILED']
    denied = subprocess.run([binary,'harness',*args[:-1],'../secret'],cwd=project,env=env,capture_output=True,timeout=15)
    assert denied.returncode==2 and denied.stdout==b'' and json.loads(denied.stderr)['reasonCodes']==['UNSUPPORTED_DRAFT_REFERENCE']
    assert snapshot()==initial and not marker.exists()
    print('installed draft: matching byte pins, no execution or workspace changes, output failure distinguished',flush=True)
    assert (staged/'dist/pi/extension.js').is_file() and (staged/'tools/file-candidate.py').is_file()
    run('node', '--input-type=module', '-e', '''
      const root = process.argv[1];
      const {localProfileDigest} = await import(root + '/dist/harness/dist/src/local-profile.js');
      if (!(await localProfileDigest('pi-cli')).startsWith('sha256:')) throw Error('profile digest');
      const {checkCodingWorkspace} = await import(root + '/dist/harness/dist/src/coding-policy.js');
      try { await checkCodingWorkspace(root + '/dist/src'); throw Error('allowed installed CLI'); }
      catch (e) { if (e.code !== 'CODING_SELF_MODIFICATION_UNSUPPORTED') throw e; }
    ''', installed)
    config = json.loads((staged/'examples/verifier-config.json').read_bytes()); config['execution']['trustedProjectCode'] = True
    (project/'.veyrix-harness').mkdir(); (project/'.veyrix-harness/config.json').write_text(json.dumps(config))
    (project/'test').mkdir(); target = project/'test/unit.test.mjs'
    target.write_text("import test from 'node:test'; test('case', () => {});\n")
    plan = json.loads(harness('inspect')); assert plan['workspace'] == str(project)
    state = root/'evidence'
    master, slave = pty.openpty()
    with subprocess.Popen([binary, 'harness', 'run', '--state-dir', state], cwd=project, env=env,
                          stdin=slave, stdout=slave, stderr=slave) as guided:
        os.close(slave)
        try:
            deadline = time.monotonic() + 12; screen = b''
            while time.monotonic() < deadline and '실행할까요?'.encode() not in screen:
                if select.select([master], [], [], 0.2)[0]:
                    screen += os.read(master, 8192)
            assert '실행할까요?'.encode() in screen, screen[-1024:]
            guided.send_signal(signal.SIGINT)
            assert guided.wait(timeout=10) == 2 and not state.exists()
        finally:
            if guided.poll() is None: guided.kill()
            os.close(master)
    for code, status in [(2, 'BLOCKED'), (0, 'ACTUAL_PASS'), (1, 'ACTUAL_FAIL')]:
        if code == 1: target.write_text("import test from 'node:test'; test('case', () => {throw Error('fixture failure')});\n")
        approve = [] if code == 2 else ['--approve', plan['planDigest']]
        result = json.loads(harness('verify', '--gate', 'node-unit', '--state-dir', state, *approve, code=code))
        assert result['status'] == status and result['completion'] == 'UNAVAILABLE'
        report = json.loads(harness('report', '--state-dir', state, '--id', result['evidenceId']))
        assert report == result
        print(json.dumps({'exit':code,'status':status,'reasonCodes':result['reasonCodes']}), flush=True)

    # A private regular file on fd 3 must reach review-suggestion. An empty packet
    # fails its pin *after* both inputs were admitted; a missing fd fails earlier.
    packet, suggestion = root/'packet', root/'suggestion'
    for f in (packet, suggestion): f.touch(mode=0o600)
    expect = 'sha256:' + hashlib.sha256(b'nonempty').hexdigest()
    with packet.open('rb') as stdin:
        result = json.loads(harness('review-suggestion', '--expect', expect, stdin=stdin, code=2))
        assert result['reasonCodes'] == ['PRIVATE_SUGGESTION_FILE_REQUIRED']
    result = json.loads(run('sh', '-c', 'exec "$1" harness review-suggestion --expect "$2" <"$3" 3<"$4"', 'sh', binary, expect, packet, suggestion, code=2))
    assert result['reasonCodes'] == ['REVIEW_PIN_MISMATCH']
    print(run(sys.executable, Path(__file__).with_name('installed-interruption.py'), binary).decode().strip(), flush=True)
    # The optional runtime can be absent without changing the ordinary CLI route.
    staged.rename(root/'detached-harness')
    journal = json.loads(harness('log', 'history', '--json'))
    assert journal['rows']==[] and journal['verification']=='NOT_RUN' and not (home/'.veyrix-session-log').exists()
    assert run(binary, '--version').decode().strip() == manifest['version']
    assert json.loads(run(binary, 'status', '--json'))
    harness('--help', code=2)
    skill = Path('skills/demo/SKILL.md')
    source = root/'library'/skill; source.parent.mkdir(parents=True)
    source.write_text('---\nname: demo\ndescription: Test fixture\n---\n')
    conflict = project/'.agents'/skill; conflict.parent.mkdir(parents=True); conflict.write_text('not owned\n')
    preview = json.loads(run(binary, 'apply', '--library', root/'library', '--skill', 'demo', '--mode', 'work', '--json', code=3))
    assert preview['blocked'] and conflict.read_text() == 'not owned\n'
    print('installed bin, bundled pilot, TTY, Gate results, report, fd 3, optional runtime and CLI conflict: OK')
