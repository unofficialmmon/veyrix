# 작업 기록 MVP — verifier-task v1

## 범위

고정 Gate 검증에 **목표·선언한 수정 범위·필수 Gate·확인·이력·중단**을 연결하는 operator CLI다. 코드 수정과 모델 실행은 기존 host가 담당한다. Pi 검증 입력은 기존 `vh_verify({gateId})` 그대로이며 작업을 자동 선택하지 않는다. 기본 verifier-only 연결과 별도 opt-in [Pi coding 경로](PI_CODING.md)를 구분한다.

이 문서의 `verifier-task-*`는 임시 bootstrap 계약이다. 설계 0.2의 **TaskContract / ContractApproval / Admission / TaskState가 아니며**, 해당 P1/T 수용 항목 전체 완료를 주장하지 않는다. 기존 verifier config/evidence도 새 권한으로 승격하지 않는다.

모든 결과의 보장:

- 기존 실행 결과는 `freshness: UNKNOWN`이다. opt-in 입력 관찰의 현재 view는 `STALE` 또는 `UNKNOWN`이며 FRESH는 없다. 모든 경우 `completion: UNAVAILABLE`, `assurance: advisory`, `isolation: none`이다.
- `declaredModifyPaths`는 계획 기록이다. 경로를 읽거나 수정하는 권한을 부여하지 않고, native write나 subprocess write를 차단하지도 않는다.
- TTY 확인은 인간 인증이 아니다. core의 확인 API도 신뢰된 호출자용이며 record에는 `caller-confirmed / not-established`로 남긴다.
- `requiredControls` 미지원, 코드 미신뢰, 잘못된 runtime은 기존 backend와 동일하게 차단한다. task를 확인한다고 설정이나 통제를 바꾸지 않는다.
- standalone `run`/`verify`, 다른 state root, 다른 host 또는 임의 코드 실행까지 task 정책으로 통제하지 않는다. 실행 중에는 기존 **동일 workspace + 동일 state root** verifier lock을 공유한다.

## 프로젝트 최소 Gate와 사용자 인계

새 config의 `taskGatePolicy`는 task 선택에서 뺄 수 없는 프로젝트 최소 test Gate를 정한다. 해당 ID가 실제로 존재하고 test claim + required leaf + `testInputs`가 모두 있어야 한다.

```json
{
  "taskGatePolicy": {
    "profile": "required-test-gates-v1",
    "requiredGateIds": ["unit"]
  }
}
```

1–32개의 고유 ID만 허용한다. 누락한 task는 `REQUIRED_TASK_GATES_MISSING`으로 등록 전에 거절하며 Gate/예산을 자동 추가하지 않는다. create/review/run/admission에 동결된 계획을 재검사한다. CLI 기본 선택은 기존처럼 설정의 모든 Gate다. 단일 standalone 검사에 프로젝트 전체 완료 의미를 부여하지 않는다. 기존 config/task에는 정책을 자동 삽입하지 않고, 설정 변경은 PLAN_DRIFT/새 검토 대상이다.

`task handoff --id ID [--current-inputs observe] [--json]`은 사용자 검토 자료를 준비하는 **읽기 전용** 명령이다. 기본은 record-only. observe도 기존 frozen snapshot/명시 ownership grant만 사용한다. Gate/model/daemon 실행, source 수정, lock 해제, orphan 채택, 승인/예산/완료 기록은 만들지 않는다.

최신 task evidence가 모두 named test PASS이고, 고정 reference/프로젝트 최소 기준/required files가 있으며, 각 materialization의 관측 지문·normalized entries·runtime과 현재 관측이 일치하고, 미해결 barrier/session 및 범위 밖 관찰 변경이 없으면 검토 자료의 기본 조건을 충족한다. 추가로 각 최신 PASS의 **실행 전·후 기록 각각**이 그 Gate의 materialization과 일치해야 하고 실행 후 계획 관측은 원래 plan digest의 `MATCH`여야 `REVIEW_INPUTS_AVAILABLE`이다. 그 외는 이유와 함께 `INCOMPLETE`다.

