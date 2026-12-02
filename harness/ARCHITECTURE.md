# Veyrix Harness — Architecture

> 상태: 설계안 0.2, 구현 전. 리뷰 통합 판정은 [DESIGN_DECISIONS.md](DESIGN_DECISIONS.md). 근거는 [BENCHMARK.md](BENCHMARK.md), wire/data 계약은 [SPECIFICATION.md](SPECIFICATION.md).

## 1. 최종 구조

**하나의 TypeScript 패키지 안에 작은 순수 코어, 파일 저장소, 제한된 검증 실행기, 호스트 어댑터를 둔다.** 초기부터 monorepo/package-per-module, DI container, plugin marketplace를 만들지 않는다.

```text
                        사용자 / 기존 Host UI
                          | 요청·명시적 승인
                          v
                 Host Adapter (초기 Pi)
                 ├─ native event → Operation
                 ├─ Decision → block/continue/native approval
                 └─ vh_task / vh_verify + 사용자 /vh 승인
                          |
         ┌────────────────┴────────────────────┐
         │         작은 Harness Core           │
         │ task: 계약·선택·상태 전이             │
         │ policy: 범위·모드·권한 판단           │
         │ verification: gate·freshness·완료 판정 │
         └─────────┬──────────────────┬─────────┘
                   |                  |
             File Store         Verifier Runner
             JSON + JSONL       승인된 gate ID만 실행
                   |                  |
             로컬 증거/승인      기존 test/lint/검사 CLI

Phase 1B: 승인 config의 직접 gate ID ──> Core / Runner
           Veyrix managed path·receipt 읽기 ──> ownership 보호
Phase 2+: Domain Pack / Stack Binding(필요할 때) / CLI bridge

Phase 4: 증거 인덱스 → 후보 → 기존 Host의 선택적 초안 작성
                      → 검증·사람 승인 → Git 기여 패키지
```

CLI는 standalone operator 진입점이다. Pi가 task를 소유하면 CLI verify/start는 TASK_BUSY이며, 별도 scheduler나 IPC daemon을 만들지 않는다. 모델은 제한된 Pi 도구에서 core/runner를 in-process 호출하고, 승인은 사용자 /vh 경로에서 수집한다.

## 2. 책임과 소유권

| 소유자 | 책임 | 금지되는 월권 |
| --- | --- | --- |
| Veyrix | 스킬 catalog/profile/add-on, Git source pin/cache, materialization, lock/receipt, owned link, static audit | Harness가 이를 재작성/repair/upgrade하지 않음 |
| Host | 모델·인증·대화·도구·native 승인·실행 루프·세션·compaction·subagent | Core가 provider/대화 저장소/서브에이전트 관리기를 만들지 않음 |
| Harness Core | 작업 계약, 판정 가능한 정책, gate와 evidence의 연결, 상태 전이 | 직접 application edit, 임의 shell 실행, 승인 추정 없음 |
| Verifier Runner | 신뢰된 등록 gate의 제한된 subprocess 실행과 실제 결과 수집 | 모델이 임의 command/argv/env를 주입하지 못함 |
| Domain Pack | 작업별 입력·산출물·검증·참조 | 실행 루프, 권한 부여, provider 선택, 전역 설정 변경 없음 |
| Stack Binding | 프로젝트의 실제 도구·버전·명령·검사 입력 경로 | 스택 추정으로 도구 설치/테스트 교체하지 않음 |
| 사용자/조직 | 정책·프로젝트 설정·작업 승인·면제·승격 | AI가 자기 승인자로 기록될 수 없음 |
| 후보 저장소 maintainer | skill source Git 기여 승인 | installed skill 직접 변경 없음 |

### 2.1 파일 소유권

