import { byteDigest, loadPlan, exact, Rejected } from './config.ts';
import { randomUUID } from 'node:crypto';
import { openLocalSession, closeLocalSession } from './local-session.ts';
import { localProfileDigest } from './local-profile.ts';
import { stateRoot } from './store.ts';
import { blockedError } from './verifier.ts';
import { confirm, formatPlan, formatResult, preview, writeOutput } from './terminal.ts';
import { approveTask, createTask, listTasks, runTask, stopTask, taskHistory, taskReview, taskStatus } from './tasks.ts';
import type { TaskContext, TaskView, TaskRun } from './tasks.ts';
import { feedbackFindings, TaskStore } from './task-store.ts';
import { diagnoseFileOperation } from './file-diagnose.ts';
import type { FileDiagnosis } from './file-diagnose.ts';
import { parseAcceptancePolicy } from './acceptance.ts';
import type { AcceptancePolicy, AcceptanceView } from './acceptance.ts';
import { taskHandoff } from './handoff.ts';
import { encodeReview } from './detached-review.ts';
import { workflowView, formatWorkflow } from './workflow.ts';
import type { TaskHandoff } from './handoff.ts';

export const taskHelp = `작업 기록 — verifier-task MVP (선언 scope와 coding guard 구분; 완료 판정 없음)

대상 프로젝트 디렉터리에서, 기존 설정을 준비한 뒤:
  task start --id regression --goal '회귀 수정과 단위 검사' --scope src,tests
  task run --id regression
  task status --id regression
  task stop --id regression

start   초안 등록 후 터미널 확인. 테스트는 아직 실행하지 않음
create  초안만 등록 (미승인); approve --id ID로 나중에 확인
approve 고정된 작업/계획을 확인 (TTY 전용, 인간 인증 아님)
run     승인된 작업의 Gate 1개 실행; 여러 개면 --gate ID 필요
status  과거 검사 + opt-in 입력 변경 조회 (STALE/UNKNOWN, FRESH 없음)
list    현재 workspace의 작업 목록 (최대 256개)
history --id ID [--json]: 자동 보관된 task Gate 요청 → 응답 → 판정 및 운영자 의견. 미정산은 분리. 현재 파일 읽기·실행 없음
feedback --id ID --evidence UUID --finding CODE [--json]: 확정 evidence 하나에 로컬 의견 1회 기록 (덮어쓰기·추가 권한 없음)
         CODE: ${feedbackFindings.join(' | ')}. 검토자 인증이나 완료 승인이 아니며 원문 대화를 수집하지 않음
workflow 승인→Gate→기준→인계→사람 검토 의존 관계 조회: --id ID [--current-inputs observe] [--json]; 실행/위임 없음
handoff 사용자 검토 자료 점검: --id ID [--current-inputs observe] [--json]
export-review 검토용 최소 기록 출력: --id ID --current-inputs observe (stdout 패킷 / stderr SHA-256; 실행 권한 없음)
         기본 기록만 조회; 0은 보고서 생성 성공이지 완료/PASS가 아님
         observe도 동결된 읽기 범위만 사용; Gate/model/daemon 실행·복구·승인 없음
diagnose 파일 수정 기록 읽기 전용 조사: --id TASK --operation UUID [--json]
         현재 source/config/daemon 조회·owner 종료 추정·잠금 해제·재실행 없음
stop    새 실행 금지 + 활성 runner에 협력적 취소 요청. 자동 재개 없음

공통: --workspace DIR --state-dir DIR; 대부분 --id ID 필요
start/create: --goal TEXT [--title TEXT] [--scope path1,path2]
              [--gates id1,id2] [--max-attempts N] [--config FILE]
              [--trust-profile local-operator-v1 --max-verification-ms N --attempt-window-ms N]
              [--run-binding task-gate-run-v1] (새 v2 계약, Gate 예약/실행의 읽기 전용 진단 연결)
              [--coding-scope src,test --max-mutations N] (새 local/Docker 작업만)
              [--coding-ownership veyrix-receipt-v1|veyrix2-project-state-v1] (고정 소유 기록 추가 읽기 opt-in)
              [--usage-profile pi-live-usage-v1 --max-usage-samples N] (새 local 작업만; 기본32/최대64; 관찰 개수, 모델 예산 아님)
              [--usage-stop-profile observed-usage-stop-v1 --stop-known-tokens N]
              [--stop-positive-cost-estimate N] (usage opt-in 필요; 관측 경계 중단, 실제 과금 hard cap 아님)
              [--acceptance-json JSON] (test-gate-claims-v1; inline 최대 16 KiB; 새 작업만)
              local profile은 새 v2 작업만, 누적 시간 기본 300000ms/호출 window 60000ms
              기본 모든 설정 Gate, 예약 한도 max(5, Gate 수); 최대 100
create/run/status/list/stop/diagnose/handoff: --json 가능; start/approve는 불가
id는 소문자/숫자/하이픈 1~64자. 같은 workspace의 기존 id는 덮어쓰지 않음.
기본 workspace는 현재 디렉터리. scope는 선언만이며 쓰기 권한을 주지 않음.
STOP_REQUESTED/OPERATION_PENDING은 종료 확인 아님. 잠금 삭제/자동 takeover 없음.
기존 verifier 명령이나 다른 state root/host를 task 정책으로 통제하지 않음.`;

