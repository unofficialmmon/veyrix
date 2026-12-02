# Veyrix Harness — 최종 설계 보완 결정 및 리뷰 추적

> 2026-11-14 · 설계안 0.1 → **0.2** · 구현 전.
> 대상: VISION / BENCHMARK / ARCHITECTURE / SPECIFICATION / IMPLEMENTATION_PLAN.
> 입력 리뷰: [REVIEW.md](REVIEW.md)(Astra 표기, R1–R10), [OPUS_REVIEW.md](OPUS_REVIEW.md)(O-01–O-23). 리뷰 원문은 수정하지 않는다.

## 1. 결정 요약과 증거 수준

**Phase 1A는 승인된 fixture에서 착수할 수 있다. Phase 1B의 데이터·제어 계약은 이 보완에서 고정했지만, 1A의 실제 결과와 지원 profile 선택 없이는 1B 구현에 진입하지 않는다.**

새 제품을 설계하지 않았다. 한 TypeScript package의 task/policy/verification 코어, 기존 호스트 실행 루프, 제한된 runner, Veyrix 소유권, 로컬 상태, 여섯 도메인과 Skill Evolution이라는 최종 목표를 유지했다. 최초 구현에서 중복 간접 계층을 제거하고 충돌하는 계약을 명시했다.

### 이번에 직접 확인한 근거

- **STATIC — 설치 식별:** PATH `pi`의 realpath 및 package.json은 `@earendil-works/pi-coding-agent@1.4.0`; `pi-web` package는 `@agegr/pi-web@0.16.0`, 중첩 Pi는 **1.5.2**다. 최초 설계의 ‘로컬 실행 Pi 1.5.2’ 설명을 정정했다. 업그레이드나 호스트 실행은 하지 않았다.
- **STATIC — 환경:** 현재 kernel은 WSL2, Node는 v24.15.0이다. 프로젝트/home filesystem 식별 출력은 `ext2/ext3` 계열이다. 실제 lock/flush/process 종료 또는 Windows mount 호환성 증거는 아니다.
- **STATIC — 설정:** 사용자 settings의 packages 7개만 필터해 읽었다. 선언 목록과 실제 로드·활성·순서는 구분했다. 비밀 설정은 출력하지 않았다.
- **STATIC — 경로/중복:** 설치 CLI의 `dist/core/tools/path-utils.js`, pi-subagents@0.78.0의 package 및 acceptance-gates 문서를 읽었다. @/~·read fallback과 tracked-workspace memoization 설명을 확인했다. child/gate를 실행하지 않았다.
- **기존 DOC 근거 재사용:** Node 24 기본 reporter가 spec이라는 R5의 공식 버전 고정 문서 확인을 채택했다. 문서 링크는 BENCHMARK §16.1에 남겼다. 이번에 Node test나 parser를 실행한 것은 아니다.
- **NOT_RUN:** Harness 구현/build/unit/integration, Pi CLI/Web의 runtime probe, enforcement, 성능·사용량·스킬 효과 실험.

Astra 원문은 별도 fresh-context reviewer 시작 실패와 직접 재검토라는 한계를 스스로 명시한다. 이를 이번 문서에서 독립 실행 성공으로 바꾸지 않는다. Opus의 `VERIFIED` 표기도 원문 정의상 소스·설정 읽기이며, 여기서는 **STATIC/DOC**로 취급한다. 두 리뷰의 심각도 차이는 재현 증거의 차이와 설계 위험의 우선순위를 구분해 해석한다.

## 2. 전체 추적표 — 중복 제거한 20개 결정

수용은 문제와 방향 반영, 부분 수용은 문제를 인정하되 제안 일부를 축소·대체, 보류는 명시한 후속 단계까지 미구현, 기각은 해당 해결책을 도입하지 않는다는 뜻이다. **모든 R1–R10 및 O-01–O-23을 아래에 연결했다.** 원 심각도는 우선순위 참고이며 runtime 결함 재현을 뜻하지 않는다.

