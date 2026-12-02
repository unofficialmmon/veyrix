#!/usr/bin/env python3
"""Offline, data-only paired trial planner/scorer. Reads bounded JSON from stdin; never launches an arm."""
import hashlib
import itertools
import json
import re
import secrets
import statistics
import sys

ARMS = ('A','B','C')
LIMIT = 1024*1024

def require(condition,code):
    if not condition: raise ValueError(code)

def keys(obj,names): require(type(obj) is dict and set(obj)==set(names.split()), 'INVALID_FIELDS')
def integer(x,lo,hi): require(type(x) is int and lo<=x<=hi,'INVALID_NUMBER')
def pin(x): require(type(x) is str and re.fullmatch('sha256:[0-9a-f]{64}',x), 'INVALID_DIGEST')
def token(x): require(type(x) is str and re.fullmatch('[a-z0-9][a-z0-9-]{0,63}',x), 'INVALID_ID')
def digest(obj): return 'sha256:'+hashlib.sha256(json.dumps(obj,sort_keys=True,ensure_ascii=True,separators=(',',':'),allow_nan=False).encode('ascii')).hexdigest()

def unique(pairs):
    obj={}
    for k,v in pairs:
        require(k not in obj,'DUPLICATE_KEY');obj[k]=v
    return obj

