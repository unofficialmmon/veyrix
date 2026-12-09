# 사용자 인계 — 직접 해야 할 일과 하지 않아도 되는 일

## 먼저 결론

**현재 지원하는 전용 Pi/Harness 부분집합의 구현·회귀·인계 준비를 마쳤다.** 사용자가 하네스 코드를 고치거나 테스트 수백 개를 직접 돌릴 필요는 없다. 이미 성공한 세 가지 disposable smoke 검사도 반복하지 않는다.

현재 **ACTUAL_PASS: 일반 475/475, 실제 Docker 32/32, 실제 Pi 40/40**, typecheck/build. 실제 Pi 시험은 결정적 loopback provider이며 유료 모델 성능 시험이 아니다. 인계 기능의 구현·실패 보존은 [PHASE_1B_REPORT.md](PHASE_1B_REPORT.md) §25–26, 후속 검증은 [진행 기록](EXECUTION_PROGRESS.md)을 따른다.

**설계 0.2 전체 완료를 의미하지는 않는다.** 아래의 기술적 미지원 항목은 사용자에게 넘긴 숙제가 아니며, 체크박스/동의/로그인으로 해결되지 않는다. `completion: UNAVAILABLE`, `claimTruth: NOT_ESTABLISHED`를 유지한다.

원본 적용 여부를 아직 정하지 않았다면, 로그인·과금 없이 새 예제를 실행하는 **[도입 평가 가이드](PILOT.md)**부터 진행한다. 기존 smoke 작업은 재사용하지 않는다.

## 1. 실제 프로젝트로 넘어갈 때는 이 정보만 결정하면 된다

실제 작업을 시작하려면 다음 양식으로 답한다. 아직 정하지 않은 scope/테스트는 “초안 작성 요청”이라고 해도 된다. 비밀번호·토큰·인증 파일 내용은 보내지 않는다.

```text
대상 프로젝트 절대 경로:
이번 작업 목표:
성공 기준 2~3개: (구체적인 입력 → 기대 결과, 반드시 유지할 기존 동작)
수정 허용 범위: (또는 초안 작성 요청)
금지 작업: (예: DB/서비스/배포/외부 전송/생성 파일 변경)
실제 모델 실행: 지금은 안 함 / 허용
사용할 전용 Pi agent 경로와 provider/model-id: (실행할 때만)
계정 지출 한도와 제공자 측 제한 여부: (실행할 때만; 비밀 값 금지)
실사용 비교 실험: 지금은 안 함 / 별도 계획 요청
```

- 대상 선정은 해당 원본을 실행·수정하는 포괄 승인이 아니다. 작업별 지침/허용 경로/실행 Gate/외부 효과를 확인한 뒤 좁은 계획을 제시한다.
- 원본 Atelier를 선택하면 먼저 그 프로젝트의 `AGENTS.md`, Frozen 기준과 활성 작업 계획을 따른다. 이 양식만으로 `.env`, DB/서비스/마이그레이션/리셋/배포를 허용하지 않는다.
- 사용량 중단 기능은 실제 청구액의 hard cap이 아니다. **절대 초과하면 안 되는 비용 조건**이라면 제공자 측 강제 제한을 별도로 확인해야 한다. 그것을 확인할 수 없으면 해당 조건의 유료 실험은 시작하지 않는다.

이 정보를 받으면 **에이전트가** 설정 초안, 필요한 테스트/참조 pin, 필수 Gate, 새 task 등록 및 검사 절차를 준비한다. 사용자가 JSON과 해시를 손으로 관리할 필요는 없다.

## 2. 사용자만 할 일 — 계획 확인과 필요한 본인 인증

1. 제시한 목표·성공 기준·읽기/쓰기 범위·실행할 테스트·예산·한계를 검토한다.
2. 별도 operator 터미널의 `task start` 또는 `task approve`에서 실제 표시된 고정 계획을 확인한다. 잘못된 계획은 거절한다. 자동 `yes`, 파이프 승인, 필수 통제 삭제로 우회하지 않는다.
3. 새 로그인/MFA가 필요한 경우에만 Pi의 정상 인증 절차를 직접 처리한다. 기존 전용 agent의 유효한 인증이 있으면 무조건 다시 로그인할 필요는 없다. Harness는 인증을 복사하지 않는다.

