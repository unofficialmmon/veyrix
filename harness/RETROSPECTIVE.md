# 전체 작업 회고와 남은 완료 조건

아래는 **§24 체크포인트의 회고**다. 후속 §25의 최소 Gate·관측 사용량 중단·검토 보고서와 현재 사용자 인계는 [USER_HANDOFF.md](USER_HANDOFF.md), [EXECUTION_PROGRESS.md](EXECUTION_PROGRESS.md)를 따른다. 과거 수치/발견을 현재 결과로 덮어쓰지 않는다.

## 결론

**기존 부분집합 구현은 실제 시험을 통과했지만, 문제 없이 완성된 제품은 아니었다.** 회고에서 경계 검증 결함 5개를 실패하는 회귀로 재현한 뒤 수정했다. 기존 테스트 수나 완료된 증거 archive가 이런 누락을 자동으로 찾아 주지는 않았다.

이번 수정·보강은 Harness와 일회용 fixture 범위다. 원본 Atelier/Veyrix 작업, 실제 모델·과금 비교, 사용자 설정 변경, 자동 잠금 회수는 하지 않았다. 별도 에이전트 runtime도 추가하지 않았다.

## 재현한 결함과 수정

| 발견 | 수정 | 검증 범위 |
|---|---|---|
| native invocation이 반환된 뒤 보관한 파일 callback을 다시 호출할 수 있었음 | callback 등록을 닫고 등록된 I/O를 모두 정착시킨 뒤 잠금 해제; 이후 `NATIVE_OPERATION_CLOSED` | retained callback, 무시한 rejection, 기존 native editing 회귀 |
| state writer가 active 예약을 관계없는 완료 attempt로 바꿀 수 있었음 | 새 `task-transition.ts`에서 한 publication당 하나의 허용 사건만 검사; 예약 ID/Gate/세션과 결과 참조를 연결 | 직접 writer API로 불법 전이를 시도하고 원래 state bytes 보존 확인 |
| Gate 예약과 함께 승인 metadata를 바꿀 수 있었음 | 승인·기존 참조는 불변; dispatch/settle/open/close/usage/coding 사건 외 patch 금지 | 승인 시간 교체·관련 없는 필드 변경·미승인 dispatch 거절 |
| evidence reader가 공개 읽기 권한의 evidence를 허용했음 | 기존 root/run/file의 UID/비공개 권한 검사, 잘못된 권한은 수리하지 않고 거절 | 공개 evidence가 읽히지 않고 chmod되지 않음 |
| checksum을 다시 계산한 모순 PASS의 identity/reason/signal을 충분히 검사하지 않았음 | claim/Gate spec/테스트 관계, PASS reason·signal의 일관성 검사 | 재체크섬 변조가 checksum만으로 통과하지 않음 |

이는 신뢰된 내부 API의 실수·오용과 기록 일관성 결함이다. 모델이 이 API를 직접 호출할 수 있었다거나 같은 UID 적대자에 대한 보안 격리가 생겼다는 뜻은 아니다. checksum은 출처 인증이 아니다. 불법 전이를 거절할 뿐 과거 불명 예약을 자동 수리하지 않는다.

## 추가 완료한 제한적 선행 기능

### 검토한 테스트 bytes 보호

`fixed-test-inputs-v1`은 새 Docker test Gate에서 필수 leaf와 함께 테스트/명시 helper의 SHA-256을 고정한다. 직접 argv 테스트 전체를 포함해야 하고, 읽기 scope는 늘리지 않는다. 비교에는 실제 image로 복사할 같은 buffer를 사용한다. 같은 이름의 빈 assertion 교체도 차단하며 Pi write scope 안의 고정 경로도 수정 예약 전에 거절한다.

이름만 고정한 이전 기능의 빈틈을 줄이지만 assertion 품질/주장 참/전체 import closure까지 해결하지 않는다. [FIXED_TEST_INPUTS.md](FIXED_TEST_INPUTS.md).

### 부모 사망 뒤 container 내부 Gate timer

새 backend opt-in `container-gate-timeout-v1`은 기존 Gate timeout을 container 내부 launcher에도 설치한다. 실제 compiled CLI 부모를 SIGKILL한 뒤 runner가 exit122로 정지하는 것을 관찰했다. 기본 설정은 자동 변경하지 않는다.

container/image와 예약·journal은 남는다. evidence 채택·재실행·잠금 해제·예산 환급은 없다. daemon/launcher pause·timer 설치 전 준비·모델 호출까지 포함하는 hard 총 시간 watchdog이 아니다. [DOCKER_INPUTS.md](DOCKER_INPUTS.md).