| 결정 | 원 지적과 개별 판정 | 기술적 근거·최소 반영 | 권위 / 수용 테스트 |
| --- | --- | --- | --- |
| D01 | **O-01 Critical: 부분 수용** | gate별 좁은 inputs 제거, task domain 하나로 고정. Git은 경로 열거에만 사용하고 tracked 실제 bytes도 hash. index/dirty-only 비용 최적화와 ignored 전부 안전 가정은 기각 | SPEC §2/10, ARCH §7/10; P1A-DATA, T10/10b/11/11b |
| D02 | **R1 수용 / O-02 Critical 수용** | opaque exec 없이 in-process verify. 모델 표면은 vh_task의 propose/status/finish와 vh_verify 두 도구로 묶음. 사용자 /vh start의 요약 승인, scrub 실패 발췌 4 KiB, headless/RPC 권한, same-turn BUSY 명시 | SPEC §8/18, ARCH §8; P1A-VERIFY/UI, T02/15/21 |
| D03 | **O-03 High: 수용** | 검증은 RUNNING 내부 operation, 실패마다 추가 승인 없음. 예산은 task 누적, 소진은 BLOCKED(BUDGET), revision으로 소비량 리셋 불가 | SPEC §3/4/14; T09/09b |
| D04 | **R2 수용 / O-04 High 부분 수용** | lease·짧은 mutex·barrier 분리, epoch fencing, operator takeover. PID/시간만으로 해제 금지. boot/start identity 자동 복구는 실제 OS 증명 전 비활성; epoch가 OS write를 취소한다는 주장은 금지 | SPEC §13, ARCH §4.2; P1A-LIFE/FS, T12/13/15 |
| D05 | **O-05 High: 수용** | intent와 ContractApproval/Admission 분리. 최초 baseline은 task 불변. session 변경은 새 admission, 동일 intent/config 승인 재사용 가능하나 command evidence는 stale | SPEC §3/4/10; T06/19 |
| D06 | **R4 수용 / R6 수용 / O-06 High 부분 수용** | 최상위 schemaVersion/recordType와 내부 payload 구분. MVP는 계약 승인, 정상 loop의 one-shot/WAITING_APPROVAL 제거. native ask와 operator waiver는 유지; 다른 host 승인 관찰 불가능을 일괄 사실로 단정하지 않음 | SPEC §1/3/7/13/17; T02/06/18/23 |
| D07 | **O-07 High: 수용** | draft의 allowedStatuses/waivable/approved 입력 제거. project 최소 gate+scope-check 강제, 비어 있는 기준 거부. check gate는 runtime test claim 대체 불가 | SPEC §3/9/10; T07/08b |
| D08 | **O-08 High: 부분 수용** | native path 문법 차이는 확인. 비공개 Pi resolver 전면 복제 대신 exact supported subset과 모호한 입력 거부. native absolute는 실제 workspace identity 확인 시만 허용. fuzzy missing-file 경로 미인증이면 차단 | SPEC §2.2/7.1, BENCH §4.1.1; P1A-PATH, T03/03b |
| D09 | **O-09 High: 부분 수용** | write→verify는 임의 코드 실행임을 control별 assurance 계산에 반영. subprocess는 비격리 advisory, host-call preflight는 별도. 전체 task를 무조건 advisory로 뭉개거나 보안 필수 조건을 하향해 실행하지 않음 | SPEC §2/7/9/18.D, VISION §7; T05/05b |
| D10 | **R7 수용 / O-10 High 부분 수용 / O-21 Low 수용** | CLI 1.4.0과 Web 0.16.0/nested 1.5.2 정정. frontend×최소/사용자 profile matrix. settings+handler grep만으로 인증하는 제안은 기각. terminal input drift는 사후 탐지로만 기록 | SPEC §8, PLAN §2.2/8, BENCH §4.1; P1A-HOST/LOAD/INPUT/NEST/FS |
| D11 | **O-11 Medium: 부분 수용** | 귀속 불명 exact diff를 operator가 인수하되 baseline·freshness는 보존/무효화 규칙 유지. 보호 파일은 소급 허용 불가. denyRead를 내부 hash 명목으로 읽자는 제안은 기각; 필수 입력 불명은 UNKNOWN | SPEC §10.2.1/14; T10b/20 |
| D12 | **R3 부분 수용 / O-12 Medium 부분 수용 / O-23 Low 수용** | 불변 계약·config·snapshot 원문 보존. state authority+작은 감사 journal, replay/hash chain 제거. 모든 local intent 제거는 기각: in-flight 예약·dispatch 상태는 crash/runner 생존 판단에 필요 | SPEC §13, ARCH §4.2; T12/13/14/19 |
| D13 | **O-13 Medium: 수용** | EvidenceRecord의 freshness 제거, current view에서 계산. 원 관찰/integrity 불변. operation approval 소비 모델은 MVP 제거하므로 consumedBy도 없음 | SPEC §1.1/9/10; T23 |
| D14 | **R5 수용 / O-15 Medium 부분 수용** | Node TAP reporter 고정, eligible case 수·skip/todo/wrapper 처리, exit-code check parser 추가. 범용 JUnit reporter는 실제 필요 시 Phase 2로 보류 | SPEC §2/9, BENCH §16.1; T08/08b |
| D15 | **O-14 Medium: 부분 수용** | 명시 home=temp/inherit·envPassthrough로 기존 toolchain 선택 가능. 기본 HOME 상속+secret-name blacklist는 기각, 기본 temp/allowlist 유지. 필수 격리는 별개 | SPEC §9.2; T22 |
| D16 | **O-16 Medium 부분 수용 / O-17 Medium 수용** | MVP는 gates+requiredGatesByMode 직접 참조, trustedVerifierIds/Stack Binding/Recipe resolver 제거. Pack과 범용 HostAdapter는 두 번째 domain/host에서 추출. 여섯 domain과 optional pack이라는 제품 목표는 유지 | VISION §1/4, SPEC §5/8/12, PLAN §2.4/3/4 |
| D17 | **R10 수용 / O-18 Medium 부분 수용** | 전체 host 사용량/cache/턴/거부 재시도/elapsed/승인 종류를 측정. 고정 요약/loadout 채택. 사용자의 도구 집합 자동 해제는 기각, 명시 profile 초기 선택만 허용 | ARCH §10, PLAN §7.2; P1A-COST, P1-12 |
| D18 | **O-19 Medium: 수용** | optional pi-subagents gate와 중복·차이 조사 추가. MVP delegate deny, 두 검증 authority를 자동 병용하지 않음. imported evidence 검증은 후속 | BENCH §4.1.2, SPEC §7/12; T17, P1A-NEST |
| D19 | **R8 부분 수용 / R9 부분 수용 / O-20 Medium 부분 수용** | Phase 4 submit으로 engine 소유 후보 저장, 승인 project patch export. 상태는 EXPORTED까지, 수용·배포·사용은 근거 있는 외부 관찰. explicit save부터 시작, 자동 반복 signal은 표본 후. draft repo·private 직접 참조는 기본안에서 제외 | SPEC §15, ARCH §2/5, PLAN §5; P4-01/04/06~08 |
| D20 | **O-22 Low: 부분 수용** | 큰 executable 전체 hash 매회 계산 제거. 승인 realpath/version·launcher/config digest와 환경 identity 재검사. binary identity가 필수면 manifest/hash/backend 사용; provenance·sandbox 증명으로 과장하지 않음 | SPEC §9.2/10; T06/22 |

