# Veyrix Harness — Universal AI Agent Engineering Platform

**제품 목표:** 사용자가 하나의 로컬 작업을 만들고, 누가 무엇을 어떤 권한으로 했으며 어떤 결과가 어떤 근거로 남았는지 확인하고, 불명인 부분을 잃지 않은 채 다음 작업자에게 넘길 수 있게 한다. 계약부터 산출물 검토까지 Veyrix Harness 안에서 마친다. 독립형이란 외부 이슈 트래커·SaaS·Studio가 필수가 아니라는 뜻이지, 모델·편집기·컨테이너 엔진을 재구현한다는 뜻이 아니다.

**첫 고객/문제:** 기존 테스트가 있는 회귀 수정을 맡기는 개인 운영자. [pilot](PILOT.md)에서 서로 다른 입력으로 얻은 두 PASS를 한 변경의 근거로 쓰지 못하게 하는 것이 현재의 가치다. 제품 차별점은 모델 수가 아니라 **수행 가능한 약속만 받아들이고, 검사하지 못한 것을 보여주는 것**이다. 품질·생산성·비용 우위는 미입증이다.

통합 설치물에서의 진입점은 `veyrix2 harness`다. Skill 설치 권한은 작업 승인 또는 소스 수정 권한이 아니다. 상태 파일 형식·권한·지원 범위는 [관리 workspace 계약](MANAGED_WORKSPACE.md)을 따른다.

## 무엇이 현재인가

|상태|범위|
|---|---|
|구현·fixture 검증|CLI task 생성/승인/중단, 고정 Gate, native/Docker 부분집합, 전용 Pi의 제한 편집과 usage stop, private evidence·읽기 전용 조사·handoff. 실제 범위는 [진행 기록](EXECUTION_PROGRESS.md)과 [권한 경계](AUTHORITY_BOUNDARY.md)|
|구현 있으나 일반화 미검증|선택 파일/메타데이터 fingerprint는 모든 loaded code·의존성 보증 아님. 양수 비용 추정≠청구액. pinned tsx layout 외 다른 설치 및 임의 host profile 미인증|
|최근 구현|CLI `inspect`의 선행 실행 정책 설명과 `diagnose`/`task diagnose`의 읽기 전용 효과 분류. 실제 admission·복구 권한이나 새 격리 능력 제공 아님|
|제한적으로 구현|[세션 밖 인계 v1](DETACHED_REVIEW.md): 원본 workspace/state 읽기 없이 기대 지문으로 과거 검토 패킷 확인. 원본 없는 재검증·중단 작업 이전·실행 권한은 제공하지 않음|
|설계만|아래 일반 portable artifact 참조, host 간 capability 계약, 재개 가능한 checkpoint. 기존 `verifier-task-*`를 새 설계 계약으로 재명명하지 않음|
|비코드 사례|[고객 공지 문서 QA](DOCUMENT_QA.md): 검토한 사실과 날짜·영향 표를 비교하고 같은 task/claim/Gate/handoff로 공지 바이트를 인계. 별도 pack, 실제 고객 도입이나 두 번째 host 검증은 아님|
|두 번째 host 사례|[OpenCode 제안 및 사본 편집](SECOND_HOST.md). 단일 버전/CLI와 합성 provider. 사본 후보를 검사하고 별도로 승인된 Pi가 반영·재검증하는 경로를 시험했다. OpenCode에는 원본·Gate 실행 권한 없음|
|향후 목표|여러 업무·host에서 실제 유용성과 계약 재사용을 입증하고 필요한 범위에서만 실행 권한을 확장|
|검토 중|read-only Studio, LSP 기반 영향 힌트, 효과 종류별 안전한 복구, 모델 선택 권고|
|보류/기각|일반 자동 unlock/replay, AI 판단 단독 VERIFIED, 계정 우회, 기본 외부 전송, 강제 SDD·멀티에이전트·상시 서버|

