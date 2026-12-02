"""Opt-in package compatibility check: prior extracted release, new extracted release, new private log dir.
Uses explicit existing Docker endpoint only for config; prepare must not start Gates. No install.
"""
import json, os, shutil, subprocess, sys
from pathlib import Path
if sys.flags.optimize: raise RuntimeError('assertions required')
os.umask(0o077)
old,new,out=(Path(s).resolve(strict=True) for s in sys.argv[1:]);assert not any(out.iterdir()) and out.is_relative_to('/tmp') and old!=new
checks=[]
def prep(pkg,case,code=0,extra=(),env=None):
    p=subprocess.run(['node',pkg/'examples'/case/'prepare.mjs',*extra],capture_output=True,text=True,timeout=15,env=env);assert p.returncode==code,(p.stdout,p.stderr)
    if code: assert not p.stdout and '부분 준비 디렉터리' not in p.stderr;return p.stderr
    root=Path(p.stdout.strip()).resolve(strict=True);assert root.parent==Path('/tmp').resolve() and root.name.startswith('vh-pilot-' if case=='pilot' else 'vh-document-qa-');return root
for case in ['pilot','document-qa']:
    a,b=prep(old,case),prep(new,case)
    def capture(root):
        w=root/'workspace'; assert not list((root/'state').iterdir())
        config=(w/'.veyrix-harness/config.json').read_bytes(); files={}
        for p in w.rglob('*'):
            rel=p.relative_to(w);assert not p.is_symlink()
            if p.is_file() and rel.parts[0] not in ['.git','.veyrix-harness']: files[str(rel)]=(p.read_bytes(),p.stat().st_mode)
        index=subprocess.check_output(['/usr/bin/git','-C',w,'ls-files','-s'],env={'HOME':str(root),'PATH':'/usr/bin:/bin','GIT_CONFIG_NOSYSTEM':'1','GIT_CONFIG_GLOBAL':'/dev/null'})
        return config,files,index
    assert capture(a)==capture(b);checks.append(case+': identical config bytes, file bytes/modes and staged index, no run')
    prep(new,case,2,['--load','remote.json']);env=dict(os.environ);env.pop('VH_DOCKER_SOCKET');prep(new,case,2,env=env);checks.append(case+': arbitrary selector/absent endpoint refused')
# Modify a *new disposable copy*; do not mutate either archive, prepared workspace or verified extraction.
clone=out/'fault-package';shutil.copytree(new,clone)
for case in ['pilot','document-qa']:
    target=clone/'examples'/case/'case.json';before=target.read_bytes();target.write_bytes(before.replace(b'vh-bundled-qa-case-v1',b'vh-bundled-qa-case-v9'));assert 'pin mismatch' in prep(clone,case,2);target.write_bytes(before)
    data=json.loads(before);file=clone/'examples'/case/data['gates'][0]['test'];file.write_bytes(file.read_bytes()+b'\n');assert 'pin mismatch' in prep(clone,case,2)
    checks.append(case+': changed manifest and changed bundled test rejected before preparation')
print(json.dumps({'status':'ACTUAL_PASS','checks':checks},indent=2))