`gates[].window`는 `before`/`after`의 `MATCHED_MANIFEST | DIFFERS_FROM_MANIFEST | UNOBSERVED` 및 `planAfter`의 `MATCH | CHANGED | UNKNOWN`을 각각 표시한다. 현재 파일이 실행 복사본과 같아져도 기록된 실행 전·후 불일치는 지워지지 않는다. 기본 record-only 모드도 이미 저장된 실행 전·후 자료는 비교한다. Gate 실행 결과나 과거 PASS를 다시 쓰지 않는다. 전후 record 읽기의 일치도 원자성/ABA/외부 writer 부재를 증명하지 않는다. 같은 입력 지문은 단일 공동 실행 snapshot의 증명도 아니다.

STOPPED/횟수 소진 상태의 역사 자료도 검토할 수 있으며 새 실행을 허가하지 않는다. **exit0은 보고서 생성 성공**, 손상된 기록/인자 오류는 exit2다. `completion UNAVAILABLE`, `claimTruth NOT_ESTABLISHED`를 유지한다. 실제 사용자 순서와 대응표: [USER_HANDOFF.md](USER_HANDOFF.md).

## 가장 짧은 사용 절차

대상 프로젝트에서 기존 verifier 설정을 준비한다. `trustedProjectCode`는 실행 신뢰를 검토한 운영자가 정해야 한다. 설정을 바꿔야 한다면 **작업 등록 전에** 검토·수정한다.

```sh
# 실제 하네스 위치. $PWD로 지정하지 않는다.
VH=/home/lunardev/development/tools/veyrix-harness/dist/src/cli.js

# 기억하기 쉬운 작업 ID를 직접 정한다. workspace별로 중복 불가.
node "$VH" task start --id unit-check --goal '현재 단위 테스트 결과 추적'
# 작업/명령/한도/비격리 실행을 확인하고 y + Enter. 이때 테스트는 실행하지 않는다.

node "$VH" task run --id unit-check
node "$VH" task status --id unit-check

# 더 이상 이 작업으로 실행하지 않을 때
node "$VH" task stop --id unit-check
```

검증이 실패하면 기존 host에서 코드를 수정한 다음 **같은 `task run`**을 다시 호출한다. 고정된 계약/설정과 남은 횟수 안에서는 확인을 반복하지 않는다. 한 번에 Gate 하나를 실행하며, 여러 Gate가 선택되어 있으면 `--gate ID`를 명시한다.

수정 계획을 기록하려면 `--scope src,tests`처럼 **정규화된 상대 경로**를 comma로 구분한다. 새 파일의 경로도 기록할 수 있다. glob/상위 이동/절대 경로는 거절한다. 이 예시는 쓰기 허가가 아니며 프로젝트 AGENTS/계약을 대신하지 않는다.

| 명령 | 동작 |
|---|---|
| `task start --id ID --goal TEXT` | 초안 등록 + TTY 확인. 확인 취소 시 DRAFT로 남음 |
| `task create --id ID --goal TEXT` | 초안만 저장. 실행 권한 없음 |
| `task approve --id ID` | 저장된 고정 작업을 TTY에서 확인. 이미 확인한 작업의 한도는 초기화하지 않음 |
| `task run --id ID [--gate ID]` | 확인된 계획으로 1회 검증. 새 계획으로 자동 갱신하지 않음 |
| `task status --id ID` | 과거 관측·예약·상태 조회. 승인된 opt-in 작업은 부분 입력/plan 변경도 관찰하며 FRESH/완료는 판정하지 않음 |
| `task list` | 현재 workspace의 작업 최대 256개; 초과 여부 표시. 현재 입력은 재해시하지 않음 |
| `task stop --id ID` | 영구적인 새 실행 금지 + 활성 owner에 협력적 취소 요청 |

공통 `--workspace DIR`, `--state-dir DIR`를 지원한다. 기본 workspace는 현재 디렉터리, 기본 state root는 기존 verifier와 같다. **모든 작업/보고 명령에서 같은 state root를 사용**한다. 잠금 회피용으로 바꾸면 안 된다.

