# Veyrix Harness — 구현 명세

> 버전: 설계안 0.2. 기준일: 2026-11-14. 리뷰 통합 결정: [DESIGN_DECISIONS.md](DESIGN_DECISIONS.md).
> 이 문서의 CLI, TypeScript 인터페이스, JSON은 **앞으로 구현할 규격**이다. 현재 존재하는 Veyrix/호스트 API가 아니다.
> 사실 근거: [BENCHMARK.md](BENCHMARK.md). 책임 경계: [ARCHITECTURE.md](ARCHITECTURE.md).

## 1. 규범과 공통 규칙

`MUST`는 구현/수용 테스트 필수, `SHOULD`는 이유를 기록하면 변경 가능한 권고다.

- 독립 저장·전송 최상위 record/envelope는 정수 `schemaVersion: 1`과 `recordType` 식별자를 가진다. recordType은 내부 Operation.kind와 별개다. 중첩 value object와 내부 함수 인자는 포함한 schema의 버전을 따른다. 알 수 없는 major schema는 쓰거나 자동 migration하지 않는다. 아래 TypeScript는 payload 계약이며 공통 envelope 필드를 반복하지 않는다.
- 식별자: `[a-z0-9][a-z0-9-]{0,63}`. UUID 기반 task/operation/evidence ID도 이 규칙 안에 둔다.
- 시각: UTC RFC3339. duration은 단조 시계로 측정한다.
- digest: `sha256:` + 64자리 hex. Git commit은 별도 문자열 타입이며 현재 Veyrix full SHA 계약을 따른다.
- 초기 JSON config는 comments/trailing comma를 허용하지 않는다. known schema는 `additionalProperties: false`다. 사용자 extension metadata는 명시적인 `annotations` key 안에만 넣는다.
- canonical digest는 UTF-8, 정렬된 object keys, array 순서 보존, JSON finite number만으로 만든다. 문자열 whitespace를 임의 normalize하지 않는다. 파일 지문은 raw bytes다.
- 모델의 자연어/JSON 응답은 신뢰 입력이 아니다. validator와 정책을 통과해야 한다.
- 스킬/팩/도구의 존재, conditional acceptance, 설치/탐색 성공은 실행 승인이 아니다.

### 1.1 검증 결과와 freshness

```ts
type ClaimStatus =
  | "ACTUAL_PASS" | "ACTUAL_FAIL" | "STATIC" | "NOT_RUN" | "BLOCKED";
type Freshness = "FRESH" | "STALE" | "UNKNOWN";
type EvidenceOrigin = "runner" | "host-observed" | "imported" | "human-attested";
type Assurance = "advisory" | "preflight" | "isolated";
type Mode = "inspect" | "propose" | "modify" | "apply";
type Domain = string; // 여섯 권장 도메인, 예약된 폐쇄 enum은 아님
```

- 이전 실제 통과 record는 불변이다. `freshness`는 현재 admission/snapshot에 대해 계산하는 view이며 evidence bytes를 수정하지 않는다. 보고서에는 `ACTUAL_PASS + STALE`처럼 함께 표시한다.
- `STATIC`은 정적 자료/설정/코드만 검토한 주장이다. 실행 테스트 통과로 올리지 않는다.
- exit 0만으로 `ACTUAL_PASS`가 되는 것은 아니다. gate parser와 필요한 산출물/테스트 수가 충족되어야 한다.
- missing tool은 `NOT_RUN` 또는 정책상 실행 불가인 `BLOCKED`다. 확인하지 않은 결과를 fail로도 pass로도 만들지 않는다.
- 테스트 assertion 실패는 `ACTUAL_FAIL`; 실행기 시작 실패는 `BLOCKED`와 infrastructure reason; timeout은 실행 시도와 timeout outcome을 기록하고 `ACTUAL_FAIL`로 분류한다. assertion 실패와 infrastructure timeout은 reason으로 구분한다.
- `ACTUAL_PASS`는 method와 claim에 한정된다. 사람이 디자인을 승인한 결과를 “UI 자동 테스트 통과”라고 표시할 수 없다.

## 2. 프로젝트 설정

### 2.1 파일과 최소 설정

사용자가 승인한 `.veyrix-harness/config.json` 하나를 사용한다. 내장 보호 규칙 → 승인된 프로젝트 설정 → 승인된 task 계약 순으로 좁힌다. 모델의 계약 초안이나 사용자 확인창은 내장·프로젝트 최소 기준을 약화할 수 없다. 글로벌 정책 병합은 MVP 밖이다.

Phase 1B는 gates를 직접 참조한다. `trustedVerifierIds`, Stack Binding resolver, Pack runtime, Recipe engine은 없다. 설정 승인만으로 모든 gate 실행이 허용되지는 않는다. task에서 선택한 gate와 코드 실행 신뢰 범위도 계약 승인에 포함한다.

아래는 설명용 Node fixture이며 실제 프로젝트에서 자동 실행하는 설정이 아니다.

```json
{
  "schemaVersion": 1,
  "recordType": "project-config",
  "projectId": "shop-demo",
  "defaultMode": "inspect",
  "minimumToolAssurance": "preflight",
  "scope": {
    "read": [{"path": ".", "recursive": true}],
    "modify": [{"path": "src", "recursive": true}, {"path": "test", "recursive": true}],
    "proposalOutputs": [{"path": "docs/proposals", "recursive": true}],
    "denyRead": [{"path": ".env", "recursive": false}],
    "denyWrite": [{"path": "generated", "recursive": true}]
  },
  "execution": {
    "opaqueCommands": "deny",
    "remoteWrites": "deny",
    "delegation": "deny",
    "requiredControls": [],
    "trustedProjectCode": true
  },
  "snapshot": {
    "extraInputs": [],
    "outputs": [],
    "excludedNonInputs": [{"path": ".env", "recursive": false}]
  },
  "requiredGatesByMode": {"inspect": [], "propose": [], "modify": ["unit-cart"]},
  "gates": {
    "unit-cart": {
      "kind": "command",
      "claimKind": "test",
      "executable": "node",
      "argv": ["--test", "--test-reporter=tap", "test/cart.test.mjs"],
      "cwd": ".",
      "env": {"CI": "1"},
      "envPassthrough": [],
      "home": "temp",
      "parser": "node-test-tap-v1",
      "minimumTests": 1,
      "timeoutMs": 120000,
      "maxOutputBytes": 10485760,
      "waivable": false
    }
  },
  "budgets": {"maxGateRuns": 5, "maxVerificationMs": 300000, "maxAdditionalModelCalls": 0},
  "evolution": {"enabled": false}
}
```

`minimumToolAssurance`는 **중재되는 host 도구 호출 경로**의 최소 수준이다. task 전체의 파일/네트워크 격리 수준이 아니다. `requiredControls`의 `filesystem-readonly/network-deny/secret-isolation`은 runner와 자식 코드까지 적용되는 필수 제어다. 미인증 backend이면 BLOCKED이며 사용자 동의로 대체하지 않는다. `denyRead`는 host read 호출 제한이다. secret의 실제 비접근이 필요하면 `secret-isolation`도 필수다.

`trustedProjectCode: true`는 fixture의 명시적 신뢰 예다. 기본은 false이고, false인 프로젝트 코드 command 실행은 격리 backend 또는 별도 config 승인 없이는 BLOCKED다. 수정된 테스트·application import도 임의 코드라는 한계를 승인 요약에 표시한다.

### 2.2 PathRule 및 semantic validation

```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "$id": "urn:veyrix-harness:path-rule:1",
  "type": "object",
  "additionalProperties": false,
  "required": ["path", "recursive"],
  "properties": {
    "path": {"type": "string", "minLength": 1, "maxLength": 4096},
    "recursive": {"type": "boolean"}
  }
}
```

PathRule은 중첩 value이며 자체 schemaVersion을 넣지 않는다.

- 설정 경로는 project-relative POSIX path, `.` 또는 정규 경로다. 절대 경로·`..`·NUL·backslash·drive prefix·URL을 거부한다. glob/regex는 MVP 밖이다.
- native tool input의 경로 문법은 별개다. §7.1의 Pi mapping을 거치지 않고 PathRule로 직접 비교하지 않는다.
- symlink/junction/hardlink/대소문자 별칭의 실제 identity를 확인한다. 안전하게 확인할 수 없는 쓰기는 거부한다. 신규 파일은 가장 가까운 기존 부모 realpath와 identity를 결합한다. cooperative 조건에서 변경을 재검사하며 적대적 TOCTOU 방지를 주장하지 않는다.
- protected/deny 규칙은 recursive `.`보다 우선한다.
- outputs는 생성된 비제품 파일에만 허용한다. tracked 파일, source/test/config, extraInputs 또는 acceptance 산출물을 숨기는 output exclusion은 거부한다. workspace에 output을 쓰는 gate는 해당 path가 계약의 modify 범위에도 명시되어야 한다. output 제외 자체는 쓰기 권한이 아니며 Inspect의 workspace 쓰기를 허용하지 않는다.
- 모든 command gate는 §10.2의 **동일 task snapshot domain**을 사용한다. gate별 좁은 inputs와 추정 dependency graph는 MVP에서 제거한다.
- executable/argv/cwd/env/home/parser 및 gate launcher/package script/config 변경은 실행·승인 결합을 다시 검사한다. 승인한 Modify 범위의 test/application bytes 변경은 정상 입력 변경으로 snapshot만 무효화한다. 이를 launcher 변경과 혼동해 정상 반복마다 재승인하지 않는다.
- unknown parser, gate ID, 필수 gate 누락, 필드 추가, 빈 완료 기준은 admission 전에 거부한다.