정확한 실행 명령은 승인할 대상/설정에 맞춰 에이전트가 제공한다. 현재는 실제 대상과 지출 범위가 확정되지 않았으므로 원본 프로젝트용 임의 명령을 실행하지 않는다. 개인 로컬 operator-CLI 신뢰 전제는 이미 선택했으므로 다시 묻지 않는다.

## 3. 작업 뒤에는 결과의 의미를 최종 확인한다

에이전트는 수정·검증 후 `task handoff` 보고서를 준비한다. 사용자 판단은 다음 세 가지다.

- 요구했던 동작과 산출물이 맞는가?
- 고정한 테스트의 assertion/기대값이 그 요구를 실제로 검사하는가? 이름·해시·PASS만 믿지 않는다.
- 최초 baseline 대비 변경에 원치 않는 변경이나 외부 효과가 없는가?

마지막 검토 전에는 Pi를 정상 종료해 협력적 session lease가 닫히게 한다. 종료 확인 없이 잠금을 지우지 않는다. 정상 종료 뒤 이전 admission evidence는 STALE로 보일 수 있다. 과거 실행과 현재 관측 bytes 비교는 가능하지만 현재 실행 권한/FRESH가 되지는 않는다.

필요하면 운영자가 **기존 승인 task**에 대해 다음 읽기 전용 명령을 직접 실행할 수 있다. 변수는 실제 승인된 값으로 바꾼다.

```sh
WORKSPACE=/absolute/approved/project
STATE_DIR=/absolute/private/state
TASK_ID=existing-approved-task

# 기록만: source/config/daemon/model/Gate 실행 없음
veyrix2 harness task handoff --workspace "$WORKSPACE" --state-dir "$STATE_DIR" --id "$TASK_ID"

# 동결된 기존 snapshot scope 안의 현재 입력도 관찰
veyrix2 harness task handoff --workspace "$WORKSPACE" --state-dir "$STATE_DIR" --id "$TASK_ID" --current-inputs observe --json
```

`handoff`의 exit 0은 **보고서를 성공적으로 만들었다**는 뜻이다. `INCOMPLETE`도 exit 0일 수 있다. 이를 `&& deploy` 같은 완료 허가로 쓰지 않는다. 손상된 기록/부적절한 인자는 BLOCKED/exit2다.

### 반복 사용: Gate 요청 → 응답 → 검토 의견

승인된 task의 Gate를 평소대로 실행한다. 같은 비공개 `STATE_DIR`와 workspace를 유지하면, CLI를 종료해도 **정산된 시도마다** Gate 요청, evidence ID, 실행 결과, 자동 판정이 남는다. 별도 녹화나 서버는 필요 없다.

```sh
veyrix2 harness task history --id "$TASK_ID" --workspace "$WORKSPACE" --state-dir "$STATE_DIR"
# 필요할 때만: 사람이 확인한 행의 실제 evidence ID를 지정한다. 최신 PASS를 자동 선택하지 않는다.
veyrix2 harness task feedback --id "$TASK_ID" --workspace "$WORKSPACE" --state-dir "$STATE_DIR" \\
  --evidence "$EVIDENCE_ID" --finding weak-assertion
veyrix2 harness task history --id "$TASK_ID" --workspace "$WORKSPACE" --state-dir "$STATE_DIR" --json
```

`rows[].request`는 Gate와 연결한 기준 ID, `response`는 기록 시각·증거 ID·테스트 개수, `gateReview`는 기계 판정이다. 운영자 의견은 `operatorFeedback`으로 구분하며 기본값은 `null`이다. `summary`에서 미검토 수와 의견별 횟수를 확인한다. 예컨대 PASS인데 assertion이 약했다면 다음 **새 작업**에 더 강한 회귀 테스트를 제안한다. 이전 PASS·예산·승인을 고치지 않는다.

