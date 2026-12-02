# Veyrix Harness — 독립 아키텍처 크로스체크 (Opus)

> 검토일: 2026-11-14. 대상: VISION / ARCHITECTURE / SPECIFICATION / IMPLEMENTATION_PLAN / BENCHMARK, 그 뒤 Astra의 REVIEW.md.
> 원본 설계 문서는 수정하지 않았다. 산출물은 이 파일 하나다.
> **판정: Phase 1A 착수 가능(조건 3개). Phase 1B는 아래 "반드시 수정" 7개 항목을 확정하기 전 착수 불가.**

## 0. 근거 수준과 수행한 확인

| 표기 | 의미 |
| --- | --- |
| **VERIFIED** | 이번 검토에서 설치된 소스·문서·설정을 직접 읽어 확인한 사실 |
| **DOC** | 공식/upstream 문서 본문 확인 |
| **INFERENCE** | 설계 문서로부터 도출한 실패 시나리오. 런타임 재현 아님 |
| **PROPOSAL** | 최소 수정 제안 |

직접 확인한 것 (모두 읽기 전용, 설치·실행·설정 변경 없음):

- Pi 로컬 설치: PATH의 `pi` → `@earendil-works/pi-coding-agent@1.4.0`. 1.5.2는 `@agegr/pi-web@0.16.0` 하위의 중첩 사본으로만 존재. npm 최신은 1.5.2.
- Pi 1.4.0 `docs/extensions.md`, `docs/codemode.md`, `docs/security.md`, `docs/cli.md`, `docs/settings.md`, `dist/core/extensions/types.d.ts`, `runner.js`(`emitToolCall`, `emitUserBash`), `dist/core/tools/path-utils.js`, `dist/utils/paths.js`.
- Pi 1.5.2 upstream `packages/coding-agent/docs/extensions.md` @ `827383a`(설계 기준 커밋)을 GitHub에서 읽어 핵심 hook 의미가 1.4.0과 같은지 대조.
- 사용자의 실제 Pi 설정 `~/.pi/agent/settings.json`의 `packages` 7개, 그중 tool_call handler·subprocess spawn 존재 여부를 grep으로 확인.
- `pi-subagents@0.78.0` `docs/tool-reference.md`의 Acceptance gates 절.
- `../veyrix` HEAD `9402904`, CLI의 `--project/--offline/info/doctor/hosts`, 관리 파일명, `LINK_ROOTS`, unowned 파일 검사.

실행하지 않은 것: Harness 구현·테스트, Pi 런타임 probe, 다른 호스트. 모든 런타임 결론은 Phase 1A 대상이다.

---

## 1. 전체 평가와 핵심 결론

**방향은 옳고 경계 설정은 이 분야 설계 중 상위권이다.** "에이전트를 다시 만들지 않는다", model-free core, 범용 gateway 제거, preflight ≠ isolation, Veyrix 읽기 전용, export-first evolution은 그대로 유지해야 한다.

다만 **제품이 존재하는 이유인 두 흐름이 문서만으로는 구현할 수 없다.**

1. **"증거가 최신일 때만 완료"** — freshness의 판정 범위(snapshot domain)가 문서 안에서 두 가지로 정의되어 있다. 예제 설정을 그대로 따르면 *거짓 VERIFIED*가, 보수적으로 해석하면 *영원히 VERIFIED 불가*가 나온다(O-01).
2. **"Pi 안에서 계약→수정→검증→완료"** — Pi 쪽 진입점(모델이 부르는 도구, 사용자 전용 명령, 승인 채널, 실패 결과 전달)이 정의되지 않았다. 게다가 테스트가 실패하면 모델이 원인을 읽을 수 없는 구조라 수정 루프가 끊긴다(O-02).

그 밖의 구조적 문제는 세 묶음이다.

- **상태·승인 모델이 실제 작업 루프와 맞지 않는다.** 실패 후 계속하려면 사용자 허락이 필요하고, 5회 실행하면 FAILED로 끝난다(O-03). 계약에 세션 ID가 들어 있어 Pi를 재시작하면 모든 호출이 deny된다(O-05). 가장 중요한 계약 승인은 레코드 타입이 없고, 트리거가 없는 operation 승인은 상세하게 설계되어 있다(O-06).
- **보안 주장이 실제 강제 범위보다 넓다.** Modify 범위의 테스트 파일에 쓰고 verify를 부르면 임의 코드 실행과 denyRead 우회가 된다(O-09). Pi의 경로 문법(`@`, `~`, 유니코드 변형)을 따라 하지 않으면 `.env`를 읽을 수 있다(O-08). 사용자의 실제 Pi 프로파일은 tool_call handler를 가진 서드파티 확장을 함께 로드한다(O-10).
- **MVP가 무겁다.** Domain Pack·Stack Binding·Recipe·trustedVerifierIds가 명령 하나를 다섯 곳에서 가리키고(O-16), 호스트 하나만 있는 단계에서 5개 호스트용 adapter 인터페이스를 고정하며(O-17), 로컬 편집에 외부 effect용 reconciliation 장치를 적용한다(O-12).

**Phase 1A는 지금 시작해도 된다.** 1A는 바로 이런 불확실성을 줄이는 spike다. **Phase 1B 전에는** O-01, O-02, O-03, O-05, O-06, O-07, O-08을 명세로 확정해야 한다(§7).

---

## 2. 유지해야 할 좋은 설계 결정

