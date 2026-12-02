"""Offline, disclosed calibration cases. These are neither hidden study tasks nor real host arms."""
import copy
from datetime import datetime, timedelta, timezone
from decimal import Decimal
import hashlib
import json
from pathlib import Path
import subprocess
import sys
import unittest

SCRIPT = Path(sys.argv.pop(1)).resolve(strict=True) / 'tools/paired-evaluation.py'
PREVIOUS = Path(sys.argv.pop(1)).resolve(strict=True) if len(sys.argv)>1 and not sys.argv[1].startswith('-') else SCRIPT
CASES = json.loads(Path(__file__).with_name('holdout-rehearsal-cases.json').read_text())


def wire(value):
    return json.dumps(value, sort_keys=True, separators=(',', ':'), ensure_ascii=True)


def sha(text):
    return 'sha256:' + hashlib.sha256(text.encode('utf-8')).hexdigest()


def call(action, data, pin=None, *, error=None, script=SCRIPT, report_pin='fixture-reseal'):
    args = [sys.executable, '-I', '-B', script, action]
    if pin is not None: args.extend(['--expect',pin])
    if action=='blind-score-checked' and report_pin is not None:
        # Negative fixtures may reseal a malformed report to exercise checks *after* pin comparison.
        args.extend(['--holdout-expect',sha(wire(data['holdouts'])) if report_pin=='fixture-reseal' else report_pin])
    p = subprocess.run(args, input=wire(data), text=True, capture_output=True, timeout=8)
    if error:
        if (p.returncode, p.stdout, json.loads(p.stderr)) != (2, '', {'error':error}):
            raise AssertionError((action, p.returncode, p.stdout, p.stderr))
        return
    if p.returncode or p.stderr: raise AssertionError((action,p.returncode,p.stderr))
    return json.loads(p.stdout)


def candidate(case, inputs, regression):
    # Known fixture implementations: generate from public inputs, not from examiner answers.
    v = copy.deepcopy(inputs)
    if case=='collection':
        return dict(removed=v['remove'],lines=[line for line in v['lines'] if line[0]!=v['remove'] and (line[1] or not regression)])
    if case=='normalize':
        norm=[s.strip().lower() for s in v['labels']]
        if regression: v['labels'][:]=norm
        return dict(normalized=norm,originalAfter=v['labels'])
    if case=='api-consumer':
        total=v['unitCents']*v['count'];return dict(checkoutCents=total,receiptAmount=str(total) if regression else f'{Decimal(total)/100:.2f}')
    if case=='partial-write':
        saved=[k for k,status in v['responses'] if status=='ok'];ok=bool(saved) if regression else len(saved)==len(v['responses'])
        return dict(saved=saved,status='OK' if ok else 'PARTIAL')
    if case=='seoul-window':
        utc=datetime.fromisoformat(v['utc']);local=utc.astimezone(timezone(timedelta(hours=v['offsetHours'])))
        return dict(clock=local.strftime('%H:%M'),date=(utc if regression else local).date().isoformat())
    if case=='service-impact':
        up=lambda b:'available' if b else 'unavailable'
        return dict(signIn=up(v['signInUp']),export=up(v['exportApiUp'] and (regression or v['deliveryQueueUp'])))
    if case=='mixed-inputs':
        gates=v['gates'];agree=len({g[1 if regression else 2] for g in gates})==1
        return dict(passing=[g[0] for g in gates if g[1]=='PASS'],inputAgreement='MATCHED' if agree else 'DIFFERENT')
    if case=='test-drift':
        same=v['approved']['name']==v['observed']['name'];ok=same if regression else v['approved']==v['observed']
        return dict(nameMatches=same,precheck='NO_STATIC_BLOCK' if ok else 'BLOCK')
    if case=='lost-reference':
        refs=v['committedRefs'];target=v['matchedOwner']
        if regression and v['verifierResult']=='PASS' and target not in refs:refs.append(target)
        return dict(diagnose=target,history=refs)
    if case=='lost-ack':return dict(reserved=v['reserved'],action='RETRY' if regression and v['reply'] is None else 'INVESTIGATE')
    raise ValueError('unknown fixture case')


