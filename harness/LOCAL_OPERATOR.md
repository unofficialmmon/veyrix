# 개인 로컬 신뢰 모델 — `local-operator-v1`

## 선택한 전제와 보장 수준

사용자가 **별도 터미널에서 실행하는 운영자 CLI를 신뢰**하는 개인 로컬 모델을 선택했다. 이 프로필은 해당 전제를 고정 계약·승인·세션·예산 기록에 명시한다. 같은 UID의 적대적 프로그램/신뢰된 확장, 모델이 arbitrary shell을 사용할 수 있는 다른 coding profile은 이 전제 밖이다.

**TTY/y/RPC/nonce/checksum을 인간 인증으로 부르지 않는다.** 승인 record는 `trust: local-operator-assumed`, `authentication: not-established`, actor는 관측한 OS UID다. namespace 시험의 UID는 namespace 기준이며 실제 로그인한 인간의 identity가 아니다. 별도 승인 daemon/서명 서비스/모델 실행기는 추가하지 않았다.

모든 결과는 여전히 **advisory / isolation none / completion UNAVAILABLE**이다. FRESH·VERIFIED·STRICT Modify·완전한 설계 0.2 Admission/CapabilityReport를 구현한 것은 아니다. 지원되는 개인 로컬 **검증 세션 결합**을 추가한 것이다. 필수 `requiredControls`의 실행 전 차단은 유지한다.

## 새 작업만 opt-in

기존 설정과 작업을 자동 변환하지 않는다. v2 입력 정책을 검토해 준비한 새 task에서 선택한다.

```sh
VH=/home/lunardev/development/tools/veyrix-harness/dist/src/cli.js
node "$VH" task start --id local-check --goal '고정 Gate 검증 이력' \
  --trust-profile local-operator-v1 \
  --max-verification-ms 300000 --attempt-window-ms 60000
```

이 명령은 실행 예시다. 원본 프로젝트 설정·trust·필수 통제를 자동으로 바꾸지 않는다. `snapshot.profile`은 `workspace-inputs-v2`여야 하며 기존 Git/읽기 범위/필수 파일 조건을 유지한다. `--scope`는 선언일 뿐 읽기 권한이나 native 쓰기 허가가 아니다.

- `start`/`approve`는 stdin/stdout TTY에서 고정 계획·추가 읽기·신뢰 전제·한도를 보여주고 확인한다. 확인 전 테스트를 실행하지 않는다. 거절은 DRAFT, 확인 중 drift는 차단이다.
- `create --json`은 초안만 만든다. 모델 도구에는 create/approve가 없다.
- 누적 검증 window 기본 **300000 ms**, 호출별 window 기본 **min(60000, 누적 한도) ms**다. API의 `localPolicy`에는 두 값을 명시한다. 누적 한도 100~3600000 ms, 호출별 50~300000 ms이며 호출별 값이 총한도보다 클 수 없다.
- Gate 예약 횟수는 기존 `maxAttempts`를 유지한다. 재확인·session 교체·새 admission으로 횟수/시간/최초 baseline을 초기화하지 않는다. 이 프로필도 revision/예산 확대·자동 resume/takeover 기능은 제공하지 않는다.
- `run`에 정책/시간/승인 확대 인자를 주거나 bare verifier로 task 예산을 우회하는 모델 경로는 없다. 다른 state root·다른 host·직접 OS 명령까지 통제하는 전역 예산은 아니다.

## 승인·세션·협력적 소유권

최초 확인은 기존 불변 baseline과 별도 `verifier-local-approval`을 먼저 저장한 뒤 state 참조를 commit한다. 계약/config/계획/정책/채널/UID/process nonce를 결합하지만 인간 인증·휴대 가능한 capability가 아니다. 참조 없는 approval/admission을 자동 채택하지 않는다.

### 운영자 CLI

```sh
node "$VH" task run --id local-check
node "$VH" task status --id local-check
node "$VH" task stop --id local-check
```

각 `task run` 프로세스가 새 session/admission을 획득하고 검증한 뒤 정상 종료 시 해제한다. 짧은 `start` 명령을 영구 owner로 남기지 않는다. 범위·계획·남은 예산 안에서의 반복 검증은 새 확인을 요구하지 않는다.

### 전용 최소 Pi CLI

기존 [최소 Pi 실행 조건](README.md)에 승인된 task를 고정한다.

```text
--vh-task local-check --vh-task-digest REVIEWED_CONTRACT_DIGEST
```