## 3. Task Contract

### 3.1 승인할 intent와 admission 분리

```ts
interface PathRule { path: string; recursive: boolean }
interface TaskScope {
  read: PathRule[]; modify: PathRule[]; proposalOutputs: PathRule[];
  denyRead: PathRule[]; denyWrite: PathRule[];
}
interface AcceptanceCriterion { id: string; claim: string; gateIds: string[] }
interface TaskContract {
  id: string; revision: number; projectId: string;
  title: string; goal: string; nonGoals: string[];
  mode: Mode;
  environment: { kind: "local" | "test" | "staging" | "production"; id: string; resourceRefs: string[] };
  scope: TaskScope;
  deliverables: { id: string; description: string; path?: string }[];
  acceptance: AcceptanceCriterion[];
  gateIds: string[]; // resolver가 acceptance와 requiredGatesByMode의 합집합으로 계산
  minimumToolAssurance: Assurance;
  requiredControls: string[];
  budgets: { maxGateRuns: number; maxVerificationMs: number; maxAdditionalModelCalls: number };
  createdAt: string;
}
interface ContractApproval {
  id: string; taskId: string; contractDigest: string; configDigest: string;
  actor: { kind: "human"; id: string };
  channel: "host-ui" | "operator-cli";
  channelBinding: string; issuedAt: string;
}
interface Admission {
  id: string; taskId: string; contractDigest: string; configDigest: string;
  approvalId: string; workspaceId: string; baselineSnapshotId: string;
  host: { name: string; frontend: string; version: string; sessionId: string };
  capabilityReportId: string; configurationDigest: string;
  ownerEpoch: number; admittedAt: string;
}
```

Contract는 사용자 intent의 불변 revision이다. host/session/admission/baseline은 Contract에 넣지 않는다. config와 실행 계획의 원문·digest는 별도 보존하고 Approval/Admission으로 결합한다. 같은 승인 intent/config로 resume하면 새 Admission만 만들 수 있다. config/scope/mode/gate/환경/예산 확대는 새 계약 revision과 사람이 보는 변경 요약·승인이 필요하다.

task의 baseline은 **최초 admission 시점에 한 번** 만든다. revision/resume/takeover로 재설정하지 않는다. 시작 전 dirty/untracked inventory도 포함한다. 이미 존재한 사용자 변경은 task가 만든 변경으로 오인하지 않는다.

### 3.2 초안 검증·최소 완료 기준

1. 모델은 좁은 draft projection(title/goal/mode/scope/criterion의 claim과 gate ID)만 제안한다. 승인·assurance·status·waivable·capability 증거를 제출하지 못한다.
2. resolver가 프로젝트 최소 gate와 built-in scope-check를 결합한다. 모든 task는 비어 있지 않은 acceptance와 실질적인 gate를 가져야 한다. Modify는 scope-check 외 실제 제품 검증 gate를 하나 이상 요구한다.
3. `allowedStatuses`는 계약에서 제거한다. test/exit-code gate는 ACTUAL_PASS, artifact는 정의된 정적 claim, 후속 human/browser는 해당 method로 고정한다. runtime test claim을 STATIC/NOT_RUN으로 만족시키지 않는다.
4. `waivable`은 승인된 project gate 설정만 정한다. scope-check·보안 필수 제어·무결성은 면제 불가다. waiver는 §10.4의 별도 결과이며 VERIFIED를 만들지 않는다.
5. core가 실제 scope/gates/신뢰 실행/보장 한계를 요약하고 trusted operator 경로에서 승인받는다. native host permission은 여전히 적용한다.
6. 같은 계약·예산 안의 edit→test failure→edit→test에는 추가 Harness 승인이나 계획 문서가 필요 없다. 새로운 scope/설정은 자동 확장하지 않는다. Apply는 MVP unsupported다.

```json
{
  "title": "장바구니 수량 0 회귀 수정",
  "goal": "수량 0에서 항목이 제거되지 않는 결함 수정",
  "mode": "modify",
  "scope": {"modify": [
    {"path": "src/cart.mjs", "recursive": false},
    {"path": "test/cart.test.mjs", "recursive": false}
  ]},
  "acceptance": [{"id": "cart-zero", "claim": "기존 테스트와 수량 0 회귀 통과", "gateIds": ["unit-cart"]}]
}
```

이 JSON은 draft projection이지 저장용 Contract가 아니다. configuration의 최소 기준보다 좁아져도 부족한 검증은 resolver가 추가한다.

## 4. 작업 상태 모델

```ts
type TaskPhase = "DRAFT" | "READY" | "RUNNING" | "BLOCKED" | "INTERRUPTED"
  | "NEEDS_RECONCILIATION" | "COMPLETED" | "FAILED" | "CANCELLED";
interface TaskState {
  taskId: string; revision: number; contractRevision: number;
  admissionId?: string; phase: TaskPhase; lastEventSeq: number;
  activeOperations: { id: string; kind: string; ownerEpoch: number; stage: "reserved" | "dispatching" | "observed" }[];
  barrier?: { operationId: string; ownerEpoch: number };
  budgetUsed: { gateRuns: number; verificationMs: number; additionalModelCalls: number };
  completion?: {
    outcome: "VERIFIED" | "ACCEPTED_WITH_LIMITATIONS"; snapshotId: string;
    evidenceIds: string[]; waiverIds: string[]; decidedAt: string;
  };
  reasonCodes: string[];
}
```

- DRAFT→READY: 유효 contract/config, ContractApproval, admission과 고정 baseline.
- READY→RUNNING: workspace lease의 task/session/epoch 일치.
- 검증은 **RUNNING 내부 operation**이다. mutation 예약 종료→barrier→snapshot→gate→snapshot→결과 commit→barrier 해제. 테스트 성공/실패 모두 RUNNING으로 남고 명시적 finish가 완료 predicate를 검사한다.
- RUNNING→BLOCKED: 예산 소진, 지원/입력/도구 부족, drift. gate 수는 dispatch 시도(spawn 실패 포함), 시간은 실제 시도/취소 경과시간으로 계산한다. gate 수·시간·호출 예산은 **task 전체 누적**이며 revision/resume으로 초기화하지 않는다. 승인된 예산 확대 후 재admission하여 재개할 수 있다.
- 프로세스 종료와 writer 부재가 확인된 중단은 INTERRUPTED, 살아 있을 수 있는 owned runner/writer 또는 저장 무결성 불명은 NEEDS_RECONCILIATION이다.
- resume는 명시적 operator 동작이며 capability/binding 재확인, 재snapshot, 기존 command evidence STALE, scope-check를 요구한다. effect 자동 재실행은 없다.
- FAILED는 복구 불가 오류의 종료 결정, CANCELLED는 owned 작업 종료가 확인된 사용자 취소다. 종료를 확인하지 못한 취소는 reconciliation으로 남긴다.
- COMPLETED 후 변경은 완료 record를 수정하지 않고 current validity를 STALE로 보고한다. 추가 작업은 새 revision/task다.

WAITING_APPROVAL과 one-shot operation approval은 MVP에서 제거한다. contract 승인 전에는 DRAFT, 수정 승인 대기는 BLOCKED다. Phase 5의 구체적인 Apply 트리거가 생길 때 별도 operation approval을 설계한다.

## 5. Domain Pack과 기술 스택

### 5.1 팩은 실행기가 아니다

**Phase 2 이후의 선언형 확장 규격**이다. Phase 1B는 Coding/QA의 직접 gate 설정만 구현한다. Stack Binding/Recipe resolver는 필요성이 입증된 뒤 추가하며, 아래 manifest가 MVP 의존성을 만들지 않는다. Domain은 여섯 권장 ID이며 확장 가능한 문자열 식별자다.

```ts
interface DomainPackManifest {
  id: Domain;
  version: string;
  description: string;
  modes: Mode[];
  inputKinds: string[];
  outputKinds: string[];
  skillRefs: { id: string; required: boolean; purpose: string }[];
  contextRefs: string[];
  gateRequirements: {
    id: string;
    kind: "command" | "artifact" | "human" | "browser";
    requiredWhen: { modes: Mode[] };
  }[];
  capabilityRequirements: string[];
  compatiblePacks: Domain[];
}
```

```json
{
  "schemaVersion": 1,
  "recordType": "domain-pack",
  "id": "coding",
  "version": "0.1.0",
  "description": "승인된 로컬 코드 변경과 회귀 검증",
  "modes": ["inspect", "propose", "modify"],
  "inputKinds": ["change-request", "defect-report"],
  "outputKinds": ["findings", "proposal", "patch", "verification-report"],
  "skillRefs": [
    {"id": "engineering-quality", "required": false, "purpose": "변경 영향과 완료 근거"},
    {"id": "regression-proof", "required": false, "purpose": "재현·회귀 증거"}
  ],
  "contextRefs": [],
  "gateRequirements": [
    {"id": "scope-check", "kind": "artifact", "requiredWhen": {"modes": ["modify"]}},
    {"id": "unit", "kind": "command", "requiredWhen": {"modes": ["modify"]}}
  ],
  "capabilityRequirements": ["task-store", "artifact-integrity"],
  "compatiblePacks": ["qa", "planning", "uiux-audit"]
}
```