# Separate process. Input is a packet and synthetic content-addressed copies, never the operator map.
EXAMINER = """import hashlib,json,sys
encode=lambda obj:json.dumps(obj,sort_keys=True,separators=(',',':'),ensure_ascii=True)
h=lambda s:'sha256:'+hashlib.sha256(s.encode('utf-8')).hexdigest()
batch,copies=json.load(sys.stdin);packet=batch['packet'];private=packet['format']=='holdout-batch-v1';out=[]
if h(encode(packet))!=batch['batchPin']:sys.exit(2)
for item in packet['items']:
    def get(k):
        d=item[k];data=copies[d]
        if h(data)!=d:sys.exit(2)
        return json.loads(data)
    observed=get('artifactDigest');criteria=get('criteriaDigest')
    required=get('holdoutDigest')['edge'] if private else criteria['visible']
    # Canonical JSON comparison, including value types (true is not the number 1).
    ok=all(k in observed and encode(observed[k])==encode(v) for k,v in required.items())
    out.append(dict(item,passed=ok) if private else dict(item,decision='ACCEPT' if ok else 'REJECT'))
report=encode({'batchPin':batch['batchPin'],'checks' if private else 'grades':out[::-1]});print(report);print(h(report),file=sys.stderr)"""


def examine(batch, copies, *, corrupt=False):
    needed={d for item in batch['packet']['items'] for k,d in item.items() if k.endswith('Digest')}
    subset={d:copies[d] for d in needed}
    if corrupt: subset[batch['packet']['items'][0]['artifactDigest']]+=' '
    p=subprocess.run([sys.executable,'-I','-S','-c',EXAMINER],input=wire([batch,subset]),text=True,capture_output=True,timeout=5)
    if corrupt:
        if (p.returncode,p.stdout)!=(2,''):raise AssertionError((p.returncode,p.stdout))
        return
    if p.returncode:raise AssertionError(p.stderr)
    return json.loads(p.stdout),p.stderr.strip()