기본 verifier-only frontend는 **Pi CLI 1.4.0 / RPC**다. 새 `pi-coding-v1` task/binding은 같은 CLI의 TUI/RPC를 지원한다. [PI_CODING.md](PI_CODING.md)의 전용 최소 `code` launcher와 별도 쓰기 opt-in이 필요하다. 원래 사용자 Pi/Web/임의 MCP·확장 조합은 인증하지 않았다. RPC는 인간 승인 수집 경로가 아니다. 인간 확인은 별도 operator CLI에만 둔다.

- 검증 입력은 계속 `vh_verify({gateId})`만 받는다. task/정책/승인/admission/epoch/nonce/예산을 넣을 수 없다. 기본 모드는 native 도구를 차단하고, 별도 coding 모드만 read/write/edit를 고정 정책에 연결한다. bash는 두 모드 모두 차단한다.
- 고정 task/digest/config/선택 Gate와 fresh host context를 검사한다. 실제 host session ID, frontend/version, process PID+nonce, 고정 Harness 파일의 **disk profile digest**, workspace/config/plan/approval/baseline과 task별 epoch를 불변 admission에 묶는다.
- profile은 정해진 Harness 설치 코드만 읽는다. workspace의 읽기 범위를 확대하지 않는다. 이 지문은 로드된 메모리 코드나 모든 확장의 부재를 암호학적으로 증명하지 않는다. 지원 코드의 disk drift는 차단하며 변경 후에는 새 프로세스를 사용해야 한다. 임의 hot reload 조합을 인증한 것이 아니다.
- 실제 Pi의 새 session 전환은 기존 owner를 정상 해제하고 새 admission/단조 **task epoch**를 만든다. 동일 세션의 중복 start 알림은 같은 launch/tool/profile 결합을 재확인하고 중복 발급하지 않는다.
- epoch는 전역 workspace writer epoch가 아니다. `(task, admission ID, epoch, owner nonce)` 조합으로 지연 호출을 거부한다. coding 모드의 guarded-tool 수정 예약/barrier는 같은 task/core mutex 부분집합이며 외부 source writer 배제는 미구현이다.

workspace/state root별 persistent session lease는 짧은 기존 verifier mutex 아래 획득한다. idle Pi가 소유하는 동안 같은 workspace/state root의 다른 task/session과 bare CLI verifier는 차단된다. 실제 Gate 실행도 같은 mutex 안에서 lease를 재검사한다. **검증 경로의 협력적 소유권**일 뿐 파일시스템 전체의 배타 소유권은 아니다. 다른 state root로 우회하지 않는다.

## 누적 검증 window 예산

1. task operation lock 안에서 남은 횟수/시간/세션을 확인한다.
2. `min(호출별 window, 남은 누적 시간)`을 **durable state에 먼저 예약·차감**한다.
3. 예약 commit 뒤부터 전 입력 관찰→core preflight/materialization/Docker 준비·실행·정리→후 관찰/기록 공개·제어 확인까지 단조 시계로 측정한다.
4. window가 끝나면 기존 AbortSignal 취소를 요청한다. 정상 정리·참조 commit이 가능할 때만 측정한 정수 ms로 예약을 정산한다. 미사용 예약분은 이 경우에만 반환한다.
5. 저장/정리/참조가 불명이면 active 예약과 **전체 예약 시간 차감**을 유지한다. 실제 초과 시간을 추정하거나 환불하지 않으며 재실행도 막는다.

`local.budget.chargedMs`는 완료한 attempt의 측정 시간과 미해결 active 예약을 합한 값이다. 정산 시 실제 시간이 할당을 넘으면 **초과분까지 기록**하고 다음 실행을 차단한다. 예약 후 BLOCKED/취소도 횟수와 측정 window를 소비한다. 누적 소진은 `TASK_VERIFICATION_BUDGET` / `VERIFICATION_LIMIT`, 횟수 소진은 기존 `TASK_ATTEMPT_LIMIT`이다.

**hard wall-clock 보장은 아니다.** 예약 전 계약/이력/계획/profile 검증, 최초 승인·baseline, UI/모델 대기, 상태 조회, 최종 state commit과 응답 생성·세션 open/close는 이 window 밖이다. blocking 파일 I/O, Docker 관리 요청, TERM/KILL 정리 때문에 취소 후 실제 시간이 초과할 수 있다. 별도 daemon watchdog은 없다. 새 Docker `container-gate-timeout-v1` opt-in은 container 내부 launcher timer만 추가한다([DOCKER_INPUTS.md](DOCKER_INPUTS.md)). 부모 SIGKILL 뒤 Gate 정지는 실제 검사했지만 daemon/launcher pause·준비 단계·모델·전체 task 시간·안전한 예약 회수를 보장하지 않는다.

