"""Smoke test for the packed veyrix2 CLI on Linux and macOS. Never installs into the user's prefix."""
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
        assert 'package/dist/LICENSE' in set(tar.getnames())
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
    assert run(binary, 'harness', code=2) is not None  # the removed verifier entry is an ordinary usage error