등록에는 `--config FILE`, `--title TEXT`, `--gates id1,id2`, `--max-attempts N`을 지정할 수 있다. 기본 title은 goal 앞부분, 기본 Gate는 config의 모든 Gate다. 프로젝트 문서에서 최소 검사 목록을 자동 추출하거나 의미 있는 acceptance를 판정하는 resolver는 없다. 운영자가 필수 검사를 선택하고 검토한다. 목표 등 metadata에는 비밀을 넣지 않는다.

`create/run/status/list/stop --json`은 구조화된 출력을 제공한다. `start/approve`는 stdin/stdout 모두 TTY여야 하며 `--yes`, `--approve`, 파이프 승인, JSON 확인 응답은 지원하지 않는다. 모델 도구에 이 확인 API를 추가하지 않았다.

- `task run`: **0 PASS / 1 FAIL / 2 BLOCKED·오류**. 결과는 `verifier-task-run-result`의 `result`에 기존 verification-result를 포함한다.
- `status/list`: 0은 **읽기 성공**이지 테스트 성공이 아니다.
- `stop`: 0은 **중단 요청 저장·조회 성공**이다. 활성 실행의 종료 증거가 아니다. 반드시 phase를 확인한다.
- `start` 중 확인을 취소하면 exit 2이며 DRAFT가 남는다. 같은 ID를 다시 만들지 말고 `approve`로 확인하거나 `stop`한다.
- 설정/명령/선택 Gate/선언 범위/한도를 바꾸려면 별도로 검토한 **새 ID**가 필요하다. 기존 contract를 편집하거나 승인 digest를 갱신하는 기능은 없다. 기존 작업의 자동 revision/resume/takeover도 없다.

## 상태와 관측 의미

| phase | 뜻 |
|---|---|
| DRAFT | 아직 확인하지 않은 기록 |
| APPROVED | 확인 기록이 있고 예약 한도가 남음. 현재 config의 실행 가능성을 보증하지 않음 |
| ATTEMPT_LIMIT | 한도 소진. 과거 PASS가 있어도 완료 상태가 아님 |
| OPERATION_PENDING | 동작 예약 또는 lock이 남음. 살아 있는 owner인지 crash 이후인지 UNKNOWN |
| STOP_REQUESTED | 중단 marker는 있지만 예약/lock이 남아 종료 미확인 |
| STOPPED | 추가 task 실행 금지, 해당 task의 미해결 예약 없음. 외부 writer/분리된 descendant 부재는 보증하지 않음 |

목표·scope·Gate와 config/plan digest를 불변 contract에 묶는다. 표시한 contract digest를 확인 시 재검사하고, 검증할 때는 계획을 다시 로드한다. 실제 dispatch 직전에는 기존 verifier의 잠금/재검사도 적용한다. 계획 변경은 `PLAN_DRIFT`이며 자동 재승인하지 않는다.

`history`는 보존된 verifier evidence 참조다. `gates`는 Gate별 **마지막 관측**을 표시한다. `gatesWithoutLatestPass`가 비어 있어도 지금 코드가 통과했다거나 목표가 완료됐다는 뜻이 아니다. 테스트 실패는 작업 자체를 종료하지 않는다. check Gate의 exit 0을 테스트 커버리지로 바꾸지도 않는다.

### 선택적 주장–검사 매핑

새 `--acceptance-json JSON`/`acceptancePolicy: {profile:'test-gate-claims-v1',criteria:[{id,claim,gateIds}]}`는 운영자 주장과 이미 선택한 named-leaf test Gate의 관계를 고정한다. core 계산 `acceptanceBinding`은 Gate spec/필수 leaf digest를 contract에 결합한다. 주장은 승인 전에 표시하며 criterion별 최신 참조 기록만 투영한다. `ALL_LATEST_PASS`도 주장 참/현재 유효성/동일 snapshot/완료를 뜻하지 않는다. 모델 API는 Gate ID뿐이며 기존 작업/기준/횟수를 승격·초기화하지 않는다. 상세 한도·상태·저장/호환성: [ACCEPTANCE_MAP.md](ACCEPTANCE_MAP.md).

### 선택적 입력 관찰

