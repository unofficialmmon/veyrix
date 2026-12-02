# 중단·실패 조사 — 읽기 전용 `diagnose`

## 목적과 호출

기존 검증 예약/evidence와 새 Docker journal을 **읽고 설명**한다. 검증을 다시 실행하거나 복구 결정을 대신하지 않는다. 성공 종료 코드 0은 조사 출력 생성 성공이지 Gate PASS·owner 종료·안전한 복구를 뜻하지 않는다.

```sh
VH=/home/lunardev/development/tools/veyrix-harness/dist/src/cli.js
node "$VH" diagnose --workspace /approved/workspace \
  --state-dir /private/evidence-root --id RUN_UUID
```

기본값은 private store만 조회하며 Docker daemon/현재 입력 내용은 검사하지 않는다. `--workspace`는 조사할 원래 workspace다. 새 store를 만들거나 config를 수정하지 않는다. UUID가 아닌 경로/ID는 거절한다.

명시적으로 로컬 Docker의 기록된 자원을 조회하려면:

```sh
node "$VH" diagnose --workspace /approved/workspace \
  --state-dir /private/evidence-root --id RUN_UUID \
  --config .veyrix-harness/config.json --backend-check read-only
```

이 옵션은 backend 선언을 새로 승인하지 않는다. journal의 승인 config 지문을 **해석 전에** 확인하고 plan/workspace/daemon/socket identity를 맞춘 뒤, 고정 Docker client로 `info`와 **기록된 ID의 inspect만** 실행한다. 새 private 임시 client config를 쓰고 제거한다. 사용자 Docker 인증이나 중단된 client 설정을 재사용하지 않는다.

- `create/start/exec/kill/rm/commit/pull`, prune/volume 조작, 로그 원문 조회를 하지 않는다.
- image/container ID를 받지 못한 응답 유실은 `unconfirmedNames`로 표시한다. 이름/label 검색으로 찾아서 채택하지 않는다.
- daemon/plan/control 불일치, 손상 evidence/journal, 조회 시간/출력 오류는 BLOCKED/UNKNOWN으로 남긴다. 다른 daemon/native 실행으로 fallback하지 않는다.
- 이 프로필의 journal은 schema/checksum, run UUID/workspace/plan/config, 고정 소유 name/tag, 기록 자원 ID 형식을 검사한다. checksum은 동일 UID 공격자에 대한 인증이 아니다.

## 읽는 의미

`verifier-run-diagnosis`는 다음을 구분한다.

- `runPhase`: 마지막 durable 예약 상태. `finished`도 현재 writer 부재를 증명하지 않는다.
- `evidence.state`: PRESENT / ABSENT / INVALID. 손상은 빈 기록이나 PASS로 처리하지 않는다. PRESENT의 `status`는 과거 Gate 결과다.
- `workspaceLock`: 이 run의 소유 기록 / 다른 run의 기록 / 부재. PID로 생존 여부를 추정하지 않는다.
- 선택적 `sessionLease`: 새 local profile의 **현재 workspace 검증 owner 기록**(task/admission ID·epoch)이다. 조사 중인 과거 run의 session과 같다고 가정하지 않으며, nonce/PID를 노출하거나 생존·인증을 추론하지 않는다.
- `docker`: 마지막 journal phase와 **기록된** stage/runner/image ID. 준비 중 응답 유실이면 일부 ID가 없을 수 있다.
- `backendObservation`: NOT_RUN / OBSERVED / BLOCKED. 자원별 PRESENT / ABSENT / UNKNOWN, 확인 시점의 `running`/종료 코드. 조회 후 상태는 변할 수 있다.
- 항상 `ownerLiveness: UNKNOWN`, `effectAbsence: NOT_ESTABLISHED`, `recovery: MANUAL_DECISION_REQUIRED`, `completion: UNAVAILABLE`이다.

알려진 ID가 `No such ...`라고 응답한 것과 모든 효과가 없다는 주장은 다르다. 원래 UUID의 evidence가 없어도 성공 결과를 재구성하지 않는다. 새 호출로 BUSY가 나오면 다른 state root로 우회하지 않는다. 중단된 native runner는 Docker journal이 없을 수 있으며, 이것도 프로세스 종료 증거가 아니다.

## coding 수정 예약과의 구분

새 [Pi coding](PI_CODING.md)의 mutation UUID는 Gate run UUID와 별개다. `task status --id TASK_ID`의 `coding.pendingOperation` 및 같은 task의 private `file-operations`/state를 보존한다. 효과 불명/부모 사망 때 완료 operation record가 없을 수 있으며 부재를 `not-written`으로 추정하지 않는다. Gate 조사 중 workspace lock이 수정 owner를 기록해도 owner 종료나 효과 부재를 뜻하지 않는다.