`scope-check`는 코어가 최초 task baseline 대비 전체 변경과 별도 output inventory를 평가하는 built-in gate다. `unit`은 stack binding으로 실제 gate ID에 연결한다. 스킬이 optional이어도 필수 gate까지 optional이 되지 않는다. 없는 required 스킬은 설치하지 않고 BLOCKED로 보고한다.

### 5.2 여섯 도메인의 계약

| Pack | 입력 → 출력 | 재사용 스킬/도구 | 완료·실패 판단 |
| --- | --- | --- | --- |
| Coding | 요청/결함/범위 → findings, patch, verification report | Veyrix engineering-quality/regression-proof/security-review, 프로젝트 compiler/test/lint | 수정 범위·필수 test·계약 충족. build만으로 test pass 아님 |
| QA | test target/기대 동작/환경 → test evidence, defect report | 기존 테스트, 승인된 browser/device CLI, regression-proof | 재현/관찰 상태와 assertion 결과. 도구 미지원은 NOT_RUN/BLOCKED |
| UI/UX Audit | 화면/흐름/뷰포트/평가 rubric → 위치별 finding·화면 증거 | web-design-guidelines, ui-ux-pro-max 또는 선택한 스타일 기준, 기존 browser/axe/device | 명시한 상태/플랫폼의 점검 범위만 완료. 정적 DOM 검사로 전체 접근성 통과 금지 |
| Planning | 목표/제약/근거 → brief, 결정, 우선순위, acceptance | discover-competitive-analysis, 기존 Spec Kit 산출물 선택 재사용 | 출처·가정·미해결 항목·승인 주체가 구분됨. 외부 사실 미확인 시 확정하지 않음 |
| Design | brief/기존 토큰/기술 제약 → 설계안·token diff·editable asset·handoff | penpot-foundations/penpot-build-screen 등 명시 선택, 이미 설치된 design MCP | 산출물 존재·요구 상태·시각 검토·권리/출처. 생성됐다는 이유만으로 좋은 디자인 인증 금지 |
| DevOps | infra target/change plan/environment → inspection, plan, 승인된 apply receipt | 기존 terraform/kubectl/CI 등; 해당 pin에 있는 스킬만 명시 선택 | plan 검사와 실제 apply 구분. 환경 identity·승인·외부 결과 확인 없으면 Apply BLOCKED |

표의 스킬은 현재 카탈로그에서 관련성을 확인한 예시다. 필요한 profile/add-on은 사용자가 Veyrix로 선택한다. `design-penpot` 및 Penpot 스킬의 conditional 제한·외부 MCP 요건을 그대로 존중한다. DevOps용 범용 스킬이 이미 모두 제공된다고 가정하지 않는다.

### 5.3 도메인과 스택의 분리

- Coding Pack 하나를 유지한다. `react-vite`, `flutter`, `kotlin`, `spring`별 복제 팩을 만들지 않는다.
- 후속 Stack Binding은 gate ID, 실제 명령, 보수적 추가 입력·환경 identity, 도구 버전 요구, 선택 context를 직접 config로 해석한다. 기본 task domain을 줄이는 최적화는 별도 검증 전 허용하지 않는다.
- React: 프로젝트 npm script/lock/test 환경. Flutter: 실제 flutter test/device 도구. Kotlin: Gradle task·JDK. Spring: Maven 또는 Gradle을 사용자가 명시한다.
- package 파일 탐지는 후보 제안일 뿐이다. 프로젝트의 기존 wrapper/compiler/formatter를 대체하지 않는다.
- stack 지원 판정은 descriptor 존재와 runtime tool probe를 나눈다. 도구 미설치는 설치 요청이 아니라 missing capability다.

### 5.4 조합·선택·비활성 보장

1. 명시한 `packs`가 최우선이다.
2. 미지정이면 mode와 요청 산출물로 하나의 후보 집합을 제안한다. 애매하면 질문한다.
3. core는 내장·프로젝트 최소 기준과 후속 승인된 pack/recipe의 필수 검증을 결합한다. 다른 도메인 수정 권한을 추가할 수 없다.
4. Coding+QA는 같은 gate ID/동일 spec digest를 한 번 실행한다. 서로 다른 명령을 이름만 같다고 합치지 않는다.
5. Inspect는 finding까지만 수행한다. QA가 결함을 발견해도 Coding Modify를 자동 시작하지 않는다.
6. Design+UI/UX Audit에서 미적 방향은 하나의 명시된 기준을 선택한다. 충돌하는 스타일 스킬을 모두 로딩하지 않는다.
7. pack이 disabled이면 context, tool activation, gate, background 작업을 추가하지 않는다.
8. optional tool 없음은 해당 검증만 명시적 NOT_RUN. required gate 없음은 전체 VERIFIED 완료를 차단한다.

## 6. 모드와 환경 권한

| 모드 | 프로젝트 소스 | 산출물 | 외부 변경 |
| --- | --- | --- | --- |
| Inspect | 허용된 읽기만 | private report/evidence; 프로젝트 export는 명시 output scope | 없음. 읽기 API도 허용 target/credential 별도 |
| Propose | 읽기만 | 승인한 proposal 경로의 초안/patch file. patch 적용 없음 | 없음 |
| Modify | 승인한 로컬 path의 변경 | 수정 파일·검증 결과 | commit/push/PR/deploy/원격 design file 변경은 자동 허용 아님 |
| Apply | 승인된 resource/action만 | effect receipt/후속 검사 | fresh approval·격리·idempotency/재확인 필요. 초기 미지원 |

로컬 editable design 파일은 Modify 범위로 다룰 수 있지만 원격 Penpot/Figma document 변경은 remote mutation이다. “디자인이므로 안전”으로 간주하지 않는다. remote staging도 별도 target ID/권한이 필요하고 production은 fresh per-operation human approval이 필수다.

테스트 실행은 읽기 전용이라고 가정하지 않는다. fixture/캐시/DB 작성이 필요하면 별도 output/resource authority가 있어야 한다. 필수 read-only 작업에서 arbitrary project test를 sandbox 없이 허용하지 않는다.

## 7. 정책 평가 계약

### 7.1 Operation과 native 경로 경계

```ts
interface Operation {
  id: string; taskId: string; contractRevision: number; admissionId: string; ownerEpoch: number;
  hostCallId?: string; parentCallId?: string;
  kind: "file-read" | "file-write" | "verification" | "opaque-exec" | "network-read" | "remote-write" | "delegate" | "unknown";
  toolId: string; inputDigest: string;
  targets: { logicalPath?: string; resolvedPath?: string; resourceId?: string; expectedVersion?: string }[];
  commandSpecId?: string;
  effect: "read" | "local-write" | "external-write" | "unknown";
  provenance: "adapter-mapped" | "trusted-gate" | "untrusted-hint";
}
interface PolicyInput {
  contract: TaskContract; admission: Admission; operation: Operation;
  currentStateRevision: number; currentConfigDigest: string;
  capabilities: CapabilityReport; approval: ContractApproval;
}
interface PolicyDecision {
  action: "allow" | "deny";
  reasonCodes: string[]; ruleIds: string[]; operationDigest: string;
  effectiveAssurance: Assurance;
  controls: Record<string, { level: Assurance; coverage: string[]; limitation?: string }>;
}
```

Phase 1B는 Pi의 인증된 native read/write/edit schema만 mapping한다. tool description/MCP hint는 권한이 아니다. configuration의 PathRule 문법과 native path 문법은 같다고 가정하지 않는다.

Pi는 `@` 제거, `~` 확장, 유니코드 공백 정규화 및 read fallback 변형을 할 수 있다. **MVP는 내부 비공개 resolver를 복제하지 않고 정확한 경로 subset만 허용한다.** 앞쪽 @/~, 비정규 Unicode/공백 변형 및 모호한 입력은 거부한다. 읽기/기존 파일 수정은 정확히 존재하는 대상만 허용하여 missing-file fuzzy fallback을 열지 않는다. native 절대 경로는 workspace 내부 실제 대상으로 변환·검증할 수 있을 때만 허용하며, 설정에는 여전히 상대 경로만 저장한다.

canonical target과 실제 실행 인자를 결합하고 alias/부모 identity를 재검사한다. 기존 파일이 사라진 뒤 host가 대체 파일을 찾는 경로까지 배제하지 못하면 그 경로는 uncertified다. 전면 Unicode 지원은 필수가 아니다. Pi 버전·frontend별 동작은 P1A-PATH에서 실제 비교한다.

### 7.2 평가 순서와 검증기 권한

1. schema, task/revision, admission/session/workspace, config, lease epoch를 검증한다.
2. Veyrix 관리 트리·aliases, `.git/**`, Harness config/state/approval, host config를 보호한다. 보통 write scope로 넓힐 수 없다.
3. native path→실제 identity→scope/mode/deny/output 규칙을 검사한다.
4. known mapping·final input binding·requiredControls의 실제 coverage를 확인한다. 필수 기능 unknown이면 deny(UNSUPPORTED).
5. 승인 계약 범위 안이면 allow, 밖이면 deny(NEEDS_REVISION). allow는 native deny/ask를 우회하지 않는다.
6. opaque exec/unknown/delegate/remote mutation은 Phase 1B deny다. 노출 도구 목록 변경은 비용 절감일 뿐 이 정책의 대체가 아니다.