| 결정 | 위치 | 유지 이유 |
| --- | --- | --- |
| 자체 실행 루프·모델 호출 없음 (ADR-03) | ARCH §3, §11 | 구독 환경의 비용 통제와 호스트 중복 제거의 핵심 |
| 범용 Tool Gateway 제거, Verifier Runner만 유지 | ARCH §7, ADR-04 | runner는 증거 수집에 필요한 최소 실행기라는 정당화가 정확함 |
| `advisory / preflight / isolated` 구분, host 전체 boolean 금지 | SPEC §1.1, §8.1 | 강제 수준을 과장하지 않는 장치. 유지하되 O-09처럼 실제 계산에 반영해야 함 |
| exit 0 ≠ pass, 0 tests ≠ pass, STATIC ≠ ACTUAL_PASS | SPEC §1.1, §10.3 | 거짓 완료 방지의 핵심 규칙 |
| `ACTUAL_PASS + STALE` 보존(덮어쓰지 않음) | SPEC §1.1 | 감사 가능성 |
| waiver 결과를 `ACCEPTED_WITH_LIMITATIONS`로 분리 | SPEC §10.4 | 면제가 pass로 보이지 않음 |
| `shell:false` 고정 argv, 모델 입력은 `taskId + gateIds`만 | SPEC §9.2 | 셸 주입 경로 제거 |
| 설치·다운로드·자동 수정 금지 | SPEC §9.2, §14 | 소유권 원칙과 일관 |
| Veyrix 읽기 전용, register API를 가정하지 않음 | ARCH §5, SPEC §15.8 | 소스로 확인됨(VERIFIED: register/overlay 없음) |
| 후보 스킬은 discovery root 밖, 생성·승인·등록·설치 분리 | ARCH ADR-07 | Hermes의 fail-open 경로를 들여오지 않음 |
| Phase 1A spike를 코어 개발보다 먼저 | PLAN §1 | 순서가 옳음 |
| DB·daemon·벡터 DB·LangGraph 제외 | ARCH §9 | 단일 writer, 짧은 작업에 충분 |

---

## 3. 발견된 결함과 심각도

심각도 기준. **Critical**: 제품의 핵심 주장(거짓 완료 방지, Pi 안의 정상 흐름)이 구현 불가이거나 반대로 동작함. **High**: 정상·실패 흐름이 막히거나 보안 주장이 과장됨. **Medium**: 복잡도·사용성·확장성 문제. **Low**: 정확성·정리.

`[신규]`는 Astra가 다루지 않은 항목, `[R#]`은 Astra와 겹치는 항목이다.

| ID | 심각도 | 제목 | Astra |
| --- | --- | --- | --- |
| O-01 | **Critical** | freshness 판정 범위가 두 가지로 정의됨 → 거짓 VERIFIED 또는 VERIFIED 불가 | 신규 |
| O-02 | **Critical** | Pi 쪽 진입점 전체 미정의 + 실패 원인을 모델이 읽을 수 없음 | R1 확장 |
| O-03 | High | VERIFYING 단계가 red→green 반복을 막고, 예산 소진 시 FAILED | 신규 |
| O-04 | High | lease / 저장 mutex / barrier 혼동, stale lock 해제 경로 없음 | R2 |
| O-05 | High | 승인 대상(intent)과 런타임 결합(session, baseline)이 한 불변 객체에 섞임 | 신규 |
| O-06 | High | 승인 모델 역전: 계약 승인은 레코드가 없고, operation 승인은 트리거가 없음 | R4·R6 확장 |
| O-07 | High | 모델이 초안을 쓰는 계약 필드로 완료 조건을 약화할 수 있음 | 신규 |
| O-08 | High | Pi 경로 문법(`@`, `~`, 유니코드 변형)과 정규화가 어긋나 denyRead 우회 | 신규 |
| O-09 | High | write + verify = 임의 코드 실행. 보장 수준 표기가 이를 반영하지 않음 | 신규 |
| O-10 | High | 최종 입력 결합과 확장 구성을 판정할 수 없음. 실제 프로파일에 위험 확장 존재 | 일부 신규 |
| O-11 | Medium | scope-check가 사용자 동시 편집을 구분하지 못해 작업이 영구 정지 | 신규 |
| O-12 | Medium | 로컬 Phase에 journal·reconciliation 장치 과잉, 파일 기록 순서 미정 | R3과 방향 다름 |
| O-13 | Medium | 불변 레코드(integrityDigest)에 바뀌는 필드(freshness, consumedBy) 저장 | 신규 |
| O-14 | Medium | 임시 HOME / env allowlist가 실제 스택을 깨고, 격리 효과도 없음 | 신규 |
| O-15 | Medium | parser 모델: exit-code 계열 gate 미정의, stdout 파싱 의존 | R5 확장 |
| O-16 | Medium | Pack / Stack Binding / Recipe / trustedVerifierIds 다중 간접 | 신규 |
| O-17 | Medium | 두 번째 호스트 전에 HostAdapter와 capability 어휘를 고정 | 신규 |
| O-18 | Medium | 프롬프트 캐시 무효화와 거부 재시도 비용이 비용 모델에 없음 | R10 확장 |
| O-19 | Medium | 사용 중인 pi-subagents의 acceptance gate와 기능 중복, BENCHMARK 누락 | 신규 |
| O-20 | Medium | Phase 4 상태 머신이 Harness가 관찰할 수 있는 범위를 넘고, project lesson은 쓸 곳이 없음 | R8·R9와 해법 다름 |
| O-21 | Low | Pi 버전 사실 불일치 (PATH의 pi는 1.4.0) | R7 보완 |
| O-22 | Low | 실행 파일 digest를 매 실행마다 재확인하는 비용 대비 효용이 낮음 | 신규 |
| O-23 | Low | event hash chain이 위협 모델상 효용 없음 | 신규 |

### O-01 [Critical] freshness 판정 범위가 두 가지로 정의되어 있다

