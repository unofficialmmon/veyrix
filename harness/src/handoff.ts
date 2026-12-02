import * as fs from 'node:fs/promises';
import path from 'node:path';
import { Ajv2020 } from 'ajv/dist/2020.js';
import { digest, exact, ID, loadPlan, assertTaskGates, Rejected } from './config.ts';
import {bindingFor,readBoundRun} from './run-binding.ts';
import { TaskStore } from './task-store.ts';
import type { TaskContract, TaskState } from './task-store.ts';
import { Store } from './store.ts';
import { SessionLeases } from './session-lease.ts';
import { taskStatus } from './tasks.ts';
import type { TaskView } from './tasks.ts';
import { observeInputs, observePlan, compareInputs, boundedChanges, domainReady } from './observation.ts';
import type { InputObservation, ObservationRecord } from './observation.ts';
import { requiredFilesView } from './input-check.ts';
import { executionBlockReason, reason } from './verifier.ts';
import { materializedEntries, materializedIdentity } from './materialize.ts';
import { runtimeIdentity } from './tsx-runtime.ts';
import { expectationDigest } from './test-expectations.ts';
import { writable, checkCodingWorkspace } from './coding-policy.ts';

export interface HandoffOptions { workspace:string;stateRoot:string;taskId:string;currentInputs:'not-observed'|'observe' }
const text={type:'string',minLength:1,maxLength:4096};
const valid=new Ajv2020({strict:true}).compile<HandoffOptions>({type:'object',additionalProperties:false,
  required:['workspace','stateRoot','taskId','currentInputs'],properties:{workspace:text,stateRoot:text,taskId:{type:'string',pattern:ID.source},currentInputs:{enum:['not-observed','observe']}}});
type WindowInputComparison = 'MATCHED_MANIFEST' | 'DIFFERS_FROM_MANIFEST' | 'UNOBSERVED';
interface GateWindow {
  before: WindowInputComparison; after: WindowInputComparison; planAfter: 'MATCH' | 'CHANGED' | 'UNKNOWN';
}
type PendingInvestigation =
  | {basis:'MATCHED_GATE_RESERVATION';target:{command:'diagnose';runId:string}}
  | {basis:'ACTIVE_FILE_RESERVATION';target:{command:'task diagnose';taskId:string;operationId:string}}
  | {basis:'GATE_RUN_NOT_BOUND'|'BARRIER_WITHOUT_RESERVATION'|'HANDOFF_RECORDS_CHANGED'|'RUN_BINDING_UNCONFIRMED'|'NO_PENDING_RESERVATION';target:null};
export interface TaskHandoff {
  schemaVersion:1;recordType:'verifier-task-handoff';method:'read-only-review-preparation';
  taskId:string;contractDigest:string;planDigest:string;status:'REVIEW_INPUTS_AVAILABLE'|'INCOMPLETE';
  recordConsistency:'MATCHED_RECORD_READS'|'CHANGED_DURING_READ';reasonCodes:string[];
  task:{phase:TaskView['phase'];stopRequested:boolean;attemptsUsed:number;maxAttempts:number;pendingGateAttempt:string|null;pendingFileOperation:string|null};
  barriers:{taskOperation:boolean;workspace:'PRESENT'|'ABSENT';session:'PRESENT'|'ABSENT'};
  pendingInvestigation:PendingInvestigation;
  gates:{gateId:string;status:string;evidenceId:string|null;testExpectationState:string|null;materializedInputDigest:string|null;scopedRequiredFiles:{path:string;materializedDigest:string|null}[];window:GateWindow}[];
  executionInputAgreement:'MATCHED_RECORDED_INPUTS'|'DIFFERENT_RECORDED_INPUTS'|'UNOBSERVED';
  currentInputs:{method:HandoffOptions['currentInputs'];comparison:'MATCHED_OBSERVATIONS'|'CHANGED'|'UNKNOWN';capturedAt:string|null;
    requiredFiles:{path:string;state:'OBSERVED'|'UNOBSERVED';digest:string|null}[];outsideScopeChanges:string[];changesTruncated:boolean};
  acceptance:TaskView['acceptance']|null;usage:TaskView['usage']|null;
  userReview:string[];technicalLimits:string[];
  freshness:'UNKNOWN';completion:'UNAVAILABLE';claimTruth:'NOT_ESTABLISHED';assurance:'advisory';isolation:'none';integrityDigest:string;
}
async function workspaceBarrier(root:string,workspace:string):Promise<'PRESENT'|'ABSENT'>{
  const parent=path.join(root,'locks'),dir=path.join(parent,digest(workspace).slice(7)+'.lock');
  for(const p of [parent,dir]){
    let st;try{st=await fs.lstat(p);}catch(e){if((e as NodeJS.ErrnoException).code==='ENOENT')return 'ABSENT';throw e;}
    await exact(p,'directory');if(st.uid!==process.getuid!()||(st.mode&0o077))throw new Rejected('INSECURE_STORE');
  }
  return 'PRESENT'; // Presence only. No owner PID, death inference, cleanup or discovery.
}
/** A local lookup hint, not an effect judgment. Never search runs, follow a lock owner,
 * or use the latest committed Gate result as the identity of an active attempt. */