파일 수정 기록의 별도 **읽기 전용** 명령:

```sh
node "$VH" task diagnose --workspace /approved/workspace \
  --state-dir /private/evidence-root --id TASK_ID --operation MUTATION_UUID --json
```

`--json`을 생략하면 짧은 텍스트 조사다. TTY가 필요하지 않다. 같은 canonical workspace/state root와 **명시한 task ID/수정 UUID**만 읽는다. UUID를 추측하거나 폴더를 검색해 후보를 채택하지 않는다. 원래 workspace 디렉터리는 존재해야 한다. 새 store를 만들거나 session/잠금/수정·Gate 예산을 획득·변경하지 않는다. **현재 source/config/Veyrix metadata/의존성/daemon/프로세스는 조회하지 않는다.** 따라서 config가 변경·손상됐거나 대상 소스가 사라져도 private task 기록이 유효하면 과거 기록 조사는 가능하다. 파일 내용·native diff·원 요청·nonce/PID/인증을 출력하지 않는다. path/내용 해시도 민감하므로 출력은 private 자료다.

`verifier-file-operation-diagnosis`는 다음을 구분한다.

- `reference`: ACTIVE_RESERVATION / COMMITTED_REFERENCE / UNREFERENCED. record가 있다고 state reference를 추가하지 않는다. UNREFERENCED+ABSENT는 그 UUID의 연결을 못 찾았다는 뜻이지 다른 수정이 없다는 뜻이 아니다.
- `operationRecord`: PRESENT / ABSENT / INVALID 및 검증한 record의 `written|not-written|unknown`, before/after identity·path·tool·admission 요약. checksum/schema/task/계약/승인 admission·보호 경로를 검사하고, active와 record의 tool/path/requestDigest/admission이 다르면 INVALID다. **written도 과거 기록이며 현재 파일 일치/완료가 아니다.** ABSENT는 효과 불명일 수 있고, known not-written도 전체 외부 효과 부재 증명은 아니다.
- `taskState`: 첫 번째 읽기의 revision/digest/중단 여부·active IDs·누적 예약/예산. 고립된 written 결과가 있어도 예약을 해제·환불·commit하지 않는다. 영구 stop 기록도 그대로다.
- `taskOperationLock`: PRESENT / ABSENT / INVALID. 이 lock에는 수정 UUID가 없으므로 task lock 부재/존재를 특정 writer 생존 증거로 해석하지 않는다. `workspaceLock`만 기록된 UUID를 THIS/OTHER_OPERATION으로 구분한다.
- `sessionLease`: 기록된 task/admission/epoch와 현재 조사 task의 admission과의 관계다. OTHER_RECORDED_SESSION은 과거 수정 owner가 아니며 그 세션을 제거하지 않는다.
- `consistency`: 두 번 읽은 task/stop/선택 record/lock/lease 지문이 같으면 MATCHED_RECORD_READS, 달라지면 CHANGED_DURING_READ, 유효하게 비교할 수 없으면 UNKNOWN이다. **일치해도 원자적 snapshot/ABA 부재/외부 writer 종료의 증명은 아니다.** 출력 값은 첫 관찰이고 이후 상태를 대표하지 않는다.

기본 task/참조 손상·경로 alias/private 권한 실패는 기존 검증을 우회하지 않고 BLOCKED다. 유효한 task의 orphan/lock/lease 손상은 INVALID/UNKNOWN과 `status: BLOCKED`로 설명한다. record 부재는 `value: null`이며 not-written으로 합성하지 않는다. 기존 task reader가 이미 검사하는 committed record가 손상된 경우에는 전체 조사가 BLOCKED될 수 있다.

종료 0/`status: OBSERVED`는 **기록 조사 성공만** 뜻한다. pending/unknown effect에도 0일 수 있으며 안전한 재실행 허가는 아니다. INVALID/비일관 읽기·실패는 종료2다. 모든 경우 `currentFileObservation: NOT_RUN`, `ownerLiveness: UNKNOWN`, `effectAbsence: NOT_ESTABLISHED`, `recovery: MANUAL_DECISION_REQUIRED`, `freshness: UNKNOWN`, `completion: UNAVAILABLE`를 유지한다. `--cleanup/--retry/--adopt/--file-check/--config` 같은 권한 확장 옵션은 없다. 모델 도구도 추가하지 않는다.

## `effectReview` 읽는 법 — Gate 실행과 파일 수정 공통