- 의견은 evidence당 한 번이며 `useful`, `missed-requirement`, `weak-assertion`, `unclear-output`, `environment-issue`, `inconclusive` 중 하나다. 자동으로 사람의 평가를 추측하지 않으며 작성자 신원을 인증하지 않는다. 저장/출력에 실패하면 덮어쓰지 말고 먼저 이력을 조회한다. 기록과 의견은 개별 파일 단위로 읽으며, 동시에 추가된 의견까지 원자적으로 조회했다는 뜻은 아니다.
- 이력 조회는 실행·승인·현재 소스 관찰 없이 이미 남은 기록을 읽는다. `pending`은 응답이 확정되지 않은 예약이다. 예약 이전 거부, 일반 채팅, 모델 응답 원문, 직접 실행한 비-task 명령은 이 이력에 없다.
- 새 의견 파일은 task 디렉터리에 비공개로 저장한다. 자유 문장·소스·로그 본문을 의견에 복사하지 않는다. **기존** 계약에는 목표와 경로가, evidence에는 제한된 실행 로그가 있을 수 있다. 보관 기간은 운영자가 정하며 자동 삭제·외부 전송은 하지 않는다.

### 보고서 해석

| 표시 | 해야 할 일 |
|---|---|
| `REVIEW_INPUTS_AVAILABLE` | 검토 자료 조건에서 확인된 누락 없음. 위 세 가지를 사람이 검토한다. VERIFIED/claim truth/완료 승인은 아님 |
| `LATEST_GATE_NOT_PASS`, `NAMED_TESTS_NOT_SATISFIED` | 최신 근거가 부족함. 이전 PASS로 대체하지 말고 에이전트에게 원인 분석을 맡긴다 |
| `CURRENT_INPUTS_DIFFER`, `GATES_USED_DIFFERENT_INPUTS` | 현재/각 Gate의 관측 입력이 다름. 기존 승인 범위·남은 예산에서 수정 및 필요한 Gate 재검증을 에이전트가 계획한다 |
| `GATE_WINDOW_INPUTS_DIFFER`, `GATE_WINDOW_INPUTS_UNOBSERVED`, `GATE_WINDOW_PLAN_CHANGED` / `GATE_WINDOW_PLAN_UNCONFIRMED` | Gate 실행 복사본과 전후 관측 또는 실행 직후 계획이 불일치/불명. 현재 파일이 같아 보여도 이전 기록을 그대로 보존하고 원인을 조사한다. 문제가 해결됐고 기존 승인·남은 예산·barrier 조건이 허용할 때만 새 검증을 계획한다. |
| `CURRENT_INPUTS_NOT_REQUESTED` | 기본 기록 전용 조회의 정상 한계. 현재 bytes 비교가 필요하면 `--current-inputs observe` 사용 |
| `SESSION_STILL_RECORDED` | 작업 또는 같은 작업공간에 세션이 기록돼 있다. Gate/수정 예약이 없어도 `--current-inputs observe`는 현재 파일을 읽지 않는다. 소유 세션의 정상 종료를 먼저 확인한다. PID나 기록 시각은 종료 증거가 아니다. |
| `UNRESOLVED_OPERATION_OR_BARRIER` | 새 실행 중지, 기록 보존. Gate `diagnose`/수정 `task diagnose`로 조사하며 잠금 삭제·채택·재실행 금지 |
| `PLAN_DRIFT`, 고정 test/관리 metadata 변경 | 기준을 통과시키려고 해시나 metadata를 바꾸지 않는다. 변경의 정당성을 검토하고 별도 새 계약이 필요한지 에이전트가 설명한다 |
| `PROJECT_GATE_FLOOR_NOT_DECLARED`, `FIXED_TEST_INPUTS_REQUIRED`, `REQUIRED_FILES_NOT_DECLARED` | 기존 작업을 자동 승격하지 않음. 더 강한 인계 조건이 필요하면 새 설정·새 task를 검토한다 |