[INPUT_OBSERVATION.md](INPUT_OBSERVATION.md)의 설정을 검토한 새 작업은 `snapshotPolicy`를 config에서 불변 contract에 복사한다. Task CLI/model 요청으로 읽기 범위를 주입하지 않는다. TTY 확인은 이 추가 읽기도 표시하지만 인간 인증이나 formal admission은 아니다.

`task run` 전후의 부분 관찰과 명시적인 `task status`의 현재 관찰을 비교한다. `history[].current`/`gates[].current`에 STALE/UNKNOWN·이유·제한된 변경 경로를 둔다. 원래 status/evidence와 `gatesWithoutLatestPass`의 과거 관측 의미는 유지한다. `task run` exit 0과 별개로 현재 view는 STALE일 수 있다. FRESH/VERIFIED는 없다.

기존 snapshot 없는 작업, DRAFT/시도 전 작업에는 자동 관찰을 붙이지 않는다. list/stop은 현재 입력을 다시 읽지 않는다. source가 바뀌어도 고정 계획 안에서는 새 run으로 red→green을 추적할 수 있지만, config/읽기 정책 변경은 새 ID와 확인이 필요하다.

선택적 `snapshot.requiredFiles`는 1~64개의 workspace 상대 일반 파일 목록이다. 기존 readPaths/제외를 확대·해제하지 않으며, core에서 모든 Gate와 단발/Pi 경로에도 적용한다. 사전 검사에서 내용 해시를 얻지 못하면 `BLOCKED / REQUIRED_INPUTS_UNOBSERVED`이고 task 예약 횟수를 소비한다. 명시적인 다음 호출 전까지 자동 재실행하지 않는다. 검사 후 변경까지 막는 안정성/격리 통제는 아니다.

`inputObservation.required`는 NOT_CONFIGURED/NOT_OBSERVED/OBSERVED/INCOMPLETE 및 선언 파일 수·미확인 표본을 제공한다. 필수 파일 차단 이력이 있으면 status로 복구 여부를 다시 관찰할 수 있지만 과거 BLOCKED를 PASS로 갱신하지 않는다. `inputObservation.coverage`는 기록된 entries에 한한 수치/문제 표본이며, 전체 프로젝트 커버리지나 완료 판정이 아니다. `current.observationIssues`로 과거 before/after와 현재의 불명 사유를 분리한다.

### v2 최초 확인 기준

새 `workspace-inputs-v2` 작업은 TTY 확인 뒤 최초 부분 관찰을 `baselines/<uuid>.json`에 저장하고 approval에 연결한다. 첫 Gate 실행 전 status도 현재 입력과 이 기준을 비교할 수 있다. 재확인과 state transition으로 기준을 교체/제거하지 않는다. 초기 dirty/untracked와 불명 상태를 보존하며, baseline 변경 비교는 수정 귀속/권한 강제나 완료 판정이 아니다.

v2의 index/선택 의존성/환경 관찰은 모든 core 실행 경로의 사전 검사에도 적용된다. 출력은 별도 inventory로 표시할 뿐 입력 해시에서 빼지 않는다. baseline publication/참조/stop 제어가 불명하면 예약 lock을 유지하고 orphan을 채택하지 않는다. 기존 작업에 baseline이나 metadata/의존성 읽기를 붙이지 않는다. 상세 조건은 [INPUT_DOMAIN.md](INPUT_DOMAIN.md)에 있다.

### 예약 횟수와 시간

`maxAttempts` 기본값은 `max(5, 선택 Gate 수)`, 최대 100이다. 선택 Gate를 한 번씩 확인할 수 있도록 최소 Gate 수 이상이어야 한다.

**Task 예약의 durable commit**부터 1회 소비한다. 그 후 발생한 BUSY/취소/실행 전 차단도 소비한다. 기록된 예약은 미확인 종료여도 소비 상태로 남는다. 예약 commit 자체가 불명확해 lock만 남으면 기록된 횟수만 표시하며, 재실행은 차단한다. 같은 ID의 재확인으로 초기화하지 않는다. 이는 보수적인 bootstrap 예약 한도이며, 설계 0.2의 정확한 dispatch-attempt/time/model 누적 예산 구현은 아니다.