- `veyrix.yml`, `veyrix.lock.json`, `.agents/veyrix/**`, `.agents/skills/**`, Veyrix owned host aliases/prompts: 기존 소유자 유지. Harness는 읽기만 한다.
- `.veyrix-harness/config.json`: 사용자가 승인해 추가하는 프로젝트 설정. 생성·변경은 명시적 작업이다.
- `AGENTS.md`, `CLAUDE.md`, `.pi/settings.json`, `.claude/settings.json`, `.zcode/**` 설정: 사용자/호스트 소유. 자동 병합하지 않는다.
- Harness package/plugin 설치: 사용자가 호스트의 설치 기능으로 선택한다. Veyrix 설치와 분리한다.
- task 상태·evidence·approval: 프로젝트 밖의 private Harness state directory. 기본적으로 Git 추적하지 않는다.
- report/proposal 산출물: 계약의 허용된 output 경로에만 export한다.
- 스킬 후보: Phase 4 engine 소유 private candidates. 모델은 bounded 구조화 초안만 제출하며 일반 file write로 state를 수정하지 않는다. 승인 내용은 user-owned 프로젝트 경로로 patch export하거나 catalog 기여 패키지로 export한다.

검증 runner와 후보 writer도 이 소유권 규칙의 예외가 아니다. 관리 경로의 alias를 통해 쓰는 것도 같은 위반이다.

## 3. 요청된 코어 기능의 축소·통합 판단

복잡도/유지비는 상대적 예상치다. 구현 측정값이 아니다.

| 기능 | 필요성과 책임 | 기존 중복 | 복잡도 / 유지비 | 결정 |
| --- | --- | --- | --- | --- |
| Task Contract | 목표·scope·결과·gate의 고정 | 호스트 대화만으로 증거 연결 부족 | 낮음 / 낮음 | **MVP**, task 모듈 |
| Task Router | 명시 gate 선택과 최소 기준 결합 | 모델의 기존 의도 이해 | 낮음 / 낮음 | 별도 router 제거. 계약 resolver의 검증만, 모델 호출 없음 |
| Context Resolver | 필요한 파일/skill 참조와 작은 요약 | 호스트 skill discovery/compaction | 낮음 / 중간 | **task에 통합**, 검색/벡터 DB 없음 |
| Policy Engine | Operation에 대한 범위·모드 판단 | native permission/sandbox | 중간 / 높음 | **MVP**, native 정책을 좁히기만 함 |
| Tool Gateway | 검증 도구 연동 | host tools/MCP/shell | 높음 / 높음 | **범용 gateway 제거**, 제한된 Verifier Runner만 |
| Quality Gate | 필수 검증 결과와 완료 조건 | 프로젝트 tests/CI | 중간 / 중간 | **MVP**, tests를 재작성하지 않음 |
| Evidence Recorder | 실행·상태 지문·검증 freshness | host transcript/CI artifact | 중간 / 중간 | **verification+store에 통합** |
| Task Handoff | 호스트 간 계약/증거 이동 | host resume/ACP | 중간 / 중간 | Phase 5, JSON bundle부터 |
| Workflow Recipe | 반복 workflow 선언 | 기존 host workflow | 중간 / 중간 | Phase 2 이후 수요 확인 전 실행 계층 없음. DAG 엔진 없음 |
| Skill Evolution | 검증 경험→후보→승격 | Hermes/Veyrix | 높음 / 높음 | Phase 4 explicit save부터. 자동 signal은 가치 측정 후, 자동 승인 없음 |

코어가 모델을 호출하는 함수는 없다. 초안 생성 요청은 호스트에게 전달할 작업 자료다. 호스트가 응답하지 않으면 candidate는 pending 상태로 남는다.

## 4. 모듈과 의존성

```text
types/schema
    ↑
core/task ──→ core/policy
    └──────→ core/verification
                 ↑
      ports: Store / Clock / SnapshotReader
                 ↑
infra/file-store, snapshot, verifier-runner, veyrix-bridge
                 ↑
cli / adapters/pi / adapters/claude-code / ...
```

