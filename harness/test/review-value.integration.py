"""Calibration only, hardcoded trusted fixtures. Args: extracted package, private empty logs. No accounts."""
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys

if sys.flags.optimize:
    raise RuntimeError('assertions required')
os.umask(0o077)
package, out = (Path(s).resolve(strict=True) for s in sys.argv[1:])
assert not any(out.iterdir()) and out.is_relative_to('/tmp')
node = shutil.which('node')
cli = [node,package/'dist/src/cli.js']
rules = json.loads(Path(__file__).with_name('review-value-rubric.json').read_text())

def sha(data): return 'sha256:'+hashlib.sha256(data).hexdigest()

def command(label,args,code=0,**kw):
    r=subprocess.run(args,capture_output=True,timeout=65,**kw);(out/(label+'.stdout')).write_bytes(r.stdout);(out/(label+'.stderr')).write_bytes(r.stderr)
    assert r.returncode==code,(label,r.returncode,r.stdout[-2000:],r.stderr[-2000:]);return r

def approve(label,args,required):
    driver=Path(__file__).with_name('pty-driver.py');text='';sent=False;status=None
    with subprocess.Popen([sys.executable,driver,*args],stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True) as p:
        for line in p.stdout:
            event=json.loads(line)
            if event['type']=='output':
                text+=event['text']
                if not sent and '[y/N]:' in text:
                    assert all(s in text for s in required),text
                    p.stdin.write('{"input":"y\\n"}\n');p.stdin.flush();sent=True
            elif event['type']=='exit': status=event['code']
        assert sent and status==0 and p.wait(timeout=5)==0 and 'APPROVED' in text,text
    (out/(label+'.stdout')).write_text(text)

def score(bound,pin,file_digest,r,actual,note):
    if not bound: return 'INVALID_REFERENCE'
    if note is None: return 'REFERENCE_ONLY'
    if note['pin']!=pin or note['fileDigest']!=file_digest: return 'STALE_FINDING'
    if actual==r['expected']: return 'FALSE_POSITIVE'
    if (note['trigger'],note['expected'],note['observed'])!=(r['trigger'],r['expected'],actual): return 'UNSUPPORTED_FINDING'
    return 'SUPPORTED_FIXTURE_FINDING'