**write→verify 권한 합성:** 고정 argv도 수정한 테스트/application 코드의 임의 실행을 허용한다. 격리 없는 command gate의 subprocess 파일·네트워크·credential 통제는 `advisory`다. host read 호출 차단은 인증 시 `preflight`로 남을 수 있지만 전체 task에 같은 보장을 붙이지 않는다. 승인 요약·CapabilityReport·최종 report 모두 control/coverage별로 표시한다. secret 비접근/무네트워크/read-only가 필수인 task는 실제 backend 증거 없이는 **gate 실행 전 BLOCKED**다. 출력 scrub만으로 secret isolation을 인증하지 않는다.

### 7.3 승인과 면제

MVP는 §3의 ContractApproval만 실행 권한 근거로 사용한다. AI가 호출하는 도구는 approve/waive/takeover를 제공하지 않는다. config 변경과 contract revision 확대는 trusted UI/operator의 새 승인이 필요하다. 원래 scope 안의 정상 반복 수정·검증은 계약과 남은 예산으로 허용한다.

Waiver는 `{id, taskId, contractDigest, gateId, reason, expiresAt, actor, channel}`의 별도 versioned 불변 record다. project config에서 waivable인 gate만 가능하다. one-shot operation approval, expiry/single-use 소비 모델은 Phase 5까지 미룬다. 동일 OS 사용자 공격자에 대한 JSON 서명/승인 서비스는 MVP 밖이다.

## 8. Pi 연결 및 후속 Host Adapter 경계

### 8.1 Phase 1B의 실제 표면

공통 core는 모델을 호출하지 않는다. Pi extension이 아래 두 도구를 load 시점에 등록하고 공통 함수를 직접 호출한다. 다른 호스트용 범용 `HostAdapter` 클래스/`presentApproval` 인터페이스는 두 번째 호스트를 구현할 때 추출한다.

| 표면 | 권한·흐름 |
| --- | --- |
| `vh_task {action: propose, draft}` | draft 검증→불변 초안 ID와 core-rendered 요약. 모델의 approved/status/waivable 필드 거부 |
| `vh_task {action: status 또는 finish, taskId}` | 상태/미충족 gate 조회 또는 완료 predicate 평가. 승인·면제·코드 수정 불가 |
| `vh_verify {taskId, gateIds}` | 현재 admission/epoch 결합→정책→barrier→고정 gate runner→증거 commit→bounded 결과 |
| 사용자 `/vh start <draft-id>` | core 요약과 신뢰 실행 한계를 확인→ContractApproval→Admission→lease. 승인과 시작을 한 interaction으로 묶음 |
| 사용자 `/vh revise / pause / resume / cancel / waive / acknowledge / takeover` | 각각 변경 요약/새 예약 중지·실행 종료 확인 후 lease 해제/재admission/종료/면제/exact 사용자 diff 인수/소유자 재확인. 모델 callable이 아님 |

`vh_verify`는 인증된 sequential 실행 옵션을 사용하되 **옵션만으로 barrier를 대신하지 않는다**. preflight에서 예약된 mutation을 activeOperations에 기록한다. 같은 배치의 edit+verify가 진행 불가 상태이면 verify를 BUSY로 거부하며 서로를 기다리는 deadlock을 만들지 않는다. 외부 CLI verify는 Pi owner가 active이면 TASK_BUSY이며 명시적 pause/release 뒤 standalone 실행한다.

verify 결과는 gate 상태·test 수·evidence ID·reason과 **scrub 후 최대 4 KiB 실패 발췌**를 반환한다. private store 전체 read 권한을 주지 않는다. scrub 실패/민감정보 위험이면 발췌를 반환하지 않고 operator 검토 이유만 전달한다. 통과 여부는 발췌가 아니라 구조화된 runner 관찰로 판단한다.

print/JSON의 hasUI=false에서는 새 Modify 승인을 수집하지 않는다. 미리 승인된 동일 계약의 재개도 operator로 확인된 transport만 사용한다. RPC/Web의 confirm 응답은 인간임을 자동 증명하지 않는다. operator가 선택한 인증된 UI transport/identity binding이 없으면 승인 불가다. report-only fallback도 도구 권한 상승이 아니다.

### 8.2 CapabilityReport와 버전별 인증

```ts
interface CapabilityAssertion {
  support: "yes" | "no" | "unknown"; enabled: boolean; coverage: string[];
  evidence: "DOC" | "STATIC" | "ACTUAL_PASS" | "ACTUAL_FAIL" | "NOT_RUN";
  evidenceRef?: string; limitation?: string;
}
interface CapabilityReport {
  host: string; frontend: string; hostVersion: string; adapterVersion: string;
  platform: string; configurationDigest: string;
  capabilities: Record<string, CapabilityAssertion>;
}
interface HostEvent {
  eventId: string; sessionId: string; callId?: string; parentCallId?: string;
  kind: "before-operation" | "operation-ended" | "session-changed" | "session-ended" | "configuration-changed";
  operation?: Operation; resultRef?: string; occurredAt: string;
}
```

MVP 인증 항목은 실제 사용 경로에 한정한다: before/end/block, final-input-binding, native-path identity, 승인 transport, reload/session, nested/user-shell coverage 및 required isolation. skills load 관찰·native resume 등의 후속 어휘를 미리 필수 인터페이스로 고정하지 않는다.

현재 설치 식별은 **Pi CLI 1.4.0 / Pi Web 0.16.0의 중첩 Pi 1.5.2**다. 동일 runtime으로 취급하지 않는다. 각 frontend의 최소 확장 프로파일과 사용자 프로파일을 따로 시험한다. settings의 packages 목록만으로 실제 로드 순서·동적 확장·직접 Node I/O를 완전히 안다고 주장하지 않는다. discovery 경로·resolved package versions/code digest·tool inventory·로드 증거를 연결하고 불명 coverage는 unknown이다.

다른 hook의 최종 input 변경을 사전 배제하지 못하면 final-input-binding을 인증하지 않는다. terminal event에서 input digest drift를 발견하면 완료를 막지만 이는 탐지이지 예방이 아니다. '다른 tool_call handler가 없다'만으로 preflight를 인증하지 않는다. reload/config/tool 변경은 admission을 무효화한다.

### 8.3 Phase 3 호스트별 의무

Claude/Codex는 versioned synchronous hook/deny/error/timeout/native permission 및 nested 경로를, ZCode는 실제 활성 user/plugin hook과 session snapshot을, Antigravity는 exit0 deny와 nonzero fail-open 및 App/CLI/IDE 차이를 시험한다. 공식 문서 기능 존재를 runtime 인증으로 사용하지 않는다. 미지원 호스트는 CLI verifier/report-only로 남기고 필수 통제 task는 차단한다.

## 9. Verifier Runner와 Quality Gate

### 9.1 Gate 모델

```ts
interface CommandSpec {
  kind: "command"; claimKind: "test" | "check";
  executable: string; argv: string[]; cwd: string;
  env: Record<string, string>; envPassthrough: string[];
  home: "temp" | "inherit";
  parser: "node-test-tap-v1" | "exit-code-v1";
  minimumTests?: number;
  timeoutMs: number; maxOutputBytes: number; waivable: boolean;
}
interface GateResult {
  gateId: string; gateSpecDigest: string; status: ClaimStatus;
  freshness: Freshness; // 응답 view만, 불변 evidence에 저장하지 않음
  evidenceIds: string[]; reasonCodes: string[];
}
```

test claim에는 test parser와 양수 minimumTests가 필수다. check claim에는 minimumTests를 허용하지 않는다. exit-code-v1은 lint/type/build 등의 **해당 check 명령 exit 0** claim만 증명하며 test criterion을 만족시키지 못한다. Node binding은 `--test-reporter=tap`, 인증된 Node patch와 parser fixture를 결합한다. skip/todo/cancelled/suite 중복/file-wrapper를 유효 case 수로 올리지 않는다. 그 구분을 못하는 dialect는 unsupported다. total은 suite/file-wrapper 중복을 제외한 leaf outcome 합계다. 성공에는 passed >= minimumTests, failed=0, cancelled=0과 완전한 parser 종료가 필요하다. skip/todo는 최소 수에 넣지 않는다. test 수는 assertion 품질 보장이 아니다.

artifact gate는 산출물 inventory/schema/범위를 검사한다. scope-check는 내장 비면제 gate다. human/browser와 JUnit 파일 reporter는 Phase 2의 실제 필요 시 추가한다. runtime plugin parser API는 없다.

### 9.2 runner 보안·비용 의무