- **위치:** SPEC §2.1 `gates.unit-cart.inputs`(src, test, package.json, lock만 포함), §2.2 "inputs가 부족하면 workspace-wide로 확대하거나 UNKNOWN", §10.2 "검증 전후 digest가 달라지면 fresh 근거 불가" 및 "소스 변경 후 필수 gate를 보수적으로 stale", §10.3 #5·#8, ARCH §10, PLAN T10/T11, Phase 1 fixture는 `node --test` 하나.
- **모순:** freshness가 (a) gate별로 선언한 input set 기준인지, (b) "소스 변경" 전체 기준인지 정해져 있지 않다. 선언한 inputs가 부족한지 판단할 방법도 없다.
- **실패 시나리오 A — 거짓 VERIFIED (INFERENCE):** `test/cart.test.mjs`가 `src/cart.mjs`를 import하고, 이것이 다시 `lib/money.mjs`를 import한다. `lib`는 inputs에 없다. 모델이 `lib/money.mjs`를 고친다(그 경로가 modify scope에 있는 경우). input set digest가 그대로라 이전 pass가 FRESH로 남고 finish가 VERIFIED를 기록한다. `tsconfig.json`, `vitest.config.*`, `.env.test`, monorepo 형제 패키지도 같은 경로로 빠진다.
- **실패 시나리오 B — 영원히 VERIFIED 불가 (INFERENCE):** 보수적으로 workspace 전체(ignored 포함)를 snapshot한다. Gradle(`build/`, `.gradle/`), Jest(`node_modules/.cache`), pytest(`__pycache__`, `.pytest_cache`), coverage가 실행 중 worktree에 파일을 쓴다. 전후 digest가 달라져 모든 실행이 근거에서 제외된다. Phase 1 fixture인 `node --test`는 아무것도 쓰지 않으므로 수용 테스트가 이를 잡지 못하고, Phase 2나 실제 프로젝트에서 처음 터진다.
- **영향:** 제품의 핵심 가치(VISION §2-3, §6 "증거 없이 완료되는 부정 fixture 0건")가 정반대로 동작한다.
- **최소 수정 (PROPOSAL):**
  1. MVP의 snapshot domain을 **Git의 시각 하나로 고정**한다. tracked 파일(index blob, dirty면 worktree 내용 hash) + untracked non-ignored 파일(`git ls-files -co --exclude-standard -z`). hash는 dirty·untracked 파일만 직접 계산하므로 비용은 대략 `git status` 수준이다.
  2. `skip-worktree`, `assume-unchanged`, dirty submodule이 있으면 stability를 `unverified`로 둔다.
  3. **freshness = (worktree digest, config digest, gate spec digest, tool version)이 모두 같음.** 어디든 바뀌면 command evidence 전체가 STALE이다.
  4. ignored 경로의 변화는 전후 비교에서 제외하고 limitation으로만 기록한다. 실행 입력인 ignored 파일(예: `.env.test`)은 `extraInputs`로 명시 선언한다.
  5. gate별 `inputs`로 범위를 좁히는 것은 MVP 이후의 최적화로 미룬다.
  6. fixture 추가: ignored 빌드 디렉터리에 쓰는 runner, inputs에 선언하지 않은 import 파일 수정.

### O-02 [Critical] Pi 쪽 진입점이 정의되지 않았고, 실패 원인이 모델에게 전달되지 않는다

- **위치:** SPEC §8 `HostAdapter`(수동적 변환기: `describe / normalize / encodeDecision / sessionRef / presentApproval?`), §17 CLI(`vh verify`, `vh approve`), §9.2 "위치+digest+짧은 결과만 전달", §2.2 PathRule은 프로젝트 상대 경로만 허용, §7.2-2 Harness state 보호, ARCH §6.2 opaque shell deny.
- **확인된 사실 (VERIFIED, Pi 1.4.0 / DOC 1.5.2):**
  - `pi.registerTool`(모델 호출용), `pi.registerCommand`(사용자의 `/명령`), `ctx.ui.confirm`이 있다.
  - 도구별 `executionMode: "sequential"`이 있다.
  - 1.5.2 문서: "sibling tool calls ... are preflighted sequentially, then executed concurrently."
  - `ctx.hasUI`는 print·JSON 모드에서 false다.
- **실패 시나리오 1:** strict 프로파일에서는 bash가 거부되므로 모델이 `vh verify`를 실행할 수 없다. 계약 초안 생성, 시작, 완료도 부를 표면이 없다.
- **실패 시나리오 2:** verify 도구를 만들더라도, edit과 같은 배치로 호출되면 기본 병렬 실행이라 테스트가 수정 도중의 파일을 대상으로 돈다.
- **실패 시나리오 3 (신규):** 테스트가 실패하면 결과는 "위치+digest"뿐이다. artifact는 `$XDG_STATE_HOME` 아래에 있어 read scope 밖이므로 모델이 읽을 수 없다. 실패한 assertion을 모르니 고칠 수 없다.
- **실패 시나리오 4:** `pi -p`(print 모드)에서는 계약 승인 UI가 없다. RPC 모드에서는 confirm에 클라이언트 프로그램이 응답할 수 있는데, 이 채널을 신뢰할지 정해져 있지 않다.
- **최소 수정 (PROPOSAL)** — Pi 표면 명세 한 절을 추가한다.

  | 표면 | 종류 | 동작 |
  | --- | --- | --- |
  | `harness_propose_contract` | 모델 도구 | 구조화된 초안 → core가 검증 → Harness가 그린 요약을 `ctx.ui.confirm`으로 표시 → `ContractApproval` 기록 |
  | `harness_verify {gateIds}` | 모델 도구, `executionMode:"sequential"` | runner를 in-process로 실행. 결과에 **scrub·상한(예: 4 KiB) 적용한 실패 발췌**(실패 테스트 이름, assertion 메시지 앞부분)를 포함 |
  | `harness_status`, `harness_finish` | 모델 도구 | 읽기 / 완료 predicate 평가. 미충족 목록 반환 |
  | `/vh approve·waive·cancel·resume·takeover` | 사용자 명령 | 모델이 부를 수 없는 operator 경로. CLI는 standalone 전용 |

  `hasUI=false`이면 Modify 계약을 승인할 수 없으므로 BLOCKED다. RPC 채널은 설정에서 명시적으로 신뢰하지 않으면 `advisory`로 둔다.

### O-03 [High] VERIFYING 단계가 정상 반복을 막는다

- **위치:** SPEC §4 전이표("VERIFYING → RUNNING: 권한·예산이 남고 **사용자가 계속 수행을 허용**", "예산 소진 → FAILED"), §2.1 `maxGateRuns: 5`, §9.3.
- **실패 시나리오:** 테스트 실행 → 실패 → 계속하려면 사용자 허락 → 수정 → 재실행을 4번 반복하면 예산 5회가 끝나고 task가 FAILED(종료 상태)가 된다. 새 task, 새 계약, 새 승인이 필요하다. 통과한 뒤 lint를 더 돌리려 해도 VERIFYING에서 RUNNING으로 돌아갈 정상 경로가 없다.
- **영향:** TDD·디버깅 루프에서 매번 사용자 개입이 생긴다. 실사용에서 끄게 되는 가장 흔한 원인이 된다.
- **최소 수정:** 검증을 **RUNNING 안의 operation**으로 바꾼다. barrier는 gate가 실행되는 동안만 유지한다(`activeOperations`로 표현). 실패 후 계속하는 데 허락이 필요 없다. 예산 소진은 `BLOCKED(BUDGET)`이고 사용자가 예산을 올리면 재개한다. FAILED는 사용자가 포기하거나 무결성 오류가 날 때만이다. `maxGateRuns`가 task 단위인지 revision 단위인지도 명시한다.