**문서 권위:** 이 문서는 제품 목적과 앞으로의 우선순위를 정한다. [VISION](VISION.md)·[ARCHITECTURE](ARCHITECTURE.md)·[SPECIFICATION](SPECIFICATION.md)·[IMPLEMENTATION_PLAN](IMPLEMENTATION_PLAN.md)·[기존 ADR](DESIGN_DECISIONS.md)은 보존된 설계 0.2/수용 조건이다. 현행 형식·실행 결과는 해당 운영 가이드·코드·실행 증거를 따른다. 로드맵 변경은 과거 수용 조건의 소급 통과가 아니다. [비교 조사·기능별 판단](PLATFORM_REVIEW.md).

## 목표 구조와 경계 (논리적, 신규 패키지 목록 아님)

|책임|입력 → 출력|신뢰·의존 방향|
|---|---|---|
|Interface: CLI 기본, Studio/API/SDK 선택|자연어/명시 입력 → draft, 사용자 확인; 상태 → 표시|DB 직접 수정 금지. 같은 상태 전이 API 사용. UI 중단은 작업 종료 증명 아님|
|Control plane: 계획·admission·위임|승인 계약+현재 능력 → 허용 단계/거부 사유, 고정 예산|처음에는 로컬 함수. 기본 1 agent. planner/agent는 제안만, 필수 Gate/예산/승인 우회 불가|
|Core: 계약·결정·전이·근거|정규화된 계약/관측/증거 → 결정, intent→결과→참조|host SDK·네트워크·UI를 결정 함수에 주입하지 않음. 서명 없는 checksum은 변조 주체 인증 아님|
|Domain binding|선택한 pack/version → 요구사항 양식, verifier 입력/산출물 종류|Coding 먼저. 기존 Skill/Profile은 Veyrix 관리 자산. pack 선언은 read/write/실행 grant가 아님|
|Runtime adapter|허용 operation → 실제 host event/결과, 지원/불가·버전|host가 모델 인증/대화/native 도구 소유. 버전·frontend·활성 profile별 검증. 사용자가 선택한 provider/model을 시작점으로 유지|
|Execution provider|고정 입력+argv+정책 → 실행/취소 관찰과 receipt|local은 OS 사용자 권한, worktree는 충돌 정리 수단, 컨테이너 통제는 Gate 내부만. remote/sandbox는 증거 전까지 미지원|
|Context/지식/운영|허용 참조 → 힌트/후보/통계|read scope와 freshness 확인 후 최소 자료. 선택적 export는 별도 권한. 분석기/Skill이 정책 writer가 아님|

현재 `src/tasks.ts`가 state·plan·Pi binding을 조합하고 `src/config.ts`가 Node 명령을 직접 해석한다. 오늘부터 완전히 host/domain-neutral한 Core라고 주장하지 않는다. 먼저 같은 저장 형식과 합법 전이를 유지하며 interface→결정 함수→경계에서의 집행을 분리한다. 두 번째 실제 consumer 없이 interface·서비스를 먼저 만들지 않는다. 작은 개인 설치에는 local private files와 단일 CLI로 충분하다.

### 새 결정 및 계약 초안 (미구현)