- 모델 입력은 taskId+gateIds뿐이다. admission에 고정된 executable realpath/version, gate/script/config digest를 재검사한다. 큰 실행 파일 전체 hash는 기본 매회 계산하지 않는다. binary identity 요구가 있으면 승인 manifest/hash 또는 기존 backend를 사용한다. 이 정보는 drift 탐지이지 전체 import 코드 인증이 아니다.
- `shell:false`, 고정 cwd, 명시 env allowlist를 사용한다. provider/token/cloud env 전체를 상속하지 않는다. envPassthrough는 승인된 이름만이며 secret 값을 evidence에 남기지 않는다. PATH도 고정한 tool resolution에 필요한 제한값만 사용한다.
- 기본 HOME은 temp다. Gradle 등 기존 설치/캐시가 필요하면 승인한 gate가 home=inherit 또는 필요한 비밀 아닌 env 이름을 선택한다. HOME 상속의 credential 위험을 표시한다. secret 이름 blacklist만으로 안전한 기본 상속을 만들지 않는다. offline flag는 backend별 실제 동작을 검증한다. 어떤 선택도 filesystem/network isolation이 아니다.
- 수정된 test/application/import/plugin은 임의 코드다. §7.2의 신뢰 실행 및 requiredControls를 적용한다. 필수 isolation이 없으면 실행하지 않는다. 다운로드/설치/npx fetch를 missing dependency의 자동 복구로 사용하지 않는다.
- command는 task별 순차 실행, 자동 retry 없음이다. assertion failure 뒤 수정 후 새 실행은 새 evidence이며 원 실패를 지우지 않는다.
- gate subprocess의 dispatch 예약을 durable state에 먼저 기록한다. timeout/cancel은 owned process group에만 적용한다. 종료 확인 실패는 barrier 유지와 reconciliation이다.
- stdout/stderr를 bounded stream으로 관찰한다. 필요한 parser footer가 잘리면 BLOCKED/INCOMPLETE_OUTPUT. 파싱과 scrub을 분리하여 redaction이 판정 형식을 바꾸지 않게 하며 저장/모델 전달 전 scrub한다. 원문 전체 prompt 삽입은 없다.
- declared generated outputs는 snapshot 제외 대상일 뿐 자동 쓰기 권한/네트워크 권한이 아니다. project-code 실행의 사후 scope-check가 사전 방지로 표시되지 않아야 한다.

### 9.3 검증 깊이

| 깊이 | 선택 조건 | 예 |
| --- | --- | --- |
| minimal | 작은 로컬 변경, 영향 경계 명확 | scope-check + 해당 회귀/단위 검사 |
| standard | 여러 모듈 변경/계약 변경 | 관련 unit + type/build + 필요한 integration |
| elevated | trust boundary, 인증/데이터/운영 영향 | 보안 검토·환경별 integration·사람 승인. 독립 AI 리뷰는 별도 요청 시만 |

depth는 도메인 이름만으로 결정하지 않는다. 사용자/프로젝트가 정한 최소 검증보다 낮출 수 없다. 예산을 넘으면 필수 gate를 조용히 제외하지 않고 대기/면제 절차로 전환한다.

## 10. 증거 데이터와 완료 판정

### 10.1 Snapshot

```ts
interface Snapshot {
  id: string;
  workspaceId: string;
  headCommit?: string;
  contentDigest: string;
  indexDigest?: string;
  configDigest: string;
  environmentDigest: string;
  domainDigest: string;
  inventoryRef: string;
  admissionId: string;
  completeness: "complete" | "partial" | "unknown";
  stability: "exclusive-cooperative" | "immutable-snapshot" | "unverified";
  excludedPaths: string[];
  capturedAt: string;
}
interface EvidenceRecord {
  id: string;
  taskId: string;
  contractRevision: number;
  operationId: string;
  gateId: string;
  gateSpecDigest: string;
  origin: EvidenceOrigin;
  observer: { kind: string; version: string; hostSessionId?: string };
  claim: string;
  method: "command" | "static-inspection" | "browser" | "human-review";
  status: ClaimStatus;
  beforeSnapshotId: string;
  afterSnapshotId: string;
  execution?: {
    executable: string;
    executableDigest?: string; // binary hash를 실제 확인한 profile만
    argv: string[];
    cwd: string;
    startedAt: string;
    endedAt: string;
    durationMs: number;
    exitCode: number | null;
    signal?: string;
    outcome: "exited" | "spawn-error" | "timeout" | "cancelled" | "unknown";
    tests?: { passed: number; failed: number; skipped: number; todo: number; cancelled: number; total: number };
  };
  artifacts: { digest: string; mediaType: string; relativeRef: string; redacted: boolean }[];
  limitations: string[];
  integrityDigest: string; // 자기 필드를 제외한 canonical stored record의 digest
}
```

absolute cwd/path는 private local evidence에만 저장할 수 있다. portable export는 project-relative 경로로 바꾸고 새로운 bundle digest를 만든다. 위 모델의 public JSON에 credential value, 인증 header, raw connection URL을 저장하지 않는다.

### 10.2 단일 snapshot domain과 freshness

MVP domain은 **tracked worktree의 실제 bytes/mode/type + untracked non-ignored + 명시 extraInputs + 승인 config/gate/script/tool/environment identity**다. Git은 경로 열거 수단일 뿐 index blob/stat cache를 실행 bytes의 증거로 대체하지 않는다. 관련 index 상태도 기록한다. 모두 허용된 경로만 읽는다.

- clean으로 보이는 tracked 파일도 실제 내용을 hash한다. `assume-unchanged/skip-worktree`, sparse 경로, submodule을 완전하게 처리하지 못하면 해당 fixture/task는 UNKNOWN/BLOCKED다. Git 상태 수준의 비용을 약속하지 않는다.
- gate별 inputs로 축소하지 않는다. `lib/` 또는 형제 패키지가 domain 안이면 어느 파일 변경도 **모든 command evidence**를 stale 처리한다.
- ignored 파일 전체를 hash하지는 않는다. 실행 입력인 ignored/non-Git 자료는 extraInputs 또는 확인된 environment identity로 연결한다. dependency 설치 상태를 확인하지 못하거나 input 누락이 알려지면 completeness=unknown, strict finish 차단이다. Git non-ignored 집합만으로 dependency closure를 증명하지 않는다.
- cache/coverage/build 출력은 승인된 outputs에 한해 input contentDigest에서 제외한다. 별도 output inventory는 before/after scope-check에 남겨 쓰기 권한을 검사한다. source/config/test 또는 검증할 제품을 output으로 숨기지 못한다. env/cache가 결과 입력이기도 하면 단순 output 제외가 불가하다.
- denyRead/secret 파일은 내부 hash라는 이유로 읽지 않는다. 실행 비의존성이 검토된 정책 제외 항목은 excludedNonInputs로 표시하고 bounded domain의 complete를 유지할 수 있다. 의존 여부가 불명인데 필수 파일이면 UNKNOWN/BLOCKED다. 강한 비접근 보장은 별도 isolation이다.
- baseline inventory는 task 최초 상태로 불변이다. 새로운 revision/resume은 baseline을 바꾸지 않는다.

환경 identity는 gate별로 고정하며 임시 HOME의 무작위 경로 문자열 대신 승인된 생성 방식·초기 내용·toolchain identity를 결합한다. 다른 gate의 서로 다른 env를 동일하다고 요구하지 않는다. 동일 gate에서도 환경 동일성을 확인할 수 없으면 UNKNOWN이다.

현재 freshness는 `task/contract + admission + domain/content/config/gate/tool/environment identity`를 실행 evidence의 기준과 비교해 계산한다. 불일치는 STALE, 필요한 identity/coverage/stability를 모르면 UNKNOWN이다. FRESH는 이들이 일치하고 전후 snapshot이 complete이며 실행 동안 stability가 확인된 경우뿐이다. resume는 새 admission으로 이전 command evidence를 stale 처리한다.

전후 hash 일치는 변경 후 원상복귀를 배제하지 못한다. cooperative lease/barrier와 사용자에게 외부 writer 중지를 요구하는 `exclusive-cooperative` 범위를 명시한다. 안정성을 확인하지 못하면 `unverified`이고 VERIFIED 불가다. 비협력 writer에 대한 보장은 검증된 immutable-input backend에서만 가능하다.

### 10.2.1 scope-check와 사용자 변경

scope-check는 최초 baseline 대비 변화와 host operation 관찰을 함께 사용한다. 귀속 불명 변경을 자동으로 모델 위반 또는 허용으로 판정하지 않는다. operator가 **exact diff digest**를 사용자 변경으로 인수할 수 있으나 baseline을 교체하지 않고 별도 불변 acknowledgment를 남긴다. 변경 후 모든 command evidence는 stale이며 새 검증이 필요하다. 모델이 만든 금지 변경의 소급 승인 경로가 아니고, 보호 경로·ownership 위반은 이 방법으로 면제하지 않는다. managed drift는 기존 Veyrix 절차로 해결될 때까지 BLOCKED다.

### 10.3 완료 predicate

VERIFIED 완료는 다음을 모두 만족해야 한다.

1. 승인된 계약 revision/config와 현재 admission/workspace/owner epoch가 유효하다. acceptance가 비어 있지 않고 내장·프로젝트 최소 gate를 충족한다.
2. 실행 중이거나 결과 불명의 operation이 없다.
3. 산출물이 존재하고 scope-check를 통과한다.
4. 모든 acceptance criterion에 허용된 method/status/origin의 evidence가 있다. 허용 method/origin은 gate의 고정 정의에서 가져오며 모델이 제출한 record만으로 충족시키지 않는다.
5. 필요한 evidence는 FRESH이며 snapshot completeness·stability와 coverage가 기준을 충족한다. `unverified` stability는 VERIFIED 완료를 만족하지 못한다.
6. runtime test criterion은 `ACTUAL_PASS`를 요구한다. STATIC/NOT_RUN/BLOCKED로 대체할 수 없다.
7. 필수 정책 위반/미해결 승인/무결성 오류가 없다.
8. 완료 시점의 입력 지문이 마지막 검증과 일치한다.

테스트가 없는 planning task는 처음부터 artifact/static/human 기준을 선언할 수 있다. 없는 테스트를 성공으로 생성하는 것이 아니다.

### 10.4 면제

waivable gate에 한해 사람이 사유·scope·expiry·contract revision을 적은 waiver를 만들 수 있다. 결과는 `COMPLETED / ACCEPTED_WITH_LIMITATIONS`다. 면제된 테스트의 원래 상태는 NOT_RUN/ACTUAL_FAIL 등으로 남고 “all tests passed”를 출력하지 않는다. ownership 위반, 필수 보안 통제, 결과 불명 외부 mutation은 면제 대상이 아니다.