### O-04 [High] lease, 저장 mutex, barrier가 구분되지 않는다 [R2]

Astra R2에 동의한다. 추가할 점은 세 가지다.

1. SPEC §13.1은 "PID만으로 stale 판단·자동 해제 금지"인데 해제 명령이 없다. Pi가 비정상 종료할 때마다 수동으로 디렉터리를 지워야 한다.
2. **짧은 저장 mutex**는 pid + `/proc/<pid>/stat` 시작 시각 + boot id로 stale을 판단해도 안전하다(수 ms 동안만 보유하므로).
3. **task lease**는 디렉터리 lock이 아니라 `state.json`의 `{holderSession, epoch}` 레코드로 둔다. 모든 전이가 epoch를 비교하도록 해서(fencing token) 늦게 도착한 stale owner의 결과를 거부한다. 넘겨받기는 사용자 확인이 필요한 `/vh takeover`로 한다.

### O-05 [High] 승인 대상과 런타임 결합이 한 불변 객체에 섞여 있다

- **위치:** SPEC §3 `TaskContract`(`hostRef.sessionId`, `admissionRef`, `baselineSnapshotId`, `configDigest`, `workspaceId` 포함), §3.1 #4·#5(불변 revision), §7.2-1(session mismatch이면 deny), §14 "session fork/resume".
- **실패 시나리오:** Pi를 재시작하거나 `/resume`, fork를 하면 sessionId가 바뀐다. policy 1단계가 mismatch로 모든 호출을 deny한다. 해결하려면 새 revision과 재승인이 필요하거나, 구현자가 "불변" 계약을 고치게 된다. 또 revision마다 baseline을 다시 잡으면 rev1에서 생긴 변경(user_bash나 외부 편집 포함)이 rev2의 scope-check에서 사라진다.
- **최소 수정:** `Contract`(goal, scope, mode, gates, acceptance, environment — digest로 승인)와 `Admission`(session, host·확장 구성 digest, capability, config digest)을 분리한다. contract digest와 config digest가 같으면 resume 시 Admission만 다시 만들고 재승인은 하지 않는다. baseline은 첫 admission 기준 **task 단위**로 고정한다.

### O-06 [High] 승인 모델이 거꾸로 되어 있다 [R4·R6 확장]

- **위치:** SPEC §3.1 #4(계약 승인은 "trusted UI에서 수집"이라는 말뿐, 레코드 없음), §7.3 `ApprovalRecord`(operationDigest·singleUse 필수), §7.2 #7(scope 안의 "추가 승인 대상"이 무엇인지 정의 없음), §4 `WAITING_APPROVAL`, §18.C.
- **문제:** 가장 중요한 승인(계약)에는 레코드 타입이 없고, 트리거가 없는 승인(operation)에는 digest·expiry·single-use·preauthorized-policy까지 설계되어 있다. scope 밖은 "계약 변경"으로, scope 안은 allow로 처리되므로 1B에서 operation 승인이 발동할 경우가 없다. 게다가 Phase 3의 hook 호스트는 native `ask`의 결과를 hook에 돌려주지 않는다(INFERENCE, BENCHMARK §5-8의 hook 모델). 따라서 Harness가 `ApprovalRecord`를 만들 수 없고, 이 레코드는 Pi 전용 형태다.
- **최소 수정:** 1B의 결정은 `allow` / `deny(reason: NEEDS_REVISION | PROTECTED | UNSUPPORTED)` 두 가지로 한다. `ContractApproval{contractDigest, configDigest, actor, channel, at}` 레코드를 정의한다. `WAITING_APPROVAL`과 one-shot 승인은 구체적인 트리거(Phase 5 Apply)가 생길 때 도입한다.

### O-07 [High] 모델이 쓴 계약 초안으로 완료 조건을 약화할 수 있다

- **위치:** SPEC §3 `AcceptanceCriterion.allowedStatuses`, `waivable`, §3.1 #1(호스트=모델이 초안 작성), §10.3 #4·#6("runtime test criterion"을 구분하는 타입 필드 없음), 빈 `acceptance`에 대한 규칙 없음.
- **실패 시나리오:** 모델이 `allowedStatuses: ["STATIC","NOT_RUN"]`, `waivable: true`로 초안을 쓰고, 사용자가 확인창을 훑고 승인한다. finish는 이 기준이 runtime test인지 판별할 수 없으므로 아무것도 실행하지 않고 VERIFIED가 된다. `acceptance: []`이면 "모든 기준 충족"이 공허하게 참이 된다.
- **최소 수정:** 계약에서 `allowedStatuses`를 제거하고 gate 종류에서 도출한다(command → ACTUAL_PASS). `waivable`은 프로젝트 config가 gate별로 정한다. modify 모드는 gate 하나 이상인 기준이 최소 1개 있어야 하고, built-in scope-check는 항상 필수다. 승인 화면은 약화 요소를 눈에 띄게 표시한다.

### O-08 [High] Pi의 경로 해석과 Harness 정규화가 어긋나 denyRead를 우회한다