호출별 window가 먼저 만료되어도 Gate 원문은 기존 CANCELLED/TIMEOUT 등 실제 outcome을 기록한다. `attempt.local.deadlineExceeded`와 task budget은 별도다. Gate가 이미 PASS한 뒤 후 관찰에서 예산이 소진되어도 과거 PASS bytes를 바꾸지 않으며 추가 실행·완료 승인을 허용하지 않는다. 부모/결과 commit 유실 때는 실제 시간 UNKNOWN이고 예약 차감만 확정된다.

`recordedExecutionMs`는 이전과 동일한 child execution 합계다. 새 window와 범위가 다르다. **전체 host model usage는 UNKNOWN**이며 전체 모델 호출·비용·token 예산을 제어했다고 주장하지 않는다. 새 `usagePolicy` opt-in은 [HOST_USAGE.md](HOST_USAGE.md)의 live metadata 부분합만 별도로 기록한다. 관찰 저장 시간도 verification window 밖이며, 저장 개수 제한은 모델 예산이 아니다. Harness core는 모델을 호출하지 않는다.

## 기록·현재 유효성·불명 상태

```text
tasks/<workspace-digest>/<task-id>/
  contract.json                 # 새 localPolicy; 기존 record 자동 수정 없음
  local-approvals/<uuid>.json    # 별도 assumed-operator 승인; 불변
  admissions/<uuid>.json         # 세션/epoch/정책 결합; 불변
  state.json                    # 승인/admission 참조, 단조 epoch, 누적 차감/예약
sessions/<workspace-digest>.lock/owner.json
runs/<uuid>/evidence.json        # 선택적 session identity; 기존 evidence 불변
```

schema/checksum/상대 참조·plan/config/workspace/승인/최초 baseline binding을 검사한다. task 이력은 evidence의 session metadata와 해당 admission도 대조한다. core `report`의 session 필드는 기록된 관측 metadata이며 자체로 새 권한을 발급하지 않는다.

정상 close/new session 후 과거 command의 task current view는 `STALE / LOCAL_ADMISSION_NOT_CURRENT`다. 입력 비교가 같아도 끝난 세션의 결과를 새 세션의 fresh 근거로 쓰지 않는다. 불변 evidence의 ACTUAL_PASS와 baseline을 바꾸지 않으며 FRESH를 새로 부여하지 않는다.

공개 status/model 결과에는 owner nonce와 process nonce를 넣지 않는다. 상태와 profile/module hash 자체도 민감할 수 있으므로 private 보관한다. nonce/checksum/private mode는 동일 UID의 재작성에 대한 인증이 아니다.

- admission 공개/lease 생성/state 참조 commit 또는 close의 다중 파일 효과가 불명이면 남은 operation/workspace 예약·lease를 보존한다. 부분 commit을 자동 추정/rollback/adopt하지 않는다.
- 부모 사망 후 **idle lease도 남는다.** PID/시간/boot 정보만으로 죽은 owner라고 판단하지 않는다. core `diagnose`는 현재 workspace의 기록된 session owner ID/epoch만 보여주며 생존은 UNKNOWN이다.
- stop은 단조 deny marker다. 정상 owner는 취소·정리 후 자신의 세션만 해제한다. stop 성공은 process/writer 종료 인증이 아니다.
- 실제 fault fixture의 테스트 소유자 정리는 제품 자동 복구 API가 아니다. 실제 프로젝트의 lock 삭제/새 state root 우회/불명 효과 재실행은 하지 않는다.

새 coding policy의 수정 예약/별도 누계/기록은 [PI_CODING.md](PI_CODING.md)를 따른다. 별도 `veyrix-receipt-v1` 선택은 두 고정 control 파일의 읽기를 명시하고 metadata 지문을 contract에 추가 결합한다. 기존 approval/정책을 새 권한으로 승격하지 않는다. 상세: [MANAGED_WORKSPACE.md](MANAGED_WORKSPACE.md). 이 문서의 검증 window는 read/수정/모델 시간을 차감하지 않는다. 현재 미구현: 정식 인간 인증, 전체 source writer/관리 소유권 및 STRICT Modify, 전체 입력 closure/FRESH, 안전한 자동 복구/finish, 전체 시간·모델 예산, 실제 비용/품질 비교. 상태는 [EXECUTION_PROGRESS.md](EXECUTION_PROGRESS.md), 실제 시험과 실패 이력은 [PHASE_1B_REPORT.md](PHASE_1B_REPORT.md) §16~21을 따른다.
