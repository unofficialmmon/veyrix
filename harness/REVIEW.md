# Veyrix Harness — 구현 전 설계 검토

> 검토일: 2026-11-14. 대상: 기존 설계안 0.1의 다섯 문서.
> 변경 산출물은 이 `REVIEW.md`뿐이다. 원 설계의 수정안이 아니라, 구현 전에 결정할 최소 보완 사항을 기록한다.
> **판정: Phase 1A는 조건부 착수 가능. Phase 1B는 아래 계약 보완 후 착수. Phase 4의 공백은 MVP로 당기지 않는다.**

## 1. 검토 범위와 증거 한계

[VISION.md](VISION.md)의 목표·비목표를 기준으로 [SPECIFICATION.md](SPECIFICATION.md), [ARCHITECTURE.md](ARCHITECTURE.md)의 계약·흐름, [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md)의 순서·수용 기준, [BENCHMARK.md](BENCHMARK.md)의 핵심 근거를 대조했다. 아래 줄 번호는 검토한 원본 기준이다.

- **STATIC**: 다섯 문서의 계약·예제·상태 전이·책임 경계를 대조했다. 실패 시나리오는 문서로부터 도출한 구현 위험이며 재현된 런타임 결함이 아니다.
- **독립성 제한 / BLOCKED**: 별도 fresh-context reviewer를 요청했으나 도구 옵션 검증 실패 후 수정한 요청도 background child 시작 환경 제약으로 실패했다. 자식 검토 결과는 없다. 다른 CLI로 우회하지 않았으며, 이 문서는 원 설계를 작성한 세션의 직접 재검토다. 별도 독립 검토를 완료했다고 주장하지 않는다.
- **실행한 것은 읽기·환경 식별·문서 무결성 검사뿐**이다. 신규 코드, 설치, 배포, 호스트 제어 probe, 테스트 실행은 하지 않았다. 각 finding의 ‘확인 테스트’는 모두 **제안 / NOT_RUN**이다.
- 원 문서에 기록된 Veyrix catalog 검사·호스트 목록 출력은 이전 설계 작업의 증거다. 이번 검토에서 재실행하거나 Harness의 인증으로 전용하지 않았다.
- 외부 재확인은 실제 첫 Node binding에 영향을 주는 **Node 24 reporter 계약**에 한정했다. 다른 호스트의 rolling 문서를 새 지원 인증으로 바꾸지 않았다.

### 유지할 결정

작은 세 책임 코어, 단일 패키지, model-free core, 호스트 실행 루프 재사용, 제한된 Verifier Runner, Veyrix 읽기 전용 bridge, JSON/JSONL, cooperative single writer, evidence/freshness 분리, export-first evolution은 유지한다. 새 daemon/DB/범용 gateway/자체 sandbox/자동 등록기를 제안하지 않는다.

다음은 이미 해결된 원칙이므로 새 결함으로 세지 않는다.

- `preflight`와 격리의 구분, unknown 필수 제어의 차단, same-user 악성 프로세스의 비보장: VISION §7, SPEC §7–10.
- 전후 hash만으로 실행 중 불변을 증명하지 못함: SPEC §10.2의 `exclusive-cooperative`/`immutable-snapshot`/`unverified` 구분.
- Veyrix의 등록·overlay API 부재, 설치와 승인 분리: ARCH §5.3, SPEC §15.8.
- 작은 작업에 독립 AI 리뷰·대형 계획·전체 suite를 무조건 강제하지 않음: VISION §4–5, SPEC §9.3.
- 사용량·시간·승인 부담을 전혀 고려하지 않았다는 주장은 부정확하다. ARCH §10, PLAN §7.2에 이미 있다. 남은 문제는 측정 정의와 단계 통과 조건이다.

### 심각도

- **High**: 정상 핵심 흐름이 막히거나, 승인·복구·검증 의미가 구현별로 달라질 수 있음. 관련 Phase의 구현 계약 확정 전에 수정.
- **Medium**: 경계·사용성·수용 기준이 불명확함. 해당 Phase 진입 전에 선택과 확인 방법을 명문화.
- 현재 문서 검토만으로 Critical 런타임 취약점이나 실제 false pass를 확인한 것은 아니다.

## 2. 요청한 쟁점별 판정

| 쟁점 | 이미 있는 방어/해결 | 남은 공백 | Finding / 시점 |
| --- | --- | --- | --- |
| 모델의 verifier 접근 | `taskId + gateIds`, 고정 runner, CLI | opaque exec 없이 호출하는 Pi 도구 계약 | R1 / 1A 확인, 1B 확정 |
| writer·lease·mutex | single writer, CAS, barrier, T15 | 세 권한의 소유자·수명·CLI 참여 규칙 | R2 / 1B |
| immutable revision·복구 | immutable 원칙, intent/result 분리 | 과거 계약과 replay payload의 durable 저장 | R3 / 1B |
| schema/envelope/필수 필드 | schemaVersion, strict validator, projection 구분 | 최상위/중첩/내부 객체 경계와 승인 종류 | R4 / 1B |
| 명령·parser·test 수 | exit 0만으로 pass 금지, 최소 test 수 | Node reporter 불일치, 유효 test 수 정의 | R5 / 1B |
| 작은 Modify의 부담 | minimal 검증, scope 내 edit 예제 | 계약 승인과 one-shot 승인 구분, 최소 UI 흐름 | R6 / 1B |
| 실제 최초 환경 | Linux/local disk, 버전별 인증 | 현재 WSL2 및 실행 frontend의 시험 대상 결정 | R7 / 1A 계획, 1B 지원선 |
| state 보호·후보 작성 | 보호 state, 격리 후보, 선택 생성 | 기본 후보 위치가 보호 state와 충돌 | R8 / 4 |
| project-only 재사용·정식 배포 | project 기본, catalog 기여 절차 | 승인된 private lesson을 다시 읽는 정확한 경로 | R9 / 4 |
| 총 사용량·시간·승인 비용 | token/wall time/usability 측정 의도 | 공통 측정 단위·baseline·UNKNOWN·진입 기준 | R10 / 1B 실험 명세 |