- core는 Node process/env/global state에 직접 의존하지 않는다. 입력→결정의 순수 함수 위주다.
- Pi 통합은 도구/사용자 명령/승인 transport/event normalization을 core에 연결한다. 정책은 복사하지 않는다. 중립 Operation/Decision을 유지하되 범용 HostAdapter 인터페이스는 두 번째 host 때 추출한다.
- runner는 core로부터 승인된 실행 plan을 받는다. raw model string을 subprocess에 넘기지 않는다.
- pack은 code import가 아니라 JSON data다. 실행 가능한 plugin pack API는 후순위다.
- store는 짧은 mutex 아래 state commit과 작은 감사 event를 기록한다. state가 계산 상태의 권위이며 journal replay/hash chain은 없다. 실행 예약은 dispatch 전 durable state에 남긴다.
- `evolution`은 verification/schema와 후속 catalog bridge에 의존하며, core는 evolution에 의존하지 않는다. 외부 catalog/deployment 상태는 증거가 있는 관찰로만 연결한다.
- host SDK 타입은 해당 adapter 경계 안에만 둔다. `TaskContract`에 Pi/Claude class를 넣지 않는다.

### 4.1 프로젝트 디렉터리 제안

아래는 **향후 구현 구조**이며 이번 단계에서 생성하지 않는다.

```text
veyrix-harness/
  VISION.md
  BENCHMARK.md
  ARCHITECTURE.md
  SPECIFICATION.md
  IMPLEMENTATION_PLAN.md
  package.json
  schemas/
    config.schema.json
    task.schema.json
    pack.schema.json                     # Phase 2 이후
    evidence.schema.json
    candidate.schema.json                 # Phase 4
  src/
    core/
      task.ts                            # contract, selection, reducer
      policy.ts                          # pure decision
      verification.ts                    # gate + freshness + completion
      types.ts
    infra/
      file-store.ts
      snapshot.ts
      verifier-runner.ts
      veyrix-bridge.ts                    # MVP: protected roots/receipt; CLI는 후속
    adapters/
      types.ts                           # 중립 Operation/Decision; 공통 adapter는 Phase 3
      pi.ts
      hook-cli.ts                        # Phase 3: host-specific serializers
      claude-code.ts
      codex.ts
      zcode.ts
      antigravity.ts
    cli.ts
    evolution/                           # Phase 4, not an MVP dependency
  packs/
    coding/pack.json                     # Phase 2 이후
    qa/pack.json                         # MVP는 직접 gate config
    uiux-audit/pack.json                  # Phase 2
  fixtures/
    workspaces/
    host-events/
    evidence/
  tests/
    contract.test.ts
    policy.test.ts
    freshness.test.ts
    runner.test.ts
    ownership.test.ts
    adapters/
  docs/compatibility/                     # versioned runtime certification records
```

초기 한 npm package로 배포하되 호스트 전용 entrypoint를 나눈다. 두 번째 호스트를 실제 구현한 뒤 독립 버전 수명주기가 필요한 경우에만 package 분리를 검토한다.

### 4.2 로컬 저장 구조

```text
$XDG_STATE_HOME/veyrix-harness/            # 미설정: ~/.local/state/veyrix-harness
  workspaces/<workspace-id>/
    binding.json                         # 실제 worktree identity
    lease.json                           # task/session/단조 epoch
    store.lock/                          # 짧은 process-identity mutex
    tasks/<task-id>/
      contracts/<revision>.json          # 불변 intent
      configs/<digest>.json              # 승인 실행 정의
      admissions/<id>.json               # session/config/capability 결합
      state.json                         # 계산 상태 권위, 예약/barrier/예산 포함
      events.jsonl                       # inline typed audit, replay 안 함
      approvals/*.json
      waivers/*.json
      snapshots/<id>.json                # domain/inventory와 지문
      evidence/*.json                    # 불변 관찰; freshness는 view
      artifacts/<sha256>                 # scrub된 결과
  candidates/<candidate-id>/             # Phase 4 engine 소유; host write 금지
```

불변 object→audit append→state replace/flush 순서다. state 이후 미commit event를 replay하지 않는다. event gaps/참조 누락/부분 lease commit은 fail closed한다. contract baseline은 task 최초 상태로 고정하고 revision/resume에서 리셋하지 않는다.