### 10.5 증거 신뢰

모델이 제공한 stdout 문자열은 runner evidence가 아니다. imported report는 producer/대상 commit/artifact digest를 확인하기 전 완료 근거로 신뢰하지 않는다. host가 구조화 exit status를 제공하지 못하면 해당 관찰은 partial evidence다.

local hash는 accidental corruption 탐지다. 같은 사용자 권한의 공격자가 파일과 hash를 함께 바꾸는 상황에 대한 암호학적 진실 보장이 아니다. 조직 수준 attestation은 기존 CI 서명/권한 분리로 확장하며 MVP에 자체 서명 인프라를 만들지 않는다.

## 11. UI/UX·브라우저 증거

Phase 2의 추가 record는 공통 EvidenceRecord에 artifact로 연결한다.

```ts
interface UIObservation {
  target: { origin: string; route: string; deploymentId?: string };
  appSnapshotId?: string;
  browser: { name: string; version: string };
  viewport: { width: number; height: number; deviceScaleFactor: number };
  locale: string;
  theme: string;
  state: string;
  testDataRef?: string;
  steps: { action: string; target: string; expected?: string; observed: string }[];
  screenshotRefs: string[];
  domOrAccessibilityRef?: string;
  consoleRef?: string;
  observedAt: string;
  rubricId: string;
  findings: { id: string; severity: string; claim: string; evidenceRefs: string[] }[];
}
```

- URL query/fragment의 token/PII는 제거한다. 테스트 계정은 호스트 credential store가 소유한다.
- browser click/fill/upload는 read-only라고 보지 않는다. 테스트 데이터 작성·폼 제출·다운로드·외부 navigation 권한을 구분한다.
- production은 기본 observe-only이며 사용자/서버 상태를 바꾸는 click도 금지한다.
- screenshot/trace에 인증정보/개인정보가 포함될 수 있으므로 기본 private, export 전 redaction/human review를 요구한다.
- screenshot은 특정 순간·뷰포트 증거다. 배포 version이 없으면 현재 배포의 회귀 통과로 재사용하지 않는다.
- axe/JSDOM 일부 pass를 color contrast, keyboard, screen reader, native mobile 전체 pass로 확장하지 않는다.
- no browser일 때 HTML/CSS 정적 분석은 STATIC이며 실제 화면 관찰을 대체하지 않는다.
- 브라우저/포트/프로필/임시 디렉터리는 task별로 분리한다. 로그인된 개인 브라우저 프로필을 자동 재사용하지 않는다.

## 12. Recipe와 문맥 선택

Recipe/Stack Binding 실행 계층은 Phase 2 이후 반복 수요가 있을 때만 추가한다. Phase 1B는 사용자 요청→계약→host 작업→직접 gate→report 흐름이며 DAG/loop/별도 router가 없다. 범용성은 domain 이름별 core 분기가 아니라 공통 contract/gate/evidence 의미에서 검증한다.

계약 요약은 시작 때 한 번 고정 텍스트로 전달하고 동적 상태는 도구 결과로 보낸다. 도구 등록도 load 시점에 고정한다. 노출 축소는 명시적으로 선택한 profile의 초기 시점에만 적용하고 다른 확장의 설정을 자동 덮어쓰지 않는다. tool_call deny는 항상 별도다.

순서: task 요약→프로젝트 계약 참조→관련 파일→사용자가 선택한 skill metadata→필요한 본문. 기존 AGENTS/skill body를 중복 주입하지 않는다. host가 deny한 skill을 다른 경로로 읽지 않는다. disk inventory와 host discovery/load/use를 구분한다. Phase 1B는 Veyrix 관리 경로 보호와 receipt 읽기에 한정하고, CLI 진단/skill resolver는 후속 bridge에서 담당한다.

## 13. 저장·동시성·무결성

### 13.1 세 경계

- **workspace lease:** 한 worktree의 mutation task/session/단조 epoch를 담은 private `lease.json`. 짧은 workspace mutex 아래 획득/이전한다. 모든 예약/결과/완료는 epoch를 재확인한다. terminal/pause 후 owned writer/process 종료가 확인되어야 release한다.
- **저장 mutex:** revision 검사→불변 object 저장→감사 event→state commit의 짧은 directory lock이다. UI 대기나 subprocess 전체를 lock 안에서 기다리지 않는다.
- **verification barrier:** task state에 저장하는 논리적 freeze다. 예약된 source write가 없어야 획득한다. terminal 기록·취소는 가능하지만 새 mutation 예약은 불가하다.

Pi active task의 CLI status는 읽을 수 있으나 CLI verify/start는 TASK_BUSY다. operator 승인/면제 기록은 짧은 mutex 아래 기존 task에 반영하며 별도 application writer가 되지 않는다. native owner 종료 후 standalone CLI 실행은 자체 생존 시간 동안 lease를 소유한다. 짧은 start CLI가 죽은 owner로 남는 방식은 금지한다.

lock에는 boot/process-start identity와 nonce를 둔다. PID/경과시간만으로 제거하지 않는다. Linux에서 종료를 입증한 짧은 mutex owner는 compare-and-recheck로 복구할 수 있지만 1A 실증 전 자동 복구는 비활성이다. operator `takeover`는 old writer/owned group 부재와 state를 확인하고 epoch를 증가시킨다. 임의 lock 디렉터리 삭제나 살아 있는 group에서의 takeover는 금지한다. epoch는 늦은 state commit을 막지만 이미 시작한 OS write를 취소하지 못한다.

### 13.2 권위와 commit 순서

MVP의 **계산 상태 권위는 원자적 state.json**, 실제 파일의 권위는 현재 worktree다. journal은 inline typed payload를 가진 감사 로그이며 replay engine이 아니다. event hash chain은 제거한다.

독립 저장 record는 recordType/schemaVersion을 가진다. payload 타입에 이 두 필드를 합친 flat object가 저장 형태이며 recordType은 각 schema의 const다. 최소 목록: ProjectConfig, ContractRevision, ContractApproval, Admission, WorkspaceBinding/Lease, TaskState, Snapshot+inventory, EvidenceRecord, AuditEvent, Waiver, UserChangeAcknowledgment. command spec은 승인 config의 중첩 value이며 frozen config와 digest로 참조한다. raw transcript/credential은 저장하지 않는다.

1. mutex와 expected state revision/epoch를 검사한다.
2. 불변 contracts/<revision>.json, config/admission/snapshot/evidence 등 필요한 원문을 먼저 저장·flush한다.
3. `{schemaVersion,recordType:"audit-event",seq,eventId,taskId,expectedStateRevision,type,payload}` 감사 event를 append·flush한다. payload는 작은 typed 값/검증된 object reference다.
4. 모든 현재 판단에 필요한 state를 temp→replace하고 디렉터리를 flush한다. lease/state 부분 commit은 자동 추정하지 않고 fail closed한다.
5. **effect dispatch 전** 예약/dispatching 상태의 durable commit을 확인한다. 결과는 별도 object/event/state commit이다.

state.lastEventSeq 뒤에 있는 event는 미commit tail이다. 이를 effect 완료나 권한으로 replay하지 않는다. tail이 발견되면 reconciliation에서 실행 부재를 확인하고 해당 seq를 abandoned로 명시 기록한 뒤 재개한다. 감사 seq는 보존된 최대 seq 뒤에서 계속하며 이전 번호를 재사용하지 않는다. 미commit event ID의 재전달을 실행 완료 no-op으로 처리하지 않는다. missing referenced object, seq gap, 중간 손상, 잘린 event는 보존하고 reconciliation한다. orphan immutable object는 참조 없으면 사용하지 않는다. 같은 event ID의 동일 payload는 no-op, 다른 payload는 충돌이다. 암호학적 same-user 위변조 방지·멀티파일 완전 transaction을 주장하지 않는다.

### 13.3 재개와 로컬 불확실성

owner/writer 종료와 owned runner group 부재를 확인한 로컬 편집 중단은 재snapshot→evidence stale→scope-check→새 admission으로 복구한다. 전체 edit 원문을 replay하지 않는다. 하지만 bytes 재확인만으로 살아 있는 runner나 늦은 host write를 배제할 수 없으므로 불명 실행은 NEEDS_RECONCILIATION이다. 결과를 잃은 gate도 자동 재실행하지 않고 사용자가 정상 재개 후 새 실행을 요청한다.

## 14. 실패·재시도·재개

| 문제 | 최소 동작 |
| --- | --- |
| 미설치/spawn 실패 | BLOCKED, 설치·다운로드하지 않음 |
| assertion 실패 | ACTUAL_FAIL 불변 보존; 동일 계약/예산으로 수정 반복 가능 |
| gate/time 예산 소진 | BLOCKED(BUDGET); 사용량 보존, 확대는 새 승인 |
| timeout/cancel | owned group 종료 확인; 미확인 시 reconciliation/barrier 유지 |
| scope/config drift | NEEDS_REVISION 또는 새 admission; 과거 승인 자동 재사용 금지 |
| 검증 후 파일/환경 변화 | command evidence의 current view STALE |
| session restart/fork/reload | owner 정지 확인, 새 admission; baseline 유지 |
| 사용자 외부 변경 | exact diff 인수 또는 중단; 보호 파일은 인수 예외 없음 |
| 저장 실패/참조 누락 | 완료 차단; 손상 보존, 추정 replay 금지 |