## 3. Findings

### R1 — 제한된 runner는 있으나 Pi 모델이 호출하는 경로가 미정

**심각도 / 영향:** High. P1-01, P1-08~11. Phase 1A에서 확인하고 Phase 1B 전에 호출 계약을 고정해야 한다.

**근거:** ARCH §1, §6.2, §7–8; SPEC §7.2, §8 `HostAdapter`, §9.2(L558), §17(L941), §18.A; PLAN T05/P1-10. BENCHMARK §4.1은 Pi custom tool의 존재를 이미 확인한다.

**실패 시나리오:** Pi가 승인된 파일을 수정한 뒤 테스트하려 한다. `bash("vh verify …")`는 opaque exec라 차단되고 Node/codemode 우회도 허용되지 않는다. 명세에는 runner의 모델 입력이 있지만 이를 받는 실제 모델 도구는 없다. 결국 사람이 매번 CLI를 호출하거나 구현자가 `vh` 문자열 전체를 shell 예외로 풀게 된다. 전자는 약속한 정상 흐름을 끊고 후자는 `approve` 등 operator 표면과 섞일 수 있다.

**기존 완화 / 남은 공백:** `Operation.kind="verification"`, `commandSpecId`, trusted gate provenance, raw argv 금지는 적절하다. 호스트 API가 없는 문제가 아니라 **도구 노출→정규화→runner→결과 반환**의 연결 명세가 빠진 것이다. `HostAdapter`에 실행 루프를 추가할 필요는 없다.

**최소 수정:**

1. Pi 전용의 제한된 model-callable 도구 하나(예: `vh_verify`)를 정의한다. 입력은 기존 규칙대로 `taskId + gateIds`뿐이며 현재 session/workspace/contract revision은 신뢰된 실행 문맥에서 결합한다.
2. adapter가 이를 known `verification`으로 매핑하고 동일 core/runner를 in-process로 호출한다. arbitrary command, approval, config 변경은 노출하지 않는다. 이름만 같은 도구를 trusted gate로 취급하지 않는다.
3. 응답의 gate status/evidence reference 및 finish 평가의 실행 주체를 정한다. 승인 대기는 native UI/operator에 남긴다. CLI는 operator/standalone 표면이며 `vh *` shell allowlist를 만들지 않는다.
4. P1-01에 ‘opaque exec가 차단된 상태에서 이 도구로 harmless gate 실행’을 넣는다. 미지원이면 이미 정한 verifier-only/report-only 축소를 택한다.

**확인 테스트 — NOT_RUN:** bash/custom opaque 실행이 계속 차단된 상태에서 정상 gate 실행·결과 반환; 임의 `argv/env/approve` 필드 거부; 타 task/session 또는 변경된 revision 거부; 실패·취소·중복 호출의 단일 terminal 기록; 최종 evidence 없이 finish 거부.

### R2 — task lease, 저장 mutex, verification barrier의 수명이 구분되지 않는다

**심각도 / 영향:** High. P1-04/05/07/08/10, T13~15, T19.

**근거:** ARCH §1(L38), §4.2(L172), §8.2; SPEC §4의 READY/RUNNING/VERIFYING, §13.1–3(L744–764), §14, §17의 start/verify/approve; PLAN T15. 로컬 Pi 1.5.2 문서는 같은 메시지의 sibling tool들이 순차 preflight 뒤 병렬 실행될 수 있다고 설명한다.

**실패 시나리오:** Pi가 task의 `writer.lock/`을 세션 내내 소유하면 같은 task의 operator `vh approve`나 `vh verify`가 두 번째 writer로 거절될 수 있다. 반대로 event append 때만 lock을 잡고 풀면 검증 중 source write를 막는 task 소유권이 사라질 수 있다. 짧은 `vh task start` 프로세스가 종료한 뒤 누가 lease를 소유하는지도 불분명하다. 이는 실제 deadlock 재현이 아니라 가능한 두 구현이 서로 충돌하는 상태다.

**기존 완화 / 남은 공백:** single writer, process identity+nonce, CAS, 명시적 resume, unknown effect의 reconciliation은 이미 있다. 외부 에디터까지 lock으로 막아야 한다는 지적이 아니다. **협력하는 Pi·CLI 내부에서조차 무엇을 언제 잠그는지**를 정해야 한다.

**최소 수정:** 다음 세 개를 별도 개념으로 정의하되 daemon은 추가하지 않는다.