1. **제품과 실행 소유권 분리.** Harness가 task lifecycle·위임 결정·검증·인계의 기준 시스템, host가 추론/로그인, 기존 Veyrix가 Skill 배포/소유권의 기준 시스템이다. Veyrix 미설치 프로젝트도 검증 CLI를 사용한다. 모델 선택이 필요해지면 보안/데이터 위치/필수 통제와 예산으로 먼저 후보를 제외하고, 남은 후보만 품질·latency·context·선호도·독립 리뷰 필요로 비교한다. 근거·가격 시점·탈락 사유를 기록하며 자동 공급자 변경은 기본 금지다.
2. **계약과 능력은 별개.** 제안된 capability 단위는 `{operation, subject, boundary, hostProfile, providerVersion, level, proofRef}`. level은 지시/관측/호출 전 차단/환경 강제. `required` 일치에는 해당 범위의 실제 conformance 근거와 현재 binding 둘 다 필요하다. plan 정적 검사 통과는 readiness가 아니다. 선택 기능만 명시적으로 생략 가능; 필수 통제는 차단하거나 다른 **새 계약**을 검토한다. 예: Docker network none은 모델 네트워크·호스트 파일 쓰기 금지 증명이 아니다.
3. **완료 predicate는 주장별.** 향후 `VERIFIED(claim, scope, contractRevision)`를 허용하려면 승인된 predicate와 산출물 식별자, 모든 필수 gate의 최신 직접 참조 PASS, 동일한 검증 대상/정책/도구·입력, 요구된 통제·변경 귀속·현재 유효성, 미해결 효과 없음, 필요한 독립/사람 판단의 주체·범위를 모두 입증해야 한다. 불명·누락은 VERIFIED 불가. 의견과 직접 실행은 서로 대체 불가. 관측 사이 ABA·의존성/서비스 누락 등으로 이 조건을 못 닫으면 현재처럼 `completion: UNAVAILABLE`, `claimTruth: NOT_ESTABLISHED`. 특정 predicate 검증도 무결함/의미적 진리의 보증은 아니다.
4. **복구와 인계는 새 실행이 아니다.** portable envelope 후보: contract/plan digest, 최근 참조 evidence·artifact digest, 소비된 예산, pending intent와 알려진 효과, 미충족 조건, 권장 다음 *읽기 전용* 조사. secret/대화/lease token 제외. 수신자가 현재 권한·runtime·원본을 재확인하고 새 admission을 얻어야 한다. 인증 가능한 효과 조회나 upstream 멱등성 없는 요청에는 재시도 금지. unknown을 버리고 새 root로 진행하지 않는다.
5. **충돌과 승인.** 병렬은 독립 읽기부터. 쓰기는 격리된 산출물/별도 작업공간·하위 예산·부모가 부여한 더 좁은 권한을 전제한다. 공유 DB/API는 별도 권한 경계. 병합은 새 입력이며 통합 Gate 재검증 필수. 정책/승인된 요구는 overwrite하지 않고 제안된 새 revision/diff와 위험 변경을 사람이 검토한다. 강제 SDD 대신 단순 작업은 goal+scope+gate, 위험이 높을 때 spec·영향 검토·단계 승인 추가.
6. **확장은 기본 비활성 데이터 계약부터.** pack manifest 후보 `{id, formatVersion, digest, requiredCapabilities, artifactTypes, verifierRefs, skillProfileRefs}`. allowlist/지원 version·digest·read scope 미일치, 알 수 없는 권한은 reject. 설치·활성·승인은 별개. bespoke verifier/tool 코드는 신뢰한 provider에서만, 동적 module load나 모델 제공 argv를 허용하지 않는다. spec 변경 대신 `요구–구현–산출물` 차이를 보고한다. 지식 후보는 source evidence·owner·검증시점·만료·민감도·재사용 사례가 있어야 하며 검토/승격/배포를 분리한다.

## 개발 순서와 종료 기준

기간 약속이 아니라 다음 투자 여부를 판단하는 문턱이다. 아래 단계는 0.2 구현을 지우지 않는다. 모든 단계의 공통 호환 조건: 과거 기록을 원래 의미로 읽기, 미지원 필수조건 fail-closed, 불명 예약 유지, 권한·epoch·누계 자동 이전 없음. 변경이 이를 깨면 새 version/새 계약과 fixture migration 계획 전에는 배포하지 않는다.