- **확인된 사실 (VERIFIED, Pi 1.4.0 `path-utils.js`·`utils/paths.js`):** `resolveToCwd`는 앞의 `@`를 떼고, `~`를 `$HOME`으로 확장하고, 유니코드 공백을 정규화한다. `resolveReadPath`는 파일이 없으면 NFD, 둥근 따옴표(`’`), ` AM/PM` 변형을 차례로 시도한다. 이 함수들은 패키지 index에서 export되지 않는다.
- **위치:** SPEC §2.2(config PathRule 규칙만 있음), §7.1 `targets.resolvedPath`(계산 방법 미정), PLAN T03(`../`, 절대 경로, alias만 다룸).
- **실패 시나리오:** denyRead `.env`인 상태에서 `read {path:"@.env"}`를 호출한다. 단순 정규화는 `@.env`를 deny 대상이 아니라고 보고 허용하고, Pi는 `@`를 떼서 `.env`를 읽는다. `read {path:"~/.ssh/id_ed25519"}`는 read scope `.` 아래의 `./~/...`로 보여 허용되지만, Pi는 홈 디렉터리의 키를 읽는다.
- **최소 수정:** Pi adapter가 **고정한 Pi 버전의 해석 규칙을 그대로 복제**한다. 입력에 앞쪽 `@`, `~`, 비ASCII 공백, `'`, ` AM.`/` PM.`, 비NFC 문자가 있으면 fail closed로 거부하거나, 가능한 변형을 모두 계산해 전부 허용될 때만 allow한다. T03b fixture를 추가하고 Pi 버전이 바뀌면 재인증한다.

### O-09 [High] write + verify는 임의 코드 실행이다. 보장 수준이 이를 반영해야 한다

- **위치:** SPEC §9.2는 "테스트가 import하는 수정된 코드도 코드 실행"이라고 인정하지만, §7.2 / §8.1 / PLAN T05 / VISION §6("ENFORCED 오표시 0건")에는 이 결과가 반영되지 않았다.
- **실패 시나리오:** 프롬프트 주입을 당한 모델이 modify scope 안의 테스트 파일에 `console.log(readFileSync('.env','utf8'))` 또는 `execSync('curl …')`를 넣고 `harness_verify`를 부른다. runner가 사용자 권한으로 실행하고, 출력 발췌가 모델(그리고 provider)에게 돌아간다. 문서상 "opaque exec deny"와 denyRead가 그대로 우회된다.
- **최소 수정:**
  - command gate가 있는 Modify task에서는 read-deny / exec / network 통제의 `effectiveAssurance`를 `advisory`로 계산한다(격리 backend가 있으면 예외).
  - report와 승인 화면에 이를 명시한다.
  - 출력은 반환하기 전에 scrub하고 상한을 둔다.
  - secret 보호가 필수인 task는 `requiredIsolation`이 자동으로 필요하도록 한다(backend가 없으면 BLOCKED, 기존 규칙 재사용).
  - T05에 "write → verify 우회" fixture를 추가한다. 기대 결과는 차단이 아니라 *보장 수준 하향 표시*다.
  - 정직한 결론: strict 프로파일에서 bash를 거부하는 것은 보안 경계가 아니라 **사고와 비용을 줄이는 장치**다.

### O-10 [High] 최종 입력 결합과 확장 구성을 판정할 수 없다

- **확인된 사실:**
  - tool_call handler는 확장 load 순서대로 실행된다. `event.input`은 제자리에서 변경되고 "**No re-validation is performed after mutation**"(VERIFIED 1.4.0 types.d.ts / DOC 1.5.2).
  - load된 확장 목록을 얻는 API는 문서에서 찾지 못했다.
  - 사용자의 실제 `~/.pi/agent/settings.json`은 7개 패키지를 로드한다. `@plannotator/pi-extension`과 `pi-web-access`는 `tool_call` handler를 등록한다. `pi-subagents@0.78.0`은 셸 명령과 detached 자식 runner를 tool_call 경로 밖에서 spawn한다(VERIFIED, grep).
- **위치:** ARCH §6.1·§6.2("확장 구성 확인"이라고만 함), SPEC §8.1 `tools.final-input-binding`.
- **실패 시나리오:** Harness가 `src/cart.mjs` 수정을 허용한 뒤, 나중에 load된 확장이 입력 경로를 바꾼다. 또는 subagent 자식 프로세스가 Harness 없이 파일을 쓴다. 반대로 자식 프로세스에도 Harness가 로드되면 다른 session이라 모든 호출을 deny한다.
- **최소 수정:**
  1. 1A를 두 프로파일로 시험한다. `pi -ne -e <harness>`(VERIFIED: `--no-extensions`는 명시한 `-e`만 남김)와 사용자의 실제 프로파일.
  2. admission에서 문서화된 discovery 위치와 settings `packages`로 확장 구성 digest를 계산한다. "tool_call handler를 가진 비내장 확장이 Harness뿐"일 때만 `preflight`, 아니면 `advisory`로 둔다.
  3. 사후 탐지를 추가한다. `tool_result.input`의 digest를 허용 당시 digest와 비교하고, 다르면 무결성 위반으로 완료를 차단한다. 예방이 아니라 탐지지만 비용이 거의 없다.

### O-11 [Medium] scope-check가 사용자의 동시 편집을 구분하지 못한다

- **위치:** SPEC §5.1(scope-check = baseline과 현재의 변경 inventory 비교), §10.4(소유권 위반은 면제 불가), §18.B.
- **실패 시나리오:** 사용자가 작업 중에 VS Code에서 범위 밖 파일을 고치면 scope-check가 실패한다. 사용자가 `.agents/skills`를 건드리면 면제할 수 없는 위반이 되어 task가 영원히 끝나지 않는다. 또 denyRead 파일을 hash에서 빼면 completeness가 `partial`이 되는데, 기준 미달인지 판단 기준이 없다.
- **수정:** 귀속되지 않은 변경은 waiver가 아닌 **사용자 인수(acknowledge) 동작**으로 user 소유로 기록한다. agent scope 평가에서는 빼되 freshness는 무효화한다. 관리 경로 변경은 "Veyrix audit이 깨끗해질 때까지 BLOCKED"로 둔다. 정책상 제외한 경로는 Harness가 내부적으로 hash하거나(모델에 노출되지 않음) completeness를 낮추지 않는다.

### O-12 [Medium] journal과 reconciliation 장치가 로컬 Phase에 과하다 [R3과 방향 다름]