- **작업 소유권/lease:** active mutation task, host session, owner generation을 결합한다. 획득·pause·종료·reload·비정상 종료 때 유지/해제/재조정 조건을 표로 고정한다. PID 소멸만으로 effect 종료를 추정하지 않는다.
- **저장 mutex:** revision 확인→event append→state 갱신의 짧은 임계구역이다. 승인 대기나 gate subprocess 전체 동안 잡지 않는다. 같은 task의 operator 승인 기록은 이 mutex를 통해 처리하되 application writer 권한을 얻지는 않는다.
- **verification barrier:** source mutation을 동결하고 이미 승인된 in-flight write 종료를 확인한 뒤 gate를 실행한다. 결과 기록·취소·승인 이벤트는 처리할 수 있어야 한다. 불명 subprocess가 남으면 barrier를 무조건 해제하지 않는다.

MVP의 작은 선택으로, Pi가 소유한 task의 gate는 R1 도구에서 실행하고 동시 CLI `verify`는 `TASK_BUSY`로 거부할 수 있다. CLI 실행은 명시적 pause/release 뒤만 허용한다. `task start`도 단순 연결 요청인지 살아 있는 standalone owner인지 명시한다. session lease를 모든 CLI 호출에 공유하는 IPC 서비스는 필요 없다.

**확인 테스트 — NOT_RUN:** Pi active 상태의 CLI status/approve/verify 각각의 결과; 두 번째 mutation task 거부; 같은 턴 edit+verify의 교차 실행 방지; 승인 대기에서 terminal event 처리; `task start` 종료 후 소유자 식별; stale owner의 늦은 결과, reload, PID 재사용, runner 생존 상태의 crash에서 lease 탈취·중복 dispatch 없음.

### R3 — immutable contract와 journal replay에 필요한 원문 저장이 빠져 있다

**심각도 / 영향:** High. P1-02/05/07/11, T13/14, 향후 handoff·evolution의 근거 보존.

**근거:** SPEC §3.1(L201–202), `TaskState.contractRevision`, §10의 snapshot/evidence references, §13.2(L752–760); ARCH §4.2(L170–180)의 단일 `contract.json`, metadata-only `events.jsonl`.

**실패 시나리오:** revision 1 evidence를 유지하면서 승인한 revision 2로 `contract.json`을 교체한다. revision 1의 원래 scope/acceptance를 읽을 위치가 없다. 이어서 event append·flush 후 state replace 전에 crash가 난다. journal에 `payloadDigest`만 남아 있으면 추가된 operation, approval 소비, completion evidence 목록을 hash로부터 복원할 수 없다. ‘complete event replay’라는 선언만으로는 이 데이터를 얻지 못한다.

**기존 완화 / 남은 공백:** immutable revision, append-before-effect, 계산 상태 복구와 effect 재실행의 분리는 올바르다. 파일 이름이 단수라는 이유만으로 overwrite 구현이라고 단정하지 않는다. 다만 **불변 원문의 보관 위치와 replay 입력이 규정되지 않았다.** snapshot 등의 ID도 durable 대상에 해석되어야 한다.

**최소 수정:**

- 계약 revision을 별도 불변 파일 또는 content-addressed object로 보존하고 현재 pointer만 갱신한다. evidence/approval은 원 revision과 digest에 결합한다.
- event에 작은 typed payload를 직접 넣거나, immutable payload reference+digest를 넣는다. 후자를 택하면 payload durable 저장→journal append/flush→derived state replace 순서를 규정한다. 대화 전문이나 raw stdout을 journal에 넣을 필요는 없다.
- replay/completion에 필요한 snapshot inventory, 승인 당시 contract/config/gate/admission 자료가 어디에 저장되는지 최소 object 목록을 정한다. digest만 남길 자료와 원문이 필요한 자료를 구분한다. secret 값 저장을 늘리지 않는다.
- 참조 누락·손상은 현 규칙대로 reconciliation이다. 현재 파일/모델 기억으로 과거 승인 내용을 추정하거나 effect를 재실행하지 않는다.

**확인 테스트 — NOT_RUN:** 두 revision의 계약 재읽기와 과거 evidence 해석; payload 저장 직후 crash의 orphan 무시; journal flush 직후 crash의 정확한 state 재구성; payload 누락/변조·잘린 line·sequence gap 차단; 승인 소비와 결과 기록 복구 시 실행 횟수 증가 없음.

### R4 — schemaVersion의 적용 단위와 승인 record의 종류를 확정해야 한다

**심각도 / 영향:** Medium. P1-02 선행 명세, P1-04/05/10/11 및 Phase 3 호환성.

**근거:** SPEC §1(L11–16), §2.2 `PathRule`, §3 `TaskContract`, §7 `Operation/PolicyDecision/ApprovalRecord`, §8 `CapabilityReport/HostEvent`, §9 `GateResult`, §13.2의 `schema`, §17의 CLI envelope. ARCH §9는 schema가 권위라고 정한다.

**실패 시나리오:** 한 구현은 ‘모든 persistent/wire object’ 규칙을 중첩 `PathRule`에도 적용하지만 완전하다고 명시된 PathRule schema는 그 필드를 거부한다. 다른 구현은 `Operation`을 직접 journal에 넣으면서 버전을 생략한다. journal의 `schema`와 CLI의 `schemaVersion`도 다르게 해석된다. 계약 승인까지 `ApprovalRecord`로 저장하려 하면 단일 operation digest와 `singleUse: true`가 필수여서 여러 edit을 허용하는 계약 승인 의미가 불명확해진다.