export function formatHandoff(h:TaskHandoff):string{
  const investigation=h.pendingInvestigation;
  const location='--workspace "${WORKSPACE:?}" --state-dir "${STATE_DIR:?}"';
  const hint=investigation.target?.command==='diagnose'?`veyrix2 harness diagnose --id ${investigation.target.runId} ${location}` : investigation.target
    ? `veyrix2 harness task diagnose --id ${investigation.target.taskId} --operation ${investigation.target.operationId} ${location} --json`
    : {GATE_RUN_NOT_BOUND:'진단 연결 불가: Gate 예약 ID는 run ID가 아닙니다. 최근 결과로 대체하지 않습니다.',
       RUN_BINDING_UNCONFIRMED:'진단 연결 보류: 대응 기록 누락·불일치·읽기 불가. 실행 여부 불명.',
       BARRIER_WITHOUT_RESERVATION:'진단 연결 불가: 잠금·세션만으로 작업 ID를 결정할 수 없습니다.',
       HANDOFF_RECORDS_CHANGED:'진단 연결 보류: 읽는 동안 기록이 달라졌습니다. 인계 보고서를 다시 조회하세요.',
       NO_PENDING_RESERVATION:'기록된 미해결 예약의 진단 대상 없음.'}[investigation.basis];
  return [`검토 자료: ${h.taskId} — ${h.status} (완료 승인 아님)`,
    `작업 상태: ${h.task.phase}; 검증 시도 ${h.task.attemptsUsed}/${h.task.maxAttempts} (미정산 예약 포함)`,
    `기록 비교: ${h.recordConsistency}; 입력: ${h.executionInputAgreement}; 현재: ${h.currentInputs.comparison}`,
    ...(h.acceptance?formatAcceptance(h.acceptance):[]),
    'Gate별 마지막 확정 기록 (미정산 예약의 결과가 아님):',
    ...h.gates.flatMap(g=>[`  ${g.gateId}: ${g.status}; ${g.evidenceId??'기록 없음'}; leaf ${g.testExpectationState??'미관찰'}`,
      ...g.scopedRequiredFiles.map(f=>`    선언 범위 내 필수 파일 (Gate 입력 복사본): ${preview(f.path)} — ${f.materializedDigest??'미관찰'}`),
      ...(g.status==='ACTUAL_PASS'?[`    실행 복사본 대비 관측: 실행 전 ${g.window.before}; 실행 후 ${g.window.after}; 실행 후 계획 ${g.window.planAfter}`]:[])]),
    ...h.currentInputs.requiredFiles.map(f=>`  필수 파일: ${preview(f.path)} — ${f.state}; ${f.digest??'미관찰'}`),
    `미해결 항목: ${h.reasonCodes.join(', ')||'관측한 검토 자료 조건에서는 없음'}`,
    `수정 예약: ${h.task.pendingFileOperation??'없음'}; Gate 예약: ${h.task.pendingGateAttempt??'없음'}`,
    ...(investigation.target?['같은 작업공간과 상태 디렉터리를 WORKSPACE, STATE_DIR에 지정한 뒤 기록만 조회하세요:']:[]),
    hint,
    `barrier: task ${h.barriers.taskOperation}; workspace ${h.barriers.workspace}; session ${h.barriers.session}`,
    '남은 사용자 검토: 목표/산출물·assertion 의미·최초 기준 대비 변경. 원본/실계정 실험은 별도 범위 승인.',
    '미정산 예약은 효과와 종료 여부가 불명입니다. 잠금 삭제·예산 환불·재실행 금지. 새 승인도 미정산 예약을 해제하지 않습니다.',
    '입력 일치는 관측 metadata 비교뿐이며 원자성/ABA 부재/외부 writer 배제나 FRESH가 아닙니다.',
    'freshness UNKNOWN / claimTruth NOT_ESTABLISHED / completion UNAVAILABLE / assurance advisory / isolation none',
    '사용 순서와 기술적 미지원 범위: USER_HANDOFF.md',
  ].join('\n');
}
export function formatFileDiagnosis(d: FileDiagnosis): string {
  return [
    `파일 수정 조사: ${d.taskId} / ${d.operationId}`,
    `읽기 결과: ${d.status}; consistency ${d.consistency.state}${d.consistency.reason ? ' / ' + d.consistency.reason : ''}`,
    `효과 조사: ${d.effectReview.state} / ${d.effectReview.basis} (과거 기록에 한함; 복구 권한 없음)`,
    `state reference: ${d.reference}; record ${d.operationRecord.state}${d.operationRecord.reason ? ' / ' + d.operationRecord.reason : ''}`,
    ...(d.operationRecord.value ? [`기록된 ${d.operationRecord.value.tool}: ${preview(d.operationRecord.value.path)} / ${d.operationRecord.value.outcome} (현재 파일 검사가 아님)`] : []),
    `수정 예약: ${d.taskState.mutationReservationsUsed}/${d.taskState.maxMutations}; pending ${d.taskState.activeMutationId ?? '없음'}`,
    `task operation lock: ${d.taskOperationLock.state}; workspace lock: ${d.workspaceLock.state}`,
    `session lease: ${d.sessionLease.state}${d.sessionLease.value ? ' / ' + d.sessionLease.value.association : ''}`,
    `중단 기록: ${d.taskState.stopRequested}; 검증 차감/예약: ${d.taskState.verificationChargedMs}ms (수정/model 시간 포함 아님)`,
    '현재 파일 미관찰; ownerLiveness UNKNOWN / effectAbsence NOT_ESTABLISHED / recovery MANUAL_DECISION_REQUIRED.',
    '0/OBSERVED는 조사 성공만 뜻합니다. 기록 부재는 not-written이 아니며, 예약/잠금/누계는 변경하지 않습니다.',
    '일치하는 전후 읽기도 원자적 snapshot·ABA 부재·안전한 복구를 증명하지 않습니다.',
    'freshness UNKNOWN / completion UNAVAILABLE / assurance advisory / isolation none',
  ].join('\n');
}
function formatAcceptance(value: AcceptanceView): string[] {
  return ['운영자 acceptance 매핑 (주장 의미/참 NOT_ESTABLISHED; 최근 Gate 기록만):',
    ...value.criteria.flatMap(c => [`  ${c.id}: ${preview(c.claim)} — ${c.recordedGateCoverage}`,
      ...c.gates.map(g => `    ${g.gateId}: ${g.latestStatus}; 기록 ${g.evidenceId ?? '없음'}; 현재 ${g.current.freshness}`)]),
    'ALL_LATEST_PASS도 주장 충족/동일 실행 snapshot/현재 유효성/완료를 뜻하지 않습니다.'];
}
export function formatTask(task: TaskView): string {
  return [
    `작업: ${task.taskId} — ${task.phase}`, `목표: ${preview(task.goal)}`,
    `프로젝트: ${preview(task.workspace)}`,
    `선언한 수정 범위: ${task.declaredModifyPaths.map(p => preview(p)).join(', ') || '없음'} (강제/격리 아님)`,
    `검증 예약: ${task.attemptsUsed}/${task.maxAttempts}; 기록된 실행 시간 합계: ${(task.recordedExecutionMs / 1000).toFixed(2)}초`,
    ...(task.coding ? [
      `Pi 허용 쓰기: ${task.coding.writePaths.map(p => preview(p)).join(', ')} (guarded-tools-only; 전체 sandbox 아님)`,
      `수정 예약: ${task.coding.mutationsUsed}/${task.coding.maxMutations}; 미확정: ${task.coding.pendingOperation ?? '없음'}`,
      ...(task.coding.ownership ? [`Veyrix metadata: ${task.coding.ownership.binding.profile}; schema ${task.coding.ownership.binding.schema}; 파일 ${task.coding.ownership.binding.files} / 링크 ${task.coding.ownership.binding.links}; ${task.coding.ownership.observation}${task.coding.ownership.reason ? ' / ' + task.coding.ownership.reason : ''}`] : []),
      ...(task.coding.outsideObservedChanges.length ? [`최초 기준 대비 허용 범위 밖 관찰 변경: ${task.coding.outsideObservedChanges.map(p => preview(p)).join(', ')} (귀속/전체 coverage 미확인)`] : []),
    ] : []),
    ...(task.local ? [
      '신뢰 모델: local-operator-assumed (별도 운영자 CLI를 신뢰; 인간 인증/동일 UID 공격 방어 아님)',
      `로컬 승인: ${task.local.approvalId ?? '없음'}; 세션 epoch: ${task.local.epoch}; admission: ${task.local.admission?.id ?? '없음'}`,
      `누적 검증 window: 사용/예약 ${task.local.budget.chargedMs}/${task.local.budget.maxVerificationMs}ms; 현재 예약 ${task.local.budget.reservedMs}ms; 남음 ${task.local.budget.remainingMs}ms`,
      `호출별 window: ${task.local.budget.attemptWindowMs}ms (협력적 취소; 전체 host/model/OS hard deadline 아님)`,
      `모델 사용량 UNKNOWN / host 수정 권한 ${task.local.hostMutationAuthority}. 부모 사망·불명 상태의 세션을 자동 회수하지 않음.`,
    ] : []),
    ...(task.usage ? [
      `Pi live usage: ${task.usage.state}; 관찰 ${task.usage.samples}/${task.usage.maxSamples}${task.usage.captureLimitReached ? ' (추가 관찰 한도 도달)' : ''}`,
      `보고된 token 부분합: ${task.usage.knownTokenSubtotal?.total ?? 'UNKNOWN'}; token 불명 관찰 ${task.usage.unknownTokenSamples}`,
      `양수 host 비용 추정 부분합: ${task.usage.positiveCostEstimateSubtotal ?? 'UNKNOWN'}; 비용 추정 불명 관찰 ${task.usage.unknownCostEstimateSamples}`,
      '전체 task 사용량/실제 과금 UNKNOWN. live main-assistant metadata 부분 관찰이며 실제 과금 hard cap 아님.',
      ...(task.usage.stopControl ? [`관측 경계 중단: ${task.usage.stopControl.decision} / ${task.usage.stopControl.reason??'현재 누적 관측 조건 미도달'}; 불명 metadata/관찰 cap도 영구 중단 조건`] : ['usage 관찰만 사용; token/비용 중단 정책 없음.']),
    ] : []),
    ...(task.acceptance ? formatAcceptance(task.acceptance) : []),
    ...task.gates.flatMap(g => [
      `  ${g.gateId}: ${g.latestStatus}${g.evidenceId ? ` (기록 ${g.evidenceId})` : ''}; 현재 유효성 ${g.current.freshness}`,
      ...(g.evidenceId ? [`    ${g.current.reasons.join(', ')}`] : []),
      ...(g.testExpectations ? [`    고정 leaf: ${g.testExpectations.state}; ${g.testExpectations.matched}/${g.testExpectations.expected}; 불충족 index ${g.testExpectations.unmet.map(x=>x.index+':'+x.reason).join(', ')||'없음'} (현재 freshness/완료 아님)`] : []),
      ...(g.current.observationIssues ? (['before', 'after'] as const).flatMap(stage => {
        const issues = g.current.observationIssues![stage].filter(i => !['DEPENDENCY_COVERAGE_UNKNOWN', 'GIT_INDEX_UNOBSERVED', 'STABILITY_UNVERIFIED'].includes(i));
        return issues.length ? [`    ${stage} 관찰 제한: ${issues.join(', ')}`] : [];
      }) : []),
      ...(g.current.changedPaths.length ? [`    관찰된 변경: ${g.current.changedPaths.map(p => preview(p)).join(', ')}${g.current.changesTruncated ? ' (앞 32개)' : ''}`] : []),
    ]),
    ...(task.baseline ? [
      `최초 입력 기준: ${task.baseline.id} (${task.baseline.capturedAt}); ${task.baseline.comparison} (쓰기 귀속/완료 증명 아님)`,
      ...task.baseline.changedPaths.map(p => `  최초 기준 대비: ${preview(p)}`),
      ...(task.baseline.changesTruncated ? ['  기준 변경 표시는 일부입니다.'] : []),
    ] : []),
    ...(task.inputObservation.domain ? [
      `Git index: ${task.inputObservation.domain.index.state}; 추적 ${task.inputObservation.domain.index.entries.length} / 미관찰 ${task.inputObservation.domain.trackedUnobserved.length}`,
      `비추적 관찰: ${task.inputObservation.domain.untrackedEntries.length} / 출력 inventory: ${task.inputObservation.domain.outputEntries.length} (ignored 포함; 출력도 입력 비교 유지)`,
      '의존성/환경은 선언한 설치 tree와 고정 runner 계획만 관찰하며 전체 closure는 미확인입니다.',
    ] : []),
    ...(task.inputObservation.enabled ? [
      `입력 관찰: ${task.inputObservation.capturedAt ?? '이번 조회에서 수집하지 않음'}; 부분 범위/실행 안정성 미확인`,
      ...(task.inputObservation.issues.length ? [`관찰 제한: ${task.inputObservation.issues.join(', ')}`] : []),
      ...(task.inputObservation.coverage ? [
        `기록된 입력: ${task.inputObservation.coverage.entries} entries / 내용 해시 ${task.inputObservation.coverage.hashedFiles} files / 문제 ${task.inputObservation.coverage.problemEntries} entries (프로젝트 전체 비율 아님)`,
        ...task.inputObservation.coverage.samples.map(s => `  관찰 불명: ${preview(s.path)} — ${s.reason}`),
        ...(task.inputObservation.coverage.samplesTruncated ? ['  관찰 문제 표시는 일부입니다.'] : []),
      ] : []),
      `필수 파일 확인: ${task.inputObservation.required.state}; 관찰 ${task.inputObservation.required.observed}/${task.inputObservation.required.declared} (선언 파일만, 실행 안정성/완료 아님)`,
      ...task.inputObservation.required.samples.map(s => `  미확인 필수 파일: ${preview(s.path)} — ${s.reason}`),
      ...(task.inputObservation.required.samplesTruncated ? ['  미확인 필수 파일 표시는 일부입니다.'] : []),
    ] : ['입력 관찰: 설정 없음. 기존 작업에 자동으로 읽기 범위를 추가하지 않습니다.']),
    `최근 기록이 PASS가 아닌 Gate: ${task.gatesWithoutLatestPass.join(', ') || '없음 — 현재 코드의 충족/완료 판정은 아님'}`,
    ...(task.operationPending ? ['작업 예약이 남아 있습니다. 살아 있는 실행과 사망한 owner를 자동 구분하지 않습니다. 임의 잠금 삭제 금지.'] : []),
    ...(task.stopRequested ? ['중단 요청은 영구적입니다. STOP_REQUESTED이면 종료 미확인; STOPPED도 외부 writer 부재를 보증하지 않습니다.'] : []),
    `freshness: ${task.freshness} / completion: UNAVAILABLE / assurance: advisory / isolation: none`,
  ].join('\n');
}
export async function approveGuided(context: TaskContext, id: string, signal: AbortSignal): Promise<TaskView> {
  if (!process.stdin.isTTY || !process.stdout.isTTY) throw new Rejected('INTERACTIVE_TTY_REQUIRED');
  const review = await taskReview(context, id);
  if (review.approved) return taskStatus(context, id);
  const c = review.contract;
  console.log(`작업: ${c.id}\n제목: ${preview(c.title)}\n목표: ${preview(c.goal)}\n선언한 수정 범위: ${c.declaredModifyPaths.map(p => preview(p)).join(', ') || '없음'} (쓰기 권한/차단 아님)\n필수 Gate: ${c.gateIds.join(', ')}\n검증 예약 한도: ${c.maxAttempts}회 (예약 후 차단도 소비; 재승인으로 초기화 안 됨)`);
  if (c.localPolicy) console.log(`개인 로컬 신뢰 모델: ${c.localPolicy.profile}\n별도 운영자 CLI의 선언을 신뢰합니다. TTY는 인간 인증 증거가 아니며 동일 UID/신뢰된 확장 공격은 범위 밖입니다.\n누적 verification window ${c.localPolicy.maxVerificationMs}ms / 호출당 ${c.localPolicy.attemptWindowMs}ms. 예약은 먼저 차감하고 불명 상태는 유지합니다.\nPi 세션의 협력적 독점은 같은 workspace/state root의 검증 경로만 통제합니다. 이 lease 자체는 native 수정 권한이나 외부 writer 격리가 아닙니다.`);
  if (c.runBinding) console.log('Gate 예약/실행 연결: task-gate-run-v1 (v2 계약, 양측 관측 일치 시 진단만 가능; 재실행·복구 없음)');
  if (c.codingPolicy?.profile === 'room-coding-v1') console.log(`작업방 opt-in: 정상 호스트 종료 후 지정 파일을 원본에 자동 반영하고 모든 Gate를 실행합니다. 실패해도 자동 롤백하지 않습니다.\n작업방에 복사할 추가 문맥: ${c.codingPolicy.roomContext!.map(p=>preview(p)).join(', ') || '없음'}; 실제 모델에 전달될 수 있습니다.`);
  if (c.codingPolicy) console.log(`${c.codingPolicy.profile==='pi-coding-v1'?'Pi coding':'Room coding'} opt-in: ${c.codingPolicy.profile}\n실제 허용 쓰기: ${c.codingPolicy.writePaths.map(p => preview(p)).join(', ')} / 수정 예약 최대 ${c.codingPolicy.maxMutations}회\n허용 read/write/edit는 승인한 부분 범위의 UTF-8 일반 파일만 사용합니다. 부모 directory 자동 생성/삭제/임의 bash는 없습니다.\nGit/host/Harness/알려진 secret·관리 경로와 launcher는 보호합니다. Veyrix metadata workspace는 별도 ownership opt-in과 불변 binding이 필요합니다.\n워크스페이스 metadata 존재 여부를 확인합니다. 외부 writer/악의적 rename/동일 UID 프로그램에 대한 격리는 아닙니다. 검증은 고정 Docker image에서만 실행합니다.`);
  if (c.codingOwnership?.profile === 'veyrix2-project-state-v1') console.log(`Veyrix 2 프로젝트 상태 opt-in: .veyrix/state.json만 읽습니다.\nstate ${c.codingOwnership.stateDigest}; 파일 ${c.codingOwnership.files} / 링크 ${c.codingOwnership.links}. 관리 파일 수정·Skill 본문 읽기·sync는 허용하지 않습니다. 상태가 바뀌면 중단합니다.`);
  else if (c.codingOwnership) console.log(`Veyrix ownership opt-in: ${c.codingOwnership.profile}\n추가 control-metadata 읽기: veyrix.lock.json, .agents/veyrix/managed.json (각 2 MiB 이하; snapshot readPaths 자동 확대 없음; exclusions 우선).\n이 명시적 선택은 계획/초안 생성 단계의 두 파일 읽기도 허용합니다.\nlock ${c.codingOwnership.lockDigest}\nreceipt ${c.codingOwnership.receiptDigest}\nschema ${c.codingOwnership.schema}; 파일 ${c.codingOwnership.files} / 링크 ${c.codingOwnership.links}. 구조/쌍 바인딩만 확인하며 YAML/Skill 본문/실제 link target/Veyrix audit는 읽거나 실행하지 않습니다.\n.agents/.pi/.opencode/.claude/.zcode/.agent 및 manifest/lock은 계속 수정 금지. metadata 변경/write.lock 존재 시 차단하며 새 계약 없이 재바인딩하지 않습니다.`);
  if (c.usagePolicy) console.log(`Pi live usage opt-in: ${c.usagePolicy.profile}; task 누적 최대 ${c.usagePolicy.maxSamples}개 metadata 관찰.\nturn_end의 숫자/stop reason만 기록하며 대화 원문·인증·session history를 읽지 않습니다.\n0/누락/잘못된 값은 알려진 무료 사용이 아닙니다. 부분 token/host 비용 추정만 표시하고 전체 사용량·과금은 UNKNOWN입니다.\n관찰 한도는 모델 호출/비용 한도가 아니며 자동 compaction/누락·중단/다른 host의 사용은 포함하지 않습니다.`);
  if (c.usagePolicy?.stopPolicy) console.log(`관측 경계 중단 정책: ${JSON.stringify(c.usagePolicy.stopPolicy)}\n누적 token/선택한 양수 비용 추정 한도 이상, 불명 metadata, 관찰 capacity 도달이면 작업을 영구 중단합니다.\n현재 응답과 도구 효과는 이미 발생할 수 있고 token/실제 청구액 hard cap이 아닙니다. 누락 hook/compaction/retry 사용량 전체는 닫히지 않습니다.`);
  if (review.plan.config.taskGatePolicy) console.log(`프로젝트 필수 고정 test Gates: ${review.plan.config.taskGatePolicy.requiredGateIds.join(', ')} (누락/면제/자동 축소 불가)`);
  if (c.acceptancePolicy) {
    console.log('고정 acceptance 매핑: 운영자가 주장과 Gate의 관계를 선언합니다. 의미/전체 목표 충족은 인증하지 않습니다.');
    for (const criterion of c.acceptancePolicy.criteria) console.log(`  ${criterion.id}: ${preview(criterion.claim)} -> ${criterion.gateIds.join(', ')}`);
    console.log('매핑된 Gate는 testExpectations가 있는 test여야 합니다. 모든 선택 Gate/기존 정책은 유지하며, 과거 PASS를 현재 완료로 승격하지 않습니다.');
  }
  for (const gate of c.gateIds) console.log(formatPlan(review.plan, gate, context.stateRoot, 'task'));
  if (!(await confirm(signal, '이 작업의 고정 계획을 확인할까요? 지금 테스트를 실행하지는 않습니다.')) || signal.aborted) throw new Rejected('APPROVAL_CANCELLED');
  await approveTask(context, id, c.integrityDigest, signal, c.localPolicy ? { channel: 'operator-cli', processNonce: randomUUID() } : undefined);
  return taskStatus(context, id);
}
export async function taskMain(argv: string[]): Promise<number> {
  const controller = new AbortController(); const abort = () => controller.abort();
  process.once('SIGINT', abort); process.once('SIGTERM', abort);
  let json = argv.includes('--json');
  try {
    if (!argv.length || (argv.length === 1 && ['--help', 'help'].includes(argv[0]))) { console.log(taskHelp); return 0; }
    const [action, ...args] = argv;
    const common = ['workspace', 'state-dir'];
    const creation = ['run-binding', 'id', 'title', 'goal', 'scope', 'gates', 'max-attempts', 'config', 'trust-profile', 'max-verification-ms', 'attempt-window-ms', 'coding-scope', 'max-mutations', 'coding-ownership', 'usage-profile', 'max-usage-samples', 'acceptance-json', 'usage-stop-profile', 'stop-known-tokens', 'stop-positive-cost-estimate'];
    const allowed: Record<string, string[]> = {
      start: [...common, ...creation], create: [...common, ...creation, 'json'], approve: [...common, 'id'],
      'export-review': [...common, 'id', 'current-inputs'], diagnose: [...common, 'id', 'operation', 'json'], handoff: [...common, 'id', 'current-inputs', 'json'], workflow: [...common, 'id', 'current-inputs', 'json'],
      history: [...common,'id','json'], feedback: [...common,'id','evidence','finding','json'],
      run: [...common, 'id', 'gate', 'json'], status: [...common, 'id', 'json'], stop: [...common, 'id', 'json'], list: [...common, 'json'],
    };
    if (!Object.hasOwn(allowed, action)) throw new Rejected('INVALID_TASK_COMMAND');
    const flags: Record<string, string> = {};
    for (let i = 0; i < args.length; i++) {
      const key = args[i].slice(2);
      if (!args[i].startsWith('--') || !allowed[action].includes(key) || Object.hasOwn(flags, key)) throw new Rejected('INVALID_CLI_ARGUMENTS');
      if (key === 'json') { json = true; flags[key] = 'true'; continue; }
      const value = args[++i]; if (!value || value.startsWith('--')) throw new Rejected('INVALID_CLI_ARGUMENTS'); flags[key] = value;
    }
    const context = { workspace: flags.workspace || process.cwd(), stateRoot: flags['state-dir'] || stateRoot() };
    const output = (task: TaskView) => console.log(json ? JSON.stringify(task) : formatTask(task));
    if (action === 'list') {
      const list = await listTasks(context);
      console.log(json ? JSON.stringify(list) : (list.tasks.map(t => `${t.taskId}: ${t.phase} — ${preview(t.title)}`).join('\n') || '등록된 작업이 없습니다.') + (list.truncated ? '\n목록은 256개로 제한됩니다.' : '')); return 0;
    }
    if (!flags.id) throw new Rejected('TASK_ID_REQUIRED', { message: '예: --id regression (작업을 찾을 때도 같은 id 사용)' });
    if (action === 'history') {
      const h = await taskHistory(context,flags.id);
      const lines = () => [`작업 ${h.taskId} · 확정된 Gate 요청 ${h.summary.settled}건 · 운영자 의견 없음 ${h.summary.unreviewed}건`,
        ...h.rows.map((r,i)=>{
          const t = r.response.tests;
          const counts = t ? `테스트 통과 ${t.passed}/${t.total}, 실패 ${t.failed}, skip ${t.skipped}, todo ${t.todo}, 취소 ${t.cancelled}` : '테스트 수 미관측';
          return `${i+1}. ${r.response.capturedAt} · ${r.request.gateId} [기준: ${r.request.criterionIds.join(', ') || '미연결'}] → ${r.response.evidenceId} → ${r.gateReview.status} (${r.gateReview.reasonCodes.join(', ')}) · ${counts} · 운영자 의견: ${r.operatorFeedback?.finding ?? '미기록'}`;
        }),
        ...(h.pending ? [`미정산 Gate 요청: ${h.pending.gateId} / 예약 ${h.pending.attemptId} (응답·효과 미확정)`] : []),
        '예약 전 거부·모델 대화는 포함하지 않습니다. 현재 입력 미관찰 / 검토자 미인증 / 완료 판정 없음.'];
      if (!await writeOutput(process.stdout,(json ? JSON.stringify(h) : lines().join('\n'))+'\n')) return 2;
      return 0;
    }
    if (action === 'feedback') {
      const store = new TaskStore(context.stateRoot,await exact(context.workspace,'directory'));
      const r = await store.recordFeedback(flags.id,flags.evidence,flags.finding);
      return await writeOutput(process.stdout,(json ? JSON.stringify(r) : `운영자 의견 기록: ${r.evidenceId} / ${r.finding} (Gate 판정 불변)`)+'\n') ? 0 : 2;
    }
    if (action === 'export-review') {
      if(flags['current-inputs']!=='observe')throw new Rejected('EXPORT_REQUIRES_INPUT_OBSERVATION');
      const bytes=encodeReview(await taskHandoff({...context,taskId:flags.id,currentInputs:'observe'}));
      if(!await writeOutput(process.stdout,bytes))throw new Rejected('REVIEW_OUTPUT_FAILED');
      return await writeOutput(process.stderr,byteDigest(bytes)+'\n') ? 0 : 2;
    }
    if (action === 'handoff'||action === 'workflow') {
      if(flags['current-inputs']&&flags['current-inputs']!=='observe')throw new Rejected('INVALID_CLI_ARGUMENTS');
      const h=await taskHandoff({...context,taskId:flags.id,currentInputs:flags['current-inputs']?'observe':'not-observed'});
      if(action==='workflow'){const w=workflowView(h);console.log(json?JSON.stringify(w):formatWorkflow(w));}
      else console.log(json?JSON.stringify(h):formatHandoff(h));
      return 0;
    }
    if (action === 'diagnose') {
      if (!flags.operation) throw new Rejected('FILE_OPERATION_ID_REQUIRED');
      const result = await diagnoseFileOperation({ ...context, taskId: flags.id, operationId: flags.operation });
      console.log(json ? JSON.stringify(result) : formatFileDiagnosis(result)); return result.status === 'OBSERVED' ? 0 : 2;
    }
    if (action === 'start' || action === 'create') {
      if (action === 'start' && (!process.stdin.isTTY || !process.stdout.isTTY)) throw new Rejected('INTERACTIVE_TTY_REQUIRED');
      if (!flags.goal) throw new Rejected('TASK_GOAL_REQUIRED');
      const configPath = flags.config || '.veyrix-harness/config.json';
      const plan = await loadPlan(context.workspace, configPath);
      const gateIds = flags.gates ? flags.gates.split(',') : Object.keys(plan.config.gates);
      if (flags['max-attempts'] && !/^[0-9]+$/u.test(flags['max-attempts'])) throw new Rejected('INVALID_TASK_INPUT');
      if (flags['trust-profile'] && flags['trust-profile'] !== 'local-operator-v1') throw new Rejected('INVALID_LOCAL_POLICY');
      if (!flags['trust-profile'] && (flags['max-verification-ms'] || flags['attempt-window-ms'])) throw new Rejected('LOCAL_POLICY_REQUIRED');
      for (const key of ['max-verification-ms', 'attempt-window-ms']) if (flags[key] && !/^[0-9]+$/u.test(flags[key])) throw new Rejected('INVALID_LOCAL_POLICY');
      if (flags['max-mutations'] && (!flags['coding-scope'] || !/^[0-9]+$/u.test(flags['max-mutations']))) throw new Rejected('INVALID_CODING_POLICY');
      const ownership = flags['coding-ownership'];
      if (ownership && (!flags['coding-scope'] || (ownership !== 'veyrix-receipt-v1' && ownership !== 'veyrix2-project-state-v1'))) throw new Rejected('INVALID_CODING_OWNERSHIP');
      if (flags['usage-profile'] && flags['usage-profile'] !== 'pi-live-usage-v1') throw new Rejected('INVALID_USAGE_POLICY');
      if (flags['max-usage-samples'] && (!flags['usage-profile'] || !/^[0-9]+$/u.test(flags['max-usage-samples']))) throw new Rejected('INVALID_USAGE_POLICY');
      const stopProfile=flags['usage-stop-profile'];
      if(stopProfile&&(stopProfile!=='observed-usage-stop-v1'||!flags['usage-profile']||!flags['stop-known-tokens']))throw new Rejected('INVALID_USAGE_POLICY');
      if(!stopProfile&&(flags['stop-known-tokens']||flags['stop-positive-cost-estimate']))throw new Rejected('INVALID_USAGE_POLICY');
      if(flags['stop-known-tokens']&&!/^[0-9]+$/u.test(flags['stop-known-tokens']))throw new Rejected('INVALID_USAGE_POLICY');
      if(flags['stop-positive-cost-estimate']&&!/^(?:0|[1-9][0-9]*)(?:\.[0-9]+)?$/u.test(flags['stop-positive-cost-estimate']))throw new Rejected('INVALID_USAGE_POLICY');
      let acceptancePolicy: AcceptancePolicy | undefined;
      if (flags['acceptance-json']) {
        acceptancePolicy = parseAcceptancePolicy(flags['acceptance-json'], gateIds);
      }
      const total = Number(flags['max-verification-ms'] ?? 300000);
      if (controller.signal.aborted) throw new Rejected('APPROVAL_CANCELLED');
      await createTask({ ...context, configPath }, { ...(flags['run-binding']?{runBinding:flags['run-binding']}:{}),id: flags.id, title: flags.title || Array.from(flags.goal).slice(0, 80).join(''), goal: flags.goal,
        declaredModifyPaths: flags.scope ? flags.scope.split(',') : flags['coding-scope'] ? flags['coding-scope'].split(',') : [], gateIds, maxAttempts: flags['max-attempts'] ? Number(flags['max-attempts']) : Math.max(5, gateIds.length),
        ...(acceptancePolicy ? { acceptancePolicy } : {}),
        ...(flags['trust-profile'] ? { localPolicy: { profile: 'local-operator-v1', maxVerificationMs: total,
          attemptWindowMs: Number(flags['attempt-window-ms'] ?? Math.min(total, 60000)) } } : {}),
        ...(flags['usage-profile'] ? { usagePolicy: { profile: 'pi-live-usage-v1', maxSamples: Number(flags['max-usage-samples'] ?? 32),
          ...(stopProfile?{stopPolicy:{profile:stopProfile,maxKnownTokens:Number(flags['stop-known-tokens']),...(flags['stop-positive-cost-estimate']?{maxPositiveCostEstimate:Number(flags['stop-positive-cost-estimate'])}:{})}}:{}) } } : {}),
        ...(flags['coding-scope'] ? { codingPolicy: { profile: 'pi-coding-v1', writePaths: flags['coding-scope'].split(','), maxMutations: Number(flags['max-mutations'] ?? 50),
          ...(ownership ? { ownership: { profile: ownership } } : {}) } } : {}) });
      if (action === 'create') { output(await taskStatus(context, flags.id)); return 0; }
      console.log(`초안 등록: ${flags.id}. 확인을 취소하면 DRAFT로 남습니다.`);
    }
    if (action === 'approve' || action === 'start') { output(await approveGuided(context, flags.id, controller.signal)); console.log(`다음: task run --id ${flags.id} (Gate가 여러 개면 --gate ID)`); return 0; }
    if (action === 'status') { output(await taskStatus(context, flags.id)); return 0; }
    if (action === 'stop') { output(await stopTask(context, flags.id)); return 0; }
    const { contract: runContract } = await new TaskStore(context.stateRoot, await exact(context.workspace, 'directory')).read(flags.id);
    let result: TaskRun;
    if (runContract.localPolicy) {
      const handle = await openLocalSession(context, flags.id, runContract.integrityDigest, { host: 'operator-cli', frontend: 'cli', version: process.version,
        sessionId: randomUUID(), processId: process.pid, processNonce: randomUUID(), profileDigest: await localProfileDigest('operator-cli') }, controller.signal);
      try { result = await runTask(context, flags.id, flags.gate, controller.signal, runContract.integrityDigest, handle); }
      finally { try { await closeLocalSession(context, flags.id, handle); } catch { throw new Rejected('TASK_NEEDS_RECONCILIATION'); } }
      result.task = await taskStatus(context, flags.id, !controller.signal.aborted);
    } else result = await runTask(context, flags.id, flags.gate, controller.signal);
    console.log(json ? JSON.stringify(result) : `${formatResult(result.result)}\n\n${formatTask(result.task)}`);
    return result.result.status === 'ACTUAL_PASS' ? 0 : result.result.status === 'ACTUAL_FAIL' ? 1 : 2;
  } catch (error) {
    const result = blockedError(error);
    if(argv[0]==='export-review')await writeOutput(process.stderr,JSON.stringify(result.reasonCodes)+'\n');
    else console.log(json ? JSON.stringify(result) : formatResult(result));
    return 2;
  } finally { process.removeListener('SIGINT', abort); process.removeListener('SIGTERM', abort); }
}