승인한 acceptance 매핑이 있으면 텍스트에도 요구사항별 Gate와 마지막 evidence ID를 표시한다. `ALL_LATEST_PASS`는 그 요구사항에 연결한 Gate의 과거 기록이 모두 PASS였다는 뜻이다. 지금 진행 중인 시도의 결과나 요구사항 충족 판정이 아니다.

`task handoff`는 최신 **참조된** evidence만 읽고, 전후 task/stop/lock/session metadata를 비교한다. 모든 선택 Gate의 named-test PASS, Docker materialization identity, 선택한 현재 input, 최초 baseline 밖 변경과 프로젝트 최소 기준을 확인한다. 파일 내용·대화·인증·원문 로그를 보고서에 복사하지 않는다. readonly 검사이며 상태/카운터/승인/잠금을 변경하지 않는다.

**어디까지 진행됐는지 볼 때:** 같은 workspace/state에서 `task workflow --id ID --json`으로 Gate별 과거 결과·주장 의존 관계·인계 차단 이유를 볼 수 있다. 초안/중단/불명 예약/시도 소진을 구분하지만 다음 단계의 실행을 승인하지 않는다. [구현 및 실험 구분](ROADMAP_CHECKPOINT.md).

**원본 없는 별도 검토:** 준비된 작업은 [`task export-review` → `review-handoff`](DETACHED_REVIEW.md)로 넘길 수 있다. 수신자는 같은 패킷 바이트의 과거 기록만 보고, 직접 재검증하거나 실행하지 않는다. 중단·불완전 작업은 원래 로컬 인계를 사용한다. [OpenCode 읽기/제안 시험](SECOND_HOST.md)은 별개의 소비자 사례다. `review-suggestion`이 의견의 참조를 검사해도 해당 호스트에 실행·승인 권한이 생기지 않는다.

**검토 대상 파일을 찾을 때:** Gate별 `scopedRequiredFiles`에 필수 파일 중 수정 선언 범위 안에 있는 경로와 입력 복사본 지문이 표시된다. 실패한 Gate도 복사본을 식별할 수 있고, 없는 지문은 null이다. 이는 현재 파일의 검증이나 작성자 증명이 아니다. [비코드 공지 문서 사례](DOCUMENT_QA.md).

**미해결 예약을 조사할 때:** 텍스트의 `작업 상태`와 `Gate별 마지막 확정 기록`을 구분한다. `OPERATION_PENDING`과 이전 `ACTUAL_PASS`가 함께 보여도 그 PASS는 미정산 시도의 결과가 아니다. 텍스트가 진단 명령을 제공하면 `WORKSPACE`와 `STATE_DIR`를 원래 작업과 같은 절대경로로 지정하고 그 명령만 실행한다. JSON에서는 `pendingInvestigation`을 먼저 본다. `ACTIVE_FILE_RESERVATION`이면 `target.taskId`와 `target.operationId`를 사용해 **같은 workspace와 state-dir에서** 아래 명령으로 기록을 조회할 수 있다. 인계 자체는 이 명령을 실행하지 않는다. 대상이 있어도 결과 파일은 없거나 손상됐을 수 있다.

```sh
veyrix2 harness task diagnose --workspace "$WORKSPACE" --state-dir "$STATE_DIR" --id "$TASK_ID" --operation "$OPERATION_ID" --json
```

새 task에서 `--run-binding task-gate-run-v1`을 선택한 경우 `MATCHED_GATE_RESERVATION`이면 `target.runId`로만 같은 workspace/state-dir의 `diagnose --id <runId>`를 조회한다. `RUN_BINDING_UNCONFIRMED`면 양측 대응을 확인할 수 없어 연결하지 않는다. v1의 `GATE_RUN_NOT_BOUND`면 Gate **예약**만 확인한 것이다. `task.pendingGateAttempt`나 같은 Gate의 마지막 PASS ID를 `diagnose --id`에 대신 넣지 않는다. `BARRIER_WITHOUT_RESERVATION`은 해당 작업을 식별할 수 없는 잠금/세션이고, `HANDOFF_RECORDS_CHANGED`면 인계를 다시 **조회**한다(재실행 아님). `NO_PENDING_RESERVATION`도 모든 외부 효과가 끝났다는 뜻은 아니다. 어느 경우도 복구 승인이나 완료 판정이 아니다.

