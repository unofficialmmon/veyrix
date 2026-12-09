"""Installation changes nothing; one explicit `veyrix2 harness log connect` registers zsh. Use disposable homes only."""
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

asset = Path(sys.argv[1]).resolve(strict=True)
mac = sys.platform == 'darwin'
with tempfile.TemporaryDirectory(prefix='veyrix-auto-') as tmp:
    root = Path(tmp).resolve(); home, prefix, hosts, project = [root / p for p in ('home', "prefix with 'quote", 'hosts', 'project')]
    for p in (home,prefix,hosts,project): p.mkdir(mode=0o700)
    # Pin the exact same Node version in a private path, independent of runner/toolcache ownership.
    shutil.copy2(shutil.which('node'), hosts/'node'); (hosts/'node').chmod(0o700)
    npm = shutil.which('npm'); rc = home/'.zshrc'
    env = {k:v for k,v in os.environ.items() if k in ('npm_config_cache','npm_config_offline','npm_config_logs_dir')}
    env.update(HOME=str(home), ZDOTDIR=str(home), PATH=os.pathsep.join(map(str,(hosts,prefix/'bin', '/usr/bin','/bin'))), GIT_CONFIG_GLOBAL='/dev/null', GIT_CONFIG_NOSYSTEM='1')
    def run(*args, extra=None, ok=True):
        r = subprocess.run(args,cwd=project,env={**env,**(extra or {})},capture_output=True,text=True,timeout=120)
        if ok: assert r.returncode==0,(r.returncode,r.stdout,r.stderr)
        return r
    def install(artifact=asset, to=prefix, extra=None):
        return run(npm,'install','-g','--prefix',to,'--no-audit','--no-fund',artifact,extra=extra)
    def shell(cmd): # actual startup; no explicit source/eval. Linux uses Bash as a startup-file fixture.
        return run('/bin/zsh','-dic',cmd) if mac else run('/bin/bash','--noprofile','--rcfile',rc,'-ic',cmd)
    def launch(host):
        r=shell(host)
        try: return json.loads(r.stdout.strip().splitlines()[-1]) # distro interactive startup banners may precede the fixture
        except ValueError as e: raise AssertionError((host,r.stdout[:500],r.stderr[-500:])) from e
    def disconnect(ok=True): return run('veyrix2','harness','log','disconnect',ok=ok)
    def connect(ok=True, bin='veyrix2'): return run(bin,'harness','log','connect',ok=ok)
    for host in ('pi','codex','claude'):
        p=hosts/host; p.write_text('#!/usr/bin/env node\nconsole.log(JSON.stringify([process.argv.slice(2),process.env.VEYRIX_ASSIST_LAUNCH||null,process.env.VEYRIX_ASSIST_EXCERPTS||null]))\n'); p.chmod(0o700)
    if len(sys.argv)>2: install(artifact=Path(sys.argv[2]).resolve(strict=True)) # actual prior release if available
    install(); assert not rc.exists() # installing is not consent
    # The retired opt-in variable with scripts allowed still changes nothing: the package has no install script.
    run(npm,'install','-g','--prefix',prefix,'--foreground-scripts','--allow-scripts=file:'+str(asset),'--no-audit','--no-fund',asset,extra={'VEYRIX_INSTALL_ASSIST':'zsh'}); assert not rc.exists()
    assert 'postinstall' not in json.loads((prefix/'lib'/'node_modules'/'veyrix-cli'/'package.json').read_text()).get('scripts',{})
    for host in ('pi','codex','claude'): assert launch(host)==[[],None,None]
    # A source checkout (not an installed package) must not be pinned into the startup file.
    checkout=root/'checkout'; shutil.copytree(prefix/'lib'/'node_modules'/'veyrix-cli',checkout/'cli',symlinks=True)
    r=run('node',str(checkout/'cli'/'tools'/'session-log.mjs'),'connect',ok=False); assert r.returncode!=0 and 'PACKAGED_INSTALL_REQUIRED' in r.stderr and not rc.exists(),(r.stdout,r.stderr)
    assert 'REGISTERED' in connect().stdout; assert rc.stat().st_mode & 0o777 == 0o600
    assert not (home/'.veyrix-session-log').exists() # installation didn't start a host
    for host in ('pi','codex','claude'):
        args,session,excerpts=launch(host); assert session and excerpts=='0',(host,args,session,excerpts)
        if host=='pi': assert args[0]=='-e' and Path(args[1]).is_file()
        elif host=='claude': assert set(json.loads(args[1])['hooks'])=={'UserPromptSubmit','PreToolUse','PostToolUse','Stop'}
        else: assert args[::2]==['-c']*4 and all(v.startswith('hooks.') for v in args[1::2])
    history=json.loads(run('veyrix2','harness','log','history','--json').stdout); assert len(history['rows'])==3 and history['verification']=='NOT_RUN'
    # Follow the registered Claude fixture's actual hook commands through to a review row.
    original_host=(hosts/'claude').read_bytes()
    (hosts/'claude').write_text('#!'+sys.executable+'''\nimport json,shlex,subprocess,sys,uuid
hook=json.loads(sys.argv[2])['hooks']; event={'session_id':str(uuid.uuid4()),'prompt_id':str(uuid.uuid4())}
for name,payload in [('UserPromptSubmit',{'prompt':'Review only'}),('PreToolUse',{'tool_name':'Edit','tool_use_id':'probe'}),('Stop',{'last_assistant_message':'Fixture reply'})]:
    cmd=shlex.split(hook[name][0]['hooks'][0]['command']); out=subprocess.check_output(cmd,input=json.dumps(dict(event,hook_event_name=name,**payload)),text=True)
    if name=='PreToolUse': assert json.loads(out)['hookSpecificOutput']['permissionDecision']=='deny'
''')
    shell('claude'); turn,=json.loads(run('veyrix2','harness','log','review','--json').stdout)['rows']
    assert turn['scope']=='REVIEW_ONLY' and turn['tools'][0]['decision']=='DENY_REQUESTED' and turn['stopObserved']
    assert turn['request'] is None and turn['reply'] is None # default privacy even with hooks firing
    (hosts/'claude').write_bytes(original_host)
    registered=rc.read_bytes(); assert 'ALREADY_REGISTERED' in connect().stdout and rc.read_bytes()==registered
    install(); assert rc.read_bytes()==registered # reinstalling neither rewrites nor removes the block
    other=root/'other-prefix'; other.mkdir(mode=0o700); install(to=other)
    moved=connect(bin=str(other/'bin'/'veyrix2'))
    assert 'REGISTERED' in moved.stdout and rc.read_bytes().count(b'# >>> veyrix2 managed zsh assist')==1
    assert Path(launch('pi')[0][1]).is_relative_to(other) # old prefix still on PATH; new binding is pinned
    assert 'DISCONNECTED' in disconnect().stdout and not rc.exists(); assert launch('claude')==[[],None,None]
    # Real upgrade scenario: old activation plus unrelated custom definitions, no trailing newline.
    before=b'eval "$(veyrix2 harness log shell)"\nalias claude="echo kept-alias"\nfunction codex { echo kept-function; }'
    rc.write_bytes(before); rc.chmod(0o640); connect()
    assert launch('pi')[1]; assert shell('claude').stdout.strip().endswith('kept-alias') and shell('codex').stdout.strip().endswith('kept-function')
    extra=b'\n# user added this later\n'; rc.write_bytes(rc.read_bytes()+extra); disconnect()
    assert rc.read_bytes()==before+extra and rc.stat().st_mode & 0o777==0o640 and launch('pi')==[[],None,None]
    # A modified/duplicate/foreign managed stanza must not be rewritten or removed.
    rc.write_bytes(registered.replace(b'--installed-assist',b'--customized')); old=rc.read_bytes(); assert disconnect(False).returncode!=0 and rc.read_bytes()==old
    rc.write_bytes(registered+registered); assert disconnect(False).returncode!=0 and rc.read_bytes()==registered+registered
    rc.write_bytes(registered); rc.chmod(0o666); assert disconnect(False).returncode!=0 and rc.read_bytes()==registered; rc.chmod(0o600)
    hard=home/'other-rc'; os.link(rc,hard); assert disconnect(False).returncode!=0 and hard.read_bytes()==registered; hard.unlink()
    assert run('veyrix2','harness','log','disconnect',extra={'ZDOTDIR':str(project)},ok=False).returncode!=0 and rc.read_bytes()==registered
    secret=home/'unrelated'; secret.write_text('untouched'); rc.unlink(); rc.symlink_to(secret)
    r=connect(ok=False); assert r.returncode!=0 and rc.is_symlink() and secret.read_text()=='untouched'
    assert not any(project.iterdir()) and not any((home/x).exists() for x in ('.codex','.claude','.pi'))
    print(json.dumps({'package':asset.name,'sha256':hashlib.sha256(asset.read_bytes()).hexdigest(),'node':run('node','-v').stdout.strip(),'shell':'zsh' if mac else 'bash-startup-fixture','connected':3,'fixtureReview':turn['tools'][0]['decision'],'reinstall':'idempotent','disconnect':'restored','codexTrust':'untouched'}))