**기존 완화 / 남은 공백:** §3.2의 작은 계약 예는 명시적으로 **draft projection**이므로 필수 persistent 필드가 빠졌다는 결함이 아니다. 내부 TypeScript 객체에 무조건 버전을 요구할 필요도 없다. 남은 문제는 어떤 타입이 내부 값이고 어떤 것이 독립 저장/전송 record인지 분류하지 않은 점이다.

**최소 수정:**

1. 버전은 ‘독립 저장·전송 최상위 record 또는 envelope’에 둔다고 범위를 정한다. 중첩 value object는 포함한 schema의 버전을 따른다. 직접 전송한다면 해당 타입을 versioned record로 명시한다.
2. journal 필드명을 `schemaVersion`으로 통일하고 record kind, payload, required fields를 열거한다. CLI envelope의 `result/reasons/data` 형태와 command별 data 타입도 고정한다.
3. 계약 승인/설정 승인/admission과 operation one-shot approval의 저장 의미를 구별한다. 작은 별도 record 또는 discriminated union이면 충분하다. contract approval을 모델이 만들 수 있는 일반 JSON과 혼동하지 않는다.
4. P1-02 fixture에 operation/event/capability/approval/state와 필요한 waiver/envelope도 포함한다. Phase 2/4 타입 전체를 미리 구현할 필요는 없다.

**확인 테스트 — NOT_RUN:** 각 최상위 record의 round-trip; missing/unknown schema 및 extra field 거부; 중첩 PathRule의 version 처리; projection을 persistent contract로 직접 저장하지 못함; 계약 승인과 operation 승인의 교차 사용 거부; CLI success envelope와 task VERIFIED 의미의 분리.

### R5 — Node 24 예제의 기본 reporter와 TAP parser가 맞지 않는다

**심각도 / 영향:** High. P1-08/09/10의 첫 정상 Node fixture, T08 및 완료 신뢰성.

**근거:** SPEC §2.1(L76–88)의 `argv: ["--test", "test/cart.test.mjs"]`, `parser: "node-test-tap-v1"`, `minimumTests: 1`; §1.1, §9.1–2, §10.1. ARCH §9와 PLAN §2.1은 Node 24를 초기 지원선으로 선택한다. 공식 근거는 §4의 E1.

**실패 시나리오:** 예제대로 Node 24를 실행하면 기본 `spec` 출력이 오는데 runner는 TAP를 요구한다. 올바르게 보수적인 parser는 정상 테스트도 미완료 출력으로 막는다. 구현자가 이를 exit 0 fallback으로 풀면 이미 명세가 금지한 false pass 경로가 생긴다. 이 불일치는 공식 문서로 확인했으며 해당 테스트를 직접 실행한 결과는 아니다.

**기존 완화 / 남은 공백:** exit 0만으로 성공하지 않기, 최소 tests, output cap, unknown parser 거부는 이미 좋다. 그러나 **생성 명령과 parser dialect가 결합되지 않았고**, `minimumTests`가 전체 보고 수인지 skip/todo/suite를 제외한 유효 case 수인지 정하지 않았다. Node는 `node:test`를 사용하지 않는 파일도 실행 성공을 test-file 성공으로 보고할 수 있다.

**최소 수정:**

- 예제와 Node binding에 `--test-reporter=tap`을 명시한다. parser가 인증한 Node patch/version, 출력 stream·encoding·종료 조건을 binding과 golden fixture에 결합한다. reporter 교체는 승인 digest 변경이다.
- TAP parser를 범용 불변 프로토콜로 가정하지 않는다. Node 공식 문서는 reporter 출력의 버전 간 안정성을 보장하지 않는다. MVP는 고정 버전·지원 dialect만 처리하고 미지원 형식은 차단하면 충분하다.
- 최소 수에 포함하는 case, suite/subtest 중복, skip/todo/cancelled 및 file-wrapper의 처리를 정한다. runtime regression gate에서는 skip/todo만 있거나 유효 case 수를 입증하지 못하면 pass로 만들지 않는다. 보고된 test 수가 assertion 수·테스트 품질을 증명한다는 주장도 금지한다.
- 기존 `tests` 필드로 표현하지 못하는 상태는 parser 결과 모델에 명시하거나 unsupported로 처리한다. 모든 테스트 프레임워크를 위한 공통 reporter를 새로 만들지 않는다.

**확인 테스트 — NOT_RUN:** 고정 argv의 정상 TAP와 예상 case 수; `spec` 입력 거부; 0 case/빈 test file/전부 skip/전부 todo/nested suite; assertion failure와 footer 누락·출력 절단; exit 0인데 parser 불충족일 때 finish 거부. 모든 fixture는 동일한 실제 runner spawn 경로로 확인한다.

### R6 — 작은 Modify의 계약 승인과 추가 실행 승인의 경계가 모호하다

**심각도 / 영향:** Medium. P1-04/09/10/12, 10개 작은 작업 비교 실험.

