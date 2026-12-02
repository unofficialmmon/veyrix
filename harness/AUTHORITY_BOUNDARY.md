# 정식 권한·수정 루프·완료의 남은 경계

## 상태

사용자는 별도 운영자 CLI를 신뢰하는 **개인 로컬 모델**을 선택했다. 그 전제에 따른 opt-in 승인·세션 결합과 누적 검증 window를 추가했다. 이 문서는 이를 인간 인증으로 승격하거나 설계 0.2의 요구를 낮추지 않는다. 실제 근거는 [PHASE_1A_REPORT.md](PHASE_1A_REPORT.md), [PHASE_1B_REPORT.md](PHASE_1B_REPORT.md) §14~18과 [LOCAL_OPERATOR.md](LOCAL_OPERATOR.md), [PI_CODING.md](PI_CODING.md)다.

| 요구 | 현재 사실 | 정식 권한으로 쓸 수 없는 이유 |
|---|---|---|
| 불변 intent/config 승인 | 새 local-policy task의 별도 operator-assumed approval, 기존 caller-confirmed 기록 보존 | 사람 identity 인증이 아니며 동일 UID 공격/다른 coding profile은 전제 밖 |
| Pi 시작/세션 변경 | 승인/baseline/실제 session ID/프로필 disk hash/task epoch 결합, 협력적 검증 lease | 전체 host capability/메모리 코드 인증이나 source writer lease는 아님 |
| 모델 표면 | 기본은 `vh_verify({gateId})`; 새 coding task만 guarded read/write/edit 추가, task/정책은 운영자 고정 | tool 이름/선택 파일 지문이 전체 host/확장/메모리 권한 인증은 아님 |
| 입력 실행 분리 | 로컬 Docker 일회용 image와 readonly 실행, 실제 음성 fixture | source 수집 원자성·host writer lease·전체 입력 closure·hard 총 시간 lease는 미충족. 명시 container 내부 Gate watchdog의 부모 사망 종료만 실제 확인 |
| host 수정 | 기본 차단 유지; 새 coding 부분집합은 입력 복제/동결 + native filesystem callback target/content binding + durable 수정 예약/공통 mutex/기록 | 지정 경로·협조적 workspace에 한정. hostile rename/외부 writer, 일반 Pi/임의 extension, 전체 관리 소유권/audit는 미지원; 새 opt-in은 고정 receipt/lock metadata binding만 제공 |
| 복구 | 소유 자원 journal/예약 유지, Gate/Docker `diagnose`와 source 수정의 `task diagnose` 읽기 전용 기록 조사 | live owner 부재·효과 확정·정식 takeover authority가 없음 |
| 예산 | 기존 예약 횟수 + opt-in 검증 window의 durable 선차감·측정 정산, 불명 시 예약 유지. 기본 usagePolicy는 live token/양수 host estimate 부분합 관찰. 새 stopPolicy만 관측 경계에서 영구 중단 | 협력적 취소 범위이며 전체 wall time/host·모델 usage 제어는 아님 |

TTY의 `y`, RPC의 `confirmed:true`, private 권한, checksum, 일회용 nonce, Docker socket 소유권을 인간 인증으로 간주하지 않는다. 설정의 trust 또는 모델이 전달한 문자열로 이 경계를 우회하지 않는다.

## 선택된 경로 — 개인 로컬 operator 가정

사용자가 승인한 선택은 **별도 터미널에서 직접 실행하는 operator CLI를 신뢰**하고, 모델은 승인/권한 확대를 하지 못하게 하는 개인 로컬 전제다. `local-operator-v1`은 이를 새 task에 명시하며 새 인증 서비스·외부 계정·daemon을 도입하지 않는다. 기존 작업은 자동으로 새 권한을 얻지 않는다.

별도 `verifier-local-approval`은 actorUid/channel과 고정 계약·설정·계획·정책을 결합한다. `verifier-local-admission`과 workspace/state-root별 lease는 실제 CLI/Pi session·프로필 지문·task epoch를 결합한다. **trust는 local-operator-assumed, authentication은 not-established**다. 승인 actor를 `human`으로 써넣지 않는다.

동일 UID의 악의적 프로그램/신뢰된 확장, 모델이 임의 shell로 operator CLI를 실행할 수 있는 다른 coding profile까지 이 모델로 방어하지 않는다. 현재 최소 verifier에서는 native 수정·arbitrary exec를 계속 거부한다. 기존 사용자 Pi/Web를 인증된 것으로 간주하지 않는다. 강한 사람 인증이 필수인 환경은 별도 검증 가능한 identity/transport가 필요하며 여기서 제공하지 않는다.

operator 신뢰 선택에 더해 새 `pi-coding-v1`은 최소 Pi CLI1.4.0 TUI/RPC에서 native 편집 알고리즘과 동결 요청·제한된 파일 operations를 결합했다. 1A의 입력 rewrite를 이 경로에서 실제 예방 검사했지만 **일반 Pi native 경로 전체/STRICT Modify/완료 전제는 해결된 것이 아니다**. 지원하지 않는 경로와 ownership opt-in 없는 Veyrix metadata workspace는 수정 전에 거절한다. 새 opt-in의 metadata 지문/고정 control 읽기/계속 보호하는 경로는 [MANAGED_WORKSPACE.md](MANAGED_WORKSPACE.md)를 따른다. 별도 에이전트 runtime/범용 gateway/자체 sandbox를 만드는 경로는 택하지 않는다.