두 조사 결과의 JSON에는 `{state, basis, recoveryAuthority: 'NONE'}`가 있다. **선택한 UUID의 과거 기록만** 분류한다. `basis`가 왜 그 상태인지 설명하고, 위의 원래 `evidence.status`, `operationRecord`, `reference`, `runPhase`는 그대로 보인다. Gate는 여러 기록을 순차로 읽은 것이며 원자적 시점 증거가 아니다. 파일은 두 표본 일치가 선행 조건이다. 세 상태 중 어느 것도 실행 승인·재시도 근거가 아니다.

| 상태 | Gate에서 보는 근거 | 파일 수정에서 보는 근거 | 해석과 다음 조사 |
|---|---|---|---|
| `HISTORICAL_RESULT_RECORDED` | `FINISHED_RUN_RESULT`: workspace·plan 바인딩을 통과한 evidence, `finished`, 실행 시작·지원하는 종료 관측·해당 cleanup scope의 정리 확인. Docker라면 evidence와 식별자가 맞는 `cleaned` journal도 필요 | `COMMITTED_WRITE_RESULT` / `COMMITTED_NOT_WRITTEN_RESULT`: 두 읽기 일치 + task가 참조한 written/not-written 결과 | **과거 결과 기록**을 확인했다. FAIL도 여기에 속할 수 있다. `not-written`은 해당 도구 호출의 기록이지 외부 효과가 없었다는 증거가 아니다. 이 결과가 목표를 만족하는지는 별도 handoff에서 검토 |
| `EFFECT_UNRESOLVED` | `RUN_NOT_SETTLED`: dispatching/needs-reconciliation, 미정산 journal 또는 결과 출판과 run 상태 출판 사이. `EXECUTION_UNCONFIRMED`: 실행 정보가 있으나 시작·종료 또는 cleanup을 확정할 수 없음 | `ACTIVE_MUTATION_NO_RESULT`, `MUTATION_RESULT_NOT_COMMITTED`, `MUTATION_OUTCOME_UNKNOWN`: 예약만 있거나 결과가 task에 commit되지 않았거나 명시적 불명 | evidence의 과거 PASS 또는 record의 `written`이 보여도 예약을 지우지 않는다. 결측·불일치를 보존하고 **승인된 읽기 범위**에서만 조사한다. 실제 실행 중일 수도 있다 |
| `INSUFFICIENT_RECORDS` | `MISSING_EVIDENCE`, `INVALID_EVIDENCE`, `NO_GATE_EXECUTION_RECORD`, `BACKEND_RECORDS_DISAGREE` | `MISSING_MUTATION_RECORD`, `MUTATION_READS_UNCONFIRMED`: 선택 UUID에 근거가 없거나 손상/읽기 변화로 신뢰할 수 없음 | 기록 부재를 미실행으로 추정하지 않는다. 예를 들어 정책 거절은 `BLOCKED`라는 결정이 존재하지만 Gate가 실행된 결과 기록은 아니다. workspace·ID·무결성을 확인하고, 새 상태 root로 우회하지 않는다 |

예: 부모 사망 후 Docker inspect에서 runner가 `exited / 122`로 보여도 run이 `dispatching`이고 결과가 없으면 `EFFECT_UNRESOLVED / RUN_NOT_SETTLED`다. **현재 자원 관측은 과거 기록 분류를 승격하지 않는다.** 기존 run state/journal 자체가 malformed면 예전처럼 보고서 생성 전에 거절될 수 있다. 유효한 형식의 journal과 evidence라도 daemon·manifest/archive 지문·runner/image ID가 어긋나면 `BACKEND_RECORDS_DISAGREE`로 exit 2, 선택적 daemon inspect도 하지 않는다. 기본 조회에서 단순 자료 부족이나 pending은 exit 0일 수 있다. lock/lease/파일의 현재 상태, 생존, 다른 task의 채택 여부는 이 필드로 증명하지 않는다.

## Gate 예약과 run 연결의 출판 경계

기본 v1 계약의 `runTask`는 task에 `active.id`와 Gate ID를 먼저 기록한다. 이후 `verifier.verify({gateId})`가 별도의 run UUID를 만들고 run 결과를 쓴다. task에서 두 UUID의 관계를 처음 확인할 수 있는 시점은 **완료한 attempt의 evidence 참조를 출판한 뒤**다. `handoff.pendingInvestigation`은 이 순서를 바꾸지 않는다.