**근거:** VISION §5 ‘작은 버그 수정’; SPEC §3.1–2, §7.2의 7–8번, §7.3의 single-use/snapshot binding, §9.3 minimal, §18.A/C; PLAN §2.6, §7.2 usability.

**실패 시나리오:** 사용자가 한 파일 수정과 고정 gate를 함께 승인한다. 구현자가 §7.2.8의 ‘유효한 one-shot approval … 경우에만 allow’를 모든 edit에 적용하면 편집할 때마다 다시 묻는다. 반대로 계약 승인만 있으면 어떤 변화에도 검증기를 계속 실행한다고 해석하면 script/config/argv drift의 재승인 규칙을 무시한다. 특히 수정할 application 코드를 import하는 테스트의 신뢰 범위가 불명확하다.

**기존 완화 / 남은 공백:** minimal depth와 정상 예제는 scope 내 edit을 즉시 allow한다. 따라서 ‘현재 설계가 매 edit 승인을 의무화한다’고 확정할 수는 없다. **두 종류 승인의 우선순위와 사용자에게 보이는 정상 interaction trace가 빠진 상태**다. 안전 검사를 생략해 질문 수를 줄이라는 지적도 아니다.

**최소 수정:**

- 작은 Modify는 scope·gate·완료 조건·cooperative 실행 한계를 한 요약으로 확인하는 경로를 정한다. 이 계약 승인과 별도로 operation-specific approval이 필요한 조건을 열거한다.
- §7.2.8은 ‘추가 승인이 요구되는 operation에 대해’ one-shot을 요구하도록 의미를 명확히 한다. native host의 추가 ask는 여전히 적용한다.
- 계약에 포함된 정상 source edit과 gate 실행 권한, 정확한 snapshot에 묶인 one-shot 승인을 구별한다. gate spec/script/config 변경 또는 승인 대기 중 drift는 재평가한다. 수정된 application 코드의 테스트 실행은 협력적 로컬 신뢰 모델 안에서 무엇을 사전 허용하는지 설명한다.
- 조건이 변하지 않는 작은 작업에 Harness 자체가 반복 계획·동일 승인·추가 모델 리뷰를 요구하지 않는 happy path를 P1-12 수용 기준으로 둔다. 범위 확대나 보안 필수 요구를 묵시 승인하지 않는다.

**확인 테스트 — NOT_RUN:** 최초 계약 승인→복수 scope 내 edit→고정 gate→report의 Harness 확인 횟수; native ask는 별도 집계; scope/script/config 변경의 재승인; 정확한 snapshot 대상 one-shot의 drift 무효화; headless 미응답 차단. 기준을 정한 뒤 정상·차단 task 양쪽에서 사용자 우회 요구를 측정한다.

### R7 — 실제 첫 사용 환경인 WSL2와 인증할 Pi frontend를 선택해야 한다

**심각도 / 영향:** Medium. P1-01의 환경 선택, P1-03/05/08/10/12의 실제 지원선.

**근거:** ARCH §4.2의 POSIX/local disk 제한; SPEC §8.2, §20.1/3; PLAN §2.1의 Linux, §8(L307)의 ‘WSL2는 native smoke 후 명시 추가’. BENCHMARK §4.1의 Pi 1.5.2는 기반 패키지 조사다.

**이번 읽기 전용 관찰:** `uname -srm`은 `Linux 6.18.58.1-microsoft-standard-WSL2 x86_64`, `node --version`은 `v24.15.0`이었다. 프로젝트와 home의 `stat -f` 결과는 `ext2/ext3` 계열이다. 이를 정확한 ext4 인증이나 모든 WSL mount의 보장으로 확대하지 않는다. 문서로 확인한 Pi 패키지는 `@agegr/pi-web` 하위의 `@earendil-works/pi-coding-agent@1.5.2`다. 패키지 버전 일치만으로 실행 frontend·로드된 확장 구성이 동일하다고 볼 수 없다.

**실패 시나리오:** 현재 환경에서 spike를 수행하고 `platform="linux"`만 기록해 일반 Linux/standalone Pi 지원으로 보고한다. 이후 Windows mount의 path identity나 process cancellation, Web frontend의 승인 UI/extension lifetime 차이가 드러난다. 반대로 WSL2를 공식 제외한 채 이 환경만 첫 MVP 사용처로 삼으면 시험과 제품 지원선이 어긋난다.

**기존 완화 / 남은 공백:** version+OS+configuration 인증, NFS 제외, Windows ACL 후속 검증은 이미 명시됐다. 모든 OS 지원을 요구하지 않는다. **현재 환경을 제한된 최초 인증 대상으로 넣을지, 별도 지원 Linux에서 spike를 할지**를 선택하면 된다.

**최소 수정:** P1-01 실행 전 frontend/실제 package build/extension inventory/Node patch/WSL 여부/workspace·state filesystem을 인증 기록에 남긴다. 현재 WSL2의 Linux-side local filesystem만 한정 시험할 수 있으며 Windows mount·Windows 프로세스 연동·다른 frontend에는 소급하지 않는다. 미시험 환경의 admission은 지원 등급을 낮추거나 거부한다.