### ID 없는 추가 제안도 누락하지 않음

Opus §8–10 및 두 리뷰의 최종 판정은 위 finding을 재진술한다. 다음 제안은 별도 추적한다.

| 제안 | 판정 | 반영·이유 |
| --- | --- | --- |
| Veyrix CLI bridge를 1B에서 연기 | **부분 수용** | CLI 호출/golden fixtures는 Phase 2 이후. 보호 경로·alias identity·receipt read는 1B에서 유지. 정적 이름만으로 owned identity가 모두 확인된다고 가정하지 않음 |
| Propose를 Modify로 합침 | **부분 수용** | 구현 primitive는 공유하지만 Propose의 source write 금지 의미는 유지. 같은 모드로 합쳐 권한을 넓히지 않음 |
| transient-read-only-once retry 제거 | **수용** | command gate 자동 retry 없음. 실패 수정 후 새 실행은 새 evidence |
| imported/human-attested/UIObservation | **보류** | origin 어휘는 유지, 실제 importer/human/browser 구현은 Phase 2 이후. 기존 일정 유지 |
| early one-shot operation 승인 전체 삭제 | **부분 수용** | 1B에서는 제거. 최종 Apply 목표를 위해 Phase 5의 구체적 API와 함께 설계할 책임은 유지 |
| Critical 여부 의견 차이 | **부분 수용** | O-01/O-02를 최우선 설계 blocker로 처리. 실제 false pass/호스트 결함을 재현했다는 주장으로 바꾸지는 않음 |
| Phase 1A 착수 가능 / 1B 수정 선행 | **수용** | 아래 §5의 실행 증거와 문서 결정 분리. 문서 고정만으로 1A 또는 구현 test가 PASS가 되지 않음 |