`recordedExecutionMs`는 연결 완료된 evidence의 실행 시간 합계다. pending 실행의 시간은 알 수 없으며 이 합계에 포함되지 않는다. 입력 관찰/필수 파일 사전 검사/plan 재확인 시간도 포함하지 않는다. 전체 task 시간·모델 사용량·비용·검증 시간 예산을 의미하지 않는다.

### 중단과 crash

실행 owner는 영구적인 `stop.json`을 주기적으로 읽는다. 정상 환경에서는 50 ms 간격으로 확인을 시작하지만 I/O·스케줄링 때문에 지연될 수 있으며 즉시 중단의 보장은 아니다. 요청 직전에 검사한 실행이 시작될 수도 있어 **STOP_REQUESTED는 실행 부재/완료가 아니다**. 요청자는 PID를 추정해 죽이지 않는다.

owner는 native에서 기존 AbortSignal → TERM/KILL → 관측된 Linux process-group cleanup 경로로 종료를 처리한다. 명시적 Docker backend에서는 소유 container를 조회/KILL하고 소유 image/container만 정리한다. 부모 SIGKILL 뒤 container가 계속 실행될 수 있으므로 자동 시간 lease를 제공한다는 뜻은 아니다. 정리·evidence·task 연결이 확인되어야 예약을 해제한다. 실행 중 Ctrl+C/SIGTERM은 해당 검증 호출을 취소하며, `task stop`과 달리 영구 중단 marker를 만들지는 않는다.

SIGKILL, 저장 실패, stop 제어 기록 손상, 불명 cleanup이면 예약을 유지한다. PID/경과시간으로 해제하거나 core evidence를 검색해 자동으로 task에 붙이지 않는다. core에 PASS evidence가 남았어도 연결 commit이 실패했다면 task 성공으로 보고하지 않는다. 자동 재실행이나 안전하다는 가정의 lock 삭제는 없다.

## 개인 로컬 operator 정책 (새 작업만)

사용자가 선택한 별도 operator CLI 신뢰 전제를 `--trust-profile local-operator-v1`로 새 v2 task에 명시할 수 있다. 별도 local approval/admission, 실제 session/profile/task epoch, 동일 workspace/state root의 협력적 검증 lease와 누적 verification window를 결합한다. 인간 인증이나 native Modify 권한은 아니다. 기본 기존 작업은 변경하지 않는다.

추가 인자: `--max-verification-ms N`(기본 300000), `--attempt-window-ms N`(기본 min(60000, 총한도)). 실행 전 시간을 예약·차감하고 정상 정산에서만 측정값으로 바꾸며 불명 시 전체 예약을 보존한다. child execution 합계와 별도의 측정 범위이고 전체 wall-clock/model budget이 아니다. 상세: [LOCAL_OPERATOR.md](LOCAL_OPERATOR.md).

## Pi의 고정 task 검증 연결 (기본 verifier-only)

전용 최소 Pi 세션에서 운영자가 기존 **승인된** task ID와 정확한 contract digest를 launch flags로 고정할 수 있다.

```text
--vh-config .veyrix-harness/config.json
--vh-approve REVIEWED_PLAN_DIGEST --vh-gates unit
--vh-state-dir /private/evidence-root
--vh-task EXISTING_TASK_ID --vh-task-digest REVIEWED_CONTRACT_DIGEST
```

기존 [README의 최소 Pi 실행](README.md) 조건은 그대로다. `--vh-task`와 `--vh-task-digest`를 둘 다 주어야 하며, DRAFT를 자동 승인하거나 다른 config/계약/미선택 Gate로 전환하지 않는다. 둘 다 없으면 기존 standalone verifier다. 연결 실패/횟수 소진/중단에서 standalone fallback은 없다.

모델 입력은 여전히 `vh_verify({gateId})` 하나다. 응답의 선택적 `task`에 고정 ID/contract digest/attempt ID/소비 횟수가 나온다. 이력 연결·예산·stop은 CLI task run과 같은 core를 사용한다. 같은 계약의 정상 테스트 실패→운영자/외부 수정→재검증은 새 승인을 요구하지 않는다. 새 Pi 세션에서도 task 이력/횟수를 초기화하지 않는다.