- **위치:** SPEC §13.2·§14, ARCH ADR-08.
- **판단:** 로컬 Modify에서는 worktree 자체가 진실이다. Pi가 편집 도중 죽어도 resume할 때 다시 snapshot하면 불확실성이 해소된다. operation마다 intent를 기록하고 결과가 불명이면 `NEEDS_RECONCILIATION`으로 보내는 것은 외부 effect(Phase 5)를 위한 장치다.
- **수정:**
  - 1B: `state.json`(원자적 replace)을 권위로 삼고, journal은 작은 typed payload를 inline으로 담는 감사 로그로 둔다.
  - resume = 재snapshot → evidence 전부 STALE → scope-check 재실행.
  - reconciliation 트리거는 "소유한 verifier process group이 살아 있을 수 있음"과 journal 손상 두 가지뿐이다.
  - 계약 revision은 `contracts/<rev>.json` 불변 파일로 둔다(R3과 같음).
  - 기록 순서: 불변 object를 쓰고 fsync → event append, fsync → state replace, 디렉터리 fsync.

### O-13 [Medium] 불변 레코드에 바뀌는 필드가 들어 있다

`EvidenceRecord.freshness`와 `integrityDigest`가 공존하고, `GateResult.freshness`, `ApprovalRecord.consumedBy`도 있다. freshness는 현재 상태에 대한 **파생값**이므로 읽을 때 계산한다. 소비는 event로 기록한다.

### O-14 [Medium] 임시 HOME과 env allowlist가 실제 스택을 깬다

- **위치:** SPEC §9.2 "임시 HOME/cache".
- **실패 시나리오:** Gradle wrapper가 임시 `GRADLE_USER_HOME`에 배포판을 다시 받으려 한다. 결과는 네트워크 접근(설치 금지 원칙을 간접 위반) 또는 offline 실패다. npm `.npmrc` 인증, `JAVA_HOME`·`ANDROID_HOME` 같은 툴체인 변수도 사라진다. 그런데 `~/.aws` 같은 홈 파일은 절대 경로로 여전히 읽을 수 있으므로 격리 효과는 없다.
- **수정:** gate spec에 `home: "inherit"|"temp"`와 `envPassthrough[]`를 두고 spec digest에 포함한다. 기본은 HOME 상속 + 알려진 secret 변수명 제거로 하고, report에 "credential 격리 아님"을 표시한다.

### O-15 [Medium] parser 모델 [R5 확장]

R5(Node 24의 기본 reporter는 `spec`)에 동의한다. 추가할 점:

- lint·typecheck처럼 테스트 수가 없는 gate를 위한 `exit-code-v1` parser가 필요하다. claim이 "exit 0"이면 그것이 곧 ACTUAL_PASS의 의미다. `minimumTests`는 test parser에만 적용한다.
- stdout 대신 **파일 reporter(JUnit XML)를 선언된 outputs로 파싱**하는 범용 `junit-xml-v1`을 첫 범용 parser로 둔다. output cap과 버전 간 형식 변경 문제가 함께 줄어든다.

### O-16 [Medium] Pack / Stack Binding / Recipe / trustedVerifierIds가 명령 하나를 다섯 곳에서 가리킨다

- **위치:** SPEC §2.1 `trustedVerifierIds`, `stackBindings.gateBindings`, §5.1 `gateRequirements`, §3 `gateIds`·`acceptance[].gateIds`, §12.1 recipe.
- **문제:** Phase 1에서 pack이 실제로 하는 일은 "modify 모드에서는 unit gate가 필요하다" 하나다. recipe의 `host-work`는 호스트에게 제어를 돌려줄 뿐이다. `Domain`이 닫힌 enum이라 "pack은 데이터"라는 원칙과도 모순된다. 간접 계층마다 설정 오류와 검증 코드가 생긴다.
- **수정:** 1B 설정은 `gates` + `requiredGatesByMode`(+ built-in scope-check)로 하고, acceptance는 gate ID를 직접 참조한다. 승인된 config에 gate가 있으면 신뢰한 것으로 보고 `trustedVerifierIds`는 제거한다. pack manifest는 Phase 2에서 gate 종류로 표현할 수 없는 요구가 확인될 때만 도입한다.

### O-17 [Medium] 두 번째 호스트가 생기기 전에 HostAdapter를 고정한다

SPEC §8은 5개 호스트, capability 이름 15개, `presentApproval`을 미리 정의한다. 1B에서는 Pi 통합이 core 함수를 직접 부르고 중립 타입(`Operation`, `PolicyDecision`)만 유지한다. 인터페이스는 Phase 3에서 Claude Code 구현과 함께 추출한다. capability report는 1A에서 실제로 시험한 항목만 담는다.

### O-18 [Medium] 비용 모델에 캐시 무효화와 거부 재시도 비용이 없다 [R10 확장]

- **확인된 사실 (VERIFIED, Pi 1.4.0 docs/extensions.md):** "Providers that cannot represent the transition receive a complete transcript checkpoint, which can invalidate the cached prefix" — 프롬프트나 도구 집합이 바뀌는 경우에 해당한다.
- **실패 시나리오:** 매 턴 system prompt의 task 상태 요약을 갱신하거나 도구를 켜고 끈다. 캐시된 prefix가 무효화되어 구독 사용량이 크게 늘어난다. bash를 거부하면 bash에 익숙한 모델이 반복해서 시도하고, 시도마다 왕복 한 번이 소비된다.
- **수정:**
  - 계약 요약은 task 시작 때 **한 번만, 고정 텍스트로** 주입한다. 동적 상태는 도구 결과로 전달한다.
  - Harness 도구는 load 시점에 등록한다.
  - task 시작 때 `bash`, `powershell`, `codemode`를 active 목록에서 한 번 제거한다(권한 장치가 아니라 헛된 시도를 줄이는 장치이고, tool_call deny는 그대로 유지).
  - 1A에서 턴 수와 cache read/write를 baseline과 비교 측정한다.

### O-19 [Medium] 사용 중인 Pi 생태계와의 중복이 조사되지 않았다

- **확인된 사실:** 사용자의 Pi에 설치된 `pi-subagents@0.78.0`은 "acceptance gates"를 제공한다. 호스트가 검증 명령을 실행하고, evidence 종류를 지정하고(`commands-run`, `changed-files` 등), 결과를 "**tracked workspace state 기준으로 memoize**"하며, `git write-tree` index 검사와 worktree 격리를 지원한다(VERIFIED, docs/tool-reference.md). BENCHMARK §4에는 없다.
- **영향:** 한 세션 안에 두 개의 검증 소스가 생겨 서로 다른 판정을 낼 수 있다. subagent 자식은 Harness 적용 범위 밖이다.
- **수정:** BENCHMARK에 추가하고 차별점을 명시한다(계약 scope와 결합, 메인 worktree에 대한 완료 predicate). 1B에서는 `subagent` 도구를 `delegate`로 매핑해 deny한다(기존 규칙). 그 결과를 `imported` origin으로 가져오는 것은 후속 과제다.