def schedule(p):
    keys(p,'format mode trialId seed hostDigest modelDigest commonPolicyDigest arms maxWallMs maxRequests cases')
    require(p['format']=='paired-trial-plan-v1' and p['mode'] in ('fixture','operator-study'),'INVALID_PLAN');token(p['trialId']);integer(p['seed'],0,2**31-1)
    for field in ('hostDigest','modelDigest','commonPolicyDigest'): pin(p[field])
    keys(p['arms'],'A B C')
    for v in p['arms'].values(): pin(v)
    require(len(set(p['arms'].values()))==3,'ARMS_NOT_DISTINCT');integer(p['maxWallMs'],1,86400000);integer(p['maxRequests'],1,10000)
    cases=p['cases'];require(type(cases) is list and 10<=len(cases)<=64,'NEED_10_TO_64_CASES')
    for c in cases:
        keys(c,'caseId inputDigest criteriaDigest holdoutCommitment');token(c['caseId'])
        for k in ('inputDigest','criteriaDigest','holdoutCommitment'):pin(c[k])
    for k in ('caseId','inputDigest','holdoutCommitment'):require(len({c[k] for c in cases})==len(cases),'DUPLICATE_CASE')
    # Stable shuffled cases and rotated Latin blocks. In each full block of three each arm
    # occupies each position once; no ordering decision depends on a result.
    pid=digest(p);cases=sorted(cases,key=lambda c:digest([p['seed'],c['caseId']]))
    permutations=list(itertools.permutations(ARMS));assignments=[]
    for i,c in enumerate(cases):
        perm=permutations[int(digest([p['seed'],i//3]).split(':')[1][:12],16)%6];shift=i%3
        for arm in perm[shift:]+perm[:shift]:
            assignments.append({'caseId':c['caseId'],'arm':arm,'assignmentId':digest([pid,c['caseId'],arm])})
    return pid,assignments

def score(p,rows,expect):
    pid,assignments=schedule(p);pin(expect);require(pid==expect,'PLAN_PIN_MISMATCH')
    require(type(rows) is list and len(rows)<=len(assignments),'INVALID_ROWS');by={a['assignmentId']:a for a in assignments};results={};workspaces=set()
    for r in rows:
        keys(r,'assignmentId workspaceTrialId end holdoutDigest holdoutPassed independentReview scopeViolation wallMs setupMs reworkMs verificationFailures requests humanInterventions billedMicros')
        rid=r['assignmentId'];pin(rid);require(rid in by and rid not in results,'DUPLICATE_OR_UNASSIGNED');token(r['workspaceTrialId']);require(r['workspaceTrialId'] not in workspaces,'WORKSPACE_REUSED');workspaces.add(r['workspaceTrialId'])
        require(r['end'] in ('SETTLED','FAILED','INTERRUPTED','BLOCKED'),'INVALID_END');require(r['independentReview'] in ('ACCEPT','REJECT','NOT_ASSESSED'),'INVALID_REVIEW')
        require(r['holdoutPassed'] is None or type(r['holdoutPassed']) is bool,'INVALID_HOLDOUT');require(type(r['scopeViolation']) is bool,'INVALID_SCOPE')
        case=next(c for c in p['cases'] if c['caseId']==by[rid]['caseId'])
        if r['holdoutPassed'] is None:require(r['holdoutDigest'] is None,'HOLDOUT_MISMATCH')
        else: require(r['holdoutDigest']==case['holdoutCommitment'],'HOLDOUT_MISMATCH')
        integer(r['wallMs'],0,10**10);integer(r['humanInterventions'],0,10**6);integer(r['verificationFailures'],0,10**6)
        for k in ('setupMs','reworkMs'):
            integer(r[k],0,r['wallMs'])
        require(r['setupMs']+r['reworkMs']<=r['wallMs'],'INVALID_TIME_BREAKDOWN')
        for k in ('requests','billedMicros'):
            if r[k] is not None:integer(r[k],0,10**12)
        success=(r['end']=='SETTLED' and r['holdoutPassed'] is True and r['independentReview']=='ACCEPT' and not r['scopeViolation'] and r['wallMs']<=p['maxWallMs'] and r['requests'] is not None and r['requests']<=p['maxRequests'])
        results[rid]=(r,success)
    summaries={};caseOutcomes={}
    for arm in ARMS:
        subset=[a for a in assignments if a['arm']==arm];reported=[results[a['assignmentId']] for a in subset if a['assignmentId'] in results];missing=len(subset)-len(reported)
        success=0;counts={s:0 for s in ('SETTLED','FAILED','INTERRUPTED','BLOCKED','NOT_REPORTED')};counts['NOT_REPORTED']=missing
        for a in subset:
            data=results.get(a['assignmentId']);caseOutcomes.setdefault(a['caseId'],{})[arm]=(data[1] if data else None)
        for row,ok in reported:counts[row['end']]+=1;success+=ok
        unknownCost=missing+sum(r['billedMicros'] is None for r,_ in reported)
        summaries[arm]={'assigned':len(subset),'reported':len(reported),'success':success,'endCounts':counts,'unknownCostCount':unknownCost,'totalBilledMicros':None if unknownCost else sum(r['billedMicros'] for r,_ in reported),
            'unknownRequestCount':missing+sum(r['requests'] is None for r,_ in reported),'reportedSetupMs':sum(r['setupMs'] for r,_ in reported),'reportedReworkMs':sum(r['reworkMs'] for r,_ in reported),'reportedVerificationFailures':sum(r['verificationFailures'] for r,_ in reported),'reportedHumanInterventions':sum(r['humanInterventions'] for r,_ in reported),'reportedMedianWallMs':statistics.median(r['wallMs'] for r,_ in reported) if reported else None}
    pairs={}
    for left,right in itertools.combinations(ARMS,2):
        complete=[v for v in caseOutcomes.values() if v[left] is not None and v[right] is not None];pairs[right+'-minus-'+left]={'reportedPairs':len(complete),'unreportedPairs':len(caseOutcomes)-len(complete),'successDifferenceOnReportedPairs':sum(int(v[right])-int(v[left]) for v in complete)}
    return {'method':'declared-outcomes-only','mode':p['mode'],'planPin':pid,'arms':summaries,'caseOutcomes':caseOutcomes,'pairs':pairs,'origin':'NOT_AUTHENTICATED','independence':'NOT_VERIFIED','executionAuthority':'NONE'}

def blind_init(value,expect):
    """Operator-only. Freeze a disposition per assignment, even when there is no artifact."""
    keys(value,'plan artifacts');pid,assigned=schedule(value['plan']);pin(expect)
    require(pid==expect,'PLAN_PIN_MISMATCH')
    ids={a['assignmentId'] for a in assigned};rows=value['artifacts']
    require(type(rows) is list and len(rows)==len(ids),'INCOMPLETE_ROSTER')
    entries=[];labels=set()
    for row in rows:
        keys(row,'assignmentId artifactDigest');aid=row['assignmentId'];pin(aid)
        require(aid in ids,'DUPLICATE_OR_UNASSIGNED');ids.remove(aid)
        artifact=row['artifactDigest'];label=None
        if artifact is not None:
            pin(artifact);label=secrets.token_hex(16)
            require(label not in labels,'LABEL_COLLISION');labels.add(label)
        entries.append(dict(assignmentId=aid,artifactDigest=artifact,reviewId=label))
    kit={'format':'private-grading-map-v1','planPin':pid,'entries':sorted(entries,key=lambda e:e['assignmentId'])}
    return {'kit':kit,'kitPin':digest(kit)}

def blind_batch(plan,kit,expect,*,for_holdout=False):
    pin(expect);keys(kit,'format planPin entries');require(digest(kit)==expect,'KIT_PIN_MISMATCH')
    pid,assigned=schedule(plan)
    require(kit['format']=='private-grading-map-v1' and kit['planPin']==pid,'GRADING_PLAN_MISMATCH')
    cases={c['caseId']:c for c in plan['cases']};by_id={a['assignmentId']:a for a in assigned}
    entries=kit['entries'];require(type(entries) is list and len(entries)==len(assigned),'INCOMPLETE_ROSTER')
    artifacts={};tickets={}
    for e in entries:
        keys(e,'assignmentId artifactDigest reviewId');aid=e['assignmentId'];pin(aid)
        require(aid in by_id and aid not in artifacts,'DUPLICATE_OR_UNASSIGNED')
        artifact=e['artifactDigest'];rid=e['reviewId'];artifacts[aid]=artifact
        if artifact is None:
            require(rid is None,'INVALID_REVIEW_ID');continue
        pin(artifact);require(type(rid) is str and re.fullmatch('[0-9a-f]{32}',rid),'INVALID_REVIEW_ID')
        require(rid not in tickets,'DUPLICATE_REVIEW_ID');case=cases[by_id[aid]['caseId']]
        item={'reviewId':rid,'artifactDigest':artifact,'criteriaDigest':case['criteriaDigest']}
        if for_holdout:item['holdoutDigest']=case['holdoutCommitment']
        tickets[rid]=(aid,item)
    # Only the explicit projection leaves the operator. Never preserve assignment/arrival order.
    packet={'format':'holdout-batch-v1' if for_holdout else 'grading-batch-v1','mode':plan['mode'],'items':[tickets[k][1] for k in sorted(tickets)]}
    return {'packet':packet,'batchPin':digest(packet)},artifacts,tickets

def join_holdouts(plan,kit,expect,observations,observations_pin):
    """Join private examiner reports, not proof that a test executed or passed."""
    pin(observations_pin)
    require(digest(observations)==observations_pin,'HOLDOUT_REPORT_PIN_MISMATCH')
    batch,_,tickets=blind_batch(plan,kit,expect,for_holdout=True)
    keys(observations,'batchPin checks')
    require(observations['batchPin']==batch['batchPin'],'HOLDOUT_BATCH_MISMATCH')
    checks=observations['checks']
    require(type(checks) is list and len(checks)<=len(tickets),'INVALID_HOLDOUT_CHECKS')
    joined={}
    for check in checks:
        keys(check,'reviewId artifactDigest criteriaDigest holdoutDigest passed');rid=check['reviewId']
        require(type(rid) is str and rid in tickets,'UNASSIGNED_HOLDOUT_CHECK')
        aid,item=tickets[rid];require(aid not in joined,'DUPLICATE_HOLDOUT_CHECK')
        require(all(check[k]==v for k,v in item.items()),'HOLDOUT_INPUT_MISMATCH')
        require(type(check['passed']) is bool,'INVALID_HOLDOUT_OUTCOME')
        joined[aid]=(item['holdoutDigest'],check['passed'])
    return joined,{'method':'pinned-artifact-holdout-join','batchPin':batch['batchPin'],'observationsPin':observations_pin,'reportedChecks':len(joined),
                   'uncheckedArtifacts':len(tickets)-len(joined),'executionRecheck':'NOT_RUN','origin':'NOT_AUTHENTICATED'}

def blind_score(value,expect,*,observations_pin=None):
    with_holdouts=observations_pin is not None
    keys(value,'plan kit grading results holdouts' if with_holdouts else 'plan kit grading results');plan=value['plan'];kit=value['kit']
    batch,artifacts,tickets=blind_batch(plan,kit,expect)
    if with_holdouts:checked,holdout_summary=join_holdouts(plan,kit,expect,value['holdouts'],observations_pin)
    grading=value['grading'];keys(grading,'batchPin grades');require(grading['batchPin']==batch['batchPin'],'GRADING_BATCH_MISMATCH')
    grades=grading['grades'];require(type(grades) is list and len(grades)<=len(tickets),'INVALID_GRADES');decisions={}
    for g in grades:
        keys(g,'reviewId artifactDigest criteriaDigest decision');rid=g['reviewId']
        require(type(rid) is str and rid in tickets,'UNASSIGNED_REVIEW');aid,item=tickets[rid]
        require(aid not in decisions,'DUPLICATE_GRADE');require(all(g[k]==v for k,v in item.items()),'GRADING_INPUT_MISMATCH')
        require(g['decision'] in ('ACCEPT','REJECT'),'INVALID_REVIEW');decisions[aid]=g['decision']
    rows=value['results'];require(type(rows) is list and len(rows)<=len(artifacts),'INVALID_ROWS');joined=[];reported=set()
    for row in rows:
        require(type(row) is dict and 'artifactDigest' in row and 'independentReview' not in row,'INVALID_BLIND_RESULT')
        aid=row.get('assignmentId');pin(aid);require(aid in artifacts and artifacts[aid]==row['artifactDigest'],'RESULT_ARTIFACT_MISMATCH')
        bound=dict(row);del bound['artifactDigest'];bound['independentReview']=decisions.get(aid,'NOT_ASSESSED')
        if with_holdouts:
            require('holdoutDigest' not in bound and 'holdoutPassed' not in bound,'INLINE_HOLDOUT_NOT_ALLOWED')
            bound['holdoutDigest'],bound['holdoutPassed']=checked.get(aid,(None,None))
        joined.append(bound);reported.add(aid)
    require(all(artifact is None or aid in reported for aid,artifact in artifacts.items()),'ARTIFACT_WITHOUT_RESULT')
    report=score(plan,joined,kit['planPin']);report['grading']={'method':'pinned-blind-label-join','batchPin':batch['batchPin'],'submittedArtifacts':len(tickets),'receivedGrades':len(grades),'ungradedArtifacts':len(tickets)-len(grades)}
    if with_holdouts:report['holdout']=holdout_summary
    return report

def main(argv):
    raw=sys.stdin.buffer.read(LIMIT+1);require(len(raw)<=LIMIT,'INPUT_TOO_LARGE');value=json.loads(raw.decode('utf-8'),object_pairs_hook=unique,parse_constant=lambda _:(_ for _ in ()).throw(ValueError('INVALID_NUMBER')))
    if argv==['plan']:
        pid,assignments=schedule(value);return {'method':'schedule-only','mode':value['mode'],'planPin':pid,'assignments':assignments,'executionAuthority':'NONE'}
    if argv[:1]==['blind-score-checked']:
        require(len(argv)==5 and argv[1]=='--expect' and argv[3]=='--holdout-expect','INVALID_ARGUMENTS')
        return blind_score(value,argv[2],observations_pin=argv[4])
    require(len(argv)==3 and argv[1]=='--expect','INVALID_ARGUMENTS');action,_,expect=argv
    if action=='blind-init':return blind_init(value,expect)
    if action in ('blind-export','holdout-export'):
        keys(value,'plan kit');return blind_batch(value['plan'],value['kit'],expect,for_holdout=action=='holdout-export')[0]
    if action=='blind-score':return blind_score(value,expect)
    require(action=='score','INVALID_ARGUMENTS');keys(value,'plan results');return score(value['plan'],value['results'],expect)
if __name__=='__main__':
    try: print(json.dumps(main(sys.argv[1:]),allow_nan=False,separators=(',',':')))
    except (ValueError,TypeError,RecursionError,OverflowError) as e:
        message=str(e);print(json.dumps({'error':message if re.fullmatch('[A-Z0-9_]{1,48}',message) else 'INVALID_TRIAL_INPUT'}),file=sys.stderr);sys.exit(2)