자동 command retry는 없다. 검증 실패를 flaky로 간주해 덮어쓰지 않는다.

### 14.1 외부 effect — Phase 5

원격 mutation은 MVP에서 금지한다. Phase 5는 intent/action/target/version/idempotency key, fresh one-shot approval, dispatch/observed/unknown을 실제 API와 함께 설계한다. local snapshot만으로 외부 결과를 판정하지 않는다. 기존 local audit를 exactly-once 원장이라고 부르지 않는다.

## 15. Skill Evolution Engine

### 15.1 범위

MVP 기본은 off다. Phase 4 첫 구현은 explicit save-lesson→선택 draft→검증→승인→export다. 반복 fingerprint 자동 감지는 실제 signal/가치 표본이 생긴 뒤 opt-in으로 추가한다. 최종 제품의 경험 기반 Skill Evolution 목표는 유지하며, 활성 스킬 자동 변경이나 Veyrix catalog push는 하지 않는다. 다음 세 비용을 분리한다.

1. deterministic signal 수집: 추가 모델 호출 없음.
2. 사용자가 선택한 후보 초안/개선안 생성: 현재 호스트에 명시 요청. 추가 API client 없음.
3. 검증·재현·평가: 일반 코드/기존 검사 우선. 독립 AI 평가는 별도 opt-in/예산이다.

### 15.2 후보 감지 규칙 — explicit save 이후의 opt-in 확장

- 같은 normalized failure fingerprint가 두 개 이상 task에 나타나고, 적어도 하나에 관련 fresh 해결 evidence가 있을 때 후보 signal.
- 명시적 사용자 `save-lesson`/반복 correction 표시가 있으면 한 task에서도 후보 생성 가능.
- 두 번 이상의 동일 해결 절차 참조, 기존 skill 사용 뒤 반복한 검증 실패를 개선 signal로 사용.
- fingerprint는 tool/check/error class·stack version·관련 operation을 조합한다. raw log/credential/user 문장을 키로 저장하지 않는다.
- 재시도만으로 우연히 통과, 미해결 실패, 모델의 “해결됨” 주장만 있는 경우 verified lesson으로 승격하지 않는다.
- 임시 미설치/인증 실패는 영구적인 “도구 사용 금지” 지식으로 만들지 않는다.
- task 종료 시 한 번 또는 사용자가 실행한 batch scan에서 처리한다. 상시 daemon/cron/모든 turn background review가 없다.
- signal은 후보 metadata만 만든다. 모델 초안 생성과 다른 상태다.

초기 임계값은 설정 가능한 휴리스틱이며 학습 효과의 통계적 증명이 아니다. 중복/노이즈율을 측정하여 유지 여부를 결정한다.

### 15.3 후보 데이터·상태

```ts
type CandidateState =
  | "DETECTED" | "TRIAGED" | "DRAFT" | "VALIDATING" | "READY_FOR_REVIEW"
  | "APPROVED" | "EXPORTED"
  | "REJECTED" | "QUARANTINED" | "SUPERSEDED" | "PROMOTION_BLOCKED";
interface SkillCandidate {
  id: string;
  revision: number;
  state: CandidateState;
  proposedSkillId: string;
  kind: "new" | "improve" | "merge-proposal" | "retire-proposal";
  scope: { kind: "project" | "shared"; projectIds: string[] };
  trigger: { ruleId: string; taskIds: string[]; evidenceIds: string[] };
  claims: { text: string; evidenceIds: string[]; limitations: string[] }[];
  sourceSkill?: { id: string; repository: string; commit: string; treeDigest: string };
  candidateTreeDigest?: string;
  duplicateFindings: { skillId: string; method: string; score?: number }[];
  validations: { gateId: string; status: ClaimStatus; evidenceIds: string[] }[];
  license: { expression?: string; provenanceRefs: string[]; reviewed: boolean };
  approvalRef?: string;
  promotion?: {
    targetRepository: string;
    baseCommit: string;
    exportedBundleDigest: string;
    acceptedCommit?: string;
    deploymentEvidenceIds?: string[];
  };
}
```

상태 전이는 다음 조건을 가진다.

- DETECTED→TRIAGED: 사용자가 생성 가치/범위를 선택하거나 명시한 deterministic triage rule에 부합.
- TRIAGED→DRAFT: 승인된 host가 구조화된 prose/resource 초안을 제한된 submit 표면으로 제출하고 engine이 검증 후 candidate content만 쓴다. 모델은 candidate metadata/approval을 쓰지 못한다. 초안 생성 호출 예산이 0이면 manual template으로 대기한다.
- DRAFT→VALIDATING: candidate tree/hash 고정. 원본 skill이 있으면 base pin을 고정.
- VALIDATING→READY_FOR_REVIEW: 요구 검사가 충족. 실패는 DRAFT로 새 revision 또는 QUARANTINED.
- READY_FOR_REVIEW→APPROVED: **사람**이 exact candidate hash·base pin·scope·license·검증·diff를 승인.
- APPROVED→EXPORTED: 기여 패키지 export. 등록/설치와 다름.
- EXPORTED 이후 catalog acceptance/deployment/usage는 engine 상태 전이가 아니라 별도 외부 관찰 record다. full commit, 대상, 증거 origin/status와 시각을 기록하며 수동 주장은 attested/UNKNOWN으로 남긴다. 확인된 Veyrix receipt/host 사용 증거가 있을 때만 해당 사실을 보고한다.
- bytes/base pin/scope 변경은 승인 무효. `APPROVED` 이름만 유지한 채 content를 바꾸지 않는다.

### 15.4 격리와 생성 산출물

후보 metadata와 제출된 content는 `$XDG_STATE_HOME/veyrix-harness/candidates`(미설정 시 `~/.local/state/veyrix-harness/candidates`)의 engine 소유 저장소에 둔다. Phase 4 submit은 candidate ID+허용된 상대 resource path+bounded text만 받아 traversal/alias/script/secret을 검증한다. host의 일반 write scope로 state를 열지 않는다. 대형 기존 skill 편집용 별도 draft repo는 후속 선택 사항이다. `.agents/skills`, `.claude/skills`, `.pi/agent/skills`, `.zcode/skills`, Antigravity discovery roots와 겹치면 거부한다.

후보 패키지는 다음으로 구성한다.

```text
<candidate-id>/
  candidate.json
  skill/SKILL.md
  skill/references/...                   # 필요한 경우만
  evidence-index.json                    # private 근거의 식별자/공개 가능 요약
  validation-report.json
  proposed.diff                         # improve인 경우
  promotion.md                          # maintainer에게 전달할 제한/출처
```

초기 생성은 prose/reference 중심이다. 실행 script 포함은 별도 위험 검토와 격리 검증이 필요하다. candidate 내부 script를 검증 명목으로 자동 실행하지 않는다. 로그 전체, raw 사용자 correction, 비밀 코드 조각, 임시 경로를 skill 본문으로 복제하지 않는다.

### 15.5 중복·충돌 검사

1. 승인된 Veyrix pin의 ID/name/path와 exact body/resource hash 비교.
2. 제목·description·normalized token shingles의 bounded lexical similarity로 후보 축소.
3. 이미 선택/배포된 skill의 목적·전제·금지 규칙 차이를 diff로 제시.
4. 충돌하는 버전별 조언, 기존 host/project 계약과의 충돌은 사람이 판단한다.
5. similarity는 merge 결정이 아니다. 기본 embedding/벡터 DB/LLM judge는 없다.
6. denied/unavailable skill을 우회해서 읽지 않는다. 전체 catalog body가 없으면 검사 coverage 제한을 표시하고 공통 승격을 보류한다.

### 15.6 검증 단계

| 검사 | 최소 방법 | 미충족 처리 |
| --- | --- | --- |
| 구조 | frontmatter, portable name/description, local links, 전체 file inventory | BLOCKED |
| 근거 | 각 핵심 claim→fresh evidence 연결, 환경/버전/미확인 한계 | DRAFT 또는 QUARANTINED |
| 민감정보 | secret/PII/path/URL 정적 검사 + 사람이 export review | scanner 미지원이면 공통 승격 BLOCKED |
| 소유권 | 후보 경로, 원본 source pin, managed tree 비변경 | 즉시 BLOCKED |
| 안전성 | 승인 우회·권한 확대·외부 전송·실행 script 검사 | 위험 미해결이면 QUARANTINED |
| license/출처 | 작성/파생/보존 여부, upstream license, redistribution 권한 | PROMOTION_BLOCKED |
| 재현성 | coding/QA는 disposable fixture에서 기대 동작 확인; planning/design은 사례·rubric·사람 review | 요구 수준 미충족 시 experimental project 후보 유지 |
| 중복/회귀 | 기존 skill과 diff, 기존 적용 사례의 훼손 확인 | 새 revision 필요 |

정적 scanner 통과는 안전 보증이 아니다. 비밀 탐지 오탐/미탐과 사람이 보지 못한 문제는 남는다. 민감정보를 외부 생성 모델에 보내기 전에 먼저 정제해야 하며, 현재 호스트가 클라우드 모델이면 동일한 전송 경계를 적용한다.

### 15.7 프로젝트 전용과 공통 스킬