## 3. 상충 제안의 독립 판단

### 3.1 Freshness: Git은 inventory 도구, bytes·환경의 진실은 아님

**채택:** 단일 task domain, gate별 inputs 최적화 연기, generated output 제외, ignored 실행 입력의 명시 결합.

**기각:** clean tracked 파일을 index blob만으로 대신하고 비용을 git status 수준으로 약속하는 것. assume-unchanged/skip-worktree, stat cache, working-tree/filter 차이와 실행 파일 상태를 그것만으로 증명하지 못한다. 초기에는 실제 tracked bytes를 hash한다.

ignored 전체를 단지 limitation으로만 빼면 O-01의 누락 dependency가 다른 형태로 남는다. 필요한 ignored input은 extraInputs/확인한 환경 identity로 연결한다. 비의존성이 검토된 정책 제외만 bounded domain의 complete를 유지할 수 있다. 확인 불가 입력은 UNKNOWN이고 strict finish를 막는다. denyRead를 우회해서 hash하지 않는다. 모든 가능한 dependency를 자동 발견하는 분석기는 추가하지 않는다.

**흐름:** task baseline → 단일 domain inventory → barrier에서 before snapshot → gate → after snapshot → immutable observation → finish 시 동일 domain/config/gate/tool/environment/current admission 비교. 출력으로 source를 숨기는 config는 admission에서 거부한다. 전후 hash가 같아도 안정성을 확인하지 못하면 VERIFIED가 아니다.

### 3.2 Journal: replay를 줄이되 실행 중 사실까지 버리지는 않음

Astra R3의 ‘원문 없이 복구할 수 없다’는 문제를 수용한다. 하지만 원문을 journal replay 원장으로 확장하는 대신 immutable object+authoritative state로 해결한다. Opus의 journal 축소와 hash chain 제거를 채택한다.

‘worktree를 다시 보면 모든 local 불확실성이 해소된다’는 제안은 부분 기각한다. runner 자손이나 늦은 writer는 snapshot 뒤에도 파일을 바꿀 수 있다. state에 예약/dispatching/epoch/barrier를 먼저 durable commit하고 owned 실행 부재 확인 전 takeover를 막아야 한다.

**흐름:** 불변 object flush → 작은 audit event flush → state replace/flush → effect dispatch. 결과는 별도 commit. state.lastEventSeq 뒤 audit tail은 권위로 replay하지 않는다. 살아 있는 실행·손상·참조 누락은 reconciliation, 종료가 확인된 local edit만 재snapshot으로 재개한다. DB·분산 lock·외부 effect 원장은 도입하지 않는다.