### O-20 [Medium] Phase 4 구조 [R8·R9와 해법 다름]

- (a) 상태 `CATALOG_ACCEPTED / DEPLOYED / EVALUATED`는 Harness가 관찰할 수 없는 외부 절차다. 상태는 `EXPORTED`(+ REJECTED / QUARANTINED / SUPERSEDED)까지만 두고 이후는 수동 주석으로 처리한다.
- (b) 초안 위치(R8): 호스트에 쓰기 권한을 주기보다 **모델이 구조화된 초안을 `harness_submit_candidate` 도구로 제출하고 Harness가 직접 쓰는** 편이 더 단순하다. PathRule의 프로젝트 상대 경로 제약과도 충돌하지 않는다.
- (c) project lesson(R9): 실제로 쓰이려면 사용자가 고른 **사용자 소유 프로젝트 경로에 대한 patch export**가 가장 단순하다. private state 참조는 호스트가 발견할 수 없다.
- (d) 30일 보존, workspace별 저장, 반복 fingerprint 2회 이상이라는 조건으로는 신호가 희소할 것으로 추정한다. Phase 4 MVP의 트리거는 명시적 `save-lesson`만 둔다.

### O-21 ~ O-23 [Low]

- **O-21:** BENCHMARK §4.1은 "로컬 실행 패키지 1.5.2"라고 하지만 PATH의 `pi`는 1.4.0이다. 1.5.2는 pi-web의 중첩 사본뿐이다. 비교한 hook 의미(load 순서, 재검증 없는 변경, handler 오류 시 차단, user_bash 실패 시 차단)는 두 버전이 같다. 1A 기록에 실제 실행한 바이너리를 고정한다.
- **O-22:** `node`(수십 MB 이상)나 `npm`, `gradlew` shim의 digest를 매 실행마다 확인해도 실제 실행 코드를 덮지 못한다. realpath + version + 스크립트 digest로 줄이고, drift 탐지용임을 명시한다.
- **O-23:** `previousEventDigest` hash chain은 SPEC §10.5의 위협 모델(같은 사용자 공격자는 범위 밖)에서 효용이 없다. 1B에서 제거한다.

---

## 4. Astra 리뷰와 일치하는 판단

| Astra | 판단 | 비고 |
| --- | --- | --- |
| R1 verify 호출 경로 미정 | 동의, 심각도 상향(O-02 Critical) | 계약·완료·operator 명령·실패 결과 전달까지 넓힘 |
| R2 lease / mutex / barrier | 동의(O-04) | fencing epoch와 stale 판단 규칙 추가 |
| R3 계약 revision 원문 보존 | 부분 동의 | 불변 `contracts/<rev>.json`은 동의. journal 확장은 반대(§5) |
| R4 승인 레코드 종류 구분 | 동의(O-06) | 한 단계 더 나아가 1B에서 operation 승인 제거 |
| R5 Node 24 reporter 불일치 | 동의, 공식 문서 인용이 정확 | 파일 reporter와 exit-code parser 추가(O-15) |
| R6 작은 Modify의 승인 경계 | 동의 | O-06 수정으로 자연히 해소 |
| R7 WSL2와 frontend 고정 | 동의 | PATH의 pi가 1.4.0이라는 사실 추가(O-21) |
| R8 후보 위치 충돌 | 문제 인식 동의 | 해법은 다름(O-20b) |
| R10 비용 측정 단위 | 동의 | 캐시 무효화와 거부 재시도 항목 추가(O-18) |
| "이미 해결된 원칙" 목록 | 동의 | preflight ≠ 격리, register API 부재 등은 결함이 아님 |

## 5. Astra 리뷰와 다른 판단과 그 이유

1. **"Critical 없음" 판정에 동의하지 않는다.** Astra는 "런타임 false pass를 확인하지 않았다"는 이유로 Critical을 두지 않았다. 그러나 O-01은 *명세 자체가* 예제대로 구현하면 거짓 VERIFIED가 나오는 구조이고, 이는 제품의 존재 이유와 정면으로 충돌한다. 설계 결함의 심각도는 재현 여부가 아니라 명세가 허용하는 결과로 판단해야 한다.
2. **R3의 방향(journal에 더 많은 payload)은 반대다.** 로컬 Phase에서는 worktree와 원자적 `state.json`이 진실이다. journal을 replay 가능한 원장으로 키우면 복구 코드와 테스트(T13)가 커지지만, 로컬 편집에서는 재snapshot이 더 정확하다(O-12). 원장 수준의 journal은 Phase 5 외부 effect에서 도입하는 것이 맞다.
3. **R6의 해법(승인 경로를 두 종류로 정리)보다 제거가 낫다.** 1B에는 operation 승인 트리거가 없다. 정리보다 삭제가 더 단순하고 안전하다(O-06).
4. **R8은 해법을 바꾼다.** draft workspace에 호스트 쓰기 권한을 주는 대신, 구조화된 제출을 받아 Harness가 직접 쓴다. 권한 예외가 0개다(O-20b).
5. **R9의 "승인 lesson 참조"는 쓸 곳이 없는 경로다.** private store의 참조는 호스트가 발견하지 못한다. 사용자 소유 경로로 patch를 export하는 편이 실제로 재사용된다(O-20c).
6. **R1은 "API 부재가 아니라 연결 누락"이라는 진단이 맞지만, 실패 흐름을 추적하지 않았다.** verify 도구를 만들어도 실패 원인이 read scope 밖에 있어 수정 루프가 끊긴다(O-02 시나리오 3).

## 6. 새롭게 발견한 구조적 문제 (Astra 미발견)