function pendingInvestigation(state:TaskState, consistency:TaskHandoff['recordConsistency'], hasBarrier:boolean,matchedRun:string|null):PendingInvestigation {
  if(consistency==='CHANGED_DURING_READ')return {basis:'HANDOFF_RECORDS_CHANGED',target:null};
  if(state.active?.boundRunId)return matchedRun===state.active.boundRunId?{basis:'MATCHED_GATE_RESERVATION',target:{command:'diagnose',runId:matchedRun}}:{basis:'RUN_BINDING_UNCONFIRMED',target:null};
  if(state.active)return {basis:'GATE_RUN_NOT_BOUND',target:null};
  if(state.coding?.active)return {basis:'ACTIVE_FILE_RESERVATION',target:{command:'task diagnose',taskId:state.taskId,operationId:state.coding.active.id}};
  return {basis:hasBarrier?'BARRIER_WITHOUT_RESERVATION':'NO_PENDING_RESERVATION',target:null};
}
function observedMaterialization(c:TaskContract,o:InputObservation):string|null {
  if(c.snapshotPolicy?.profile!=='workspace-inputs-v2'||!domainReady(o))return null;
  const {capturedAt:_,...identity}=o,entries=materializedEntries(o);
  return materializedIdentity({planDigest:c.planDigest,domainDigest:o.domainDigest,observationDigest:digest(identity),entries,
    ...(c.snapshotPolicy.runtime?{runtime:runtimeIdentity(entries)}:{})});
}
function assessGateWindow(c:TaskContract,record:ObservationRecord|null,manifestIdentity:string|null):GateWindow {
  const compare=(o:InputObservation):WindowInputComparison=>{
    if(!manifestIdentity)return 'UNOBSERVED';
    const observed=observedMaterialization(c,o);
    return observed===null?'UNOBSERVED':observed===manifestIdentity?'MATCHED_MANIFEST':'DIFFERS_FROM_MANIFEST';
  };
  const plan=record?.afterPlan;
  return {before:record?compare(record.before):'UNOBSERVED',after:record?compare(record.after):'UNOBSERVED',
    planAfter:plan?.state==='CHANGED'?'CHANGED':plan?.state==='MATCH'&&plan.planDigest===c.planDigest&&plan.reason===null?'MATCH':'UNKNOWN'};
}
/** Bounded on-demand report. Never stores approval/completion, adopts loose evidence,
 * changes state/budgets/locks, starts a Gate/daemon/model, or adds read authority. */