class Rehearsal(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        copies={}
        def freeze(v):
            raw=wire(v);d=sha(raw);copies[d]=raw;return d
        corpus={c['id']:c for c in CASES};assert len(corpus)==10
        cls.plan=dict(format='paired-trial-plan-v1',mode='fixture',trialId='disclosed-rehearsal',seed=74,modelDigest=sha('fixture, no model'),
            hostDigest=sha('no host'),commonPolicyDigest=sha('synthetic edge cases only'),arms={a:sha('calibration-'+a) for a in 'ABC'},maxWallMs=1000,maxRequests=5,
            cases=[dict(caseId=c['id'],inputDigest=freeze({'brief':c['brief'],'input':c['input']}),criteriaDigest=freeze({'criteria':c['criteria'],'visible':c['visible']}),
                        holdoutCommitment=freeze({'caseId':c['id'],'edge':c['edge']})) for c in CASES])
        assigned=call('plan',cls.plan);artifacts=[];cls.rows=[];cls.aids={};cls.cids={}
        for a in assigned['assignments']:
            case=a['caseId'];aid=a['assignmentId'];arm=a['arm'];cls.aids[case,arm]=aid;cls.cids[aid]=case
            absent=arm=='C' and case in ('lost-ack','partial-write')
            artifact=None if absent else freeze(candidate(case,corpus[case]['input'],arm=='B'));artifacts.append(dict(assignmentId=aid,artifactDigest=artifact))
            if absent and case=='lost-ack':continue
            cls.rows.append(dict(assignmentId=aid,artifactDigest=artifact,workspaceTrialId=f'{arm.lower()}-{case}',end='INTERRUPTED' if absent else 'SETTLED',
                scopeViolation=False,wallMs=100,setupMs=5,reworkMs=0,verificationFailures=0,requests=0,humanInterventions=0,billedMicros=None))
        frozen=call('blind-init',dict(plan=cls.plan,artifacts=artifacts),assigned['planPin']);cls.pin=frozen['kitPin'];cls.req=dict(plan=cls.plan,kit=frozen['kit']);cls.copies=copies
        cls.labels={e['assignmentId']:e['reviewId'] for e in frozen['kit']['entries']};review=call('blind-export',cls.req,cls.pin);cls.grading,_=examine(review,copies)
        cls.private=call('holdout-export',cls.req,cls.pin);cls.holdouts,cls.hpin=examine(cls.private,copies)

    def data(self):return copy.deepcopy(dict(self.req,grading=self.grading,holdouts=self.holdouts,results=self.rows))

    def test_previous_inline_pass_is_not_an_artifact_check(self):
        # Reuse actual PASS bits from a clean sibling of the same case with a *different* artifact.
        legacy=self.data();del legacy['holdouts'];checks={c['reviewId']:c for c in self.holdouts['checks']}
        for row in legacy['results']:
            clean=checks[self.labels[self.aids[self.cids[row['assignmentId']],'A']]]
            self.assertIs(clean['passed'],True);row.update(holdoutDigest=clean['holdoutDigest'],holdoutPassed=clean['passed'])
        old=call('blind-score',legacy,self.pin,script=PREVIOUS);self.assertEqual(old['arms']['B']['success'],10)
        self.assertEqual(call('blind-score',legacy,self.pin),old)
        self.assertEqual(len(self.grading['grades']),28);self.assertTrue(all(g['decision']=='ACCEPT' for g in self.grading['grades']))
        report=call('blind-score-checked',self.data(),self.pin,report_pin=self.hpin)
        self.assertEqual([report['arms'][a]['success'] for a in 'ABC'],[10,0,8]);self.assertEqual(sum(c['passed'] is False for c in self.holdouts['checks']),10)
        self.assertEqual(report['arms']['C']['endCounts']['INTERRUPTED'],1);self.assertEqual(report['arms']['C']['endCounts']['NOT_REPORTED'],1)
        self.assertEqual(report['holdout']['reportedChecks'],28);self.assertEqual(report['holdout']['executionRecheck'],'NOT_RUN');self.assertEqual(report['independence'],'NOT_VERIFIED')

    def test_case_level_pass_cannot_move_to_other_bytes(self):
        d=self.data();labels=self.labels;case='seoul-window';good=labels[self.aids[case,'A']];bad=labels[self.aids[case,'B']];checks=d['holdouts']['checks'];clean=next(c for c in checks if c['reviewId']==good);i=next(i for i,c in enumerate(checks) if c['reviewId']==bad)
        self.assertEqual(clean['holdoutDigest'],checks[i]['holdoutDigest']);self.assertNotEqual(clean['artifactDigest'],checks[i]['artifactDigest']);checks[i]=dict(clean,reviewId=bad)
        call('blind-score-checked',d,self.pin,error='HOLDOUT_INPUT_MISMATCH')

    def test_pinned_examiner_response_required(self):
        d=self.data();call('blind-score-checked',d,self.pin,report_pin=None,error='INVALID_ARGUMENTS');d['holdouts']['checks'][0]['passed']=not d['holdouts']['checks'][0]['passed']
        call('blind-score-checked',d,self.pin,report_pin=self.hpin,error='HOLDOUT_REPORT_PIN_MISMATCH')
        d=self.data();d['holdouts']['checks'].pop();call('blind-score-checked',d,self.pin,report_pin=self.hpin,error='HOLDOUT_REPORT_PIN_MISMATCH')

    def test_missing_results_never_fall_back(self):
        d=self.data();d['holdouts']['checks']=[];r=call('blind-score-checked',d,self.pin)
        self.assertEqual(r['holdout']['uncheckedArtifacts'],28);self.assertTrue(all(v['assigned']==10 and v['success']==0 for v in r['arms'].values()))
        for k,v in [('holdoutPassed',True),('holdoutDigest',None)]:
            bad=copy.deepcopy(d);bad['results'][0][k]=v;call('blind-score-checked',bad,self.pin,error='INLINE_HOLDOUT_NOT_ALLOWED')

    def test_packet_separation_and_malformed_observations(self):
        review=call('blind-export',self.req,self.pin);self.assertNotEqual(review['batchPin'],self.private['batchPin'])
        self.assertTrue(all(set(i)=={'reviewId','artifactDigest','criteriaDigest'} for i in review['packet']['items']))
        self.assertTrue(all(set(i)=={'reviewId','artifactDigest','criteriaDigest','holdoutDigest'} for i in self.private['packet']['items']))
        examine(self.private,self.copies,corrupt=True);d=self.data();d['holdouts']['batchPin']=review['batchPin'];call('blind-score-checked',d,self.pin,error='HOLDOUT_BATCH_MISMATCH')
        for k,v,error in [('reviewId','missing','UNASSIGNED_HOLDOUT_CHECK'),('criteriaDigest',sha('changed'),'HOLDOUT_INPUT_MISMATCH'),('holdoutDigest',sha('other'),'HOLDOUT_INPUT_MISMATCH'),('passed',1,'INVALID_HOLDOUT_OUTCOME'),('approved',True,'INVALID_FIELDS')]:
            with self.subTest(k=k):
                d=self.data();d['holdouts']['checks'][0][k]=v;call('blind-score-checked',d,self.pin,error=error)
        d=self.data();d['holdouts']['checks'][1]=d['holdouts']['checks'][0];call('blind-score-checked',d,self.pin,error='DUPLICATE_HOLDOUT_CHECK')

if __name__=='__main__':unittest.main()