MVP는 POSIX 0700/0600과 실제 시험한 local filesystem만 지원한다. 현재 환경은 WSL2 Linux-side filesystem이므로 일반 Linux와 동일 인증으로 취급하지 않는다. Windows mount/ACL/NFS/shared drive는 미시험이면 unsupported다. XDG state가 skill discovery root나 프로젝트 보호 영역을 가리키면 거부한다.

workspace는 repository URL이 아니라 실제 worktree에 결합한다. root 이동은 명시적 rebind다. lease는 긴 task 소유권, store.lock은 짧은 commit mutex, verification barrier는 in-flight mutation을 막는 task 상태다. 서로 대체하지 않는다. 상세 takeover/복구는 SPEC §13을 따른다.

## 5. Veyrix 연동 — 변경 없는 경계

### 5.1 재사용하는 공개 표면

Phase 1B는 알려진 Veyrix 보호 경로/owned alias 및 manifest·lock·receipt의 읽기 전용 연결만 구현한다. 보호 identity를 확인할 수 없으면 쓰기를 거부한다. **CLI bridge는 Phase 2 이후 실제 skill 진단 수요가 있을 때** 추가하며 초기 호환 fixture는 CLI 0.3.0으로 한정한다. 아래 CLI 흐름은 그 후속 구현 계약이다.

1. `veyrix --version`과 `veyrix hosts`로 설치된 CLI의 정적 능력을 확인한다.
2. 프로젝트가 Veyrix-managed이면 manifest/lock/receipt를 **읽기 전용**으로 연결한다.
3. 필요할 때 `veyrix --project <root> --offline info`와 `doctor` 결과를 읽는다.
4. cache miss는 `UNAVAILABLE/OFFLINE_MISS`다. 네트워크가 허용되지 않았으면 자동 fetch/audit 전환을 하지 않는다.
5. host discovery/사용 가능성은 adapter가 따로 확인한다. Veyrix의 `host_runtime: NOT_RUN`을 유지한다.

출력 JSON은 실용적 integration 경계이지만 영구 안정화된 RPC라고 가정하지 않는다. known version allowlist와 golden output fixture를 둔다. CLI 미설치/구버전이면 스킬 관련 기능만 unavailable로 두며 계약/검증 core는 실행할 수 있다.

### 5.2 반복 검사의 비용

매 tool call마다 `veyrix audit`를 실행하지 않는다. task admission에서 manifest/lock/receipt digest를 묶고, 후속 CLI bridge를 사용하는 경우에만 CLI version을 함께 기록한다. 파일 변화나 재개 시 다시 확인한다. 이 cache는 “스킬 실제 사용” 증거가 아니다. 관리 스킬이 변경되면 해당 스킬 사용을 보류하고 기존 Veyrix 진단 절차를 안내한다. Harness가 repair하지 않는다.

### 5.3 새 스킬 등록의 실제 한계

현재 Veyrix에는 `register`, `publish`, 여러 source를 조합하는 overlay API가 없다.

**권장 경로**:

```text
후보 패키지
 → 사용자 검토/승인
 → 명시적으로 지정한 Veyrix catalog fork/기여 브랜치에 대한 변경안
 → maintainer의 출처·license·inventory·선택 정의 검토
 → Veyrix의 기존 catalog check/CLI fixture
 → maintainer merge 및 full SHA 확보
 → 사용자의 별도 update preview/apply + add-on 선택
 → sync/audit + 해당 host의 실제 discovery 확인
```

Harness는 기본적으로 patch/PR 설명/metadata 초안을 **export**할 뿐이다. commit/push/PR/merge는 추가 명시 승인 없이는 하지 않는다. catalog 스키마가 저작 유형을 명확히 표현하지 못하면 maintainer 정책 결정 전 `PROMOTION_BLOCKED`로 둔다. 임의 `intake.kind`를 만들거나 preserved upstream으로 위장하지 않는다.

프로젝트 전용 경험은 private 후보로 검증·승인한 뒤 사용자 소유 경로에 대한 patch로 export한다. 별도 적용 승인 후 다음 task에서 명시적으로 읽는 자료이며 native skill 설치/자동 discovery로 부르지 않는다. 공통 Veyrix 저장소에 자동 게시하지 않는다. 별도 private Veyrix source를 사용하려면 기존 source migration 제한을 포함한 명시적 운영 결정을 해야 한다. 두 source를 Harness가 몰래 합치지 않는다.