**native read/write/edit/bash는 계속 차단한다.** 기존 bootstrap task 연결은 operation lock 범위다. 새 local-policy task는 Pi RPC의 실제 session ID·profile·task epoch를 추가로 검사하고 idle에도 같은 workspace/state root의 검증 lease를 보유한다. session 교체 시 정상 해제/재admission하며 baseline·예산은 유지한다. 이는 인간 인증, source writer lease, 자동 coding repair 권한이 아니다. 인증 경계는 [AUTHORITY_BOUNDARY.md](AUTHORITY_BOUNDARY.md)에 있다.

## 새 Pi coding 작업 (명시적 선택)

`--trust-profile local-operator-v1 --coding-scope src,tests --max-mutations N`은 **새** v2/Docker task에 `codingPolicy: {profile: 'pi-coding-v1', writePaths, maxMutations}`를 고정한다. 기존 `--scope` 선언을 쓰기 허가로 승격하지 않는다. coding scope는 선언 scope 안이어야 하며 `--scope` 미지정 시 같은 범위를 선언한다.

운영자가 TTY에서 실제 쓰기 정책을 확인한 뒤 `code --id ID --pi /absolute/pi/dist/bundle/cli.js --agent-dir /private/dedicated-pi-agent --model provider/model-id`로 기존 Pi TUI에 진입한다. digest/launch 조건은 CLI가 고정하고 모델에 승인/정책 변경 API를 주지 않는다. 새 frontend binding은 `pi-coding-v1`과 선택 native 파일 지문을 결합한다. 일반 Pi 프로필/Web를 열지 않는다.

state의 `coding.active` 선예약과 `coding.operations` 불변 참조는 Gate attempt와 별도다. durable 수정 예약 이후 실패도 1회 소비하며 최대 100, 재확인/새 admission으로 초기화하지 않는다. 같은 task/core lock을 이용해 수정과 검증을 직렬화한다. 불명 효과/부모 사망은 pending을 유지하고 임의 재시도하지 않는다. `task status.coding`은 누계/미확정 ID/부분 baseline 대비 범위 밖 관찰 차이를 표시하며 수정 귀속·전체 source 소유권을 증명하지 않는다.

native 알고리즘의 read/edit/write를 허용한 정확한 경로·보호 대상·Veyrix metadata workspace 차단·abort/시간 제외·원문 보관 및 지원 TUI/RPC 조건은 [PI_CODING.md](PI_CODING.md)를 따른다. 기존 기본 verifier-only mode는 native 도구를 계속 차단한다. 새 경로도 STRICT Modify/완료 판정은 아니다.

### Veyrix workspace의 새 opt-in

새 `--coding-ownership veyrix-receipt-v1`은 `codingPolicy.ownership`의 고정 control 읽기 선택이며, CLI가 계산한 `codingOwnership`(lock/receipt 지문·schema·개수)을 불변 contract에 결합한다. 모델/caller가 계산 binding을 주입하거나 run 인자로 바꾸지 못한다. 추가 읽기·exclusions·상태 관찰·지원 부분집합은 [MANAGED_WORKSPACE.md](MANAGED_WORKSPACE.md)를 따른다. 기존 작업은 새 권한을 받지 않는다.

## 저장과 호환성

```text
<state-root>/
  tasks/<workspace-digest>/<operator-task-id>/
    contract.json       # verifier-task-contract; 불변, checksum
    state.json          # verifier-task-state; 원자 교체, checksum
    stop.json           # verifier-task-stop; 단조 중단 marker
    operation.lock/     # 동작 예약; UI 대기 중에는 보유하지 않음
    observations/       # opt-in 작업의 immutable 전후 입력 관찰 쌍; 선택적 entry.issue
    file-operations/    # coding opt-in만: immutable 파일 효과 metadata; 원문 bytes 없음
  runs/<evidence-uuid>/  # evidence/state; opt-in Docker manifest/journal은 별도 추가
  locks/                # 기존 workspace verifier lock
```