**확인 테스트 — NOT_RUN:** 선택한 실제 frontend에서 before/end/deny/승인 UI/reload; workspace와 state의 권한·replace·lock 복구; symlink/hardlink/대소문자 identity; child/grandchild timeout/cancel과 종료 불명 처리. 미지원 mount/frontend의 profile mismatch도 시험한다. subagent 시작 실패는 이 인증들의 실패 증거로 대신 사용하지 않는다.

### R8 — 기본 candidate 작성 위치가 보호된 Harness state와 충돌한다

**심각도 / 영향:** Medium. **Phase 4의 P4-01/04/05**, Phase 1 차단 사유 아님.

**근거:** ARCH §2.1, §4.2(L180)의 state 하위 candidates; SPEC §2.2의 project-relative PathRule, §7.2.2의 Harness state write 보호, §15.3 TRIAGED→DRAFT, §15.4(L860–873); PLAN P4-04.

**실패 시나리오:** host가 기본 `$STATE_HOME/veyrix-harness/candidates/<id>/skill/SKILL.md`에 초안을 쓰려 한다. state는 일반 write scope에 넣을 수 없고 path는 project-relative 규칙에도 맞지 않는다. 정직한 policy는 쓰기를 막는다. 해결하려고 candidates 전체를 예외 처리하면 같은 폴더의 `candidate.json`, validation report까지 모델이 쓰는지 불명확해진다.

**기존 완화 / 남은 공백:** discovery root 밖 격리와 별도 Git repo 선택지는 이미 있다. 모델이 approval/evidence를 쓰지 않아야 한다는 보호를 약화할 이유가 없다. 남은 것은 **host가 작성할 초안 bytes와 engine이 소유할 metadata의 구분**이다.

**최소 수정:** Phase 4 기본 authoring 경로로 state와 discovery roots 밖의 명시적 draft workspace를 사용한다. host에는 그 workspace의 `skill/**` 등 승인된 내용만 허용한다. candidate identity/validation/approval/evidence는 private store에서 engine이 소유하고, 검증 시 draft tree를 hash로 연결한다. 이는 기존 별도 repo 선택지를 명확히 하는 것이며 범용 state 예외 권한이 아니다. `$STATE_HOME`과 ARCH의 `$XDG_STATE_HOME` 표기도 하나로 정리한다.

**확인 테스트 — NOT_RUN:** 승인된 draft 내용 작성 성공; candidate metadata/approvals/evidence/다른 후보/managed skills 쓰기 거부; symlink 또는 discovery-root overlap 거부; 승인 뒤 한 byte 변경 시 무효화. P1에서는 state 보호를 그대로 유지한다.

### R9 — project-only 승인 lesson의 재사용은 catalog 배포와 별도로 명시해야 한다

**심각도 / 영향:** Medium. **Phase 4의 P4-06~08**, Phase 1 구현 요구 아님.

**근거:** ARCH §5.3(L205–224); SPEC §12.2, §15.3의 `APPROVED` 이후 상태 흐름, §15.7–9; PLAN §5.5의 project lesson 생성·승인·export.

**실패 시나리오:** 비공개 project-only 후보를 승인했지만 catalog로 보내지 않는다. 다음 task에서 이를 사용하려는데 후보는 discovery root 밖이고 현재 상태 흐름의 사용 평가는 CATALOG_ACCEPTED→DEPLOYED 뒤에 있다. ‘프로젝트 계약 참조로 남긴다’만으로는 어떤 hash를 누가 읽도록 승인하고, 해당 project scope와 최신 승인 여부를 어떻게 확인하는지 정해지지 않는다. 자동 탐색 루트로 복사하면 원 설계의 배포·소유권 경계를 깨뜨린다.

**기존 완화 / 남은 공백:** 정식 등록 경로 자체가 없다는 지적은 부정확하다. export→maintainer acceptance→full SHA→사용자의 Veyrix update/선택/sync/audit가 이미 정의됐다. private source migration/overlay를 자동 처리하지 않는 것도 옳다. 공백은 **배포하지 않은 승인 자료의 제한된 재사용 계약**이다.

**최소 수정:** Phase 4에 project ID·candidate revision/tree digest·approval reference·허용된 읽기 위치를 결합한 명시적 참조를 정한다. 사용자가 선택하면 승인된 내용을 읽기 가능한 프로젝트 산출물/참조로 전달하는 경로만 있으면 된다. 초안이나 변경된 hash는 자동 문맥에 넣지 않는다. 이를 native skill 설치/자동 discovery/DEPLOYED로 기록하지 말고 ‘승인 lesson 참조 사용’으로 구분한다. 정식 스킬 배포는 기존 catalog 경로를 그대로 유지한다.

**확인 테스트 — NOT_RUN:** 다음 task에서 동일 project의 승인 hash만 명시적으로 읽기; 다른 project·미승인·수정/철회 자료 거부; private lesson의 shared export 금지; 후보 root 비발견 유지; 정식 catalog 수용과 Veyrix 설치를 별도 fixture로 검증. 새 installer나 catalog overlay는 필요 없다.

### R10 — 추가 모델 호출 0 외에 총 비용과 사용자 부담의 판정 단위가 필요하다

**심각도 / 영향:** Medium. P1-12/PLAN §2.6·§7.2의 제품 가설 검증, 후속 P2-05/P4-08.