## 검증 결과

- **ACTUAL_FAIL — 수정 전 재현:** 5/5가 의도한 잘못된 동작으로 실패. 원본 TAP 보존.
- **ACTUAL_PASS — 수정 후:** typecheck, build, 일반 **390/390**, 실제 Docker **28/28**, 실제 Pi **35/35**. 최종 fail/cancel/skip/todo 0. 일반 파일 worker 수 2.
- 실제 Pi는 전용 최소 CLI1.4.0과 결정적 loopback provider다. 실제 계정 모델 성능/비용 비교가 아니다.
- **STATIC:** 변경 파일·컴파일 산출물·보존 해시·문서/schema/패키지와 선별 archive bytes 검증. 실행 메모리/전체 환경 attestation이나 독립 에이전트 review가 아니다.
- 현재 증거는 `PHASE_1B_REPORT.md` §24 및 `evidence/retrospective-vgRods.*`에 연결한다. `/tmp`의 보존 여부는 따로 확인한다.

## 여전히 미완료인 항목 — 전부 끝냈다고 표시하지 않는 이유

| 남은 조건 | 현재 상태·필요한 다음 계약 |
|---|---|
| 목표·산출물의 의미적 acceptance | **BLOCKED / NOT_ESTABLISHED**. 주장–테스트 매핑과 bytes 고정은 근거를 보존할 뿐 의미를 판정하지 않는다. 도메인별 수용 기준·산출물·판정 책임을 정하고 검증해야 함 |
| 원본 writer 소유권·현재성·전체 입력 closure | **BLOCKED**. 동일 workspace/state-root의 협력 잠금은 외부 writer/다른 root/ABA를 배제하지 못함. 실제 허용 입력·writer 경계가 충족되기 전 FRESH/STRICT Modify 불가 |
| 전체 모델/token/cost/총 시간 예산 | **NOT_IMPLEMENTED**. Pi live 사용량은 부분 관찰, 비용은 host estimate. container timer는 Gate 실행의 일부만 제한함. native host가 제공하는 계측·취소 범위의 별도 검증 필요; 자체 모델 loop로 우회하지 않음 |
| 안전한 recovery/reconciliation | **BLOCKED**. 기록 조사와 엄격한 상태 전이는 있지만 불명 효과를 판정할 독립적인 근거가 없음. PID/timeout/정지 container만으로 replay/adopt/lock release 불가 |
| 정당한 완료 판정 | **BLOCKED**. 위 조건을 만족하기 전 `completion: UNAVAILABLE`, `claimTruth: NOT_ESTABLISHED`, 현재 `STALE | UNKNOWN` 유지. `finish`를 만들어 이름만 완료로 바꾸지 않음 |
| 일반 Pi/Web·별도 Codex/Claude adapter | **NOT_RUN / UNSUPPORTED**. 기존 전용 CLI 경계를 일반 host 인증으로 확대하지 않음 |
| 원본 프로젝트 실사용·비용/품질 비교 | **별도 범위 필요**. 대상·계정·지출 한도·변경 허용 범위·대조군/동일 과제 조건을 정해야 함. 과거 사용자 disposable smoke는 비교 실험이 아님 |

개인 로컬 operator-CLI 신뢰 선택은 이미 확정되어 다시 묻지 않는다. 일상적인 Harness/fixture 수정은 계속 가능한 범위지만, 기술적으로 미충족인 보장을 문구로 해결하거나 원본·실제 계정 실험까지 일반 계속 요청으로 넓히지 않는다.

## 과정에서 개선할 점

1. 누적 PASS 수만으로 검토를 대신하지 말고, capability 만료·상태 전이·기록 간 일관성에 대한 음성 시험을 유지한다.
2. 기준을 바꾸어 green을 만드는 경우와 구현을 고쳐 green을 만드는 경우를 분리한다. 새 pin은 운영자 검토 기준에만 사용한다.
3. 남은 작업을 완료된 increment 수로 숨기지 않는다. [EXECUTION_PROGRESS.md](EXECUTION_PROGRESS.md)의 전체 조건을 별도로 유지한다.
4. 실패 재현·현재 증거·역사적 예외를 함께 보존한다. §16 settings hash 변경 원인 UNKNOWN과 Phase1A `/tmp` evidence 링크 부재 NOT_AVAILABLE는 이번 stage의 보존 성공으로 해소되지 않는다.
5. 안전한 자동 회수의 근거가 없으면 availability를 위해 기록을 지우지 않는다. stopped container와 확정된 무효과는 다른 사실이다.