일치 결과도 수집 원자성·A→B→A 부재·조회 뒤 안정성·전체 입력 closure를 증명하지 않는다. stopped/예산 소진 작업의 과거 자료도 검토할 수 있지만 재실행 허가는 아니다. 세션을 닫은 것만으로 외부 writer가 사라졌다고 보지 않는다.

## 이번에 에이전트가 추가한 통제

- **프로젝트 최소 Gate:** `taskGatePolicy`에 정한 named/pinned test Gate를 task 선택에서 빼면 등록/실행 전 차단한다. Gate나 예산을 몰래 추가하지 않는다. 기존 필수 통제·선택 Gate도 유지한다. [TASK_MVP.md](TASK_MVP.md).
- **관측 사용량 중단:** 새 `usagePolicy.stopPolicy`를 선택하면 누적 알려진 token/선택한 양수 비용 추정 threshold, 해당 값 불명, sample cap에서 작업을 영구 중단한다. Pi native abort를 요청하고 같은 task의 새 입력·세션 교체로 재개되지 않도록 검사한다. 기존 관찰 전용 작업은 그대로다. [HOST_USAGE.md](HOST_USAGE.md).
- **통합 인계 점검:** 다른 시점/입력의 PASS를 묶어 완료로 오인하지 않도록 자료 비교와 미해결 항목을 한 보고서에 제공한다.

## 사용자에게 떠넘기지 않는 기술적 미지원

| 항목 | 처리 |
|---|---|
| 전체 모델/재시도/compaction 사용량과 실제 청구액 hard cap | 부분 관측만 지원. 제공자·host 계약 없이는 인증하지 않는다. 사용자 테스트 통과로 해결되지 않음 |
| 임의 외부 writer 배제, 원자적 source snapshot, 완전한 dependency/environment closure | 현재 협력적 도구·선택 입력 범위보다 강한 보장. FRESH/STRICT Modify 미지원 |
| 불명 효과의 자동 recovery/takeover | 확인된 권한·효과 근거가 없으므로 미구현. 운영자에게 `rm lock`, 다른 state-root 우회, 재시도를 권하지 않음 |
| 의미적 참과 VERIFIED/finish | 인간 목표 검토와 개별 테스트 증거를 넘어서는 자동 인증은 제공하지 않음 |
| 일반 Pi/Web 및 별도 Codex/Claude host adapter | 미지원. `openai-codex/...` Pi provider는 별도 Harness Codex adapter가 아님 |

이는 추가 설계·host/backend 검증이 필요한 제품 범위다. **사용자 단계가 끝나면 설계 0.2 전체가 자동 완성된다고 약속하지 않는다.** 현재 제공하는 것은 고정 조건 아래 편집·검증·근거 보존과 검토 준비를 연결한 제한적 로컬 도구다.

## 보존 및 비용 주의

과거 `smoke-01`은 영구 STOPPED이며 그대로 둔다. 새 실제 작업은 새 ID/계약을 사용한다. 이전의 성공한 smoke 세 항목을 반복하지 않는다. 사용자 auth/session은 읽거나 archive하지 않는다.

§16의 settings hash 변경 원인 UNKNOWN, Phase1A 임시 evidence 링크 NOT_AVAILABLE는 역사적 예외로 남아 있다. 이후 지문 보존으로 이 예외가 해소되지는 않는다. §25 archive `evidence/handoff-ZLUVZY.tar.gz`와 §26 선별 증거 `evidence/window-aC3oqUZ7/`는 전체 실행 환경 보존이나 보안 인증이 아니다.