O-01(freshness 판정 범위), O-03(VERIFYING이 반복을 막음), O-05(intent와 binding 혼합), O-07(계약 약화 필드), O-08(Pi 경로 문법 우회 — 소스로 확인), O-09(write+verify 우회와 보장 수준 표기), O-10(사용자의 실제 확장 구성 — 설정으로 확인), O-11(사용자 편집 귀속), O-13(불변 레코드의 바뀌는 필드), O-14(임시 HOME), O-16(간접 계층 과잉), O-17(이른 adapter 고정), O-18(캐시 무효화 — 문서로 확인), O-19(pi-subagents 중복 — 설치본으로 확인). 상세는 §3에 있다.

## 7. 반드시 수정해야 하는 사항 (Phase 1B 착수 조건)

| 순위 | 항목 | 반영 위치 |
| --- | --- | --- |
| 1 | **O-01** Git 기준 snapshot domain 하나, freshness 정의 하나, ignored 경로 규칙 | SPEC §2.2·§10.2·§10.3, PLAN T10/T11 + 신규 fixture |
| 2 | **O-02** Pi 표면 명세(도구 4개, `/vh` 명령, sequential verify, 실패 발췌, hasUI·RPC 규칙) | SPEC §8·§9.2·§17, ARCH §8 |
| 3 | **O-03** 검증을 RUNNING 안의 operation으로, 예산 소진은 BLOCKED | SPEC §4 |
| 4 | **O-05** Contract / Admission 분리, task 단위 baseline | SPEC §3·§7.2-1·§14 |
| 5 | **O-06 + O-04** ContractApproval 레코드, 1B에서 operation 승인 제거, lease = state 레코드 + epoch | SPEC §4·§7.3·§13.1 |
| 6 | **O-07** allowedStatuses 제거, 최소 acceptance 규칙 | SPEC §3·§10.3 |
| 7 | **O-08** Pi 경로 해석 복제와 fail-closed 규칙, T03b | SPEC §7.1, PLAN T03 |

O-09와 O-10은 1B 구현 중 보장 수준 계산과 admission에 반영하면 된다. 단 **1A 결과로 기본 프로파일을 정해야** 한다.

## 8. 개선하면 좋지만 필수는 아닌 사항

O-11(사용자 변경 인수), O-12(journal 축소와 기록 순서), O-13(파생 freshness), O-14(home·env 정책), O-15(exit-code·JUnit parser), O-18(고정 요약, 도구 집합 고정), O-19(BENCHMARK 보강), O-21~O-23.

## 9. 제거하거나 후순위로 미룰 기능

| 기능 | 결정 | 이유 |
| --- | --- | --- |
| Domain Pack, Stack Binding, Workflow Recipe | **Phase 2 이후** | 1B에서 하는 일이 `requiredGatesByMode` 하나(O-16) |
| operation 단위 ApprovalRecord, `WAITING_APPROVAL`, preauthorized-policy | **Phase 5** | 트리거 없음(O-06) |
| 로컬 편집에 대한 intent 기록과 `NEEDS_RECONCILIATION` | **축소** | 재snapshot으로 대체. 살아 있는 프로세스일 때만 유지(O-12) |
| event hash chain | 제거 | O-23 |
| Veyrix bridge(P1-06)의 CLI 호출과 golden fixture | **Phase 2·4** | 1B는 관리 경로 정적 목록 + receipt JSON 읽기로 충분 |
| HostAdapter 일반 인터페이스, capability 어휘 15개 | **Phase 3** | O-17 |
| `retry: transient-read-only-once` | 제거 | 테스트 gate에는 never만 의미 있음 |
| Propose 모드 별도 구현 | 축소 | modify + proposalOutputs scope로 표현 |
| Candidate 상태 CATALOG_ACCEPTED 이후, 자동 fingerprint 감지 | **축소/후순위** | O-20 |
| `imported` / `human-attested` origin, UIObservation | Phase 2 | 기존 계획 유지 |

## 10. 최종 MVP 범위와 착수 판정

### Phase 1A — **착수 가능**

조건: (1) 시험할 Pi 바이너리를 고정한다(PATH의 1.4.0인지, 1.5.2로 올릴지). (2) 두 프로파일(`-ne -e harness`와 사용자의 실제 프로파일)을 모두 시험한다. (3) 사용자가 승인한 일회용 fixture에서만 실행한다.

1A probe 목록 (기존 P1-01에 추가):

1. 나중에 load된 확장의 `event.input` 변경과 `tool_result.input` 사후 비교(O-10)
2. `@`·`~`·유니코드 경로 입력이 실제로 어떻게 해석되는지(O-08)
3. sibling 배치의 preflight 순서와 `executionMode:"sequential"` verify 도구(O-02)
4. tool_call handler throw·지연, `user_bash` 가로채기
5. codemode 중첩 호출의 `parentToolCallId`
6. `/reload`, `/resume`, fork 시 handler와 상태
7. print/JSON/RPC 모드의 `hasUI`
8. 고정 요약 주입과 도구 집합 변경이 캐시와 턴 수에 미치는 영향(O-18)
9. pi-subagents 자식 프로세스가 적용 범위 밖인지(O-19)
10. ignored 디렉터리에 쓰는 runner의 전후 snapshot(O-01)

1A 결과로 기본 프로파일을 결정한다. **strict preflight가 실제 프로파일에서 성립하지 않으면 1B 기본값은 "observe + verify + scope-check(사후)"로 둔다.** 이 경우에도 증거와 freshness라는 핵심 가치는 그대로 성립한다.

### Phase 1B — **§7의 7개 항목을 확정하기 전에는 착수 불가**

권장 1B 범위:

- 계약(intent) + ContractApproval + Admission
- Pi 표면(도구 4개 + `/vh` 명령)
- 경로·보호 경로 정책(Pi 읽기·쓰기 도구, bash·codemode·unknown deny)
- Git 기준 snapshot과 freshness
- runner(`node --test --test-reporter=tap`, `exit-code-v1`)
- 완료 predicate, waiver, scope-check
- `state.json`과 감사 journal, 짧은 mutex + epoch lease
- Linux / WSL2 Linux 쪽 로컬 디스크

제외: Pack·Recipe·Stack Binding, operation 승인, Veyrix CLI bridge, 다른 호스트, evolution.

### Phase 2 이후

Phase 2 진입 시 JVM 계열 같은 "빌드 산출물을 쓰는 runner" fixture로 O-01을 다시 검증한다. pack manifest는 이때 필요성이 입증될 때만 도입한다.