### 3.3 HOME: 호환성 선택은 허용하되 기본 credential 노출은 늘리지 않음

temp HOME 강제만으로 Gradle 등 기존 cache/toolchain을 쓰기 어렵다는 문제를 수용한다. 그러나 inherited HOME과 secret 변수명 blacklist를 기본값으로 바꾸면 예상하지 못한 credential file·새 변수명을 노출한다.

기본 temp+명시 env allowlist를 유지하고 gate별 inherit/명시 passthrough를 승인 대상으로 둔다. 작업에 필요한 기존 설치를 사용할 수 없으면 BLOCKED이며 자동 다운로드로 복구하지 않는다. 임시 경로명 자체를 환경 digest에 넣어 매번 freshness를 깨뜨리지 않고 생성 방식/초기 상태/toolchain identity를 사용한다. 이것도 격리는 아니며 강한 요구는 기존 backend 증거가 필요하다.

### 3.4 Domain Pack 연기: 제품 목표가 아니라 해석 계층을 연기

다섯 간접 참조를 한 번에 구현할 이유는 없다. 1B는 직접 gate config+requiredGatesByMode+내장 scope-check로 Coding/QA를 수행한다. gate 존재만으로 실행 권한이 생기지는 않으며 task 선택/ContractApproval이 추가로 필요하다.

UI/UX 등 두 번째 domain에서 반복되는 선언 요구가 확인될 때 Pack manifest/resolver를 도입한다. Stack Binding은 여러 실제 스택이 요구할 때, Recipe는 반복 workflow가 요구할 때다. 여섯 domain·기술 스택 독립성·선택형 팩의 최종 방향은 유지한다. 닫힌 Domain enum은 확장 가능한 ID로 바꿨다.

### 3.5 후보 작성·재사용: 두 writer나 새 설치기 대신 submit/export

Astra의 별도 draft worktree도 유효하지만, 초기 prose/reference 후보에 일반 file-write 권한을 부여할 필요는 없다. 제한된 구조화 submit을 engine이 검증·저장하도록 선택했다. arbitrary filesystem writer/tool gateway는 아니다. 후보 metadata/approval/validation은 모델 제출로 바뀌지 않는다.

private store 참조만으로 host discovery가 생기지 않는다. 승인된 project lesson은 user-owned 경로 patch로 export하고 별도 적용 승인 후 다음 task에서 명시적으로 읽는다. installed skill로 간주하지 않는다. 정식 등록은 기존 catalog contribution→maintainer full SHA→사용자 Veyrix update/선택/sync/audit다.

외부 acceptance/deployment/use를 ‘절대 관찰 불가’라며 전부 자유 메모로 축소하지도 않는다. engine state는 EXPORTED까지로 줄이되 외부 사실은 producer·target·commit·origin/status를 가진 관찰 record로 남긴다. evidence가 없으면 UNKNOWN/attested다. 이 구분으로 최종 Skill Evolution 목표를 유지한다.

## 4. 우선 검토한 Critical 2건·High 8건의 닫힌 데이터 흐름

### 4.1 요청 → 승인 → 실행

1. `vh_task propose`는 좁은 draft만 받는다. core가 최소 gate와 scope-check를 결합하고 빈 acceptance/status·waivable 주입을 거부한다. **O-07**.
2. 사용자 `/vh start`에서 core-rendered intent/config/코드 실행 한계를 확인한다. ContractApproval을 기록하고 현재 frontend/session/profile로 Admission을 만든다. **O-02/O-05/O-06**.
3. 최초 baseline과 workspace lease epoch를 고정한다. path는 native exact target으로 해석해 scope/deny와 비교하고 예약을 durable commit한다. **O-04/O-08**.
4. 인증하지 못한 final input/확장 경로는 unknown이다. tool_result의 input 비교는 탐지일 뿐, preflight 자격을 대신하지 않는다. **O-10**.

### 4.2 수정 → 검증 → 완료