|단계·목적/선행|작업과 제외|위험·완료 시험 → 다음 진입|
|---|---|---|
|F. 이미 유용한 Coding/QA 기준선(기존 1A/1B)|CLI pilot·evidence·필수 Gate 유지. 정적 정책 설명 → 주장/필수 산출물의 버전·지문 누락 점검. generic registry 제외|결정과 승인 혼동 위험. 명세 없이 작은 회귀 red→green, 거절된 계획, drift·구버전·다른 bytes 음성 fixture 통과 후 C|
|C. 통제 가능한 실행(F)|실제 host/환경별 capability 시험표와 재검증/무효화, 읽기·쓰기·실행·전송 분리. 원본/worktree를 sandbox로 표기하지 않음|권한 우회·비원자성. policy 요구와 집행 시점 대응, 부모 사망/외부 writer/필수 입력 누락에서 강한 모드 거부. provider 추가 없이 입증된 범위만 R|
|R. 중단·인계(F, C의 binding)|read-only 효과 분류 → 제한적 checkpoint/envelope. 단순 읽기·확정 효과·불명 효과 별도. 자동 일반 복구 제외|중복 effect·orphan 채택 위험. intent 전/후, result 전/후, reply loss마다 예산 보존/재실행 금지 확인. 구버전 기록도 진단 가능해야 W|
|W. workflow·선택 host(R)|정적 DAG/필수 Gate floor부터, 두 번째 host의 읽기/제안 경로, 선택 사유 기록. 작은 일에 단일 agent. API/Studio는 같은 read 모델로만 시제품|위임에 따른 권한 상승·충돌. host 교체 시 새 admission·재검증, 병합 후 gate, CLI 단독 pilot. 단일 agent 대비 효용 없으면 병렬 확장 중단|
|I. 프로젝트 이해와 Engineering Automation(F; W와 독립 가능)|Coding 사례에서 검색→심볼→테스트/문서 영향 제안, spec-to-artifact 차이. 입력 지문별 캐시·권한 축소 invalidate. 기본 vector DB·자동 명세 sync 제외|stale graph/문맥 누출. 변경된 API 소비자를 놓친 반례·동적 참조 UNKNOWN, cache off와 on의 시간/context·오류 비교. 개선 없으면 파일 검색 유지|
|U. 두 번째 domain·팀 확장(F/R; 필요에 따라 I/W)|문서/QA처럼 비코드 산출물이 있는 실제 사례와 Coding이 같은 task/evidence 계약을 사용한 뒤 pack 경계 추출. 이후 DevOps·Design 등은 하나씩. 기업 remote·서버·대시보드는 요구 있을 때만|보편성 가장·새 플러그인 권한. 새 domain이 Core 수정 없이 등록·거부·검증되는지, CLI 단독·pack 비활성 비용, 구계약 읽기 시험. 만족 후에만 외부 확장 공개|

기존 Phase 2의 두 번째 도메인 시험은 유지하되 **제품 가설 검증**으로 사용한다. Phase 3 다중 host는 R과 capability 음성 시험 뒤, Phase 4 skill evolution은 검증 후보·소유권 뒤, Phase 5 인프라는 사용 근거 뒤로 둔다. standalone UX는 마지막 Studio 납품 단계가 아니라 첫날부터 CLI에서 검증한다. **R의 첫 작업:** 기존 기록만으로 과거 결과/효과 불명/자료 부족을 구분하는 [진단 판단표](INVESTIGATION.md)를 구현했다. OS나 서비스에 실제 효과가 없었다는 결론은 내리지 않는다. **R에서 이어서 구현:** `task handoff`가 active 파일 수정 예약의 task/operation ID를 기존 읽기 전용 진단으로 안내한다. 기본 v1 pending Gate에는 verifier run ID의 직접 바인딩이 없어 연결하지 않는다. 같은 UUID의 loose run, 이전 PASS, lock/lease, 읽기 중 변경은 바인딩을 대체하지 않는다. [사용법](USER_HANDOFF.md) · [검증](evidence/pending-links-NT9nBgio/RESULTS.md).