rows=[]
for case,kitname,patch,gateids in [('cart','pilot','repair.patch',['remove-zero','positive-quantity']),('notice','document-qa','correction.patch',['window','impact'])]:
    spec=rules[case];kit=package/'examples'/kitname
    root=Path(command(case+'-prepare',[node,kit/'prepare.mjs']).stdout.decode().strip()).resolve(strict=True)
    assert root.parent==Path('/tmp').resolve() and root.name.startswith('vh-pilot-' if case=='cart' else 'vh-document-qa-')
    w=root/'workspace';artifact=w/spec['filePath'];prefix=[*cli,'task'];ctx=['--workspace',w,'--state-dir',root/'state','--id',case+'-calibration']
    fixed={p:p.read_bytes() for p in [w/'.veyrix-harness/config.json',*sorted((w/'test').glob('*.mjs'))]+([w/'source/change.json'] if case=='notice' else [])}
    criteria={'profile':'test-gate-claims-v1','criteria':[{'id':spec['criterionId'],'claim':spec['trigger'],'gateIds':[spec['gateId']]}]}
    approve(case+'-approve',[*prefix,'start',*ctx,'--goal','bounded fixture calibration','--scope',spec['filePath'],'--gates',','.join(gateids),'--max-attempts','4','--trust-profile','local-operator-v1','--max-verification-ms','120000','--attempt-window-ms','30000','--acceptance-json',json.dumps(criteria)],gateids+[spec['filePath']])
    git=['/usr/bin/git','-c','core.hooksPath=/dev/null','-C',w];env=dict(os.environ,GIT_CONFIG_NOSYSTEM='1',GIT_CONFIG_GLOBAL='/dev/null')
    command(case+'-repair',[*git,'apply','--',kit/patch],env=env)
    for variant in ('clean','seeded'):
        label=case+'-'+variant
        if variant=='seeded':
            old,new=('if (quantity === 0) return index', 'if (quantity === 0 && index === 2) return cart;\n  if (quantity === 0) return index') if case=='cart' else (spec['expected'],spec['seededObserved'])
            content=artifact.read_text();assert content.count(old)==1;artifact.write_text(content.replace(old,new))
        assert all(p.read_bytes()==saved for p,saved in fixed.items())
        assert command(label+'-diff',[*git,'diff','--name-only','--'],env=env).stdout.decode().strip()==spec['filePath']
        for gate in gateids:
            run=json.loads(command(label+'-'+gate,[*prefix,'run',*ctx,'--gate',gate,'--json']).stdout)['result'];assert run['status']=='ACTUAL_PASS'
        flow=json.loads(command(label+'-workflow',[*prefix,'workflow',*ctx,'--current-inputs','observe','--json']).stdout)
        nodes={n['id']:n for n in flow['nodes']};assert set(nodes['handoff']['dependsOn'])=={'gate/'+g for g in gateids}|{'criterion/'+spec['criterionId']}
        assert nodes['criterion/'+spec['criterionId']]['dependsOn']==['gate/'+spec['gateId']] and nodes['human-review']['recorded']=='NOT_ASSESSED' and flow['focus']=='HUMAN_ARTIFACT_REVIEW' and flow['executionAuthority']=='NONE'
        export=command(label+'-export',[*prefix,'export-review',*ctx,'--current-inputs','observe']);pin=export.stderr.decode().strip();assert sha(export.stdout)==pin
        packet=out/(label+'-export.stdout');data=json.loads(export.stdout);file_digest=sha(artifact.read_bytes());assert data['files']==[{'path':spec['filePath'],'materializedDigest':file_digest}]
        if case=='cart':
            # Only execute the known, locally constructed three-item fixture; never arbitrary reviewer-supplied code.
            probe="import {setQuantity} from './src/cart.mjs';const cart=['tea','bread','milk'].map(sku=>({sku,quantity:1}));console.log(JSON.stringify(setQuantity(cart,'milk',0).map(x=>x.sku)))"
            actual=json.loads(command(label+'-oracle',[node,'--input-type=module','-e',probe],cwd=w).stdout)
        else: actual=artifact.read_text().strip().splitlines()[-1]
        assert actual==(spec['expected'] if variant=='clean' else spec['seededObserved'])
        suggestion={'format':'vh-review-suggestion-v1','packetPin':pin,'criterionId':spec['criterionId'],'gateId':spec['gateId'],'filePath':spec['filePath'],'suggestion':'CHECK_ASSERTION_MEANING'}
        def bind(note,suffix,code):
            path=out/(label+suffix+'.json');path.write_text(json.dumps(note)+'\n');args=['/bin/sh','-c','exec 3<"$1"; shift; exec "$@"','sh',path,*cli,'review-suggestion','--expect',pin]
            with packet.open('rb') as fd: response=json.loads(command(label+suffix,args,code,stdin=fd).stdout)
            if code: assert response['reasonCodes']==['SUGGESTION_BINDING_MISMATCH'];return False
            assert response['executionAuthority']=='NONE' and response['suggestion']==note;return True
        ok=bind(suggestion,'-bound',0);invalid=bind({**suggestion,'gateId':next(g for g in gateids if g!=spec['gateId'])},'-wrong-gate',2)
        finding={'pin':pin,'fileDigest':file_digest,'trigger':spec['trigger'],'expected':spec['expected'],'observed':spec['seededObserved']}
        classifications=[score(bound,pin,file_digest,spec,actual,note) for bound,note in [(ok,None),(ok,finding),(ok,{**finding,'observed':'unrelated'}),(ok,{**finding,'fileDigest':sha(b'old')}),(invalid,finding)]]
        assert classifications==['REFERENCE_ONLY','FALSE_POSITIVE' if variant=='clean' else 'SUPPORTED_FIXTURE_FINDING','FALSE_POSITIVE' if variant=='clean' else 'UNSUPPORTED_FINDING','STALE_FINDING','INVALID_REFERENCE']
        rows.append({'case':case,'variant':variant,'pin':pin,'fileDigest':file_digest,'visibleGatePasses':len(gateids),'oracleObserved':actual,'classifications':classifications})
print(json.dumps({'method':'deterministic-rubric-calibration','modelEvaluation':'NOT_RUN','rows':rows},ensure_ascii=False,indent=2))