1. edit terminal 이후 `vh_verify`가 mutation 예약을 확인하고 barrier를 획득한다. 같은 배치의 진행 불가 호출은 BUSY다. **O-02/O-04**.
2. command 실행에 필요한 통제를 subprocess까지 계산한다. 격리 없는 프로젝트 코드의 side effect는 advisory이며 필수 secret/network/read-only 통제 미지원이면 dispatch 전 차단한다. **O-09**.
3. 단일 domain의 전후 snapshot과 구조화 parser 결과를 불변 evidence로 기록한다. generated output과 ignored 입력을 구별하고 missing identity는 UNKNOWN이다. **O-01**.
4. 실패 발췌를 scrub/cap 뒤 모델에 반환한다. RUNNING에서 같은 계약으로 red→green 반복한다. 예산은 누적, 소진은 BLOCKED다. **O-02/O-03**.
5. finish는 현재 admission/contract/domain/환경, 모든 최소 gate, scope-check, 안정성, 미해결 operation 부재를 검사한다. evidence 원문 freshness를 덮어쓰지 않는다. 완료 뒤 변경은 current validity만 stale 처리한다. **O-01/O-07**.

이 흐름을 문서로 고정했으며 실제 동작은 PLAN T01–T23과 P1A matrix로 검증해야 한다.

## 5. 단계 경계 — 문서 확정과 실제 검증을 혼동하지 않음

### 5.1 Phase 1A에서 실제로 검증할 것

권위는 [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md) §2.2이다.

- CLI 1.4.0 vs Web 0.16.0/nested 1.5.2 × 최소/사용자 확장 profile.
- 실제 load/handler 순서·dynamic tool 구성·late mutation·final input binding.
- @/~·Unicode/fuzzy/alias 경로와 native target 일치.
- opaque deny 속 verifier 호출, sibling 예약/sequential/barrier, 실패 발췌.
- terminal 실패 관찰, user_bash/nested/MCP/subagent 직접 spawn 경계.
- native 인간 승인 transport, print/JSON/RPC/Web의 차이.
- 실제 OS/FS의 owner identity/lock/replace/flush/프로세스 종료·reload/resume.
- ignored generated output와 추가 입력, host usage/cache/거부 재시도 관측 가능성.

**출력:** 조합별 ACTUAL_PASS/ACTUAL_FAIL/NOT_RUN/BLOCKED와 구체 fixture/명령/marker/artifact. 최소 profile 성공을 사용자 profile에 소급하지 않는다. Web의 최소 profile 실행이 지원되지 않으면 그 셀을 BLOCKED로 남긴다. 프로덕션 설정을 바꾸지 않는다.

### 5.2 Phase 1B 전에 문서로 고정한 것

SPEC 0.2에 단일 domain, record/envelope, ContractApproval/Admission, task baseline, RUNNING 내 verify, 예산 누적, Pi 표면, exact path subset, control별 assurance, lease/mutex/barrier, state/audit commit, parser/HOME 정책을 정했다. **이 결정들은 1A에서 테스트해서 정답을 찾아야 하는 미정 API가 아니라, 1A가 실현 가능성을 시험할 요구 조건이다.**

1A 결과로 구현 불가능한 경로가 드러나면 unsupported/report-only로 범위를 축소하고 ADR을 갱신한다. 전체 구조를 그대로 구현하려고 위험한 exception이나 새 daemon을 추가하지 않는다.

### 5.3 1B 진입과 완료는 별개

- **진입:** 0.2 계약 검토 수락 + 실제 1A 결과 + exact supported frontend/profile/FS 결정. 최소 하나의 실용 경로가 없으면 verifier-only 제품 가설로 명시 축소한다.
- **완료:** 구현한 schema/core/store/runner/Pi 연결에 T01–T23의 실제 증거와 10-task matched trial을 붙인다. 문서 검사 PASS로 대체하지 않는다.
- secret 비접근 같은 requiredControls 미충족 task는 축소 profile에서도 실행하지 않는다. 저보장 verifier-only 작업은 별도로 승인한 요구 범위에서만 가능하다.
- **후속:** Phase 2 UI/artifact·필요한 Pack, Phase 3 두 번째 host에서 adapter 추출, Phase 4 explicit-save evolution·project reuse·catalog export, Phase 5 필요가 입증된 handoff/Apply/isolation.

