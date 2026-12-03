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
    # The optional runtime can be absent without changing the ordinary CLI route.
    staged.rename(root/'detached-harness')
    assert run(binary, '--version').decode().strip() == manifest['version']
    assert json.loads(run(binary, 'status', '--json'))
    harness('--help', code=2)
    skill = Path('skills/demo/SKILL.md')
    source = root/'library'/skill; source.parent.mkdir(parents=True)
    source.write_text('---\nname: demo\ndescription: Test fixture\n---\n')
    conflict = project/'.agents'/skill; conflict.parent.mkdir(parents=True); conflict.write_text('not owned\n')
    preview = json.loads(run(binary, 'apply', '--library', root/'library', '--skill', 'demo', '--mode', 'work', '--json', code=3))
    assert preview['blocked'] and conflict.read_text() == 'not owned\n'
    print('installed bin, TTY, Gate results, report, fd 3, optional runtime and CLI conflict: OK')