**근거:** VISION §6–7; ARCH §10(L313–321); SPEC budgets 및 §15.9; PLAN §2.6(L106), §7.2(L288–299). BENCHMARK §5는 Stop continuation이 추가 모델 턴을 만들 수 있다고 이미 경고한다.

**실패 시나리오:** 별도 `callModel()`은 0이지만 계약 설명·차단 후 재시도·수동 검증 안내로 호스트 턴, 입력 토큰, elapsed time, 승인 횟수가 늘어난다. 측정자가 추가 API client 호출만 세거나 summary 2 KiB만 비교하면 ‘저비용’ 기준을 통과했다고 보고할 수 있다. 반대로 native usage가 없는 호스트에서 0으로 채워 비교할 수도 있다.

**기존 완화 / 남은 공백:** token/wall time/process/usability를 baseline과 비교하자는 문구는 이미 있다. 따라서 비용 항목 전체 누락이 아니라 **수집 범위·누락값·통과 기준이 미확정**인 finding이다. 실제 비용 증가가 측정됐다는 뜻은 아니다.

**최소 수정:** 10개 task 실험의 측정표와 중단/축소 판단을 Phase 1B 전에 정한다.

- 동일 task 유형·acceptance·host/model/config에서 baseline과 비교한다. 사용 가능한 경우 host 전체 input/output/cache usage와 총 모델 턴, Harness가 별도로 유발한 호출을 각각 기록한다. 구독 사용량을 임의 금액으로 환산하지 않는다.
- elapsed는 시작~최종 보고의 end-to-end 시간, 사람 응답 대기, 검증 시간·횟수로 나눈다. 취소/실패/차단 task도 누락하지 않는다.
- 계약 확인, native permission, 추가 operation approval, 범위 변경 확인, 수동 개입을 분리 집계한다. 불필요 반복 확인의 목표를 R6 정상 trace에 연결한다.
- native usage 미제공이면 `UNKNOWN`과 관측 coverage를 표시한다. 대화 전문 수집이나 별도 모델을 추가하지 않는다. 측정치가 없거나 총 부담이 악화되면 ‘비용 개선’으로 판정하지 않는다.
- 탐지율/false completion을 유지하는 조건 아래 어떤 overhead를 허용할지 실험 전에 결정한다. 수치가 없는 지금 임의 절감률을 약속하지 않는다.

**확인 테스트 — NOT_RUN:** mocked usage 누락을 0으로 처리하지 않음; gate 중복/승인 재요청을 계수; 동일 acceptance의 matched small-task trial; 성공 task만 골라 개선을 주장하지 않음; 같은 구독이어도 실제 host usage 증가를 보고.

## 4. consequential 가정의 근거 확인

### E1. Node reporter — 공식 버전 고정 문서

