"""Packaged CLI, synthetic review only. No private map/plan passed as grader input."""
import copy
import hashlib
import json
from pathlib import Path
import subprocess
import sys
import unittest

script=Path(sys.argv.pop(1)).resolve(strict=True)/'tools/paired-evaluation.py'

def sha(text):return 'sha256:'+hashlib.sha256(text.encode()).hexdigest()

def call(action,value,expect=None,error=None):
    p=subprocess.run([sys.executable,'-I','-B',str(script),action,*(['--expect',expect] if expect else [])],
                     input=json.dumps(value),text=True,capture_output=True,timeout=5)
    if error:
        if (p.returncode,p.stdout,json.loads(p.stderr))!=(2,'',{'error':error}):raise AssertionError((action,p.stdout,p.stderr))
        return
    if p.returncode or p.stderr:raise AssertionError((action,p.returncode,p.stderr))
    return json.loads(p.stdout)

class BlindReview(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        # Two arms may produce the same bytes. Neither grade nor assignment may be deduplicated by artifact hash.
        inputs={};cases=[]
        for i in range(10):
            criterion=f'Total must equal {i}.';inputs[sha(criterion)]=criterion
            cases.append(dict(caseId=f'case-{i}',criteriaDigest=sha(criterion),inputDigest=sha(f'input {i}'),holdoutCommitment=sha(f'holdout {i}')))
        cls.plan=dict(format='paired-trial-plan-v1',mode='fixture',trialId='private-study',seed=91,hostDigest=sha('host'),modelDigest=sha('model'),commonPolicyDigest=sha('policy'),arms={a:sha(a) for a in 'ABC'},maxRequests=5,maxWallMs=1000,cases=cases)
        out=call('plan',cls.plan);cls.planpin=out['planPin'];cls.assigned=out['assignments'];artifacts=[];cls.rows=[]
        for a in cls.assigned:
            i=int(a['caseId'].split('-')[-1]);arm=a['arm'];aid=a['assignmentId'];answer='Total: '+str(i+int(arm=='B'));artifact=sha(answer);inputs[artifact]=answer
            if i==0 and arm in 'AC':artifact=None
            artifacts.append({'assignmentId':aid,'artifactDigest':artifact})
            if i==0 and arm=='C':continue
            cls.rows.append(dict(assignmentId=aid,artifactDigest=artifact,workspaceTrialId=f'{arm.lower()}-{i}',end='BLOCKED' if artifact is None else 'SETTLED',holdoutDigest=cases[i]['holdoutCommitment'],holdoutPassed=True,scopeViolation=False,wallMs=100,setupMs=5,reworkMs=0,verificationFailures=0,requests=1,humanInterventions=0,billedMicros=None))
        cls.artifacts=artifacts
        initialized=call('blind-init',dict(plan=cls.plan,artifacts=artifacts),cls.planpin);cls.kit=initialized['kit'];cls.kitpin=initialized['kitPin'];cls.exported=call('blind-export',dict(plan=cls.plan,kit=cls.kit),cls.kitpin)
        grader="""import sys,json,hashlib
batch,inputs=json.load(sys.stdin);grades=[]
for item in batch['packet']['items']:
    artifact,criterion=(inputs[item[k]] for k in ('artifactDigest','criteriaDigest'))
    for k,v in [('artifactDigest',artifact),('criteriaDigest',criterion)]:
        if item[k]!='sha256:'+hashlib.sha256(v.encode()).hexdigest():raise ValueError('bad fixture')
    expected='Total: '+criterion.split()[-1][:-1];grades.append(dict(item,decision='ACCEPT' if expected==artifact else 'REJECT'))
print(json.dumps({'batchPin':batch['batchPin'],'grades':grades[::-1]}))"""
        needed={i[k] for i in cls.exported['packet']['items'] for k in ('artifactDigest','criteriaDigest')}
        cls.grading=json.loads(subprocess.run([sys.executable,'-I','-S','-c',grader],input=json.dumps([cls.exported,{k:inputs[k] for k in needed}]),text=True,capture_output=True,timeout=5,check=True).stdout)

    def data(self):return copy.deepcopy(dict(plan=self.plan,kit=self.kit,grading=self.grading,results=self.rows))

    def test_blinded_projection_and_private_join(self):
        public=self.exported;self.assertEqual(set(public),{'packet','batchPin'});pkt=public['packet'];self.assertEqual(set(pkt),{'format','mode','items'});self.assertEqual(len(pkt['items']),28)
        for item in pkt['items']:self.assertEqual(set(item),{'reviewId','artifactDigest','criteriaDigest'})
        ids=[item['reviewId'] for item in pkt['items']];self.assertEqual(ids,sorted(set(ids)));self.assertFalse(any(a['assignmentId'] in json.dumps(public) for a in self.assigned))
        d=self.data();r=call('blind-score',d,self.kitpin);self.assertEqual([r['arms'][a]['success'] for a in 'ABC'],[9,0,9]);self.assertEqual(r['arms']['A']['endCounts']['BLOCKED'],1);self.assertEqual(r['arms']['C']['endCounts']['NOT_REPORTED'],1);self.assertEqual(r['independence'],'NOT_VERIFIED');self.assertEqual(r['grading']['receivedGrades'],28)
        d['grading']['grades']=[];r=call('blind-score',d,self.kitpin);self.assertTrue(all(v['success']==0 and v['assigned']==10 for v in r['arms'].values()));self.assertEqual(r['grading']['ungradedArtifacts'],28)

    def test_frozen_roster_and_stale_batch(self):
        req=dict(plan=self.plan,artifacts=self.artifacts);call('blind-init',dict(req,artifacts=self.artifacts[:-1]),self.planpin,'INCOMPLETE_ROSTER');call('blind-init',req,sha('wrong plan'),'PLAN_PIN_MISMATCH')
        req2=copy.deepcopy(req);req2['artifacts'][-1]=req2['artifacts'][0];call('blind-init',req2,self.planpin,'DUPLICATE_OR_UNASSIGNED')
        new=call('blind-init',req,self.planpin);self.assertNotEqual(new['kitPin'],self.kitpin);d=self.data();d['kit']=new['kit'];call('blind-score',d,self.kitpin,'KIT_PIN_MISMATCH');call('blind-score',d,new['kitPin'],'GRADING_BATCH_MISMATCH')
        d=self.data();d['plan']['seed']+=1;call('blind-score',d,self.kitpin,'GRADING_PLAN_MISMATCH')

    def test_verdict_and_result_refusals(self):
        for key,v,code in [('artifactDigest',sha('substitution'),'GRADING_INPUT_MISMATCH'),('criteriaDigest',sha('other'),'GRADING_INPUT_MISMATCH'),('reviewId','0'*32,'UNASSIGNED_REVIEW'),('decision','APPROVE','INVALID_REVIEW'),('arm','B','INVALID_FIELDS')]:
            with self.subTest(key=key):
                d=self.data();d['grading']['grades'][0][key]=v;call('blind-score',d,self.kitpin,code)
        d=self.data();d['grading']['grades'][-1]=d['grading']['grades'][0];call('blind-score',d,self.kitpin,'DUPLICATE_GRADE')
        for key,v,code in [('artifactDigest',sha('other'),'RESULT_ARTIFACT_MISMATCH'),('independentReview','ACCEPT','INVALID_BLIND_RESULT')]:
            d=self.data();d['results'][0][key]=v;call('blind-score',d,self.kitpin,code)
        d=self.data();d['results']=[r for r in d['results'] if r['artifactDigest'] is None];call('blind-score',d,self.kitpin,'ARTIFACT_WITHOUT_RESULT')

if __name__=='__main__':unittest.main()