export async function taskHandoff(input:HandoffOptions):Promise<TaskHandoff>{
  let options:unknown;try{options=structuredClone(input);}catch{throw new Rejected('INVALID_HANDOFF_REQUEST');}
  if(!valid(options))throw new Rejected('INVALID_HANDOFF_REQUEST');
  const o=options,workspace=await exact(o.workspace,'directory'),store=new TaskStore(o.stateRoot,workspace),context={workspace,stateRoot:store.root};
  const sample=async()=>{
    const saved=await store.read(o.taskId),status=await taskStatus(context,o.taskId,false);
    const barriers={taskOperation:await store.locked(o.taskId),workspace:await workspaceBarrier(store.root,workspace),session:await new SessionLeases(store.root).read(digest(workspace))};
    // Bind the extra window reads to the same latest attempt references as the status projection.
    const windows=new Map<string,ObservationRecord|null>();
    if(status.contractDigest!==saved.contract.integrityDigest)throw new Rejected('HANDOFF_RECORDS_CHANGED');
    for(const gate of status.gates){
      const attempt=saved.state.attempts.findLast(a=>a.gateId===gate.gateId);
      if(gate.evidenceId!==(attempt?.evidenceId??null))throw new Rejected('HANDOFF_RECORDS_CHANGED');
      if(attempt&&gate.latestStatus==='ACTUAL_PASS')windows.set(gate.gateId,await store.observation(saved.contract,attempt));
    }
    const windowDigests=[...windows].map(([id,record])=>[id,record?.integrityDigest??null]);
    const a=saved.state.active;
    const bound=saved.contract.runBinding&&a?.boundRunId?await readBoundRun(store.root,bindingFor(saved.contract,a.id,a.gateId,a.boundRunId)).catch(()=>null):null;
    return{...saved,status,barriers,windows,bound,fingerprint:digest({contract:saved.contract.integrityDigest,state:saved.state.integrityDigest,status,barriers,windowDigests,bound})};
  };
  const first=await sample(),{contract:c,state:s,status}=first,reasons=new Set<string>();
  if(!s.approval)reasons.add('TASK_NOT_APPROVED');
  if(status.operationPending||first.barriers.workspace==='PRESENT')reasons.add('UNRESOLVED_OPERATION_OR_BARRIER');
  if(first.barriers.session||s.local?.admissionId)reasons.add('SESSION_STILL_RECORDED');
  if(!c.acceptancePolicy)reasons.add('ACCEPTANCE_MAPPING_REQUIRED');
  if(!c.snapshotPolicy?.requiredFiles?.length)reasons.add('REQUIRED_FILES_NOT_DECLARED');
  const gates:TaskHandoff['gates']=[],inputDigests:string[]=[];
  // A review projection, not an artifact type or a write grant. Only paths the contract
  // already names as both required inputs and inside its declared modification scope.
  const scopedPaths=(c.snapshotPolicy?.requiredFiles??[]).filter(p=>c.declaredModifyPaths.some(root=>root==='.'||p===root||p.startsWith(root+'/')));
  let manifestsObserved=true;
  for(const gateId of c.gateIds){
    const attempt=s.attempts.findLast(a=>a.gateId===gateId),gate=status.gates.find(g=>g.gateId===gateId)!;
    let materializedInputDigest:string|null=null;
    const scopedRequiredFiles=scopedPaths.map(path=>({path,materializedDigest:null as string|null}));
    if(!attempt||gate.latestStatus!=='ACTUAL_PASS')reasons.add('LATEST_GATE_NOT_PASS');
    if(gate.testExpectations?.state!=='SATISFIED')reasons.add('NAMED_TESTS_NOT_SATISFIED');
    if(attempt){
      const evidence=await store.evidence(c,attempt),read=await new Store(store.root).readWithManifest(attempt.evidenceId);
      if(digest(evidence)!==digest(read.evidence))throw new Rejected('HANDOFF_RECORDS_CHANGED');
      if(read.manifest){
        materializedInputDigest=materializedIdentity(read.manifest);inputDigests.push(materializedInputDigest);
        const files=new Map(read.manifest.entries.filter(e=>e.kind==='file').map(e=>[e.path,e.digest]));
        for(const entry of scopedRequiredFiles)entry.materializedDigest=files.get(entry.path)??null;
      }
      else manifestsObserved=false;
    }else manifestsObserved=false;
    const window=assessGateWindow(c,first.windows.get(gateId)??null,materializedInputDigest);
    if(gate.latestStatus==='ACTUAL_PASS'){
      if([window.before,window.after].includes('DIFFERS_FROM_MANIFEST'))reasons.add('GATE_WINDOW_INPUTS_DIFFER');
      if([window.before,window.after].includes('UNOBSERVED'))reasons.add('GATE_WINDOW_INPUTS_UNOBSERVED');
      if(window.planAfter!=='MATCH')reasons.add(window.planAfter==='CHANGED'?'GATE_WINDOW_PLAN_CHANGED':'GATE_WINDOW_PLAN_UNCONFIRMED');
    }
    gates.push({gateId,status:gate.latestStatus,evidenceId:gate.evidenceId,testExpectationState:gate.testExpectations?.state??null,materializedInputDigest,scopedRequiredFiles,window});
  }
  const agreement:TaskHandoff['executionInputAgreement']=!manifestsObserved?'UNOBSERVED':new Set(inputDigests).size===1?'MATCHED_RECORDED_INPUTS':'DIFFERENT_RECORDED_INPUTS';
  if(agreement!=='MATCHED_RECORDED_INPUTS')reasons.add(agreement==='UNOBSERVED'?'EXECUTION_INPUTS_UNOBSERVED':'GATES_USED_DIFFERENT_INPUTS');
  let current:InputObservation|null=null,comparison:TaskHandoff['currentInputs']['comparison']='UNKNOWN';
  let outside:{changedPaths:string[];changesTruncated:boolean}={changedPaths:[],changesTruncated:false};
  if(o.currentInputs==='observe'&&s.approval&&!status.operationPending&&first.barriers.workspace==='ABSENT'){
    try{
      const plan=await loadPlan(workspace,c.configPath,c.configDigest);
      if(plan.planDigest!==c.planDigest)throw new Rejected('PLAN_DRIFT');
      assertTaskGates(plan.config,c.gateIds);
      const denied=executionBlockReason(plan.config);if(denied)throw new Rejected(denied);
      if(!plan.config.taskGatePolicy)reasons.add('PROJECT_GATE_FLOOR_NOT_DECLARED');
      for(const id of c.gateIds){
        if(!plan.config.gates[id].testInputs)reasons.add('FIXED_TEST_INPUTS_REQUIRED');
        const a=s.attempts.findLast(a=>a.gateId===id);
        if(a){
          const e=await store.evidence(c,a),expected=plan.config.gates[id].testExpectations;
          if(e.gateSpecDigest!==digest(plan.config.gates[id]))throw new Rejected('TASK_EVIDENCE_MISMATCH');
          if(expected&&(e.testExpectations?.policyDigest!==expectationDigest(expected)||e.testExpectations.expected!==expected.requiredPaths.length))throw new Rejected('TASK_TEST_POLICY_MISMATCH');
        }
      }
      if(c.snapshotPolicy?.profile!=='workspace-inputs-v2')throw new Rejected('HANDOFF_REQUIRES_INPUTS_V2');
      if(c.codingOwnership)await checkCodingWorkspace(workspace,c.codingPolicy,c.snapshotPolicy,c.configPath,c.codingOwnership);
      current=await observeInputs(workspace,c.configPath,c.snapshotPolicy,undefined,c.configDigest);
      const afterPlan=await observePlan(workspace,c.configPath,c.configDigest,c.planDigest);
      if(afterPlan.state!=='MATCH')throw new Rejected(afterPlan.reason??'PLAN_UNOBSERVED');
      if(c.codingOwnership)await checkCodingWorkspace(workspace,c.codingPolicy,c.snapshotPolicy,c.configPath,c.codingOwnership);
      const required=requiredFilesView(c.snapshotPolicy,current,path.relative(workspace,c.configPath));
      if(required.state!=='OBSERVED')reasons.add('REQUIRED_INPUTS_UNOBSERVED');
      const currentIdentity=observedMaterialization(c,current);
      if(manifestsObserved&&currentIdentity)comparison=inputDigests.every(d=>d===currentIdentity)?'MATCHED_OBSERVATIONS':'CHANGED';
      const baseline=await store.baseline(c,s.approval.baselineId);
      if(!baseline)reasons.add('BASELINE_UNOBSERVED');
      else{
        const changes=compareInputs(baseline.observation,current);
        const allowed=(p:string)=>!p.startsWith('<')&&(c.codingPolicy?writable(p,c.codingPolicy):c.declaredModifyPaths.some(root=>root==='.'||p===root||p.startsWith(root+'/')));
        outside=boundedChanges(changes.changed.filter(p=>!allowed(p)));
        if(outside.changedPaths.length||outside.changesTruncated)reasons.add('BASELINE_CHANGES_OUTSIDE_DECLARED_SCOPE');
        if(!changes.matched&&!changes.changed.length)reasons.add('BASELINE_COMPARISON_UNKNOWN');
      }
    }catch(e){reasons.add(reason(e));comparison='UNKNOWN';}
  }else reasons.add(o.currentInputs==='observe'?'CURRENT_INPUTS_NOT_OBSERVED_WHILE_PENDING':'CURRENT_INPUTS_NOT_REQUESTED');
  if(comparison!=='MATCHED_OBSERVATIONS')reasons.add(comparison==='CHANGED'?'CURRENT_INPUTS_DIFFER':'CURRENT_INPUTS_UNOBSERVED');
  const last=await sample(),consistency=first.fingerprint===last.fingerprint?'MATCHED_RECORD_READS' as const:'CHANGED_DURING_READ' as const;
  if(consistency!=='MATCHED_RECORD_READS')reasons.add('HANDOFF_RECORDS_CHANGED');
  const body:Omit<TaskHandoff,'integrityDigest'>={schemaVersion:1,recordType:'verifier-task-handoff',method:'read-only-review-preparation',taskId:c.id,contractDigest:c.integrityDigest,planDigest:c.planDigest,
    status:reasons.size?'INCOMPLETE':'REVIEW_INPUTS_AVAILABLE',recordConsistency:consistency,reasonCodes:[...reasons].sort(),
    task:{phase:status.phase,stopRequested:status.stopRequested,attemptsUsed:status.attemptsUsed,maxAttempts:status.maxAttempts,pendingGateAttempt:s.active?.id??null,pendingFileOperation:s.coding?.active?.id??null},
    pendingInvestigation:pendingInvestigation(s,consistency,status.operationPending||first.barriers.taskOperation||first.barriers.workspace==='PRESENT'||!!first.barriers.session||!!s.local?.admissionId,first.bound?.runId??null),
    barriers:{taskOperation:first.barriers.taskOperation,workspace:first.barriers.workspace,session:first.barriers.session?'PRESENT':'ABSENT'},gates,executionInputAgreement:agreement,
    currentInputs:{method:o.currentInputs,comparison,capturedAt:current?.capturedAt??null,requiredFiles:(c.snapshotPolicy?.requiredFiles??[]).map(p=>{
      const e=current?.entries.find(e=>e.path===p),observed=e?.kind==='file'&&!e.issue&&!!e.contentDigest;
      return{path:p,state:observed?'OBSERVED' as const:'UNOBSERVED' as const,digest:observed?e!.contentDigest:null};
    }),outsideScopeChanges:outside.changedPaths,changesTruncated:outside.changesTruncated},acceptance:status.acceptance??null,usage:status.usage??null,
    userReview:['CONFIRM_GOAL_AND_DELIVERABLES','REVIEW_ASSERTION_MEANING','REVIEW_BASELINE_RELATIVE_CHANGES','AUTHORIZE_ANY_ORIGINAL_PROJECT_OR_PAID_EXPERIMENT'],
    technicalLimits:['PARTIAL_INPUT_CLOSURE','NO_ATOMIC_OR_ABA_STABILITY_PROOF','NO_EXTERNAL_WRITER_EXCLUSION','PARTIAL_USAGE_NOT_ACTUAL_BILLING','NO_AUTOMATIC_RECONCILIATION','NO_VERIFIED_COMPLETION'],
    freshness:'UNKNOWN',completion:'UNAVAILABLE',claimTruth:'NOT_ESTABLISHED',assurance:'advisory',isolation:'none'};
  return{...body,integrityDigest:digest(body)};
}