## 6. 파일별 변경 내역

| 파일 | 주요 변경 |
| --- | --- |
| [VISION.md](VISION.md) | 최초 제품은 직접 gate, 여섯 domain/evolution 유지, 총 비용과 control별 보장, 작은 red→green 사용자 흐름 |
| [ARCHITECTURE.md](ARCHITECTURE.md) | 실제 Pi 도구/사용자 연결, 최소 계층, state/audit·lease 저장 구조, CLI ownership, 후속 bridge/pack/adapter, 후보 submit/export |
| [SPECIFICATION.md](SPECIFICATION.md) | intent/approval/admission/state 재정렬, 모델 약화 필드 제거, snapshot domain/freshness view, 경로/권한, parser/HOME, 기록 순서, Phase 4 범위 |
| [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md) | 1A 실제 matrix와 1B 문서 진입 조건 분리, P1 단위·T01–T23 보완, 총 비용 비교, 후속 단계 축소 |
| [BENCHMARK.md](BENCHMARK.md) | CLI/Web 설치 사실 정정, 설정 선언과 activation 구별, Pi 경로·pi-subagents 중복 근거, Node reporter 근거 |

원 리뷰의 줄 번호/옛 타입 이름은 리뷰 당시 설계에 대한 역사적 참조이므로 리뷰를 현재 명세에 맞춰 고치지 않았다. 현재 구현 권위는 0.2의 SPEC/PLAN이며 판정 이유는 이 문서다.

## 7. 검증 기록과 보존

- 원 리뷰 SHA-256:
  - `REVIEW.md`: `4cd01c3e6800db92fec5e531b6de7707233815e26b33af9287164a8c30261f9a`
  - `OPUS_REVIEW.md`: `7eceaf2cd669fbac1e8fd0e54bbc37b5aaf671ab2693bfa96528abc2960d3a15`
- 이 작업은 5개 Markdown 갱신과 이 결정 문서 추가만 대상으로 한다. Veyrix 소스/애플리케이션 코드/설정/설치에는 쓰지 않았다.
- **ACTUAL_PASS — 문서 검사:** Python 표준 라이브러리로 Markdown 8개, JSON 예제 4개 구문, 로컬 링크 34개, fence/newline/trailing whitespace, SPEC의 §1–20, 리뷰 33개 ID→20개 결정 coverage와 두 리뷰 SHA-256 보존을 확인했다. 5개 설계 갱신 외 유일한 추가 파일은 이 문서다. runtime schema validator/TypeScript compilation/호스트 테스트는 아니다.
- **ACTUAL_PASS — 읽기 전용 상태 확인:** `git -C ../veyrix status --porcelain=v1`은 비어 있고 HEAD는 `9402904a6b5f4b50be712c0cd63d093c22f22f02`였다. Veyrix 테스트나 배포를 실행한 결과가 아니다.
- Harness build/unit/integration, Pi CLI/Web conformance, 강제·성능·사용량·evolution 효과는 **NOT_RUN**이다. 실행하지 않은 수용 테스트를 완료 처리하지 않는다.

## 8. 최종 판정

**최소 아키텍처는 계약 resolver + 범위/권한 policy + snapshot/runner/completion + 파일 상태 저장 + 얇은 Pi 연결이다.** Pack/Recipe/일반 adapter/CLI bridge/자동 signal을 초기 핵심 흐름의 선행 조건에서 제거했다.

**설계 보완은 0.2로 확정하되, 구현 승인이거나 1A 통과는 아니다.** 다음 실행 작업은 해당 사용자가 승인한 Phase 1A matrix다. 결과로 선택한 지원 profile에서만 Phase 1B를 구현한다.