|중단 시점|현재 확인할 수 있는 것|현재 handoff|
|---|---|---|
|task 예약 출판 직후 응답 유실|예약만 남고 아직 run이 없을 수도 있음|`GATE_RUN_NOT_BOUND`; 시도 수·잠금 유지|
|dispatch 후 부모 사망|같은 workspace에서 실행 중인 컨테이너가 보여도 task에 run 참조가 없음|같은 결과; 컨테이너나 lock에서 run을 역추정하지 않음|
|verifier 결과 저장 후 task 참조 출판 실패|유효한 PASS가 별도 run에 실제 존재할 수 있음|같은 결과; 이 PASS는 task history에 넣지 않음|
|정상 task 참조 출판|`attempts[].evidenceId`로 기존 결과를 검토 가능|이 attempt는 더 이상 pending이 아님|

**당시 후속 계약 후보 (아래 v2에 구현):** 새 task 시도에 한해 내부에서 생성한 run UUID를 intent에 선기록하고, run 디렉터리에는 `(workspaceId, contractDigest, planDigest, taskId, attemptId, gateId, runId)`의 대응 기록을 dispatch 전에 한 번만 출판한다. 두 기록은 단일 트랜잭션이 아니다. 조회는 task에서 정해진 run 하나만 열며 양쪽이 바인딩되고 두 번 읽은 값이 맞을 때만 *진단 대상*을 반환한다. 단측 출판·다른 task/plan/attempt·충돌·손상·읽기 변화는 연결 보류다. 양측 출판도 실행/정산 증거는 아니다. 이 계약을 도입하려면 별도 버전·구 reader의 거부/호환 시험, 단측 출판/응답 유실/재사용 음성 시험, 기존 admission/예약 보존이 선행돼야 한다. 모델이 run ID나 경로를 넘길 수 없고 기존 task를 자동 전환하지 않는다.

### 선택형 v2 — `task-gate-run-v1`

새 `task create`/`start`에 `--run-binding task-gate-run-v1`을 지정한다. 동일한 승인·budget을 거치며 구버전은 v2 계약을 읽지 못해 task run을 시작하지 않는다. v1은 변환하지 않는다. 모델 요청은 여전히 `{gateId}`뿐이다. 현재 writer는 task의 `active.boundRunId`를 예약에 포함 → 해당 UUID의 새 디렉터리를 배타적으로 생성 → private owner와 `reserved` 상태 출판 → task/owner/state 확인 → `dispatching` 출판·재확인 → 명령 실행 순서다. owner·state 파일과 디렉터리를 fsync한다. 충돌은 덮어쓰거나 채택하지 않는다. 완료 이력도 같은 attempt/Gate/run의 owner·finished 상태가 있어야 읽는다.

`task handoff`는 이 계약에서만 대응 기록과 두 번의 관측이 일치하면 `MATCHED_GATE_RESERVATION`과 `diagnose --id <runId>`를 안내한다. 한쪽만 남거나 손상·불일치면 `RUN_BINDING_UNCONFIRMED`, 두 읽기가 다르면 `HANDOFF_RECORDS_CHANGED`. `finished`/PASS가 보이더라도 task commit 전에는 예약·시도/시간 차감·장벽을 보존한다. 두 저장소를 하나의 트랜잭션으로 만들지 않으며 전원 차단·동일 UID 비협력적 변경·관측 사이 ABA 부재는 입증되지 않았다. 이 규약은 독립 standalone verify를 전역 중재하지 않는다. [시험 결과](evidence/bound-run-FEfx6k9E/RESULTS.md).

## 다음 조치는 운영자 결정

이 명령에는 cleanup/retry/adopt/resume/takeover/lock 삭제 기능이 없다. 조사만으로 기존 예약이 해제되지 않는다. 소유 자원의 종료·무결성·참조 commit과 외부 효과를 확인하는 복구 절차/authority가 정해지기 전에는 재실행하지 않는다.

실제 fault 시험에서만 **fixture 소유 테스트 드라이버**가 label/ID/daemon을 확인하여 자신이 만든 container/image를 정리했다. 이것은 제품 자동 복구 API가 아니며 원래 예약/evidence를 고치지 않는다. 부모 Harness SIGKILL 후 container가 계속 실행되는 상황도 실제로 확인했으므로 PID/시간만으로 사망·종료를 추정하지 않는다.

읽기 전용 조사 자체도 파일/메타데이터를 읽는 권한을 요구하고 경로/ID를 출력한다. private 보고서를 공개 공유하거나 다른 프로젝트의 store를 자동 탐색하지 않는다. 실제 결과는 [PHASE_1B_REPORT.md](PHASE_1B_REPORT.md) §15~16 및 §20, Docker 통제 한계는 [DOCKER_INPUTS.md](DOCKER_INPUTS.md), 개인 로컬 세션/예산과 사망 후 예약 보존은 [LOCAL_OPERATOR.md](LOCAL_OPERATOR.md)에 있다.