디렉터리는 0700, 파일은 0600이고 동일 사용자 소유여야 한다. alias·hardlink 파일·알 수 없는 필드/버전·잘못된 binding/checksum은 거절한다. 비공개 권한을 자동 교정하지 않는다. state는 원자 교체하는 동작 기록이고 stop marker는 별도의 단조 deny 기록이다. 다중 파일의 완전 transaction·journal replay·source writer lease/epoch 프로토콜은 구현하지 않았다. 새 local profile의 검증 session lease/task epoch는 그보다 좁은 별도 경계다.

동작 순서: task 예약 → 선택적 전 관찰 → verifier 기존 예약/dispatch/evidence → evidence의 schema/checksum/workspace/plan/Gate 확인 → 선택적 후 관찰/관찰 record 저장 → stop 제어 재확인 → task에 참조 commit → task 예약 해제. 기존 evidence의 형식이나 바이트는 task 연결 때문에 변경하지 않는다. checksum은 동일 UID 공격자에 대한 서명/인증이 아니다.

관찰 record도 schema/checksum/task/contract/evidence/domain을 검사한다. 누락·손상·저장/연결 불명은 자동 채택/복구하지 않는다. 기존 evidence/schema를 새 승인으로 승격하지 않는다.

[Docker 입력 image](DOCKER_INPUTS.md)는 고정 config의 명시적 backend로만 선택한다. task 확인은 추가 바이트 복사/daemon 보존 가능성을 표시하며, 실제 Gate는 공통 verifier를 사용한다. 새로운 Docker evidence는 참조 manifest의 구조/지문/plan binding도 검사한다. Docker identity가 추가되어도 task의 baseline·수정 범위·인증·완료 의미는 달라지지 않는다.

local profile의 추가 기록과 시간/세션 불명 처리, core evidence의 session metadata, 역사와 새 admission의 현재 유효성 구분은 [LOCAL_OPERATOR.md](LOCAL_OPERATOR.md)를 따른다. schemaVersion1의 새 선택 필드는 구버전 reader가 거절할 수 있으며 기존 record를 재작성하지 않는다.

파일 수정의 예약/결과 불명은 `task diagnose --id TASK_ID --operation MUTATION_UUID --json`으로 private 기록만 읽기 전용 조사할 수 있다. source/config/프로세스/daemon을 읽거나 source를 현재 기록과 대조하지 않는다. ACTIVE_RESERVATION/COMMITTED_REFERENCE/UNREFERENCED 및 PRESENT/ABSENT/INVALID를 구분하되 기록 채택·잠금 해제·예약 환불·재실행은 하지 않는다. OBSERVED/종료0은 복구/완료 허가가 아니다. 상세는 [INVESTIGATION.md](INVESTIGATION.md)를 따른다.

새 local task의 `usagePolicy: {profile:'pi-live-usage-v1',maxSamples:32}`는 Pi live metadata 관찰을 별도로 고정한다. state의 `usage.samples`는 task 누적 append-only reference다. 원문 메시지/인증/history는 수집하지 않으며 부분합만 보고한다. `maxSamples`는 저장 개수이지 모델 예산이 아니고 전체 task 사용량/실제 과금은 UNKNOWN이다. 기존 task에 자동 추가하지 않는다. 상세: [HOST_USAGE.md](HOST_USAGE.md).

Gate의 새 `testExpectations`는 운영자가 필수 test leaf의 exact 계층 이름을 고정하는 선택적 조건이다. 숫자 최소 수를 충족해도 누락/비통과/중복 path는 차단하며 evidence/history/Gate view에는 정책 지문·개수·불충족 index만 추가한다. config/계획 digest에 결합되므로 기존 task에 자동 추가·재바인딩하지 않는다. formal acceptance/의미/완료 인증을 대신하지 않는다. 상세: [TEST_EXPECTATIONS.md](TEST_EXPECTATIONS.md).

작업 승인에는 raw config/env 값을 새로 복사하지 않고 원래 경로와 digest를 사용한다. goal/scope 등 운영자가 제공한 metadata는 private record에 저장한다. 기록 내용이 손상되면 덮어쓰기/입력 감소/정책 완화로 복구하지 않는다. source 전체 snapshot, host mutation 소유권, strict Modify, 신뢰 가능한 human approval channel, VERIFIED 완료와 안전한 자동 복구는 후속 작업이다.
