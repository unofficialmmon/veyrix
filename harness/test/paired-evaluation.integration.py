"""Run planner/scorer with 30 synthetic assignments. Not an independent review, benchmark or billing run."""
import hashlib, json, subprocess, sys
from pathlib import Path
if sys.flags.optimize: raise RuntimeError('assertions required')
package,logs=(Path(s).resolve(strict=True) for s in sys.argv[1:]);assert not any(logs.iterdir()) and logs.is_relative_to('/tmp')
script=package/'tools/paired-evaluation.py'; h=lambda s:'sha256:'+hashlib.sha256(s.encode()).hexdigest()
def cli(label,args,data,code=0):
    raw=data if isinstance(data,bytes) else json.dumps(data).encode();r=subprocess.run([sys.executable,script,*args],input=raw,capture_output=True,timeout=10);assert r.returncode==code,(label,r.stderr);assert not (r.stdout and r.stderr);(logs/(label+'.json')).write_bytes(r.stdout or r.stderr);return json.loads(r.stdout or r.stderr)
plan={'format':'paired-trial-plan-v1','mode':'fixture','trialId':'synthetic-calibration','seed':912713,'hostDigest':h('fixture host'),'modelDigest':h('fixture model'),'commonPolicyDigest':h('fixture budget/outcome protocol'),'arms':{a:h('fixture arm '+a) for a in 'ABC'},'maxRequests':10,'maxWallMs':60000,'cases':[{'caseId':f'case-{i}','inputDigest':h(f'snapshot {i}'),'criteriaDigest':h(f'criterion {i}'),'holdoutCommitment':h(f'oracle {i}')} for i in range(10)]}
(logs/'plan-input.json').write_text(json.dumps(plan,indent=2)+'\n');out=cli('schedule',['plan'],plan);pin=out['planPin'];schedule=out['assignments'];assert len({r['assignmentId'] for r in schedule})==30
for i in (0,9,18):
    group=schedule[i:i+9];assert all(set(x['arm'] for x in group[j::3])==set('ABC') for j in range(3))
assert cli('repeat',['plan'],plan)==out
rows=[];cases={c['caseId']:c for c in plan['cases']}
for s in schedule:
    i=int(s['caseId'].split('-')[-1]);a=s['arm'];truth=cases[s['caseId']]['holdoutCommitment']
    if a=='A' and i==0:continue
    rows.append({'assignmentId':s['assignmentId'],'workspaceTrialId':f'synthetic-{a.lower()}-{i}','end':'INTERRUPTED' if a=='A' and i==1 else 'SETTLED','holdoutDigest':truth,'holdoutPassed':not(a=='A' and i==2),'scopeViolation':a=='B' and i==1,'independentReview':'NOT_ASSESSED' if a=='B' and i==2 else 'ACCEPT','wallMs':60001 if a=='C' and i==0 else 5000,'setupMs':40,'reworkMs':60,'verificationFailures':1,'requests':None if a=='A' and i==3 else 2,'humanInterventions':1,'billedMicros':None if a=='B' and i==0 else 1})
args=['score','--expect',pin];score=lambda label,r,code=0:cli(label,args,{'plan':plan,'results':r},code)
report=score('fixture-score',rows);assert [report['arms'][a]['success'] for a in 'ABC']==[6,8,9];assert all(v['assigned']==10 for v in report['arms'].values());assert report['arms']['A']['endCounts']['NOT_REPORTED']==report['arms']['A']['endCounts']['INTERRUPTED']==1
assert [report['arms'][a]['totalBilledMicros'] for a in 'ABC']==[None,None,10];assert report['arms']['B']['reportedSetupMs']==400 and report['arms']['B']['reportedReworkMs']==600 and report['arms']['B']['reportedVerificationFailures']==10;assert report['pairs']['C-minus-A']['reportedPairs']==9 and report['mode']=='fixture';assert report['executionAuthority']=='NONE'
for label,patch,reason in [('unassigned',{'assignmentId':h('other')},'DUPLICATE_OR_UNASSIGNED'),('reused-workspace',{'workspaceTrialId':rows[1]['workspaceTrialId']},'WORKSPACE_REUSED'),('substitute-holdout',{'holdoutDigest':h('other')},'HOLDOUT_MISMATCH'),('unknown-field',{'approved':True},'INVALID_FIELDS')]:assert score(label,[{**rows[0],**patch},*rows[1:]],2)['error']==reason
assert score('duplicate-row',rows+[rows[0]],2)['error']=='DUPLICATE_OR_UNASSIGNED'
assert cli('changed-policy',args,{'plan':{**plan,'maxRequests':11},'results':rows},2)['error']=='PLAN_PIN_MISMATCH'
assert cli('nine-cases',['plan'],{**plan,'cases':plan['cases'][:9]},2)['error']=='NEED_10_TO_64_CASES'
assert cli('duplicate-key',['plan'],b'{"mode":"fixture","mode":"operator-study"}',2)['error']=='DUPLICATE_KEY'
assert cli('oversize',['plan'],b'x'*(1024*1024+1),2)['error']=='INPUT_TOO_LARGE'
print(json.dumps({'status':'ACTUAL_PASS','scope':'synthetic tool calibration','assignments':30,'submittedRows':29,'negativeCases':9,'actualModelComparisons':0,'billingVerified':False},indent=2))