기본 scope는 project다. 승인한 exact tree와 project ID에 결합해 **사용자가 선택한 user-owned project 경로로 patch export**하고 별도 적용 승인을 받는다. 다음 task는 명시적으로 선택한 이 참조를 읽으며 private state 자동 탐색이나 native skill 설치로 기록하지 않는다. bytes 변경/승인 철회는 재검토다. managed skill root로 직접 export/apply하지 않는다. 정식 skill 등록·배포는 §15.8의 catalog 경로를 사용한다.

shared 승격에는 최소 두 독립 프로젝트/환경의 적용 근거, 일반화 가능한 전제, 출처·license·privacy review, 원 프로젝트의 공유 허가를 요구한다. 두 표본은 일반적 정확성의 증명이 아니라 최소 승격 조건이다. 환경 의존 지침은 version 범위를 명시한다.

사용자 일회성 취향을 모든 프로젝트의 규칙으로 일반화하지 않는다. 개인 선호/프로젝트 영구 사실은 해당 사용자/프로젝트가 소유한 문서의 제안으로 분리하며 AGENTS를 자동 수정하지 않는다.

### 15.8 Veyrix 등록과 Git rollback

현재 Veyrix에는 등록 명령이 없다. 다음 경계를 MUST로 지킨다.

- source contribution은 `skills/<id>`의 전체 트리, 실제 catalog metadata, 명시적 add-on 선택, 출처/한계를 포함한다.
- 신규 authored/derived 스킬을 upstream preserved로 위장하지 않는다. 현 카탈로그의 저작 유형·검사 규칙에 맞는 maintainer 검토가 필요하다.
- 기존 `intake` 구조는 특히 preserved/wrapped source inventory를 검사한다. generic generated type을 임의 추가하지 않는다.
- fork/branch 적용, commit, push, PR, merge는 각각 승인된 운영 작업이다. 초기 engine은 export까지만 수행한다.
- maintainer는 기존 `tools/check_catalog.py`와 CLI fixture를 실행한다. source pin과 target project selection은 별도다.
- rollback은 이전 검토된 catalog commit으로 Veyrix update preview/apply 또는 catalog revert commit을 통해 수행한다. 설치 파일/lock hash를 직접 되돌리거나 rewrite하지 않는다.
- 관리 파일이 사용자에 의해 수정되어 Veyrix rollback이 막히면 소유권 문제를 먼저 해결한다. force 우회가 없다.

### 15.9 실제 사용 평가·폐기

기록을 분리한다: `listed`, `body-loaded`, `user-invoked`, `outcome-observed`. load만으로 사용 효과를 주장하지 않는다. version별 적용 수, 실패/성공 gate, 사용자 수정·거부, 소요 시간, 추가 context를 집계한다. 표본이 작거나 선택 편향이 크면 UNKNOWN이다.

초기 비교는 동종 작업의 수동 matched trial이며 자동 다중 모델 A/B 실행은 하지 않는다. 일정 기간 미사용은 stale **제안**만 만든다. 사용자/정기 작업이 참조하는 skill, 낮은 관찰 coverage, 계절성 작업은 자동 폐기하지 않는다. merge/retire도 diff·영향·승인을 거치는 catalog contribution이다.

## 16. Task Handoff — Phase 5

portable bundle에는 contract, redacted summary, workspace baseline/diff fingerprint, gate/evidence metadata, artifact digest, unresolved approvals/operations, skill source pins, host opaque session reference를 담는다. credentials, 원시 전체 transcript, chain-of-thought, 재사용 가능한 실행 승인은 포함하지 않는다.

수신 host는 root binding/capability/파일 상태를 다시 검증하고 **새 admission/승인**을 만든다. 기존 승인을 import하여 실행하지 않는다. native session ID는 참조이며 다른 호스트가 같은 대화를 resume할 수 있다는 뜻이 아니다. 먼저 sender를 pause/release한 뒤 receiver가 writer lease를 획득한다. bundle에 unresolved side effect가 있으면 reconciliation부터 한다.

## 17. CLI와 직렬화 표면

CLI는 standalone operator 표면이며 모델 shell 예외가 아니다. `vh doctor/status/report`는 읽기, `vh task create`는 초안, `vh task start/resume`는 실행 owner에 명시적으로 연결하거나 foreground로 lease를 유지한다. Pi active task에는 CLI start/verify가 TASK_BUSY다. `vh verify <id> --gate <id>`, `vh task pause/finish/cancel`, `vh approve/waive/acknowledge/takeover`는 각각 동일 core 함수를 호출하고 operator 권한을 별도 확인한다. 모델에게 승인 명령을 실행하도록 지시하지 않는다. Phase 4 evolution/Phase 5 handoff 명령은 해당 구현 때 추가한다.

최상위 CLI 응답은 `{schemaVersion:1,recordType:"cli-result",result:"ok"|"unmet"|"blocked"|"error",taskId?,reasons:string[],data:object}`다. command별 data schema를 고정한다. 내부 Operation/PolicyDecision 등을 독립 저장·전송하면 versioned envelope로 감싼다. unknown schema/field를 거부한다.

exit code는 0 처리 성공, 1 gate/finish 조건 불충족, 2 정책/환경/입력 차단, 3 내부 오류다. status exit 0은 task 성공이 아니다. 저장 실패를 성공으로 숨기지 않는다.

## 18. 정상·실패·승인 변경 예

### A. 정상 red→green

propose draft→core 최소 gate 결합→사용자 /vh start 한 번 확인→ContractApproval→Admission/최초 baseline/lease→scope 내 edit 예약·종료→vh_verify barrier와 snapshot→실패 evidence+scrub 발췌→같은 계약으로 edit→새 gate pass→finish 시 fresh predicate→VERIFIED. 테스트 실패는 별도 승인·계약·task를 요구하지 않는다.

### B. 다른 입력 파일·생성 출력

test가 lib/money를 import한다. lib가 변경되면 단일 task domain이 변해 모든 command evidence가 STALE다. 반면 승인된 coverage output만 생성하면 domain은 그대로다. 알려지지 않은 ignored 실행 입력이나 출력으로 위장한 source를 발견하면 UNKNOWN/BLOCKED다.

### C. 예산·설정·session 변경

예산 5회를 소진하면 BLOCKED(BUDGET), 사용량은 유지한다. 사용자가 확대 revision을 승인하면 재개한다. script/config 변경은 새 승인 결합을 요구한다. 단순 session 재시작은 동일 intent/config의 ContractApproval을 유지할 수 있으나 새 Admission과 재검증이 필요하고 task baseline은 유지한다.

### D. 검증 권한의 한계

denyRead(.env) + opaque bash deny여도 수정된 test를 실행하면 subprocess가 .env를 읽을 수 있다. 승인 화면은 host-call preflight와 subprocess advisory를 구분한다. secret 비접근이 필수라면 backend 없는 verify는 실행 전에 BLOCKED다. secret 없는 harmless marker fixture로 이 경계를 시험한다.

### E. 스킬 개선 — Phase 4

명시적 save-lesson→사용자 선택 초안 제출→engine 격리 저장→중복/privacy/license/재현 검사→사람 exact hash 승인→private project patch 또는 catalog contribution export. 카탈로그 수용·Veyrix 배포·host 사용은 별도 근거가 있을 때만 외부 관찰로 보고한다.

## 19. 개인정보·보존·오프라인

- 기본 evidence는 metadata와 redacted 요약 중심이다. 전체 prompt/transcript 저장은 하지 않는다.
- raw command 출력에서 token/PII를 제거하고, 제거 전 bytes를 원격 업로드하지 않는다. 정제된 artifact의 digest임을 표시한다.
- 기본 보존 목표는 task evidence 30일, 후보 근거 90일이다. active task/승격 심사 근거는 pin한다. 자동 삭제 daemon은 없고 operator가 `prune --dry-run`을 검토한 뒤 명시 실행한다.
- scrub가 실패하거나 고위험 자료를 포함하면 export를 막는다. 이미지 redaction은 사람이 확인해야 한다.
- 오프라인 가능: 계약/정책/로컬 gate/증거/report/lexical duplicate/static validation, warm-cache Veyrix 진단.
- 온라인 필요: 외부 문서 최신성 확인, remote Git 미캐시 pin, remote 도구, cloud host model, PR/카탈로그 배포. 각각 별도 권한이다.
- “core offline 가능”과 “현재 클라우드 host의 모델 작업이 offline 가능”을 구분한다.

## 20. 구현 시 고정할 미결 항목

설계 방향은 확정하되 아래 실제 API/환경은 fixture 후 지원 범위를 고정한다.

1. Pi CLI 1.4.0과 Pi Web 0.16.0/중첩 Pi 1.5.2 각각의 최소·사용자 확장 profile에서 nested/codemode/MCP/user_bash/late rewrite/실패 경로. 설치 식별은 STATIC, 런타임 인증은 NOT_RUN.
2. Claude/Codex/ZCode/Antigravity의 정확한 지원 버전과 fail-closed 설정 가능 여부.
3. Node process group 종료·출력 제한·파일 lock의 Linux 동작, 이후 macOS/Windows native 검증.
4. 대형/dirty/monorepo workspace의 충분한 input set과 snapshot 비용.
5. 실제 Veyrix maintainer가 수용할 새 authored skill metadata와 기여 절차. 등록 API를 새로 가정하지 않는다.
6. remote effect idempotency와 screenshot 개인정보 처리의 실제 대상별 조건.

미결 항목은 기능을 이미 지원한다고 선언할 근거가 아니다. [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md)의 해당 gate를 통과하기 전에는 uncertified/unsupported로 남긴다.
