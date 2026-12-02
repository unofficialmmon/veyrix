import type {TaskHandoff} from './handoff.ts';

/** A dependency view derived only from an existing validated report. No scheduler or callable actions. */
export function workflowView(h:TaskHandoff){
  const nodes:{id:string;dependsOn:string[];recorded:string;evidenceId?:string|null}[]=[];
  nodes.push({id:'approval',dependsOn:[],recorded:h.reasonCodes.includes('TASK_NOT_APPROVED')?'NOT_RECORDED':'APPROVAL_RECORDED'});
  const gates=h.gates.map(g=>'gate/'+g.gateId);
  for(const g of h.gates)nodes.push({id:'gate/'+g.gateId,dependsOn:['approval'],recorded:g.status,evidenceId:g.evidenceId});
  const criteria=h.acceptance?.criteria??[];
  for(const c of criteria)nodes.push({id:'criterion/'+c.id,dependsOn:c.gates.map(g=>'gate/'+g.gateId),recorded:c.recordedGateCoverage});
  // Even when no criterion mentions a selected Gate, it is a direct dependency. No waiver-by-branching.
  nodes.push({id:'handoff',dependsOn:[...gates,...criteria.map(c=>'criterion/'+c.id)],recorded:h.status},
    {id:'human-review',dependsOn:['handoff'],recorded:'NOT_ASSESSED'});
  const attemptSlots=h.task.maxAttempts-h.task.attemptsUsed;
  const focus=h.recordConsistency!=='MATCHED_RECORD_READS'?'REREAD_RECORDS':h.pendingInvestigation.basis!=='NO_PENDING_RESERVATION'?'INSPECT_BARRIER':
    h.status==='REVIEW_INPUTS_AVAILABLE'?'HUMAN_ARTIFACT_REVIEW':h.task.stopRequested?'REVIEW_STOPPED_TASK':
    h.reasonCodes.includes('TASK_NOT_APPROVED')?'REVIEW_DRAFT':
    h.gates.some(g=>g.status!=='ACTUAL_PASS')&&attemptSlots===0?'REVIEW_EXHAUSTED_ATTEMPTS':'INSPECT_MISSING_INPUTS';
  return {format:'task-workflow-view-v1',taskId:h.taskId,contractDigest:h.contractDigest,planDigest:h.planDigest,handoffDigest:h.integrityDigest,
    recordConsistency:h.recordConsistency,currentInputMethod:h.currentInputs.method,focus,attemptSlots,stopRecorded:h.task.stopRequested,nodes,
    blockers:h.reasonCodes,executionAuthority:'NONE',admission:'NOT_EVALUATED',freshness:h.freshness,claimTruth:h.claimTruth,completion:h.completion} as const;
}
export function formatWorkflow(w:ReturnType<typeof workflowView>):string{
  return [`${w.taskId}: ${w.focus} (읽기 전용, 실행 권한 없음)`,...w.nodes.map(n=>`${n.id} ← ${n.dependsOn.join(', ')||'—'}: ${n.recorded}`),
    `남은 시도 슬롯 ${w.attemptSlots} (실행 허용 아님); 미충족: ${w.blockers.join(', ')||'검토 자료 조건에서는 없음'}`,
    '과거 기록만 표시; 사람의 의미 검토/완료 판정은 포함하지 않습니다.'].join('\n');
}