**제품 이정표(F/U 탐색):** 코드 회귀와 달리 사용자에게 전달할 파일이 Markdown인 사례를 끝까지 실행했다. 고정 사실/검사와 수정 대상 문서를 분리했고, 인계 시 Gate별 `scopedRequiredFiles`로 필수·수정 선언 교집합의 실제 입력 복사본 지문을 확인한다. 새 domain registry나 실행 adapter 없이 가능했다. 아직 단일 호스트/Node TAP 검증을 재사용한 합성 사례다. 후속 제품 실험에서 **별도 로컬 읽기 전용 소비자**가 원본 workspace/state를 읽지 못하는 조건으로 패키지 CLI의 검토 패킷을 조회했다. 누락·알 수 없는 버전·다른 pin은 거부하고 미해결 작업은 내보내지 않는다. [실행 결과](evidence/detached-S6YcvUEW/RESULTS.md). 이어서 **W의 첫 번째 실제 host 소비자 시험**으로 OpenCode v2.0.23 `run --format json`이 합성 패킷을 읽고 모델 측 검토 제안을 반환하는 것을 확인했다. `review-suggestion`이 packet pin과 기준→Gate·파일 참조를 확인하고 위조 승인 필드는 거부했다. [범위와 사용법](SECOND_HOST.md) · [실행 결과](evidence/host-review-hnTlbxWP/RESULTS.md). 원본에 직접 쓰는 두 번째 host·일반 위임·현실 고객 효과는 여전히 미입증이다. 이번 [로드맵 실행 판정](ROADMAP_CHECKPOINT.md)에서 코드·문서 두 사례의 유효한 Gate 참조와 **실제로 재현한 결함**을 별도로 채점했다. 사용자 정의 실행기를 추가하지 않고 `task workflow`로 승인·Gate·주장·인계의 고정 의존 관계를 확인한다. 두 사례의 번들 준비 규약을 공통화하고 범위 제한 영향 힌트는 실험으로만 유지했다. 유료 모델 성능 비교는 여전히 미실행이다.

**R 선택형 writer:** 새 v2 task에서만 `--run-binding task-gate-run-v1`을 지정하면 dispatch 전 intent와 owner를 기록한다. 실제 직전 패키지는 v2를 거부하며, 현재 CLI에서 v1은 그대로다. 일치하는 양측 기록은 [진단 대상](INVESTIGATION.md)만 제공한다. 사후 매칭·모델 도구 확장·자동 retry/unlock은 제외한다. 실사용 생산성은 [오프라인 평가 도구](PAIRED_EVALUATION.md)를 준비한 단계이지 측정 결과가 아니다.

## 가치 평가 프로토콜 (교정 fixture 실행, 실사용 비교 NOT_RUN)

10개 과제 슬롯·승인 전 준비 항목·각 트랙의 선행 조건은 [로드맵 실행 판정](ROADMAP_CHECKPOINT.md)에 있다.

- 사전 등록: 서로 다른 회귀·명세·중단/인계 과제 최소 10개. 동일 시작 bytes/모델 버전·예산·시간·도구 경계, 비공개 holdout assertion과 동일한 사용자 성공 기준. 과제 순서 무작위/교차 배정, arm별 깨끗한 복사본, 이전 답·cache 누출 방지. 같은 플랫폼 요구를 못 맞추는 arm은 차이를 공개한다.
- A 일반 host 단독, B 고정된 §26 Harness 패키지, C 개선 패키지. 별도로 **한 변수씩** single/multi, 검색 최적화 on/off, 검증 피드백 제공/미제공, 동일/독립 모델 리뷰 비교. 검증 off는 폐기 fixture 실험에서만, 공통 사후 검사기는 모든 arm에 실행. 실제 task에서 필수 검증을 해제하지 않는다.
- 주 지표: 사전 기준+holdout 통과 task 수 / 할당 task 수(중단 포함). 보조: 범위 이탈/미검증 완료 주장, 요구된 Gate 누락/차단 효과, 산출물 결함, 재작업·시도 횟수, 사람 개입, 복구 시 중복 효과·재개 성공, 다른 host가 근거를 해석한 비율. 구현자와 분리한 블라인드 검토자가 명세 충족·코드 품질 루브릭으로 평가, 불일치는 별도 기록.
- 비용: 준비/설치/검토 시간을 포함한 wall time, 모델·캐시 토큰, 요청 수/누락률, 사용자가 확인한 실제 청구(있을 때만), context 탐색량·지연. median·범위와 paired 차이, task별 실패/분모를 함께 공개. 미관측 비용은 0이 아니다. 필수 차단/유출 방지가 약해지면 비용이 낮아도 채택하지 않는다. 반복 수·표본이 부족하면 탐색적 결론만 낸다.
- 지금 허용된 범위는 Harness·폐기 fixture·기존 명시 endpoint다. 실계정/원본 쓰기/외부 전송·원격 서비스·비용 한도·실제 업무 성공 기준은 별도 결정. usable pilot과 시장 우위/완성 인증은 다르다.