## 6. 실행 제어 — 강제 수준은 기능별이다

### 6.1 세 종류의 책임

1. **지침**: 스킬/작업 요약. 모델이 따르도록 돕지만 실행 차단 보장이 없다.
2. **관찰/호출 preflight**: 검증된 이벤트 경로에서 Operation을 받아 차단한다. 해당 tool path에만 강제된다.
3. **격리**: OS 파일/프로세스/네트워크 경계와 credential scope. 호스트 또는 기존 외부 sandbox가 제공한다.

`preflight`는 `isolated`의 동의어가 아니다. Hook 오류를 호스트가 무시하거나, hook 이후 입력을 바꾸는 다른 확장이 있으면 승인 인자 결합이 깨질 수 있다. task admission에서 호스트 버전·확장 구성·호출 경로 coverage를 확인하고 필수 보장을 충족하지 못하면 거부한다.

### 6.2 초기 Pi 운영 프로파일

- Phase 1A에서 **Pi CLI 1.4.0**과 **Pi Web 0.16.0 / 중첩 Pi 1.5.2**를 별도 인증한다. 각 frontend의 최소 확장/실제 사용자 profile을 따로 기록하며 자동 업그레이드·설정 변경은 없다.
- preflight는 인증한 native path·tool schema·final-input-binding 경로에만 부여한다. settings 목록이나 hook 존재만으로 certification하지 않는다. 실제 로드 구성/순서가 불명이면 unknown이다.
- native 경로를 exact supported subset으로 제한한다. @/~, fuzzy read fallback, Unicode 변형을 조용히 정규 상대 경로로 판단하지 않는다.
- opaque exec/unknown/MCP/delegate는 MVP deny. optional subagents의 acceptance gate를 동시에 완료 authority로 쓰지 않는다.
- 승인된 project command는 고정 gate로만 실행한다. **runner 내부 코드의 파일/네트워크/credential 권한은 격리 없으면 advisory**다. host-call preflight와 구분해 보고한다.
- secret 비접근/read-only/무네트워크가 필수면 runner까지 지원하는 backend 없이는 BLOCKED다. scrub와 shell:false는 격리가 아니다.
- reload/tool inventory/config 변경은 admission을 무효화한다. terminal input drift 검사는 탐지이며 사전 차단 증거가 아니다.

actual user profile에서 보장이 불충분하면 명시적 report-only/verifier-only로 축소한다. requiredControls가 있는 task를 조용히 저보장으로 실행하지 않는다. 외부 에디터·다른 확장의 직접 Node I/O·subprocess를 전면 통제하는 플랫폼은 만들지 않는다.

## 7. 검증 실행기의 제한된 정당성

“도구 실행 재구현 금지”는 테스트 종료 코드와 대상 지문을 신뢰할 수 있게 수집하는 최소 실행기까지 금지한다는 뜻이 아니다.

Verifier Runner는 다음만 수행한다.

- 사용자가 지정한 gate ID → frozen `CommandSpec` 조회.
- `spawn(executable, argv, {shell:false, cwd, env})` 또는 동일한 보장을 제공하는 기존 호스트 실행 backend.
- timeout/cancel, bounded stdout/stderr, exit/signal, artifact hash 기록.
- task 전체 snapshot domain의 전후 지문 확인, parser로 결과 판정. Git 경로 열거+실제 bytes hash이며 ignored 실행 입력은 명시적으로 포함/환경 결합한다. 승인 generated output만 제외한다.

임의 셸 문법 해석, 패키지 설치, 테스트 명령 추론, 자동 수정, 모델 callback은 없다. `npm`, Python, Gradle 같은 runner는 내부에서 임의 코드를 실행할 수 있다. argv 방식은 셸 주입을 줄일 뿐 sandbox가 아니다. network denied/secret isolation이 필수라면 검증된 backend가 없을 때 실행하지 않는다.