[Node.js v24.15.0 — Test reporters](https://nodejs.org/download/release/v24.15.0/docs/api/test.html#test-reporters)를 이번 검토에서 조회했다.

- v23.0.0 변경 이력: “The default reporter on non-TTY stdout is changed from `tap` to `spec`, aligning with TTY stdout.”
- reporter 출력: “The exact output of these reporters is subject to change between versions of Node.js, and should not be relied on programmatically.”
- [Test runner execution model](https://nodejs.org/download/release/v24.15.0/docs/api/test.html#test-runner-execution-model)은 test file이 `node:test`를 내부에서 사용할 의무가 없음을 설명한다.

**판정:** Node 24라는 설계 선택과 예제 TAP parser의 불일치를 뒷받침한다. `--test-reporter=tap` 및 고정 버전 parser fixture가 최소 보완이다. Node 테스트나 Harness parser를 실행했다는 증거는 아니다.

### E2. Pi — 설계 기준과 현재 설치 자료의 구분

설계 baseline은 BENCHMARK §4.1의 `@earendil-works/pi-coding-agent@1.5.2`와 upstream pin `827383a…`이다. 이번에는 설치된 동일 이름·버전의 `package.json` 및 `docs/extensions.md`를 읽었다. 위치는 다음과 같다.

```text
/home/lunardev/.nvm/versions/node/v24.15.0/lib/node_modules/
  @agegr/pi-web/node_modules/@earendil-works/pi-coding-agent/
```

로컬 문서의 `pi.registerTool(definition)`(L1582–1588)은 LLM-callable custom tool을, `tool_call`(L973–989)은 sibling preflight/병렬 실행과 later handler input mutation을 설명한다. 따라서 R1은 API 부재가 아니라 연결 계약 누락이며 R2의 동일 턴 경합은 spike 대상이다. 이 자료만으로 현재 Web frontend, 모든 확장 조합, final-input-binding을 인증하지 않는다.

### E3. Veyrix와 나머지 benchmark

Veyrix CLI 0.3.0/`9402904…`의 read-only bridge와 등록 API 부재는 BENCHMARK §2의 source 근거 및 ARCH/SPEC의 일관된 계약에 의존했다. 이번 검토에서 Veyrix checkout 갱신·catalog 실행·배포는 하지 않았다.

Claude/Codex/ZCode/Antigravity의 현재 지원 버전은 이번 결론의 선행 조건이 아니다. 기존 문서가 이미 Phase 3의 versioned probe를 요구하므로 rolling 문서의 존재를 Phase 1 blocker로 만들거나 새 런타임 사실로 재선언하지 않는다.

## 5. 검토 산출물 확인

다음 다섯 원본의 SHA-256을 기준으로 변경 없음을 확인했다. 저장소가 아닌 디렉터리이므로 Git diff 대신 파일 목록과 hash를 사용했다.

```text
bab1268563b482427ee40fd4f1e4cea672f2cefd0edad129198d9dfba27f243c  VISION.md
9c32730389221009856272b2366816c45d2cec80c3ec771c141d44ee0f7c8baa  SPECIFICATION.md
c2f7d63855efc099d14956daa1c27e46c1dcaa63e00199442623251de8723fe6  ARCHITECTURE.md
5c0326ffe7348c4957b9e16aaa2716abe152f12cca9be127382d48068ed8bc3d  IMPLEMENTATION_PLAN.md
af418086f17f53fa4fdd95134986135b1c76721873aa8ec6aa5b6c534166b31c  BENCHMARK.md
```

- **ACTUAL_PASS — 문서 무결성:** Python 표준 라이브러리로 원본 5개의 SHA-256 불변과 디렉터리에 원본 5개+`REVIEW.md`만 존재함을 확인했다.
- **ACTUAL_PASS — 문서 형식:** 최종 newline, trailing whitespace 없음, code fence 짝, 로컬 링크 5개, finding 10개의 필수 항목과 A/B/C 판정 구성을 검사했다. 내용의 정확성이나 런타임 보장을 증명하는 검사는 아니다.
- **NOT_RUN:** Harness의 build·unit·integration·host conformance. **BLOCKED:** 별도 fresh-context reviewer 실행.

## 6. 단계별 최종 결정

### A. Phase 1A feasibility spike를 시작할 수 있는가?

**가능하다. 단, 이 검토가 실행 승인은 아니다. 사용자 승인된 disposable fixture에서 시작한다.**

코어를 크게 만들기 전에 호스트 제어 가능성을 시험하는 순서가 적절하다. 원 설계 전체를 다시 작성하거나 Phase 4 문제를 먼저 해결할 필요는 없다. P1-01에는 기존 실패 경로 matrix에 다음을 더한다.

1. R7의 실제 frontend/WSL·filesystem 지원 대상을 먼저 명시한다.
2. opaque exec deny 상태에서 R1의 제한된 custom verifier를 호출한다.
3. same-turn edit/verify, terminal observation, reload와 R2의 barrier/소유권 경계를 확인한다.
4. 실패 시 기존 CLI verifier/report-only 축소를 유지한다. gate 결과 수집 성공을 전면 enforcement 성공으로 보고하지 않는다.

### B. Phase 1B 구현 전에 무엇을 바꿔야 하는가?

**현재 문서 그대로 구현 계약을 동결하는 것은 권고하지 않는다.** 원 구조를 유지하면서 다음만 확정한다.

| 우선순위 | 최소 보완 | 반영 대상 |
| --- | --- | --- |
| 1 | Pi model-callable verifier, operator-only 표면, finish 주체 | R1: SPEC §8/9/17, ARCH 흐름, P1-01/10 |
| 2 | task lease/store mutex/barrier 수명, Pi·CLI 참여 규칙 | R2: SPEC §4/13/17, ARCH §4.2, T13~15 |
| 3 | immutable revision·snapshot·replay payload 저장 계약 | R3: SPEC §13, ARCH §4.2, P1-05 |
| 4 | top-level schema/envelope 목록, 승인 record 구분 | R4: SPEC §1/7/13/17, P1-02/04 |
| 5 | Node reporter 명시와 parser/유효 case 수 계약 | R5: SPEC 예제/§9, P1-08, T08 |
| 6 | 작은 Modify의 정상 승인 trace와 실제 초기 지원선 | R6/R7: SPEC §3/7/18, PLAN §2/8 |
| 7 | 총 사용량·시간·승인 부담의 실험 정의와 판정 기준 | R10: PLAN §2.6/7.2, 필요 시 VISION 성공 기준 문구 |

이 항목들은 명세 보완이다. 수용 테스트 자체를 Phase 1B 시작 전에 모두 통과해야 한다는 뜻은 아니다. P1-01의 실제 결과로 보장 범위를 정하고, 나머지 테스트는 해당 구현 단위의 완료 조건으로 둔다.

### C. 무엇을 후속 Phase로 미룰 수 있는가?

- **Phase 4:** R8의 candidate content/metadata 소유권 분리, R9의 승인된 project-only lesson 재사용. 이때 기존 catalog export/maintainer/Veyrix 배포 경로와 연결한다. MVP의 state 보호에 미리 광범위한 예외를 만들지 않는다.
- **기존 일정 유지:** Phase 2 UI observation, Phase 3의 다른 호스트 인증, Phase 5 handoff/외부 effect/필요한 격리 backend 및 충분한 표본의 skill 효과 평가.
- **계속 제외:** 자체 모델 루프, 새 설치기·catalog overlay, 범용 도구 gateway, daemon/DB/queue, 자체 보안 플랫폼, 자동 스킬 승인·배포.

결론적으로 필요한 것은 재설계가 아니라 **진입점·잠금 수명·복구 원문·직렬화·첫 verifier 예제를 실제로 연결할 수 있게 명세를 닫는 작업**이다. Phase 1A는 그 가능성을 확인하는 올바른 다음 단계다.
