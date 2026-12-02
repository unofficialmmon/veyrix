"""Operator-approved disposable native-room -> real Docker, using synthetic editor executables.
Run through test/run-work-session.sh. No production project, home or external model.
"""
import hashlib,json,os,pty,re,select,shutil,subprocess,sys,time
from pathlib import Path

if not __debug__: raise RuntimeError('assertions required')
assert os.getuid()==0 and Path('/proc/self/uid_map').read_text().split()[::2]==['0','1']
assert {x.split(':')[0].strip() for x in Path('/proc/net/dev').read_text().splitlines()[2:]}=={'lo'}
base=Path(os.environ['VH_WORK_TEST']).resolve(strict=True);assert base.parent==Path('/tmp') and base.name.startswith('vh-work-test-') and not any(base.iterdir())
cli=Path(sys.argv[1]).resolve(strict=True);node=shutil.which('node');project=base/'project';profile=base/'profile 한글 [1]';state=base/'state';bins=base/'bin'
for d in [bins,project,project/'src',project/'test',project/'.veyrix-harness']:d.mkdir()
for name in ['a','b']:(project/f'src/{name}.mjs').write_text(f'export default "{name}";\n')
test=project/'test/pair.test.mjs';test.write_text('import test from "node:test";import assert from "node:assert/strict";import a from "../src/a.mjs";import b from "../src/b.mjs";test("pair",()=>assert.equal(a+b,"AB"));\n')
for name in ['claude','codex','opencode','pi']:
    p=bins/name;p.write_text('''#!/bin/sh
set -eu
[ "$PWD" != "$ORIGINAL" ] && [ -f src/a.mjs ] && [ -f src/b.mjs ] && [ -f test/pair.test.mjs ] || exit 55
case "$ROOM_ACTION" in
  red) printf 'export default "A";\\n' > src/a.mjs;;
  green) printf 'export default "B";\\n' > src/b.mjs;;
  two) printf 'export default "a";\\n' > src/a.mjs; printf 'export default "b";\\n' > src/b.mjs;;
  fail) printf 'invalid' > src/b.mjs; exit 1;;
  extra) printf 'extra' > extra.txt;;
  context) chmod u+w test/pair.test.mjs; printf 'empty' > test/pair.test.mjs;;
  noop) :;;
  *) exit 56;;
esac
''');p.chmod(0o700)
env={**os.environ,'PATH':f'{bins}:'+os.environ['PATH'],'ORIGINAL':str(project)}
v=[node,str(cli)];rd=lambda p:json.loads(p.read_bytes());scope='src/a.mjs,src/b.mjs'
config=json.loads(subprocess.check_output([*v,'work','config','--workspace',project,'--id','pair','--scope',scope,'--test','test/pair.test.mjs','--leaf','pair','--docker-client','/home/lunardev/bin/docker','--docker-socket','/run/user/1000/docker.sock','--daemon-id','0efdea95-2506-4231-bb39-af9ede79d0ac'],env=env));assert not config['execution']['trustedProjectCode'];config['execution']['trustedProjectCode']=True;config['gates']['also']=dict(config['gates']['unit']);(project/'.veyrix-harness/config.json').write_text(json.dumps(config));
for args in [['init','-q','--object-format=sha1','--template='],['add','--','src','test']]:subprocess.run(['/usr/bin/git','-c','core.hooksPath=/dev/null',*args],cwd=project,env=env,check=True)
def tty(args,*,action='',approve=False):
    m,s=pty.openpty();p=subprocess.Popen(args,cwd=project,env={**env,'ROOM_ACTION':action},stdin=s,stdout=s,stderr=s,start_new_session=True);os.close(s);out=b'';sent=False
    try:
        until=time.monotonic()+90
        while time.monotonic()<until:
            if select.select([m],[],[],.2)[0]:
                try:b=os.read(m,8192)
                except OSError:break
                if not b:break
                out+=b
                if approve and not sent and b'[y/N]:' in out:os.write(m,b'y\n');sent=True
        else:raise RuntimeError('PTY timeout')
        rc=p.wait(timeout=3);assert not approve or sent, out[-700:];return rc,out.decode(errors='replace')
    finally:
        os.close(m)
        if p.poll() is None:p.kill();p.wait()