기존 CI 결과 import는 별도 evidence origin이며 runner result로 위장하지 않는다. CI commit/checkout/환경/필수 gate와 현재 dirty worktree의 일치가 입증되지 않으면 fresh pass로 인정하지 않는다.

## 8. 데이터·제어 흐름

### 8.1 정상 및 red→green

```text
vh_task propose → core가 minimum gates를 결합한 draft
 → 사용자 /vh start의 한 요약 승인
 → immutable Contract + ContractApproval
 → host/frontend/config/capability + workspace Admission, 고정 baseline
 → lease 획득, RUNNING
 → native tool input→실제 identity→policy→예약 commit→host 실행→terminal
 → vh_verify: mutation 예약 종료 확인→barrier→snapshot
 → frozen command→structured result→snapshot→불변 evidence commit
 → scrub한 최대 4 KiB 실패 발췌 또는 통과 요약→barrier 해제
 → 실패하면 같은 RUNNING 안에서 수정/재검증
 → vh_task finish: current freshness + minimum criteria + scope-check
 → COMPLETED(VERIFIED 또는 ACCEPTED_WITH_LIMITATIONS)
```

VERIFYING 상태와 정상 반복의 추가 one-shot 승인은 없다. 예산은 task 전체 누적이며 소진하면 BLOCKED(BUDGET)다. 확대는 새 계약 승인, session 재개는 새 admission이지만 최초 baseline은 유지한다.

### 8.2 소유권과 중단

Pi active lease에서 operator CLI verify/start는 TASK_BUSY, status는 읽기 가능하다. 짧은 mutex를 승인 UI나 subprocess 대기 동안 잡지 않는다. 동일 턴 edit/verify는 barrier/예약으로 경합을 막고 진행 불가하면 BUSY를 반환한다.

owner 종료와 실행 부재가 확인된 로컬 중단은 재snapshot→command evidence stale→scope-check→새 admission으로 복구한다. 살아 있을 수 있는 writer/runner는 reconciliation이며 epoch만 증가시켜 뒤늦은 OS write를 막았다고 하지 않는다. journal은 audit이며 재실행·재생을 하지 않는다.

### 8.3 사용자 변경

baseline 대비 귀속 불명 diff는 operator의 exact-diff acknowledgment로 구분할 수 있다. baseline은 보존하고 검증은 stale 처리한다. 보호 경로/managed drift는 이를 이용해 면제하지 않는다. application reset/clean은 복구 기능이 아니다.

## 9. 기술 선택

| 선택 | 권장 여부 | 이유 |
| --- | --- | --- |
| TypeScript + Node.js 24 LTS | **권장** | 초기 Pi TS extension과 같은 런타임, stdio/JSON/파일/프로세스에 충분. 모델 SDK 불필요 |
| Python 공통 코어 | 제외 | Veyrix와 언어는 같지만 Pi에 bridge 프로세스·별도 배포를 추가. 기존 Python CLI는 그대로 호출하면 됨 |
| Rust/Go core | 보류 | native 배포/강한 OS 통제가 제품 핵심이 될 때 재평가. 현재는 adapter 개발비와 binding 비용이 큼 |
| Bun 전용 runtime | 제외 | gstack runtime을 도입하지 않음. Pi/일반 Node와 두 runtime을 요구할 이유가 없음 |
| JSON + JSON Schema 2020-12 | **권장** | 비실행 설정, host-neutral payload, 언어 간 교환. Ajv로 validation |
| YAML/JSONC config | 초기 제외 | 사용자 설정 하나를 위해 파서·병합·주석 보존 복잡도를 늘리지 않음 |
| `node:test`, Node built-ins | **권장** | 소형 CLI/core/fixture 검증에 충분. 추가 test framework를 초기 필수로 두지 않음 |
| SQLite/LangGraph/Pi Durable | 초기 제외 | 단일 writer·짧은 작업은 JSON state로 충분 |
| MCP server | Phase 5 선택 | 외부 CLI 호출이 불편한 host에 verifier/report 표면만 노출. global enforcement 수단이 아님 |

