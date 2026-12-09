"""Install a finished .tgz outside the checkout; use only veyrix2 and fixture hosts."""
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

asset, = map(Path, sys.argv[1:]); asset = asset.resolve(strict=True)
shell = {'darwin':'/bin/zsh', 'linux':'/bin/bash'}[sys.platform]
with tempfile.TemporaryDirectory(prefix='veyrix-install-') as tmp:
    root = Path(tmp); home, prefix, project, hosts = [root/d for d in ('home','prefix','project','hosts')]
    for d in (home,prefix,project,hosts): d.mkdir(mode=0o700)
    env = {k:v for k,v in os.environ.items() if k in ('PATH','npm_config_cache','npm_config_logs_dir','npm_config_offline')}
    env.update(HOME=str(home), ZDOTDIR=str(home), GIT_CONFIG_GLOBAL='/dev/null', GIT_CONFIG_NOSYSTEM='1')
    def run(*args, code=0):
        r = subprocess.run(args, cwd=project, env=env, capture_output=True, text=True, timeout=120)
        assert r.returncode == code, (code,r.returncode,r.stdout,r.stderr)
        return r.stdout
    run('npm','install','--global','--prefix',prefix,'--ignore-scripts','--no-audit','--no-fund',asset)
    assert sorted(x.name for x in (prefix/'bin').iterdir()) == ['veyrix2']
    assert not (home/'.veyrix-session-log').exists() and not (home/'.zshrc').exists()
    node = Path(shutil.which('node')).resolve(); (hosts/'node').symlink_to(node)
    env['PATH'] = os.pathsep.join(map(str,(hosts,prefix/'bin', '/usr/bin', '/bin')))
    version = run('veyrix2','--version').strip(); assert asset.name == f'veyrix-cli-{version}.tgz'
    assert isinstance(json.loads(run('veyrix2','status','--json')),dict)
    journal = ('veyrix2','harness','log'); history = lambda: json.loads(run(*journal,'history','--json'))
    assert history()['rows'] == []
    for i,name in enumerate(('pi','codex','claude')):
        host = hosts/name; host.write_text(f'#!/bin/sh\nprintf "%s\\n" "$1"\nexit {i}\n'); host.chmod(0o700)
        assert run(shell,'-fc',f'eval "$(veyrix2 harness log shell)"; {name} "fixture input"',code=i) == 'fixture input\n'
    run(shell,'-fc','eval "$(veyrix2 harness log shell)"; command codex --version',code=1)
    rows = history()['rows']; assert len(rows) == 3 and {r['host']:r['exitCode'] for r in rows} == {'pi':0,'codex':1,'claude':2}
    run(*journal,'feedback',rows[0]['id'],'rework'); h=history()
    assert h['summary']['findings']['rework'] == 1 and h['verification'] == 'NOT_RUN'
    # Native shell passes only session-local options to bare hosts. This checks quoting
    # and environment on the actual OS shell; the separate host fixtures exercise the real APIs.
    for name in ('pi','codex','claude'):
        (hosts/name).write_text('#!/usr/bin/env node\nconsole.log(JSON.stringify([process.argv.slice(2),!!process.env.VEYRIX_ASSIST_LAUNCH,process.env.VEYRIX_ASSIST_EXCERPTS]))\n')
        setup='eval "$(veyrix2 harness log shell --assist --excerpts)"; '
        args,linked,excerpts=json.loads(run(shell,'-fc',setup+name));assert linked and excerpts=='1'
        if name=='pi': assert args[0]=='-e' and Path(args[1]).is_file()
        elif name=='claude': assert args[0]=='--settings' and set(json.loads(args[1])['hooks'])=={'UserPromptSubmit','PreToolUse','PostToolUse','Stop'}
        else: assert args[::2]==['-c']*4 and all(v.startswith('hooks.') for v in args[1::2])
        assert json.loads(run(shell,'-fc',setup+name+' --version'))==[['--version'],False,None]
    if sys.platform == 'darwin': run('veyrix2','harness','inspect',code=2)
    run(sys.executable,Path(__file__).with_name('session-log-tty.py').resolve(),*journal)
    assert not any(project.iterdir()) and not (home/'.zshrc').exists()
    print(json.dumps({'version':version,'platform':sys.platform,'shell':shell,'node':run('node','-v').strip(),
                      'sha256':hashlib.sha256(asset.read_bytes()).hexdigest(),'installedSessions':len(rows),'terminalFeedback':'ok'}))