선택적 [필수 test leaf inventory](TEST_EXPECTATIONS.md)는 운영자가 고정한 계층 이름의 passing/유일성만 추가 확인한다. 통과 수가 같은 다른 test로 대체되는 공백을 줄이지만 같은 이름의 약한 assertion/위조 출력/전체 의미를 인증하지 않는다. 이 조건을 formal acceptance나 FRESH/완료 predicate 충족으로 승격하지 않는다.

새 [주장–테스트 매핑](ACCEPTANCE_MAP.md)은 운영자가 주장과 named-leaf test Gate의 관계를 선언하고, 불변 Gate/leaf 지문 및 마지막 task evidence 참조를 연결한다. `ALL_LATEST_PASS`는 역사적 Gate 기록 coverage뿐이며 주장 참은 NOT_ESTABLISHED다. 의미/전체 목표 충족·입력 closure/동일 snapshot·완료를 판정하는 resolver가 아니다.

## 완료 판정

현재 다음 필수 전제가 남아 있으므로 finish/FRESH/VERIFIED를 추가하지 않는다.

- 더 강한 인증이 필요한 경우의 검증된 승인과 전체 host capability 결합 (현재는 개인 로컬 가정의 검증 세션만 지원);
- 전체 source writer epoch/lease와 외부 writer 배제; 새 guarded-tool reservation/barrier/보호 이름 검사는 그보다 좁고 Veyrix metadata 구조/쌍 binding만 지원하며 Skill body/link/YAML/전체 audit는 미지원;
- 완료 claim에 필요한 입력 closure·실행 identity와 안정성;
- meaningful acceptance/최소 Gate와 누적 예산;
- terminal outcome/불명 효과의 안전한 reconciliation.

테스트 PASS를 이 전제들의 대체로 쓰지 않는다. 과거 evidence/최초 baseline은 불변이고, 새로운 비교나 조사 결과도 과거 BLOCKED/PASS를 수정하지 않는다. 기본 task-aware Pi는 외부 수정 뒤 재검증하는 기록 루프다. 새 coding 모드는 허용 source의 native read/edit/write→동일 고정 Gate 재검증을 실제 TUI/RPC fixture에서 연결했다. 전용 최소 부분집합의 구현/시험이지 임의 coding repair 프로필의 인증은 아니다.

## 비용·실사용 비교

핵심 7번의 실제 모델 비교는 **대상 프로젝트·모델/계정·10-task 측정 설계·비용 상한**이 정해져야 한다. 현재 결정적 provider는 host 통합 시험 도구일 뿐 품질/절감 근거가 아니다. 이번 검증 fixture는 외부 모델 호출/사용자 인증/실제 Atelier 테스트를 사용하지 않았다. 개발 대화 자체의 모델 사용량과는 별개다. 미기록 usage는 UNKNOWN으로 남기며 0이나 절감률로 바꾸지 않는다. 새 `pi-live-usage-v1`도 관찰된 부분합만 보고하고 실제 청구·전체 task 사용량을 닫거나 상한을 강제하지 않는다. 새 `observed-usage-stop-v1`은 committed 관찰의 한도/불명 값/sample cap에 따라 영구 중단하고 Pi native abort를 요청하지만, 이미 발생한 응답·도구 효과/누락 hook/모든 provider transport를 닫는 hard cap은 아니다. 계약: [HOST_USAGE.md](HOST_USAGE.md).

개인 로컬 신뢰 전제는 이미 선택했으므로 반복해서 승인을 요구하지 않는다. 남은 강한 인증·실제 운영 효과·실사용 비용 경계는 일상적인 “계속할까요” 질문과 구분한다. 해당 결정 없이 문서상 완료로 처리하거나 우회 구현하지 않는다.

회고 보강: [RETROSPECTIVE.md](RETROSPECTIVE.md). 상태 출판은 한 번에 하나의 허용 사건만 받아 기존 승인/예약과 관계없는 결과로 바꾸지 않는다. private evidence reader는 잘못된 권한을 자동 수리하지 않고 거절한다. [FIXED_TEST_INPUTS.md](FIXED_TEST_INPUTS.md)는 검토한 테스트 bytes 변경을 차단하지만 의미적 acceptance를 인증하지 않는다. 이 검사는 로컬 신뢰 경계 내부의 실수·API 오용 방어이며 같은 UID 적대자/인간 인증의 대체물이 아니다.

§25의 최소 Gate와 `task handoff`는 검토 자료의 누락·불일치·pending을 드러내며 최종 의미 판정이나 정식 완료를 저장하지 않는다. 외부 writer/closure/자동 복구의 미지원은 사용자가 체크해 해결할 일이 아니다. 실제 사용자 참여 순서와 별도 승인 범위는 [USER_HANDOFF.md](USER_HANDOFF.md)를 따른다.