Node 24는 프로젝트의 초기 지원선 제안이다. Pi의 최소 요구 버전보다 높다는 점을 명시한다. 구현 시 exact dependency/lock과 지원 patch version을 고정하고 시험한다. 현재 문서 작성 중에는 설치하지 않았다.

스키마가 데이터 계약의 권위다. TypeScript 타입 생성은 build-time 선택이며 runtime validator와 fixture의 일치를 테스트한다. adapter가 host SDK 타입을 직접 core로 전파하지 않는다.

## 10. 컨텍스트·호출·성능 예산

- 기본 추가 모델 호출: 0. host가 사용자의 원래 작업을 처리하는 호출은 계속 존재한다.
- 별도 router 없이 task mode·직접 gate ID를 검증한다. ambiguous 요청은 한 번 확인한다.
- core는 전체 스킬 본문을 수집하지 않는다. `skillId + pin + path + 필요 이유`를 전달하고 호스트가 허용된 경로로 읽는다.
- host가 이미 로드한 AGENTS/skills/tool schema를 prompt에 중복 삽입하지 않는다.
- dependency/stack discovery는 제안용 evidence다. Veyrix profile이나 test runner를 자동 변경하지 않는다.
- 동일 task/contract/admission/domain/config/gate/environment 지문의 결과만 재사용한다. 시간이나 Git clean 표기만으로 cache를 신뢰하지 않는다.
- snapshot은 admission/검증 전후/완료/재개에서 수행한다. Git의 tracked+untracked non-ignored 및 explicit extraInputs의 실제 bytes를 검사한다. index/stat cache 최적화나 gate별 축소는 MVP 밖이다.
- 일부 dependency 영향만 검사하는 최적화는 MVP 다음이다. 초기에는 변경 후 관련 필수 gate를 넓게 stale 처리한다.
- 전체 host input/output/cache 사용량·턴·거부 재시도·end-to-end 시간·승인 종류별 횟수를 같은 acceptance baseline과 비교한다. 미관측은 UNKNOWN이며 추가 client 호출 0을 총 비용 절감으로 부르지 않는다. 요약/도구 집합의 매 턴 변경을 피하고 cache invalidation을 측정한다.

## 11. 주요 ADR

| ID | 결정 | 이유와 재검토 조건 |
| --- | --- | --- |
| ADR-01 | Veyrix와 별도 저장소 | 관리 도구의 소유권/호환성 유지. Veyrix가 실행 플랫폼으로 바뀌지 않는 한 유지 |
| ADR-02 | 한 package, 세 core 책임; 직접 gate부터 | 작은 실제 사용 사례로 검증. 독립 release 수요가 생길 때만 분리 |
| ADR-03 | model-free core | 구독/모델 독립성과 비용. 외부 모델 호출은 영구적으로 선택 기능 |
| ADR-04 | 일반 tool gateway 제거 | 호스트와 중복. 신규 도구는 기존 CLI/MCP를 사용 |
| ADR-05 | 기능별 capability와 assurance | host 전체에 단일 supported=true 금지 |
| ADR-06 | command 결과 + 코드/환경 지문 | exit 0/모델 주장만으로 성공 처리하지 않음 |
| ADR-07 | 후보 격리와 수동 promotion | Hermes의 절차 기억은 채택하되 Veyrix ownership을 침범하지 않음 |
| ADR-08 | replay-unsafe 기본 | 작업 중단이 외부 effect 취소를 의미하지 않음 |
| ADR-09 | 기본 local JSON storage | daemon/DB 없이 실용성 검증. 다중 writer/원격 협업이 검증되면 재평가 |
| ADR-10 | Apply는 MVP 밖 | 운영 자격증명·격리·idempotency·native approval을 검증하기 전 일반화하지 않음 |

가장 큰 미해결 리스크는 “모든 호스트를 지원하는가”가 아니라 **각 호스트의 실제 실행 경로와 hook 실패 동작을 얼마만큼 검증할 수 있는가**다. 구체적인 인증 fixture와 단계 진입 조건은 [구현 계획](IMPLEMENTATION_PLAN.md)에 정의한다.