rc,out=tty([*v,'work','init','--id','pair','--workspace',project,'--profile',profile,'--state-dir',state,'--goal','Repair both modules','--scope',scope,'--context','test/pair.test.mjs','--max-attempts','8','--attempt-window-ms','20000','--max-verification-ms','160000'],approve=True);assert rc==0,out
pin='sha256:'+hashlib.sha256((profile/'binding.json').read_bytes()).hexdigest();assert pin in out
# A user alias must survive activation; flags at the bound root must never fall through to native execution.
rc,out=tty(['/bin/bash','--noprofile','--norc','-ic',f'alias pi=false; source "{profile}/activate.bash"; rc=$?; alias pi; exit $rc']);assert rc==2 and 'Existing pi alias/function' in out and 'false' in out,out
rc,out=tty(['/bin/bash','--noprofile','--norc','-ic',f'source "{profile}/activate.bash" && pi --version']);assert rc==2 and 'Managed launch takes no arguments' in out,out
rc,out=tty(['/bin/bash','--noprofile','--norc','-ic',f'source "{profile}/activate.bash" && cd src && pi']);assert rc==55,out
assert list(profile.glob('*.json'))==[profile/'binding.json']
history=[node,str(cli.parents[2]/'tools/gate-history.mjs'),str(project),str(state),'pair',rd(profile/'binding.json')['contractDigest']]
assert json.loads(subprocess.check_output(history,env=env))['recordedAttempts']==[]
results=[]
for name,action,code in [('pi','noop',0),('claude','fail',2),('codex','context',2),('opencode','extra',2),('claude','red',1),('codex','green',0),('pi','two',1)]:
    old={p for p in profile.glob('*.json')};before=[p.read_bytes() for p in sorted((project/'src').iterdir())];rc,out=tty(['/bin/bash','--noprofile','--norc','-ic',f'source "{profile}/activate.bash" && {name}'],action=action);assert rc==code,(action,rc,out[-1600:]);report,=set(profile.glob('*.json'))-old;j=rd(report);after=[p.read_bytes() for p in sorted((project/'src').iterdir())]
    if action in ('red','green','two'):
        assert [x['gateId'] for x in j['matchedGateRuns']]==['unit','also'];assert all(x['status']==('ACTUAL_PASS' if code==0 else 'ACTUAL_FAIL') for x in j['matchedGateRuns']);assert len(j['confirmedWrites'])==(2 if action=='two' else 1) and before!=after
    else:assert before==after and not j['matchedGateRuns'] and not j['confirmedWrites']
    results.append(dict(host=name,case=action,code=rc,outcome=j['outcome'],gates=j['matchedGateRuns']))
# External original-file drift cannot be silently treated as the next approved preimage.
(project/'src/a.mjs').write_text('external\n');rc,out=tty([*v,'work','open','--profile',profile,'--expect',pin,'--host','claude'],action='red');assert rc==2 and 'ROOM_ORIGINAL_CHANGED' in out,out[-1000:];assert (project/'src/a.mjs').read_text()=='external\n'
# Profile and executable substitution are checked before admission or editor launch.
rc,out=tty([*v,'work','open','--profile',profile,'--expect','sha256:'+'0'*64,'--host','pi']);assert rc==2 and 'WORK_PROFILE_CHANGED' in out,out
with (bins/'pi').open('a') as f:f.write('# drift\n')
rc,out=tty([*v,'work','open','--profile',profile,'--expect',pin,'--host','pi']);assert rc==2 and 'WORK_HOST_CHANGED' in out,out
s=json.loads(subprocess.check_output([*v,'task','status','--id','pair','--workspace',project,'--state-dir',state,'--json'],env=env));assert s['coding']['mutationsUsed']==4 and s['attemptsUsed']==6 and not s['operationPending'] and s['local']['admission'] is None
# History reads completed task-bound records, not host reports or the now-drifted workspace.
assert history[-1]==s['contractDigest']
j=json.loads(subprocess.check_output(history,env=env));rows=j['recordedAttempts'];gates=[g for case in results for g in case['gates']]
assert [(x['evidenceId'],x['gateId'],x['status']) for x in rows]==[(x['evidenceId'],x['gateId'],x['status']) for x in gates]
assert [x['tests']['failed'] for x in rows]==[1,1,0,0,1,1] and j['currentInputs']=='NOT_OBSERVED'
assert all('log' not in x and 'failureExcerpt' not in x for x in rows)
bad=subprocess.run(history[:-1]+['sha256:'+'0'*64],env=env,capture_output=True);assert bad.returncode==2 and not bad.stdout and json.loads(bad.stderr)['error']=='CONTRACT_BINDING_MISMATCH'
# An unreadable historical owner must suppress the entire report, not shorten the denominator.
corrupt=base/'corrupt-copy';shutil.copytree(state,corrupt);(corrupt/'runs'/rows[-1]['evidenceId']/'task-run-owner.json').write_text('{}')
bad=subprocess.run(history[:3]+[str(corrupt)]+history[4:],env=env,capture_output=True);assert bad.returncode==2 and not bad.stdout and json.loads(bad.stderr)['error']
print(json.dumps({'scope':'synthetic operators/editors; real Bash routing, task guard and Docker','cases':results,'attempts':s['attemptsUsed'],'mutations':s['coding']['mutationsUsed'],'externalDrift':'BLOCKED','completion':s['completion']},indent=2))
