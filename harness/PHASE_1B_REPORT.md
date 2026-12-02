# Phase 1B 첫 단계 — Verifier-only MVP 구현 보고

> §§1–6은 초기 MVP 기록이다. 후속 **tsx/다중 파일 및 진단 보완**은 §7, **대화형 CLI 사용성 개선**은 §8, **작업 기록 MVP**는 §9에 기록한다.

## 1. 결론과 범위

**Verifier-only MVP를 구현하고 실제 CLI/Pi 호출로 검사했다.** 이 결과는 좁은 **승인된 고정 Gate 실행·관측 보고**에 대한 개발 근거이며, 전체 Phase 1B 완료나 운영 보안 인증이 아니다.

설계 0.2와 기존 리뷰·Phase 1A 보고서 **9개 문서는 변경하지 않았다.** 이 단계의 임시 부분 계약과 미구현 항목은 아래에 별도로 명시한다. 사용법은 [README.md](README.md)에 있다.

| 항목 | 구현 |
|---|---|
| 단일 TypeScript/Node 패키지 | private `veyrix-harness@0.1.0`; Node 24.15.0; Ajv 2020-12; compiled ESM CLI/확장 |
| 고정 Gate runner | 운영자 설정·Gate 선택·계획 digest, dispatch 직전 재검사, `shell:false`, 고정 cwd/argv, 임시 HOME·환경 allowlist |
| 결과 분류 | ACTUAL_PASS / ACTUAL_FAIL / BLOCKED; timeout·cancel·spawn 오류·출력 초과·미완료 결과 구분 |
| 구조화 파서 | 단일 파일의 pinned `node-test-tap-v1`; 별도 `exit-code-v1` check. 후자는 테스트 증거가 아님 |
| 증거/실행 기록 | 버전·recordType·schema·checksum, exclusive evidence 생성, 예약/dispatch 상태의 fsync와 원자적 replace |
| 로그 | 메모리 수집 cap, known-env/일반 secret scrub, 저장 16 KiB/모델 실패 excerpt 4 KiB, 원문 영구 저장 없음 |
| CLI | `inspect`, `verify`, `report`; 명령별 엄격한 인자 검사 |
| Pi | 최소 CLI 1.4.0 전용 확장, `vh_verify {gateId}`, `/vh` 상태, native 도구/user bash 차단, 자체 execute 입력 재검증 |
| 회귀 검사 | 일반 테스트 27/27, 실제 Pi 통합 TAP 집계 11/11 PASS |

모든 결과에는 **`freshness: UNKNOWN`, `completion: UNAVAILABLE`, `assurance: advisory`, `isolation: none`**을 기록한다. **VERIFIED를 생성하거나 strict Modify를 허용하는 경로는 없다.**

## 2. 구현 위치와 v0.2와의 관계

- [src/config.ts](src/config.ts): 엄격한 부분 설정 schema, 정확한 경로, 실행 파일 전체 바이트/메타데이터·설정·알려진 launcher의 계획 binding.
- [src/runner.ts](src/runner.ts): Node child process 실행, 제한된 환경, timeout/abort/output cap, 관찰 가능한 Linux process group 종료 검사.
- [src/tap.ts](src/tap.ts): 들여쓰기 계층·진단 블록·plan·footer 정합성 검사, eligible leaf 집계.
- [src/store.ts](src/store.ts): private store, invocation 예약/잠금, schema/checksum 검증, immutable-by-convention evidence.
- [src/verifier.ts](src/verifier.ts): 승인된 ID 선택, 통제 요구 차단, 실행·파싱·증거·응답 연결.
- [src/redact.ts](src/redact.ts): bounded scrubbed 로그 처리.
- [src/cli.ts](src/cli.ts), [pi/extension.ts](pi/extension.ts): 명시적 operator 실행과 최소 host 접점.
- `test/`: parser/unit/integration, 실제 compiled CLI, 실제 Pi RPC fixture.

**정식 Task 구현의 대체물이 아니다.**

1. `verifier-config`와 `verifier-run-state`는 이 부분 구현의 독립 recordType이다. v0.2의 전체 project/task schema를 구현한 척하지 않는다.
2. `--approve <planDigest>`/`--vh-approve`는 신뢰된 호출자의 **매 launch 선택값**이다. 암호학적 capability, 인간 provenance, 영구 ContractApproval이 아니다. 모델 tool 입력으로는 전달할 수 없다.
3. `vh_verify {gateId}`는 TaskContract 없는 한시적 API다. 정식 `{taskId, gateIds}` workflow, revise/admission/resume/finish와의 호환이나 자동 이관을 주장하지 않는다.
4. invocation 상태/잠금은 TaskState·workspace lease·epoch·검증 barrier·audit-tail reconciliation을 구현한 것이 아니다. crash 후 안전을 추측하는 대신 잠금을 남기고 후속 실행을 막는다.
5. config/executable/일부 launcher binding은 **전체 입력 snapshot·의존성 폐쇄·stability·freshness**가 아니다. 소스 수정 후 재검증은 가능하지만 이전 PASS가 현재 파일의 완료 증거가 되는 것은 아니다.

`SPECIFICATION.md`/`IMPLEMENTATION_PLAN.md` 0.2의 정식 계약과 T01–T23은 계속 후속 구현의 기준이다. 이번 검사에 닮은 사례가 있다고 해당 acceptance 전체를 PASS로 올리지 않았다.

## 3. 실제 검증 결과

최종 소스에 대해 typecheck → build → 일반 테스트 → 실제 Pi 테스트를 실행했다. 검사 로그는 `/tmp/veyrix-mvp-dev-xPBRofKq/`에 보관했다. 같은 위치의 `verification-manifest.json`은 최종 소스·compiled 파일·검사 로그의 SHA-256과 실행 환경을 연결한다.

| 상태 | 방법·범위 | 결과/증거 |
|---|---|---|
| **ACTUAL_PASS** | `npm run typecheck` | TypeScript 정적 타입 검사 실행 성공. 런타임 테스트를 뜻하지 않음. `logs/typecheck-final.log` |
| **ACTUAL_PASS** | `npm run build` | compiled ESM 생성 성공. `logs/build-final.log` |
| **ACTUAL_PASS** | `npm test` | **27 tests, 27 pass, 0 fail/skip**. `logs/tests-final.tap` |
| **ACTUAL_PASS** | `VH_PI_CLI=<installed CLI> npm run test:pi` | **11 tests, 11 pass, 0 fail/skip**. `logs/pi-final.tap` |
| **ACTUAL_PASS** | `npm pack --dry-run --ignore-scripts --json` | compiled JS bin/exports 패키지 구성 확인. 배포·설치는 수행하지 않음. `logs/pack-dry-run.json` |
| **ACTUAL_PASS** | 이전 9개 Markdown SHA-256 비교 | 전부 동일 |
| **ACTUAL_PASS** | 원본 Pi settings SHA-256 비교 | 동일 |
| **ACTUAL_PASS** | Veyrix `git status --porcelain` / HEAD | clean, `9402904a6b5f4b50be712c0cd63d093c22f22f02` 유지 |

Pi의 11 집계에는 상위 테스트 1개, 그 하위 9개, 별도 late-mutation 테스트 1개가 포함된다. **38개의 독립 보안 통제나 38개 제품 Gate가 성공했다는 의미가 아니다.** 회귀 프로그램은 고의적인 실패·timeout·BLOCKED 결과가 올바르게 발생했는지도 PASS로 확인한다.

### 3.1 Phase 1A 관측을 구현 검사로 연결한 사례

| Phase 1A 쟁점 | 이번 실제 검사 |
|---|---|
| 고정 명령의 pass/fail/zero/timeout | core 및 실제 Pi에서 각 결과·terminal event·evidence ID 확인 |
| 빈 파일의 `# tests 1` wrapper | 절대·상대 파일명 wrapper 모두 eligible 0 → BLOCKED |
| skip/todo/suite/부모 test/cancelled | leaf 기준 집계와 Node footer 정합성 확인. cancelled는 eligible pass 아님 |
| failure feedback와 red→green | core의 같은 승인으로 실패→수정→성공. Pi에서는 fixture 운영자가 소스를 수정한 뒤 같은 launch 승인으로 다시 호출 |
| 모델의 command/argv/approval 주입 | 추가 필드/잘못된 ID 거절. 고정 설정 외 실행 없음 |
| 미지원 requiredControls | read-only/network/secret/unknown control 각각 **marker 실행 전** 차단 |
| native handler 이후 입력 변조 | 실제 Pi에서 후속 handler가 승인된 다른 Gate로 ID를 변경 → `INPUT_BINDING_CHANGED`, marker 없음 |
| native write / user bash | 실제 Pi에서 요청 실패, fixture 파일/marker 불변 |
| terminal/cancel | 실제 RPC abort 후 terminal `CANCELLED`, 관찰된 owned group 정리, 후속 명시적 호출 성공 |
| 동시 호출 | 서로 다른 verifier 인스턴스의 동일 workspace/store 실행 중 한쪽 BUSY |
| crash/죽은 owner | 실제 CLI를 SIGKILL한 뒤 fixture child를 별도로 종료. dispatch 예약/잠금 잔존, 다음 호출 BUSY. 자동 takeover 없음 |
| 하위 프로세스 | 같은 group의 살아남은 descendant를 종료하고 BLOCKED. 분리된 session escape 인증은 아님 |
| 증거 쓰기 실패 | 저장 실패 주입 시 PASS 반환 금지, 잠금 유지, 재호출 BUSY |
| secret/log 범위 | 청크를 나눠 출력한 synthetic secret, Authorization 형태, UTF-8 byte cap, env/HOME 비상속 검사 |
| test 실행 ≠ 격리 | 신뢰된 fixture subprocess가 synthetic `.env`를 읽고 `.agents/skills/marker`를 수정할 수 있음을 재현 |

### 3.2 검사 중 발견하고 수정한 오류

초기 실패를 삭제하거나 최종 PASS로 소급하지 않았다. `logs/tests-1.tap`, `logs/tests-2.tap`에 남아 있다.

- 초기 **17/19**: 상대경로 파일 wrapper를 테스트 1개로 잘못 세던 오류를 발견했다. 정확한 절대·상대 wrapper를 모두 제외하도록 수정하고 pure parser/실제 Node 회귀를 추가했다.
- pending Promise만으로 Node 내부 cancellation을 기대한 fixture는 실제로 runner timeout에 도달했다. 명시적인 Node test timeout으로 관측을 분리하고 `testTimeoutFailure` 등 cancellation 종류를 처리했다.
- 다음 **18/19**: Node spawn 실패의 음수 errno가 정상 exit code처럼 기록되어 엄격한 evidence schema에 거절되었다. 미생성 프로세스의 exit code를 `null`로 정규화했다.
- 이후 compiled CLI/process crash/parser/Pi 검사를 추가했다. 정적 자체 검토에서 긴 로그의 무제한 key 패턴 탐색과 중단된 stdout 조각의 노출 가능성도 보완했다. 1 MiB 문자열·ANSI/OSC·치환 문자열 재치환·timeout의 부분 secret에 대한 회귀를 추가했다. 이 잠재 문제를 과거 실측 실패로 소급하지 않는다.
- 최종 실행은 위의 **27/27 및 11/11**이다. 별도 artifact 검증 도우미는 처음에 `npm pack` JSON을 배열로 가정해 `KeyError`가 났다. 실제 출력인 package명-keyed object를 처리하도록 수정한 뒤 metadata/manifest 검사를 다시 실행했다. 제품 테스트 실패와 구분한다.

## 4. 환경과 증거의 정확한 의미

### 실제 실행한 기준 환경

- Node **v24.15.0**, Pi CLI **1.4.0**.
- Linux **6.18.58.1-microsoft-standard-WSL2**, x86_64.
- Linux 쪽 fixture filesystem: `ext2/ext3`, magic `ef53`. 이 표기만으로 모든 fsync/전원 장애 특성을 인증하지 않는다.
- Pi는 실제 installed CLI와 실제 extension/tool pipeline을 사용했다. frontend transport는 **RPC**이며 Web 대용 CLI 실험이라고 부르지 않는다.
- 최소 프로필은 별도 HOME/agent/settings/models를 사용했다. 원래 사용자의 package/auth/context/history를 복제한 세션이 아니다.

### 실험 보호와 제품 기능 분리

실행 테스트는 `env -i`, private user/mount/network namespace, loopback, `/home/lunardev` read-only bind, 임시 HOME/XDG/TMPDIR 하에서 수행했다. 테스트 코드가 실제 사용자 프로젝트에 쓸 수 없도록 만든 **외부 실험 보호막**이다. 이를 Harness의 sandbox/read denial/network control로 계산하지 않는다. build만 새 프로젝트의 `dist/`를 생성했다.

`verified-artifacts/pi-minimal/`과 `pi-late/`에는 RPC transcript, launch 인자·환경, provider 요청 요약, disposable fixture/store 복사본이 있다. late profile의 두 번째 확장은 의도적인 공격 fixture이며 일반 사용자 확장 조합 지원을 의미하지 않는다.

- 최종 로컬 provider 요청: **23회** — 최소 프로필 21, late fixture 2.
- 선언된 모델 도구: `vh_verify` 하나.
- 이 테스트의 실제 외부 모델 호출: **0회**. 테스트 provider는 결정적 문자열/도구 요청 fixture이지 LLM이 아니다.
- 실제 token/cache/cost, 자연 모델의 수정 능력·재시도·승인 부담: **NOT_RUN / UNKNOWN**. provider accounting의 빈 값은 실제 비용 0의 증거가 아니다. 이 보고서를 작성한 assistant 세션의 모델 사용량은 집계하지 않았다.

증거는 로컬 private 진단 자료다. `/tmp` 자동 정리 전에 필요하면 별도로 보존해야 한다. 복사된 fixture의 원래 절대경로는 종료 후 사라졌으므로 재실행은 `test/`의 fixture 생성기를 사용한다.

## 5. 지원 경계·미구현·잔여 위험

### 관측 근거가 있는 범위

위 Linux/Node에서 **신뢰된 코드의 verifier-only 관측**, 명시적 고정 Gate CLI, 실제 Pi CLI 1.4.0 최소 RPC 경로. 런타임 hard guard는 Linux/Node 및 Pi CLI 버전을 확인하지만 모든 파일시스템·확장 코드·handler 순서의 동적 인증기는 아니다. 다른 Linux 환경을 실행 가능하다고 해서 검증된 환경으로 승격하지 않는다.

### BLOCKED 또는 지원에서 제외

- `requiredControls`가 하나라도 요구하는 secret/network/read-only 등 backend 통제: 현재 **모두 실행 전 BLOCKED**.
- strict Modify, VERIFIED/완료/waiver, 기존 사용자 프로필, 임의 확장/MCP/subagent/codemode: 미지원.
- Pi 1.5.2/Web/다른 CLI 버전, 다른 Node/OS: 지원하지 않는다. 해당 확장의 runtime 판별을 통과하지 못한다.
- 새 Web/TUI 인간 승인 수집: 없음. launch 인자는 인간임을 인증하지 않는다.
- 자동 lock recovery/takeover/replay, 사용자 설정 변경, Veyrix apply/sync/등록/Skill Evolution: 없음.

### NOT_RUN 또는 미해결

- 전체 TaskContract/ContractApproval/Admission/예산/lease/epoch/barrier/finish acceptance와 **T01–T23**.
- 전체 실제 입력·도구/환경 의존성 폐쇄, immutable snapshot, A→B→A 안정성, 현재 freshness.
- 임의의 late handler/native 도구 최종 dispatch binding, 동적 확장/설정 reload, 실제 사용자 세션 동등성.
- detached/daemonized process escape, 전원 장애, 복잡한 crash tail, 다중 state root/외부 writer 조정.
- Pi TUI/print/JSON 모드, 새 Web 프로필, 실제 MCP/delegate/codemode 실행.
- 다른 OS/파일시스템, 의존성 보안 감사, 10-task 실제 모델 비용·품질·사용성 비교.

**핵심 잔여 위험:** 고정 argv와 임시 HOME은 코드를 격리하지 않는다. 프로젝트 코드와 동일 UID의 확장은 파일·네트워크·증거 저장소에 접근할 수 있다. checksum은 위변조 서명이 아니고, scrubber는 임의 encoding/분할/알려지지 않은 비밀을 완전히 탐지하지 못한다. `cleanupConfirmed`도 `observed-linux-process-group-only` 범위뿐이다. 동일 workspace라도 다른 state root나 다른 writer의 실행을 막는 전역 소유권이 없다. 불명확한 실행은 잠금이 남아 운영자 조사가 필요하며, 그 잠금을 지우는 자동 우회는 제공하지 않는다.

## 6. 보존과 다음 단계

직접 수정한 프로젝트 소스·설정은 새 프로젝트의 구현·패키지 파일·새 문서·승인된 임시 fixture에 한정했다. 기존 9개 설계/리뷰/report와 원본 Pi settings는 최종 SHA 비교에서 동일했다. Veyrix worktree/commit은 그대로다. 원본 인증을 probe에 전달하거나 읽지 않았으며 **auth 내용의 동일성 검사는 NOT_RUN**이다. 테스트용 provider/Pi 프로세스는 테스트 종료 경로에서 종료했다.

더 넓은 Phase 1B로 가기 전에 필요한 일:

1. 이 bootstrap API를 정식 task/approval/admission 계약에 명시적으로 연결하고, 기존 launch 선택값을 인간 승인 증거로 자동 승격하지 않는다.
2. budget·workspace 소유권·durable 상태·crash reconciliation·입력 snapshot/freshness/stability를 구현하고 각 acceptance를 실제 실행한다.
3. strict Modify를 원하면 native 최종 입력과 동적 handler 경계, terminal 불확실성, 신뢰 가능한 operator channel을 별도로 해결한다. 해결 전에는 해당 모드를 계속 차단한다.
4. 필요한 subprocess 통제가 있는 작업은 인증된 backend가 마련될 때까지 실행하지 않는다. 기능 요구를 조용히 제거하지 않는다.
5. profile/버전/platform 범위를 확대할 때마다 별도 증거를 확보한다. 10-task 비교 전에는 비용 절감·품질·승인 편의 개선을 주장하지 않는다.

이 보고서는 위 구현과 관측의 완료 보고이지, 후속 범위의 자동 구현·배포·운영 승인이 아니다.

## 7. 후속 보완 — 누락 경로 진단과 고정 tsx/다중 파일

### 요청과 변경

사용자가 Atelier에 기본 예제를 복사한 뒤 `inspect`에서 `IO_OR_INTERNAL_ERROR`를 받은 사례를 수정했다. 원인은 존재하지 않는 예제 경로 `test/unit.test.mjs`였다. 또한 Atelier의 기존 단위 테스트 명령은 `--import tsx`와 명시적인 여러 파일을 사용하므로 단일 파일 경로 수정만으로는 연결할 수 없었다.

- 경로 확인 중 ENOENT/ENOTDIR는 `PATH_NOT_FOUND`, EACCES/EPERM은 `PATH_ACCESS_DENIED`로 분류한다. CLI에는 scrubbed/bounded `diagnostic.message`/`path`를 추가하며 원본 exception/stack을 노출하지 않는다.
- test Gate는 고정 `--test --test-reporter=tap <파일...>` 및 그 앞의 정확한 `--import tsx`만 허용한다. 파일 목록은 하나 이상, 중복·glob·임의 옵션·다른 preload는 거절한다. 모델 입력은 계속 Gate ID 하나뿐이다.
- workspace 루트의 일반 설치 `tsx@4.23.15`만 사용한다. metadata/hash 검사 중 import하지 않으며, 실행 시 승인된 loader file URL로 바인딩하여 하위 cwd의 동명 package가 대체하지 못하게 한다.
- tsx package 바이트/파일 mode를 계획 digest에 포함한다. 변경·미설치·미지원 export/version·alias는 차단한다. 자동 설치, global/상위 tsx fallback, 정책 하향은 없다.
- TAP 파서는 모든 명시 파일의 wrapper를 제외하고 eligible leaf를 합산한다. 전체 최소 개수를 적용할 뿐 각 파일의 테스트 존재/품질을 보증하는 규칙은 아니다.
- 회귀검사용 `tsx@4.23.15`를 하네스의 **devDependency**로 추가했다. install lifecycle script는 실행하지 않았다. runtime Gate는 대상 프로젝트의 설치를 사용한다.
- [Atelier 설정 예제](examples/atelier-verifier-config.json)는 당시 `npm test`에 선언된 **12개 단위 테스트 경로**만 담는다. `trustedProjectCode`는 false로 유지했다. `.env`·DB 통합·build·e2e는 포함하지 않으며 실제 Atelier 설정에 자동 적용하지 않았다.

이 확장으로 계획 digest가 달라질 수 있어 다시 inspect/검토가 필요하다. 이전 evidence를 수정하거나 승인·freshness·VERIFIED로 승격하지 않는다. 설계 0.2의 Task/권한 계약을 바꾸는 작업이 아니다.

### 실제 검증

환경: Node **24.15.0**, Pi CLI **1.4.0**, Linux WSL2. fixture의 tsx는 **4.23.15**, esbuild는 **0.28.2**다. 이전과 같이 임시 HOME/agent와 read-only home bind, private network namespace에서 실행했다. 이 외부 실험 보호막은 제품의 sandbox가 아니다.

| 상태 | 검사 | 결과 |
|---|---|---|
| **ACTUAL_PASS** | `npm run typecheck` / `npm run build` | 타입 검사 / compiled ESM 생성 성공 |
| **ACTUAL_PASS** | 일반 unit/integration | **42/42**, fail/skip 0 |
| **ACTUAL_PASS** | 실제 Pi CLI RPC 통합 | **12/12**, fail/skip 0. 부모 test 1개 포함 |
| **ACTUAL_PASS** | 다중 파일과 loader | pass/fail, 같은 승인으로 red→green, TS enum·TSX/JSX 변환, CLI 및 실제 Pi의 구조화 count |
| **ACTUAL_PASS** | false-pass/권한 회귀 | 여러 빈 파일·빈 TS/TSX·skip/todo, 누락된 후속 파일, 임의 import/flag/glob/중복, loader alias·package drift·하위 cwd shadow, 모델 인자/승인 주입·미지원 통제 차단 |
| **ACTUAL_PASS** | 진단 | 정확한 누락 경로, 원본 exception 비노출, secret 형태 scrub, UTF-8 byte cap |
| **BLOCKED — 의도한 결과** | 실제 Atelier의 기존 설정으로 read-only `inspect` | `PATH_NOT_FOUND`와 `/home/lunardev/development/private/atelier/test/unit.test.mjs`를 출력. 테스트 dispatch 없음 |
| **NOT_RUN** | 실제 Atelier 단위/통합/e2e | 실행하지 않음. 예제와 실제 npm test 목록/파일 존재의 정적 일치만 별도 확인 |

최종 실행 로그와 source/build manifest는 `/tmp/veyrix-tsx-oRVdTv/`에 보관한다. `logs/tests-final.tap`, `logs/pi-final.tap`, `logs/atelier-inspect.json`, `pi-final/`, `verification-manifest.json`이 해당 보완의 근거다. 앞 절의 초기 27/11 결과나 이전 manifest를 현재 변경의 증거로 재사용하지 않는다. 초기 보완 검사 39/12 이후 경계 회귀를 추가하고 최종 42/12를 다시 실행했다.

### 한계와 보존

- 실제 tsx 변환·Pi 연결이 동작했다는 증거이지, 모든 tsconfig/TypeScript 문법·플랫폼·package 배치를 인증한 것은 아니다. package-version 제한을 자동 완화하지 않는다.
- package digest는 tsx 자체에 한정된다. esbuild 등 전이 의존성, tsconfig/프로젝트 입력 전체의 hash나 immutable snapshot이 아니다. 같은 UID/외부 writer/TOCTOU 한계와 `freshness: UNKNOWN`, `completion: UNAVAILABLE`, `isolation: none`은 유지한다.
- 진단 메시지는 제한적 scrub이며 비밀 탐지/격리를 보증하지 않는다. 미충족 `requiredControls`는 계속 실행 전에 차단한다.
- 실제 Atelier 설정·package.json, 사용자 Pi settings, 기존 설계 0.2/리뷰/Phase 1A 문서는 SHA-256 보존 검사 대상이다. Atelier 소스·인증·DB는 변경하지 않았고 `.env`는 읽지 않았다. 이 보완은 Veyrix 배포나 원본 사용자 프로필 지원을 추가하지 않는다.

## 8. 후속 보완 — digest 복사 없는 대화형 CLI

### 범위와 구현

사용자가 기존 절차로 Atelier 단위 테스트 **77개 통과 결과를 제공한 뒤**, 다음 우선순위인 CLI 사용성 개선을 승인했다. 해당 결과는 사용자 제공 관측이며 아래 개발 검증과 구별한다. 이번 작업에서는 실제 Atelier 설정/소스를 변경하거나 테스트를 다시 실행하지 않았다.

- `node /path/to/veyrix-harness/dist/src/cli.js run`: 현재 디렉터리의 설정을 읽고 Gate가 하나면 선택한다. 여러 개면 `--gate ID`가 필요하다. workspace/config/state-dir은 명시할 수도 있다.
- `src/terminal.ts`: 실제 executable/argv·cwd·환경 키·최소 개수·시간/출력 한도·저장소·통제 부재를 표시한다. argv의 제어 문자/줄바꿈/bidi는 literal로 escape하고, 환경값과 감지된 비밀은 숨긴다. 전체 값의 검토를 대신하거나 완전한 비밀 탐지를 보증하지 않는다.
- stdin/stdout 둘 다 TTY인 경우에만 `y`/`yes` 확인을 받는다. 대소문자와 앞뒤 공백은 허용하지만 다른 문자열·빈 입력·EOF·확인 중 SIGINT/SIGTERM은 승인하지 않는다. 취소에는 예약/evidence를 만들지 않는다.
- 확인 후에도 **표시했던 digest**를 그대로 사용한다. 재로딩된 계획이 달라지면 `PLAN_DRIFT`로 차단하며 새 digest로 자동 승인하지 않는다. 기존 verifier의 dispatch 직전 잠금/재검사도 유지한다.
- `src/verifier.ts`의 runtime/trust/필수 통제 검사만 공통 함수로 추출했다. UI에서도 확인 전에 안내하며 실제 runner에서 다시 검사한다. `run`은 config/trust/requiredControls를 수정하지 않는다.
- `src/cli.ts`: `run`과 `--help`/`help` 추가. 기존 `inspect`/`verify`/`report` JSON 및 exit-code 계약은 유지한다. `run`은 사람이 읽는 결과·테스트 수·시간·기록 ID를 출력한다. 종료 코드는 PASS 0 / FAIL 1 / BLOCKED·취소·오류 2다.
- `--yes`, `run --approve`, 파이프 입력 및 숨은 `/dev/tty` fallback은 없다. 확인은 선택한 Gate의 1회 호출에 한정한다. 모델의 Gate-ID-only API, 기존 Pi launch flags, evidence schema는 변경하지 않았다.

**이 확인은 인간 인증이나 v0.2 ContractApproval이 아니다.** PTY는 자동화할 수 있고 테스트도 그렇게 구동했다. 확인자 신원·신뢰 가능한 operator channel을 인증하지 않는다. 승인 영속화, Task/Admission, 예산, snapshot/freshness, 완료 판정, 자동 장애 복구를 추가한 것도 아니다. `UNKNOWN / UNAVAILABLE / advisory / none` 한계는 동일하다.

### 실제 검증과 증거

Node **24.15.0**, Linux **6.18.58.1-microsoft-standard-WSL2**, Pi CLI **1.4.0**에서 실행했다. 새 CLI 회귀는 Python **3.12.3** 표준 라이브러리 PTY 드라이버로 **실제 compiled CLI**를 구동한다. Python은 개발 테스트에만 필요하며 제품 의존성/설치 단계는 추가하지 않았다.

임시 HOME/XDG/TMPDIR, private user/mount/network namespace, read-only `/home/lunardev` bind를 사용했다. 빌드 시에만 이 프로젝트의 `dist/`에 쓰기를 허용했다. 이는 실험용 보호막이며 제품의 subprocess isolation 증거가 아니다.

| 상태 | 검사 | 결과 |
|---|---|---|
| **ACTUAL_PASS** | `npm run typecheck` | 최종 소스 타입 검사 성공 |
| **ACTUAL_PASS** | `npm run build` | 새 terminal module을 포함한 compiled ESM 생성 |
| **ACTUAL_PASS** | `npm test` | **52/52**, fail/cancelled/skipped 0; 신규 CLI/표시 회귀 10개 포함 |
| **ACTUAL_PASS** | 실제 PTY 흐름 | 확인 전 marker/store 부재, 확인 후 실행·읽기 쉬운 결과, 선택한 Gate 실패 시 exit 1 |
| **ACTUAL_PASS** | 확인 거부 경계 | 빈 입력/no/임의·유사 문자열/EOF/Ctrl+C/SIGTERM, stdin 또는 stdout 단독 비TTY, 자동 승인 인자 차단 |
| **ACTUAL_PASS** | 정책·변경 경계 | trust false/필수 통제는 질문 전 차단; 질문 중 명령/필수 통제 변경은 확인 후에도 미실행 |
| **ACTUAL_PASS** | 실행 중 SIGINT | FAIL/CANCELLED, 기존 관측된 process-group cleanup 및 잠금 해제 확인 |
| **ACTUAL_PASS** | `npm run test:pi` | **12/12**, fail/cancelled/skipped 0. 부모 test 1개 포함; 실제 모델 호출 대신 기존 로컬 provider fixture 사용 |
| **ACTUAL_PASS** | `npm pack --dry-run --ignore-scripts --json` | 패키징 미리보기 성공. 게시/설치하지 않음 |
| **STATIC** | 보존/문서 검사 | 기존 설계·리뷰·Phase 1A 9개 및 Pi settings SHA-256 일치; 로컬 문서 링크·패키지 파일 확인 |
| **NOT_RUN** | 실제 Atelier 재실행, 사용자 Pi/Web, 실제 모델 비용/품질 비교 | 이 작업의 범위 밖 |

증거 루트: `/tmp/veyrix-cli-ux-m2yOR4/`. 최종 로그는 `logs/typecheck-final.log`, `logs/build-final.log`, `logs/tests-final.tap`, `logs/pi-verified.tap`, `logs/pack-dry-run.json`이며 Pi fixture는 `pi-verified/`다. source/build와 증거의 현재 hash 목록은 `verification-manifest.json`에 기록한다. 이 목록은 시험 후 정적 보존 기록이지 runtime attestation이 아니다. `/tmp` 자료는 장기 보관을 보장하지 않는다.

초기 실험 설정에서 npm user/global config를 모두 `/dev/null`로 지정해 `double-loading config` 오류가 났다. 타입 검사는 시작되지 않았으며 해당 로그를 남겼다. 서로 다른 임시 경로로 수정한 뒤 실제 타입/빌드/테스트를 실행했다. 이후 회귀를 확장하고 최종 소스에 대해 전부 다시 실행했다. 이전 42/12나 중간 로그를 최종 52/12 결과와 합산하지 않는다.

사용법은 [README.md](README.md)의 `run` 절에 반영했다. 이번 완료 범위는 CLI 사용성 개선이며 본격적인 작업 관리 하네스 완성을 뜻하지 않는다.

## 9. 후속 보완 — 작업 기록 MVP

### 승인된 범위와 구현

작업 등록·계획 확인·검증 연결·상태 조회·중단을 구현했다. 현재 profile에는 인간 인증·워크스페이스 mutation lease·snapshot 인증이 없으므로, 이를 설계 0.2의 정식 TaskContract/ContractApproval/Admission으로 표시하지 않는다. 독립된 **`verifier-task-contract` / `verifier-task-state` / `verifier-task-stop`** bootstrap record를 사용한다. 설계 0.2와 기존 review/Phase 1A 원문은 바꾸지 않았다.

- `src/task-store.ts`: workspace별 운영자 선택 ID, 불변 목표/선언 경로/필수 Gate/예약 한도/plan 결합, private 권한·schema/checksum/binding 검사, 원자 state replace와 보수적인 동작 예약, 단조 stop marker.
- `src/tasks.ts`: 확인한 계약·계획 재검사, 동일 계약 내 반복 검증, 기존 evidence를 변경하지 않는 참조 연결, 기록된 결과 조회, 협력적 취소. 기존 workspace verifier lock을 그대로 공유한다.
- `src/task-cli.ts`: `task start/create/approve/run/status/list/stop`. start는 등록+TTY 확인이며 테스트를 실행하지 않는다. 확인 뒤 run에는 매번 digest나 새 확인을 요구하지 않는다. CLI 확인 기록은 `caller-confirmed / not-established`이며 인간 인증이 아니다.
- `src/terminal.ts`의 escape/표시/confirm을 재사용했다. 기존 단발 run과 JSON inspect/verify/report는 그대로 유지했다. Pi의 도구·설정·모델 API는 변경하지 않았다.
- `maxAttempts`는 기본 `max(5, Gate 수)`, 최대 100인 **durable 예약 횟수**다. 예약 후 BUSY·취소·차단도 소비한다. 설계 0.2의 정확한 dispatch/time/model 예산과 같다고 주장하지 않는다. revision/resume/한도 초기화는 없다.
- `recordedExecutionMs`는 연결된 evidence의 실행 시간 합계다. pending 실행이나 host 전체 시간/사용량/비용은 포함하지 않는다.
- 작업 ID를 실제 저장 경로로 사용하므로 공통 ID 검사의 `$`가 마지막 줄바꿈 앞에서도 일치하는 문제를 교정했다. 잘못된 ID의 말미 줄바꿈을 거절하고, 기존 정상 ID는 유지한다.
- Python PTY helper를 공유 테스트 파일로 옮겼고 신규 core/CLI 회귀를 추가했다. 새 runtime/dev dependency 설치는 없으며 package files에 [TASK_MVP.md](TASK_MVP.md)를 포함했다.

명령/상태/저장 계약의 상세는 [TASK_MVP.md](TASK_MVP.md)에 있다. 빈 acceptance를 완료로 인정하는 기능, Task finish/VERIFIED, 코드 수정·쓰기 차단, native host 연동, 현재 freshness, 자동 복구를 추가하지 않았다. task 없이 실행하는 legacy CLI/다른 state root/다른 host는 이 작업 기록의 통제 범위가 아니다.

### 중단과 실패 경계

stop 요청은 영구적이며 활성 owner가 marker를 읽어 기존 AbortSignal/관측된 Linux process-group cleanup을 사용한다. 단순 요청 저장 성공이나 PID 사망을 STOPPED의 증거로 사용하지 않는다. `STOP_REQUESTED`/`OPERATION_PENDING`은 살아 있는 실행 또는 불명 예약이다. stop 검사와 dispatch 사이 race·스케줄링 지연은 존재하며 즉시 미실행을 보증하지 않는다.

승인/state commit 실패, SIGKILL, stop 제어 기록 손상, 불명 cleanup, core evidence 저장 실패, task 참조 commit 실패에서는 예약을 유지한다. core에 PASS evidence가 있어도 task 연결이 commit되지 않았다면 성공으로 반환하거나 자동으로 연결하지 않는다. 제어 파일 손상은 자동으로 고치지 않는다. 한 작업의 결과가 모두 PASS여도 completion은 UNAVAILABLE, freshness는 UNKNOWN이다.

### 실제 검증

Node **24.15.0**, Pi CLI **1.4.0**, Linux WSL2, Python **3.12.3**의 기존 테스트 환경을 사용했다. 임시 HOME/XDG/TMPDIR, private user/mount/network namespace, read-only home bind를 유지하고 빌드의 `dist/`만 쓰기 허용했다. 이는 제품의 sandbox가 아니다.

| 상태 | 검사 | 결과 |
|---|---|---|
| **ACTUAL_PASS** | `npm run typecheck` / `npm run build` | 최종 타입 검사와 compiled ESM 생성 |
| **ACTUAL_PASS** | `npm test` | **72/72**, fail/cancelled/skipped 0; 작업 관련 회귀 20개 추가 |
| **ACTUAL_PASS** | 실제 compiled CLI + PTY | start 확인/거절, DRAFT 보존, 확인 대기 중 plan drift 차단, JSON create/run/status/list/stop, 이전 report 호환 |
| **ACTUAL_PASS** | 반복 검증/한도 | 같은 확인으로 red→green→red, 이력 불변, 선택 Gate 제한, 한도 소진과 재확인 후 소비량 보존 |
| **ACTUAL_PASS** | 정책/무결성 | 승인·명령·통제 주입, 빈 Gate, 잘못된 scope/ID, 다른 workspace의 기록 복사, 상태 경로의 기존 alias를 생성 전 거절, 권한/checksum/참조 손상 거절 |
| **ACTUAL_PASS** | 동시성과 중단 | 동일 task 두 호출 차단, 다른 task와 기존 workspace lock 공유, 별도 CLI stop의 실제 runner 취소, observed-group cleanup |
| **ACTUAL_PASS** | crash/저장 실패 | 실제 SIGKILL 후 task/core 예약 유지; 승인·예약·evidence·참조 commit 실패에서 false pass/자동 재실행 없음 |
| **ACTUAL_PASS — 한계 재현** | 선언 범위 밖 쓰기 | trusted fixture check가 선언 범위 밖의 harmless marker를 기록했다. scope가 sandbox가 아님을 확인했으며 test coverage/VERIFIED로 표시하지 않음 |
| **ACTUAL_PASS** | `npm run test:pi` | 기존 실제 CLI RPC 통합 **12/12**, fail/cancelled/skipped 0. 부모 test 포함; 새 task 기능의 Pi 연동 인증은 아님 |
| **ACTUAL_PASS** | `npm pack --dry-run --ignore-scripts --json` | compiled task module/문서 포함; 게시/설치 없음 |
| **STATIC** | 보존/문서/패키지 검사 | 기존 9개 설계·리뷰·Phase 1A 및 Pi settings SHA-256 일치, 기존 lockfile/Pi 확장 보존, 로컬 문서 링크 |
| **NOT_RUN** | 실제 Atelier 재실행·설정 변경, 실제 사용자 Pi/Web, 비용 비교, full T01–T23 | 이번 범위 밖 |

첫 타입 검사에서 `evidence` 배열의 타입 추론이 TS7034/TS7005로 실패했다. `Evidence[]`를 명시한 뒤 타입/빌드/실제 테스트를 실행했고, 후속 회귀를 추가한 상태 경로 회귀까지 추가한 최종 소스로 위 72/12를 다시 검증했다. 초기 로그는 성공 결과로 세지 않는다.

증거 루트는 `/tmp/veyrix-task-0s4uue/`다. 최종 `logs/typecheck-final.log`, `logs/build-final.log`, `logs/tests-final.tap`, `logs/pi-verified.tap`, `logs/pack-dry-run.json`, `pi-verified/`와 `verification-manifest.json`을 남긴다. source/build hash는 시험 후 정적 기록이며 runtime attestation이 아니다. 임시 디렉터리의 장기 보존은 보장하지 않는다.

기존 사용자 설정, Atelier 소스/설정/DB, Veyrix 배포는 변경하지 않았다. 다음 단계인 입력 snapshot/검증 유효성, 정식 admission/권한, 안전한 완료 판정과 Pi coding 흐름 연결은 여전히 별도 범위다.

## 10. 후속 보완 — 부분 입력 관찰과 STALE view

### 범위와 설계 경계

사용자가 다음 단계 진행을 요청한 뒤 입력 스냅샷/변경 감지를 구현했다. **운영자가 명시한 공통 읽기 범위의 부분 관찰**부터 지원하며, 전체 Git/index domain·dependency closure·실행 stability까지 완성한 것으로 표시하지 않는다. 설계 0.2와 과거 리뷰/보고 내용을 소급 변경하지 않았다. 구체적인 설정·결과·제약은 [INPUT_OBSERVATION.md](INPUT_OBSERVATION.md)에 있다.

- `src/config.ts`: 선택적 `snapshot` 설정, 고정 profile/명시 경로 검증. 이미 승인된 config digest를 경로/명령 재해석 전에 확인하는 선택 인자를 추가했다.
- `src/observation.ts`: 제한된 실제 bytes/mode/type/디렉터리 이름 관찰, 현재 비교, 고정 plan identity 재확인. 원문 내용은 기록하지 않는다. symlink/알려진 hardlink/특수 파일/누락/읽기 불명/캡처 변동/한도 초과를 일치나 완전성으로 승격하지 않는다.
- `src/task-store.ts`: 선택적 불변 `snapshotPolicy`, `verifier-input-observation`의 schema/checksum/task/contract/evidence/domain binding, private exclusive 저장, attempt 참조. 기존 snapshot 없는 기록은 변환하지 않는다.
- `src/tasks.ts`: 검증 전후 관찰과 현재 status view. 모든 Gate가 동일한 관찰 범위를 공유한다. `history[].current`/`gates[].current`에 STALE/UNKNOWN을 표시하며 과거 evidence/status는 고치지 않는다. list/stop은 현재 입력을 다시 해시하지 않는다.
- `src/terminal.ts`, `src/task-cli.ts`: 실제 TTY에서 추가 읽기/제외/비격리/부분 관찰을 표시한다. 확인 중 정책 변경은 PLAN_DRIFT다. 모델 도구나 자동 승인/waiver는 추가하지 않았다.
- `FRESH`는 없다. bytes가 같거나 A→B→A로 돌아온 경우에도 UNKNOWN이다. 전체 dependency/Git index/환경 identity와 실행 안정성이 미확인이다. `completion: UNAVAILABLE`, advisory/none을 유지한다.
- 실행 관측 PASS와 현재 입력 view를 구분한다. `task run` exit 0이어도 task freshness가 STALE일 수 있다. 단발 run/verify/report/Pi `vh_verify`의 관측 계약은 그대로다.

### 실패·보존 경계

추가 reader는 frozen policy만 사용한다. 변경된 config의 새 읽기 범위를 따라가지 않는다. 알려진 비밀 이름·`.git`/`node_modules`·명시 제외 경로는 추가 읽기에서 제외하지만, 이것은 기존 plan resolver나 프로젝트 코드의 접근 통제가 아니다. 필요한 `requiredControls`를 대체/완화하지 않는다. Git subprocess나 새 dependency는 추가하지 않았다.

부분 관찰은 한 회 2048 entries/경로 128 KiB/파일 8 MiB/내용 32 MiB와 I/O 사이의 5초 soft 한도를 갖는다. 캡처 불명은 UNKNOWN이며 실제 테스트 결과를 위조하지 않는다. 반면 기록/참조 저장 불명은 예약을 남기고 task 성공/자동 재시도를 거절한다. 직접 코드 점검에서 후 관찰 저장 구간까지 stop polling과 commit 직전 재확인을 유지하도록 보완했다. 새 관찰 record가 남았더라도 연결 전에 stop 제어가 손상되면 orphan을 자동 채택하지 않는다.

Namespace/read-only mount는 테스트 보호다. 추가 reader의 `O_NOFOLLOW`/ancestor 검사도 악의적 rename race에 대한 완전한 격리가 아니다. 최초 task baseline, 출력 scope inventory, formal denyRead/admission, writer lease/barrier, safe completion은 여전히 미구현이다. 비용/시간/품질 이득은 측정하지 않았다.

### 실제 검증과 증거

| 상태 | 방법·범위 | 결과 |
|---|---|---|
| **ACTUAL_PASS** | `npm run typecheck` / `npm run build` | 최종 source 타입 검사/compiled ESM |
| **ACTUAL_PASS** | `npm test` | **92/92**, fail/cancelled/skipped 0; 이전 72개에 관찰 18개와 compiled CLI/PTY 2개 추가 |
| **ACTUAL_PASS** | 실제 파일/부분 입력 비교 | 같은 크기/복원한 timestamp에도 bytes 변화, mode/type/추가/삭제, 공통 입력의 다중 Gate STALE, red→green 이력, 전후 변화와 A→B→A 구분 |
| **ACTUAL_PASS** | Git fixture | skip-worktree/assume-unchanged로 diff가 비어 있어도 선택 범위의 실제 변경 감지; 명시한 ignored 입력도 관찰. 전체 Git domain 인증 아님 |
| **ACTUAL_PASS** | read/한도/오류 fixture | 알려진 제외/alias/FIFO, 누락, 큰 파일/entry cap, 취소; fs.open interposition에서 허용 파일 호출을 확인하고 제외 파일 호출 없음, 주입한 EACCES 처리. OS 전체 secret isolation 인증 아님 |
| **ACTUAL_PASS** | storage/control fault injection | 누락/손상/참조 제거·잘못된 evidence binding 차단, 관찰 저장 실패와 publish 후 stop 제어 손상에 예약 유지, BUSY의 NOT_EXECUTED 의미 보존 |
| **ACTUAL_PASS** | 실제 compiled CLI/PTY | 추가 읽기 확인, 정책 확대 중 승인 거절, 과거 PASS/현재 STALE 표시, JSON/report 호환 |
| **ACTUAL_PASS** | `npm run test:pi` | 실제 Pi CLI 1.4.0 RPC 회귀 **12/12**, fail/cancelled/skipped 0. 부모 test 포함이며 새 입력 관찰의 Pi task 연동 인증은 아님 |
| **ACTUAL_PASS** | `npm pack --dry-run --ignore-scripts --json` | compiled 관찰 module/사용 문서 포함; 게시/설치 없음 |
| **STATIC** | 보존·문서·패키지 | 설계/리뷰/Phase 1A 9개, Pi settings, lockfile/Pi source 보존; 링크/설정 fragment/패키지 검사 |
| **NOT_RUN** | 실제 Atelier 재실행/설정 변경, 사용자 Pi/Web, 비용 비교, 전체 설계 수용 | 이번 범위 밖 |

첫 타입 검사에서는 `BigIntStats`를 `node:fs/promises`에서 찾는 TS2694가 발생했다. 타입 import를 `node:fs`로 교정한 뒤 실제 테스트를 수행했다. 대상 21개 회귀와 전체 91/12는 중간 체크포인트로 보존하며 최종 92/12와 구분한다. codemode 도구의 `uv_cwd` 오류는 도구 호출 전 발생했고 네이티브 도구로 진행했다. subagent/독립 에이전트 검토를 실행한 것은 아니다.

증거 루트: `/tmp/veyrix-inputs-8YUuIK/`. 최종 `logs/typecheck-final.log`, `logs/build-final.log`, `logs/tests-final.tap`, `logs/pi-final.tap`, `logs/pack-dry-run.json`, `pi-final/`, `verification-manifest.json`을 남긴다. hash manifest는 **STATIC_AFTER_TESTS**이며 runtime attestation이 아니다. `/tmp`의 장기 보존을 보장하지 않는다. 원본 사용자 인증/설정을 테스트에 전달하지 않았고 원본 auth 내용 비교도 하지 않았다.

## 11. 후속 보완 — 필수 파일 사전 검사와 관찰 불명 사유

### 범위와 구현

계속 진행 요청에 따라 입력 관찰의 다음 제한적 단계로 **명시적인 필수 일반 파일 검사**를 추가했다. 전체 Git domain/dependency resolver, formal admission, immutable inputs 또는 VERIFIED 완료 기능이 아니다. 설정과 결과 의미는 [INPUT_OBSERVATION.md](INPUT_OBSERVATION.md)에 갱신했다.

- `snapshot.requiredFiles`: 선택적 1~64개 정확한 workspace 상대 일반 파일 목록. 읽기 범위/제외를 자동 확대하지 않고 glob·빈 목록·중복·임의 waiver 필드를 거절한다. 기존 필드 없는 설정에 요구사항을 자동 추가하지 않는다.
- `src/observation.ts`: 필수 선언 중 허용 범위에 있는 파일을 먼저 관찰하되 전체 공통 관찰 범위를 축소하지 않는다. 선택적 entry `issue`로 경로별 원인을 남기며, 이 진단은 내용 identity에서 제외한다. 이전 issue 없는 관찰도 그대로 읽는다.
- `src/input-check.ts`: 기록된 entries의 요약과 선언 파일만의 확인 상태. NOT_CONFIGURED/NOT_OBSERVED/OBSERVED/INCOMPLETE를 구분한다. 문제 표본은 16개/합계 JSON 4096 bytes로 제한하고 생략 여부를 표시한다. 수치는 전체 프로젝트/의존성/테스트 커버리지가 아니다.
- `src/verifier.ts`: 승인·신뢰·필수 통제·취소 및 workspace lock 뒤에 같은 core 검사를 사용한다. 필수 파일의 해시를 얻지 못하면 `BLOCKED / REQUIRED_INPUTS_UNOBSERVED`, execution null로 evidence를 남기고 dispatch하지 않는다. 검사 후 plan을 다시 확인한다. 단발 CLI/Pi 경로도 검사를 생략하지 않는다.
- `src/cli.ts`, `src/terminal.ts`, `src/task-cli.ts`: inspect의 표시용 정책과 TTY의 읽기/필수 목록, task status의 경로별 문제/필수 상태를 표시한다. 실패 로그는 기존 bounded/redacted excerpt를 재사용하고 core evidence/verification-result 형식은 유지한다.
- `src/tasks.ts`: 필수 입력 차단 후에도 status로 현재 관찰을 할 수 있다. 과거 BLOCKED는 보존하고 새 실행은 명시적으로 요청해야 한다. 차단된 예약도 예산을 소비한다. before/after/current의 관찰 제한은 `current.observationIssues`로 분리한다.
- Pi 도구 입력은 Gate ID만이다. 확장 source/사용자 설정 변경이나 새 승인/waiver 도구, dependency 설치는 없다. task-aware Pi coding loop를 완성한 것은 아니다.

### 실제 검증

동일 Node 24.15.0 / Pi CLI 1.4.0 / WSL2 Linux와 disposable HOME/XDG/TMPDIR, user/mount/network namespace를 사용했다. home은 read-only로 두고 build의 dist만 쓰기 허용했다. 이 실험 보호는 제품 backend가 아니다.

| 상태 | 방법·범위 | 결과 |
|---|---|---|
| **ACTUAL_PASS** | `npm run typecheck` / `npm run build` | 최종 타입 검사와 compiled ESM |
| **ACTUAL_PASS** | `npm test` | **110/110**, fail/cancelled/skipped 0. 이전 92개 + 입력 검사 15개 + compiled CLI/PTY 3개 |
| **ACTUAL_PASS** | core 미실행 fixture | 누락·범위 밖·제외·보호 이름·config·디렉터리·symlink/hardlink·큰 파일 차단, execution null/marker 부재, explicit retry |
| **ACTUAL_PASS** | 읽기 오류/제어 경계 | 주입 EACCES, 실제 읽기 중 fixture 변동, 검사 중 config drift/취소, 신뢰/통제/미승인 Gate/요청 주입은 추가 읽기 전에 거절 |
| **ACTUAL_PASS** | 이력·범위·진단 | 모든 Gate의 공통 필수 목록, 차단 예산 소비, 현재 입력 복구와 과거 BLOCKED 분리, 전후 불명 사유 보존, 제한된 표본과 known-secret scrub, 이전 관찰 identity 호환 |
| **ACTUAL_PASS** | compiled CLI/PTY | task 확인/차단/status/복구, 단발 run의 추가 읽기 확인, inspect/verify/report와 waiver flag 거절 |
| **ACTUAL_PASS** | `npm run test:pi` | **13/13**, fail/cancelled/skipped 0. 실제 최소 CLI RPC에서 missing→present→missing, 모델의 requiredFiles/allowMissing 주입 거절; 부모 test 포함 |
| **ACTUAL_PASS — 한계 재현** | 검사 뒤 fixture writer | preflight 이후 dispatch 상태 기록 경계에서 필수 파일을 삭제해도 독립된 테스트가 PASS할 수 있었다. UNKNOWN/UNAVAILABLE/none 유지; immutable input binding이나 원자적 존재 보장 아님 |
| **ACTUAL_PASS** | `npm pack --dry-run --ignore-scripts --json` | compiled input-check 및 기존 문서 포함; 게시/설치 없음 |
| **STATIC** | 보존 | 기존 9개 역사 문서/Pi settings, package/lockfile 및 Pi 확장 source hash 보존. 앞선 보고 본문 유지 |
| **NOT_RUN** | 실제 Atelier 변경/재실행, 사용자 Pi/Web, 비용/품질 비교, 전체 설계 수용 | 이번 범위 밖 |

대상 테스트 22개는 먼저 통과했다. 첫 전체 회귀는 **108/109**였다. 기존 entry cap fixture가 동시 부하에서 5초 시간 한도에 먼저 도달했는데 entry 사유만 기대했다. 제품 한도를 늘리거나 실패를 무시하지 않고 해당 fixture의 clock을 고정해 entry cap만 검사하고, 별도 제어 clock fixture에서 TIME_LIMIT을 검사했다. 수정 후 최종 110/13을 다시 실제 실행했다. 이 clock/interposition/fault injection 검사는 OS 격리나 모든 파일시스템의 wall-time 보장을 인증하지 않는다.

증거 루트: `/tmp/veyrix-required-LZI3TB/`. 최종 `logs/typecheck-final.log`, `logs/build-final.log`, `logs/tests-final.tap`, `logs/pi-final.tap`, `logs/pack-dry-run.json`, `pi-final/`와 `verification-manifest.json`을 보관한다. 실패는 `logs/tests-109-failed.tap`, 초기 대상 검사는 `logs/targeted-1.tap`에 분리했다. manifest는 시험 후 **STATIC_AFTER_TESTS**이며 runtime attestation이나 장기 보존 보장이 아니다.

전후 snapshot의 전체 입력 폐쇄, Git index/domain, writer 소유권/실행 안정성, formal read/deny·Admission 및 완료 판정은 여전히 남아 있다. OBSERVED는 선언한 파일을 읽었다는 뜻이지 FRESH/VERIFIED가 아니다. 사전 검사 시간은 Gate execution duration/recordedExecutionMs에 포함되지 않는다. `requiredControls`가 필요하면 이 추가 검사로 대체하거나 제거해 실행하지 않는다. 원본 Atelier/사용자 Pi 설정·인증을 변경하거나 테스트에 전달하지 않았다.

## 12. 연속 진행 1번 — 입력 domain 지원 부분집합과 최초 기준

### 범위·구현

핵심 1~7번 연속 진행 승인에 따라 먼저 입력 모델을 확장했다. 새로운 `workspace-inputs-v2`는 명시적으로 선택하는 별도 프로필이며 v1 작업/관찰을 재해석하지 않는다. [INPUT_DOMAIN.md](INPUT_DOMAIN.md)에 정확한 부분집합을, [EXECUTION_PROGRESS.md](EXECUTION_PROGRESS.md)에 다음 단계의 결정 지점을 기록한다.

- `src/git-index.ts`: Git 공식 index 형식에 근거한 bounded SHA-1 v2/v3 reader. root `.git/index`만 별도 읽고 checksum/경로/정렬/flags/extensions를 검사한다. Git 명령/config/includes/hooks/HEAD/object DB를 사용하지 않는다. 파일별 object ID와 index 원문은 저장하지 않는다. v4/SHA-256/linked worktree/split/sparse/unmerged/gitlink는 UNKNOWN이다.
- `src/config.ts`, `src/observation.ts`: 별도 profile/schema/domain identity, explicit `dependencyRoots`와 `outputPaths`, 실제 파일/설치 tree/고정 runner 계획·환경 지문을 결합한다. `.git`에 대한 명시 제외가 metadata grant보다 우선한다. 선택 의존성의 directory/읽힌 manifest를 요구하지만 설치 성공·lock 일치·transitive closure를 주장하지 않는다.
- tracked 파일과 untracked/ignored 관찰을 구분하되 Git ignore는 해석하지 않는다. Git index/stat cache는 실제 파일 bytes를 대신하지 않는다. 읽기 범위 밖 tracked/명시 command 입력은 자동으로 읽지 않고 차단한다. source/test/config를 출력으로 숨기지 못하며, 출력은 inventory만 표시하고 입력 비교에서 제외하지 않는다.
- `src/verifier.ts`: v2는 모든 실행 경로에서 공통 사전 관찰을 거친다. 필요한 index/선택 tree/환경 또는 알려진 입력이 미관찰이면 `INPUT_DOMAIN_UNOBSERVED`, execution null이다. 필수 파일 검사는 기존 reason을 유지하며 모델은 Gate ID만 전달한다.
- `src/task-store.ts`, `src/tasks.ts`: 최초 확인 뒤 immutable baseline record와 approval 참조를 저장한다. 초기 dirty/untracked와 불명 상태를 보존한다. 재확인/후속 state transition으로 기준을 교체하지 않는다. baseline 공개/참조 commit·stop 제어 불명은 lock 유지와 reconciliation으로 남기며 자동 채택하지 않는다.
- CLI/TTY: 추가 Git/의존성 읽기와 최초 기준을 표시한다. v2 승인 후 status는 첫 실행 전에도 현재 입력과 기준을 비교한다. DRAFT/list/stop에서는 관찰하지 않는다. standalone/Pi에는 task baseline을 자동 생성하지 않는다.

모든 관찰은 partial/unverified이고 모든 결과는 advisory/none/UNAVAILABLE이다. baseline은 **관찰 record만 불변**이지 실행 파일 image가 아니다. 기존 `requiredControls`를 충족하거나 formal Admission/strict Modify/finish를 구현한 것도 아니다. 전체 Git non-ignored domain, dependency/environment closure는 여전히 미완이다.

### 실제 검증

| 상태 | 방법·범위 | 결과 |
|---|---|---|
| **ACTUAL_PASS** | `npm run typecheck` / `npm run build` | 최종 source 검사/compiled ESM |
| **ACTUAL_PASS** | `npm test` | **133/133**, fail/cancelled/skipped 0. 이전 110 + domain 22 + compiled CLI/PTY 1 |
| **ACTUAL_PASS** | 실제 Git 2.43.0 fixture | v2/v3, assume-valid/skip-worktree 아래 실제 bytes 변화, index-only 변화, ignored/untracked 관찰; 원본 Git 설정/hook 실행 없음 |
| **ACTUAL_PASS** | index/reader 부정 fixture | 손상/지원 밖 형식·mode·stage·extension·경로, linked-worktree pointer 거절, 명시 `.git` 제외 우선, 읽기 중 index 변동 |
| **ACTUAL_PASS** | scope/의존성/환경 | tracked 범위 밖/보호 파일 미열기, 선택 package만 읽기, 누락·빈 tree·alias·manifest 미확인 차단, 환경 변경과 값 미저장, 변경 config의 새 command 미해석 |
| **ACTUAL_PASS** | 알려진 command 입력 | empty index에서도 비추적 test 입력이 read scope 밖이면 추가 읽기 없이 실행 차단 |
| **ACTUAL_PASS** | 최초 기준/저장 경계 | 초기 dirty/untracked 보존, 재확인·state 전이 기준 교체 금지, 누락/잘못된 참조 차단, baseline publish 후 실패/stop 손상에 lock 유지, orphan 미채택 |
| **ACTUAL_PASS** | 실제 compiled CLI/PTY | 추가 읽기 설명, 확인 전 baseline 없음, 확인 후 최초 기준/JSON·인간용 status, 의존성 변경 STALE |
| **ACTUAL_PASS** | `npm run test:pi` | 실제 최소 Pi CLI 1.4.0 RPC **14/14**, fail/cancelled/skipped 0. missing index→BLOCKED, 준비 후 명시 호출→PASS, 정책 주입 거절. 부모 test 포함이며 task-aware coding loop 인증 아님 |
| **ACTUAL_PASS** | `npm pack --dry-run --ignore-scripts --json` | compiled Git index module/새 guide 포함; 게시/설치 없음 |
| **STATIC** | 개발 환경·보존 | Node 24.15.0 / WSL2 Linux, 일회용 HOME와 namespace 시험 보호 유지. 기존 9개 역사 문서/Pi settings, lockfile/Pi source 및 앞선 보고 본문 보존. 두 예제와 두 설정 fragment의 schema 검사 |
| **NOT_RUN** | 실제 Atelier/사용자 Pi/Web, 외부 모델 비교, 전체 설계 수용, 독립 에이전트 리뷰 | 이번 checkpoint에서 실행하지 않음 |

초기 domain 대상 16개와 중간 전체 132/14는 별도 로그로 보존했다. 직접 점검에서 metadata 제외 우선순위, baseline 참조 교체, 비추적 command 입력 누락 경계를 추가 보완하고 최종 133/14를 다시 실행했다. typecheck/test 실패를 무시하거나 제품 한도를 늘린 과정은 없다. package는 새 guide 포함 목록만 변경하고 dependency 설치/업그레이드는 하지 않았다.

### 2번 진입 상태

**BLOCKED — 사용할 기존 immutable-input/격리 backend와 실행 대상이 아직 선택·인증되지 않았다.** 도구 경로 확인에서는 Docker client 및 unshare/setpriv/nsenter가 있고 PATH의 bwrap/podman과 기본 Docker socket은 없었다. 다른 Docker context의 가능성을 부정하지 않는다. 원본 Docker 설정/인증, daemon/이미지/컨테이너는 조사·변경하지 않았다. namespace 개발 fixture를 제품 backend로 승격하거나 chmod/hash 재검사로 안정성을 주장하지 않는다.

따라서 3~6번의 정식 권한/수정 루프/복구/완료를 완성했다고 표시하지 않고, 사용할 로컬 backend/고정 image 또는 별도 환경 준비 결정을 요청한다. 실제 모델 비교는 대상과 예산도 필요하다. 후속 UI/다중 host/Evolution으로 범위를 넓히지 않는다.

증거 루트: `/tmp/veyrix-domain-dv1c7h/`. 최종 `logs/typecheck-final.log`, `logs/build-final.log`, `logs/tests-final.tap`, `logs/pi-final.tap`, `pi-final/`, `logs/backend-discovery.txt`, pack/schema/static 검산과 `verification-manifest.json`. manifest는 **STATIC_AFTER_TESTS**, `/tmp`는 장기 보존 보장이 없다. 원본 프로젝트·사용자 설정/인증을 fixture에 전달하지 않았다.

## 13. 로컬 Docker 읽기 전용 확인 — runtime 이미지 승인 대기

사용자가 로컬 Docker 사용 방향을 승인하여 context/daemon/보유 이미지 metadata를 조사했다. **제품 코드 변경이나 Docker backend 인증 시험은 아니다.** 기존 133/14 회귀는 §12의 checkpoint이며 이번에 재실행하지 않았다.

| 상태 | 방법·범위 | 결과 |
|---|---|---|
| **ACTUAL_PASS** | Docker CLI context show/inspect와 명시적 Unix socket의 version/info | `rootless`, `/run/user/1000/docker.sock`, client/server 29.4.1, API 1.54, Linux amd64. 기본 socket 부재와 구분 |
| **STATIC** | daemon이 보고한 security options | rootless / builtin seccomp / cgroupns. 실제 filesystem/network/descendant 통제 인증은 아님 |
| **STATIC** | 기존 `node` image inspect의 환경 선언 | image `sha256:55fb5f5a527ea2c5c4a95f963e48ef90aa38c7b346054fdc8ee9957a2b55d205`, 선언 `NODE_VERSION=24.22.1`; 실제 binary 실행은 하지 않음 |
| **ACTUAL_PASS — 부재 확인** | 로컬 `image inspect node:24.15.0-bookworm-slim` | exit 1 / No such image. inspect는 image를 다운로드하지 않음 |
| **BLOCKED** | 현재 pinned Node 24.15.0의 Docker Gate 통합 | 호환 runtime image 미준비. 다른 Node patch로 자동 대체하지 않음 |
| **NOT_RUN** | container 실행/격리 음성 시험/Gate/불변 입력 | pull/build/create/start/exec/mount/volume/service 조작 없음 |
| **STATIC** | 구현 bytes 보존 | source/test/dist/package/lock/config example hash 동일. 진행 문서와 이 보고서만 갱신 |

첫 image Go-template 조회는 선택 필드 `Config.User` 부재로 exit 1이었다. 설정을 바꾸지 않고 JSON에서 필요한 image ID/platform/Node 선언/entrypoint/volume metadata만 추출했다. Docker API 문서 한 URL의 읽기 추출 실패도 provider 설정 변경으로 우회하지 않았다. 기존 프로젝트 전용 image의 내용을 조사/실행하거나 인증 값을 출력하지 않았다.

context 선택 후 재확인은 빈 임시 Docker client config/HOME, 명시적 socket, 제한된 환경으로 수행했다. Docker context 설정은 native CLI가 조회했으며 원본 인증 자료를 fixture에 복사하지 않았다. 이 관찰은 원래 Docker 설정/인증 파일의 내용 동일성 검사나 container lifecycle 시험을 대신하지 않는다.

다음 필요 결정은 공식 `node:24.15.0-bookworm-slim` 한 이미지의 다운로드 허용 여부다. 허용 시 취득한 digest/platform을 고정하고 실제 runtime/통제 fixture를 먼저 확인한다. 이미지 미준비를 이유로 runtime pin/requiredControls를 완화하거나 기존 application image를 재사용하지 않는다. 다른 프로젝트·이미지·볼륨 정리와 서비스 재시작도 범위 밖이다.

증거: `/tmp/veyrix-docker-discovery-uF77lM/discovery.json`, `discover.mjs`, `source-before.json`, `validation.json`. 운영 코드가 바뀌지 않은 읽기 전용 발견 단계이며, `/tmp` 장기 보존과 Docker 보안 인증을 주장하지 않는다.

## 14. Docker 복사본 실행 — 지원 부분집합

공식 Node 24.15.0 image 한 개의 다운로드 승인 후 로컬 rootless endpoint만 사용했다. 제품은 자동 pull/build를 하지 않는다. 빈 임시 HOME/client config, 명시적 Unix socket으로 취득한 linux/amd64 image를 고정했다.

```text
Docker client/Engine 29.4.1 / API 1.54 / cgroup v2 systemd
실제 Node 실행 v24.15.0 / UID 65534 / rootfs write EROFS
base image sha256:4e6b70dd6cbfc88c8157ba19aa3d9f9cce6ba4703576d55459e45efcbc9c5f5d
```

`src/materialize.ts`는 v2 관찰과 같은 read buffer를 제한된 일반-file/directory tar로 만든다. source 후속 변경은 복사본에 반영하지 않는다. mode를 0644/0755로 정규화하고 protected/excluded/config/Git 원문은 복사하지 않는다. manifest/observation/archive 지문을 실행 identity에 결합한다. 수집 자체의 다중 파일 원자성이나 전체 dependency/environment closure를 주장하지 않는다.

`src/docker-backend.ts`는 시작하지 않는 소유 staging container→tar stdin 복사→일회용 input image commit→readonly 실행 container를 사용한다. 원본 workspace/HOME/socket bind·volume이나 mutable-workspace fallback은 없다. client bytes/endpoint/daemon/version/image/platform을 고정하며 project code 전 bootstrap에서 실제 Node/UID/cgroup/readonly/network/capability/seccomp/no-new-privileges 및 파일/membership/manifest identity를 검사한다. 최종 container의 logging driver는 **none**, attach output만 수집한다.

256 MiB memory/swap 동량, PID64, CPU1 quota, /tmp 64 MiB tmpfs를 적용했다. 기존 time/output 제한과 소유 container KILL/정리를 연결했다. 잔류 live process는 정리 후에도 UNEXPECTED_DESCENDANTS, OOM은 DOCKER_RESOURCE_LIMIT로 차단한다. 정리 범위는 owned-docker-resources-only이며 native process-group claim과 구분한다. 시작 전 차단의 backend identity 값은 선언값이지 실행 인증이 아니다.

| 상태 | 방법·범위 | 결과 |
|---|---|---|
| **ACTUAL_PASS** | 고정 image 실제 runtime probe | Node v24.15.0, UID65534, capability0/NoNewPrivs1/Seccomp2, 실제 memory/PID/CPU 값, interface lo만, rootfs EROFS |
| **ACTUAL_PASS** | immutable image/manifest fixture | image commit 뒤 원본 FIRST→LATER 변경에도 FIRST 실행. 업로드 내용 corruption이면 bootstrap BLOCKED, project marker 미출력 |
| **ACTUAL_PASS** | filesystem/host/secret/network 음성 fixture | source/rootfs write·unlink/chmod 거절, host synthetic file/socket/제외 .env/Git/config 읽기 ENOENT, 192.0.2.1 연결 ENETUNREACH, /tmp 쓰기 허용 |
| **ACTUAL_PASS** | timeout/abort/output cap/descendant/OOM | container 종료·소유 ID 정리, detached session child 실제 관찰 뒤 live process 부재, 잔류 자식/OOM은 PASS 아님 |
| **ACTUAL_PASS** | 불명 효과와 부모 사망 fixture | commit 응답 유실은 orphan 미채택/lock 보존/BUSY. 부모 SIGKILL 뒤 container가 살아 있음을 확인하고 자동 재실행 안 함 |
| **ACTUAL_PASS** | 중간 checkpoint | typecheck/build, 일반 **144/144**, Docker **14/14**, 실제 최소 Pi **15/15**. 최종 확장 회귀는 §15에 별도 기록 |
| **NOT_RUN** | 범용 보안 인증/원본 프로젝트/사용자 Pi·Web/다른 Docker/Node | 이번 부분집합으로 인증하지 않음 |

최초 runtime probe는 local log-driver의 max-file=1과 압축 조합 오류로 start 실패했다. 실패 로그를 보존하고 옵션 수정 후 통과했다. 이후 원문 Gate log를 daemon에 남기지 않도록 **none**으로 변경해 실제 attach와 빈 docker logs를 재검증했다. initial typecheck의 TS1294(erasableSyntaxOnly의 parameter property), TS2345(test 인자 타입)도 수정하고 로그를 보존했다. Docker 2차 suite는 detached fixture의 프로세스 이름을 node로 가정하여 **13/14**였다. 고유 process.title로 실제 PID/session을 관찰하게 고쳤고, product도 잔류 자식이 있으면 PASS하지 않도록 보강하여 최종 14/14를 확인했다. 한도나 통제를 제거하지 않았다.

부모 SIGKILL 후 시간 제한이 daemon에서 독립 강제되는 것은 아니다. source 원문은 staging/image에 복사되며 불명 정리 시 남을 수 있다. 동일 UID/daemon/kernel 신뢰와 secret 탐지 한계도 유지한다. 따라서 **requiredControls 비어 있지 않으면 여전히 pre-dispatch BLOCKED**, 모든 public 보장은 advisory/none/UNKNOWN/UNAVAILABLE다. 새 backend 선택은 새 config/plan/task 확인이 필요하고 모델 요청은 Gate ID뿐이다.

기존 application image/컨테이너/볼륨/서비스·원본 프로젝트는 변경하지 않았다. 불명 fault의 fixture 정리는 테스트 드라이버가 자신이 만든 소유 ID/label/daemon을 확인하여 수행한 것이며, 제품의 recovery/lock 삭제 기능이 아니다. 명시적으로 받은 base image는 남겼다.

계약·한계·재현: [DOCKER_INPUTS.md](DOCKER_INPUTS.md). 증거 루트 `/tmp/veyrix-docker-stage-RC4sye/`: `logs/image-pull.log`, `runtime-probe*.mjs`, `logs/runtime-probe*.json`, `logs/typecheck-*.log`, `logs/docker-2.tap`(실패), `logs/*-6.*`(중간), `logs/docker-7.tap`(logging none), 최종 파일은 §15. Docker 공식 create/cp/commit/logging 문서를 확인했으며 문서 설명과 실측을 구분했다.

## 15. task-aware Pi 검증·읽기 전용 조사와 권한 경계

사용자의 연속 진행 지시에 따라 정식 권한을 임의로 발급하지 않고 가능한 독립 후속 부분을 구현했다.

- `src/task-verifier.ts`, `src/tasks.ts`, `pi/extension.ts`: 운영자 launch의 **기존 승인 task ID + 정확한 contract digest**를 선택적으로 고정한다. config/plan/Gate 선택이 일치해야 하고 예약 lock 안에서도 contract 지문을 다시 확인한다. DRAFT/계약 변경/stop/소진을 standalone으로 우회하지 않는다. session을 바꿔도 이력/예산을 유지한다. 응답에 고정 task/attempt/횟수를 추가하지만 모델 입력은 계속 `vh_verify({gateId})` 하나다.
- **native read/write/edit/bash는 열지 않았다.** 실제 Pi red→외부 fixture repair→green과 새 session/횟수 소진/stop, task/backend/image 주입 거절을 시험했다. task-aware verifier 기록이지 normal coding repair/host mutation lease 인증이 아니다. 실제 Pi+task+Docker 조합도 실행했다.
- `src/diagnose.ts`, CLI `diagnose`: private 예약/증거/manifest/journal·lock 기록의 읽기 전용 조사다. 기본 daemon 미접속, 선택적 backend-check는 승인 config digest를 해석 전에 확인하고 명시 daemon의 **기록된 ID inspect만** 한다. ID 유실 이름은 미확정으로 남기며 채택하지 않는다. 손상/불명은 차단한다. ownerLiveness UNKNOWN/effectAbsence NOT_ESTABLISHED/recovery MANUAL_DECISION_REQUIRED를 유지하고 어떤 lock/원문도 수정하지 않는다.
- Docker journal에 checksum + run/workspace/plan/config binding을 추가했다. 새 image manifest도 형식·부모 membership·지문/plan binding을 report/task에서 검사한다. checksum은 인증이 아니다. 과거 evidence/기존 record는 재작성하지 않았다.

### 최종 검증

| 상태 | 방법·범위 | 결과 |
|---|---|---|
| **ACTUAL_PASS** | `npm run typecheck` / `npm run build` | 현재 TS와 compiled CLI/extension |
| **ACTUAL_PASS** | `npm test` | **157/157**, fail/cancelled/skipped/todo 0. 이전 133 + Docker 단위12 + task verifier6 + diagnose6 |
| **ACTUAL_PASS** | `npm run test:docker` | **14/14**, fail/cancelled/skipped/todo 0. 실제 로컬 daemon/image, clean/unknown/parent-death 조사까지 포함 |
| **ACTUAL_PASS** | `npm run test:pi` + explicit Docker 변수 | **16/16**, fail/cancelled/skipped/todo 0. 실제 Pi CLI1.4.0 최소 RPC, 결정적 loopback provider. 부모 test 포함이며 16개 독립 보안 인증이 아님 |
| **ACTUAL_PASS — 후검사** | 이 stage의 fixture ledger ID/name 484개만 inspect; /proc의 해당 root cwd Node/Docker 검사 | 검사 시점 잔류 자원·해당 프로세스 0. 전체 daemon/시스템 부재나 미래 상태 인증 아님 |
| **ACTUAL_PASS** | `npm pack --dry-run --ignore-scripts --json` | 새 compiled modules와 guide 포함, 설치/게시 없음 |
| **STATIC** | schema/docs/package/build/보존 | 두 기존 예제와 세 문서 fragment, 새 guide/links/형식, package lock/의존성·9개 역사 문서·Pi settings 및 §13까지의 보고 원문 보존 |
| **NOT_RUN** | 실제 Atelier/원래 사용자 Pi·Web/외부 모델 비용 비교/독립 agent 리뷰 | 이 checkpoint에서 사용/실행하지 않음 |
| **BLOCKED** | 정식 operator 인증/Admission/Modify/완료 | 구체 transport/identity 신뢰 경로와 예방적 host mutation binding 미정. TTY/RPC를 인간 인증으로 가정하지 않음 |

일반 suite는 daemon을 사용하지 않는다. Docker 통합은 명시적인 client/socket/daemon ID가 없으면 실행에 실패하며 discovery/pull로 보완하지 않는다. Pi의 추가 Docker case는 해당 변수가 없으면 SKIP/NOT_RUN이다. 이번 최종 run에는 모두 명시해 skip 0을 확인했다. codemode는 시작 전 uv_cwd로 실패하여 tool call 0이었고 native 도구를 사용했다.

정식 계약을 완료한 것처럼 schema만 추가하지 않았다. [AUTHORITY_BOUNDARY.md](AUTHORITY_BOUNDARY.md)는 operator 신뢰 경로 선택, host final-input-binding/lease·전체 budget·완료 전제, 실제 10-task 비교의 프로젝트/계정/비용 계약이 남았음을 명시한다. [EXECUTION_PROGRESS.md](EXECUTION_PROGRESS.md)에서 핵심 1~7의 구현·부분집합·BLOCKED/NOT_RUN을 구분한다. 확인 질문을 줄이는 것과 미정 권한을 임의로 만드는 것은 다르다.

최종 증거: `/tmp/veyrix-docker-stage-RC4sye/logs/typecheck-final.log`, `logs/build-final.log`, `logs/tests-final.tap`, `logs/docker-final.tap`, `logs/pi-final.tap`, `docker-final/`, `pi-final/`, `logs/pack-dry-run.json`, schema/preservation/static validation과 `verification-manifest.json`. 이전 실패/중간 checkpoint도 같은 root에 보존했다. manifest는 **STATIC_AFTER_TESTS**이고 `/tmp`는 장기 보존 보장이 없다.

## 16. 개인 로컬 operator 전제 — 승인·세션 결합·누적 검증 window

사용자가 **별도 터미널의 operator CLI를 신뢰하는 개인 로컬 모델**을 선택했다. 동일 UID의 적대적 프로그램/신뢰된 확장이나 모델이 arbitrary shell을 갖는 다른 coding profile은 전제 밖이다. 이를 TTY/nonce/checksum 기반 인간 인증으로 바꾸지 않았다. 새 인증 daemon/서명 서비스/모델 runtime도 추가하지 않았다.

### 구현과 호환성

- `src/local-policy.ts`: 새 opt-in `local-operator-v1` 정책과 strict 승인/admission/lease schema. `trust: local-operator-assumed`, `authentication: not-established`, actor는 현재 OS UID다. namespace fixture의 UID를 실제 인간 신원으로 표시하지 않는다.
- `src/task-store.ts`, `src/tasks.ts`: **새 v2 task만** `localPolicy`를 선택한다. 별도 immutable local approval/admission과 기존 최초 baseline 참조를 결합한다. TaskState의 선택적 local 값에 승인/현재 admission/task epoch·session event·누적 예약/정산 시간을 저장한다. schema/지문/reference/예산 합계·수정 이력/epoch reset을 검사한다. 기존 기록 자동 변환/재확인 초기화는 없다.
- `src/session-lease.ts`, `src/local-session.ts`: 같은 canonical workspace/state root에서 기존 verifier mutex 아래 session 소유권을 공개한다. 승인/baseline/config/plan/host session/profile/task epoch/owner nonce를 확인한다. idle 소유 중 다른 task/CLI verifier도 차단한다. 정상 CLI run은 자신의 수명 동안만 보유하고 종료 시 해제한다. 불명 open/close·부모 사망은 자동 회수하지 않는다.
- `src/local-profile.ts`, `src/task-verifier.ts`, `pi/extension.ts`: 실제 Pi CLI1.4.0 RPC의 fresh context/session ID, 고정 설치 코드 disk hash, process nonce와 epoch를 재검사한다. 모델 입력은 여전히 `vh_verify({gateId})` 하나이고 nonce를 결과에 노출하지 않는다. native read/write/edit/bash는 계속 차단한다. profile disk drift는 차단하며 hot reload의 메모리 코드 attestation이라고 주장하지 않는다.
- `src/verifier.ts`, `src/store.ts`: effect 전에 workspace lease를 재검사하고 새 실행 evidence에 선택적 session identity를 결합한다. 과거 evidence를 다시 쓰지 않는다. task 이력은 해당 immutable admission과도 대조한다. 기존 기본 verifier/legacy task에는 새 authority를 자동 추가하지 않는다.
- `src/task-cli.ts`: `--trust-profile`, `--max-verification-ms`, `--attempt-window-ms`를 create/start에서만 허용한다. TTY 화면에 신뢰 가정과 시간·기록·소유권 한계를 표시한다. Pi/RPC에서 새 승인을 수집하지 않는다. `diagnose`는 현재 workspace의 기록 session owner ID/epoch만 추가 조회하고 owner 생존은 UNKNOWN으로 둔다.

### 시간 예산의 정확한 범위

남은 누적 시간과 호출별 window 중 작은 값을 **effect 전 durable state에서 예약·차감**한다. 예약 commit 뒤 전 관찰/core preflight/materialization/Docker 준비·실행·정리/후 관찰·기록 공개까지 단조 시계로 측정하고 협력적 AbortSignal을 적용한다. 정상 참조 commit이 가능할 때만 측정한 정수 ms로 정산하고, 미사용 예약을 반환한다. 초과한 실제 시간도 기록한다. 불명 정리/참조/부모 종료는 전체 active 예약을 유지하며 효과를 재실행하지 않는다.

이는 **범위를 한정한 검증 window 계수/예약 차감**이지 전체 wall-clock hard limit이 아니다. 예약 전 검증/UI/승인·최초 baseline/host·모델 대기/상태 조회/최종 state commit·세션 open-close는 밖이다. blocking I/O·Docker management·정리 지연으로 deadline을 넘을 수 있고, 부모 사망 후 독립 watchdog도 없다. host model usage는 **UNKNOWN**으로 남긴다. 기존 recordedExecutionMs와도 측정 범위가 다르다.

새 session은 baseline·사용량을 초기화하지 않는다. 종료되거나 교체된 admission의 과거 command는 task current에서 `STALE / LOCAL_ADMISSION_NOT_CURRENT`다. evidence의 원래 PASS/BLOCKED와 입력 비교 결과 자체는 바꾸지 않는다. task epoch는 source writer/global workspace epoch가 아니며 source write barrier·완전한 scope enforcement를 구현한 것은 아니다.

### 실제 검증

| 상태 | 방법·범위 | 결과 |
|---|---|---|
| **ACTUAL_PASS** | `npm run typecheck` / `npm run build` | 현재 TS와 compiled CLI/extension |
| **ACTUAL_PASS** | `npm test` | **179/179**, fail/cancelled/skipped/todo 0. 이전 157 + local policy/state/session/fault 17 + compiled CLI/PTY 5 |
| **ACTUAL_PASS** | `npm run test:docker` | **16/16**, fail/cancelled/skipped/todo 0. 기존 14 + local budget/부모 사망 2 |
| **ACTUAL_PASS** | `npm run test:pi` + 명시 Docker 변수 | **19/19**, fail/cancelled/skipped/todo 0. 기존 16 + local fresh-context/epoch·idle exclusion, idle SIGKILL, local+Docker 3. 실제 최소 Pi CLI1.4.0 RPC/결정적 provider |
| **ACTUAL_PASS** | 계약·reference·세션 부정 fixture | DRAFT 자동 승인 거절, 추가 Gate/model session·epoch·예산 주입 거절, stale host/session/profile/PID 거절, re-signed 잘못된 admission evidence 참조 거절 |
| **ACTUAL_PASS** | 정상 CLI/Pi 흐름 | red→외부 fixture 수정→green, 별도 CLI run마다 정상 session release, 실제 new session의 단조 epoch·동일 baseline/누적 시간 유지, idle 검증 독점 |
| **ACTUAL_PASS** | 시간/저장/종료 fault | 누적 취소·초과 정산·소진 뒤 재실행 거절, 참조 실패 시 전체 예약 유지, admission/lease 부분 공개 orphan 미채택, close 불명 뒤 lease/예약 보존, native·Docker·idle Pi의 부모 사망 후 자동 회수 없음 |
| **ACTUAL_PASS** | `npm pack --dry-run --ignore-scripts --json` | 새 compiled local/session modules와 LOCAL_OPERATOR guide 포함. 설치/게시 없음 |
| **ACTUAL_PASS — 후검사** | 이번 stage의 fixture ledger ID/name 312개 inspect, 해당 root cwd의 Node/Docker 검사 | 검사 시점 잔류 해당 자원/프로세스 0. 전체 시스템·다른 daemon 부재 인증은 아님 |
| **STATIC** | 보존·문서·schema/package/build 검산 | 기존 9개 역사 문서, package lock/의존성, §15까지의 보고 원문, 관련 없는 기존 코드 동일. 예제/문서 fragment와 local input schema 검증 |
| **ACTUAL_FAIL — 지문 불일치** | 사용자 Pi settings 보존 hash 비교 | 작업 시작 대비 settings.json 내용 지문 변경 관찰. 원인 UNKNOWN, 현재 값 복원/덮어쓰기 없음. 이 파일의 보존 성공을 주장하지 않음 |
| **NOT_RUN** | 원본 Atelier/사용자 Pi·Web/TUI/coding profile, 외부 모델 비교, 독립 agent 리뷰 | fixture 시험을 해당 경로 인증으로 일반화하지 않음 |

### 보존한 실패와 직접 점검

초기 local policy 17개와 CLI 포함 22개는 통과했다. 실제 Pi 1차는 **17/18**이었다. 새 runtime/session 교체에서 같은 session의 start 알림이 두 번 와 epoch가 2 대신 3이 됐다. 같은 session/launch/tools/profile 결합의 알림은 fresh profile을 재확인하고 재발급하지 않도록 처리했다. 실제 새 session에는 여전히 새 admission을 요구한다. 이 동작은 시험한 Pi1.4.0 RPC의 관찰이며 모든 host 보장이 아니다.

Docker 1차 확장은 **15/16**이었다. fixture의 기존 Gate timeout 5초가 task window 7초보다 먼저 끝나 TIMEOUT을 반환했다. task budget 취소를 분리 시험하도록 **해당 일회용 Gate만 20초**로 선언해 7초 window를 먼저 적용했다. 제품 timeout/통제를 완화하거나 실패를 무시하지 않았다. 수정 뒤 중간 전체 **179/16/19**, 최종 전체 **179/16/19**를 각각 다시 실행했다.

source/baseline 수집 원자성·전체 dependency/environment closure·native Modify·관리 파일 보호·mutation barrier·안전한 자동 복구·FRESH/VERIFIED/finish는 여전히 미구현이다. `requiredControls`는 계속 차단되고 모든 public assurance/isolation/completion은 기존 advisory/none/UNAVAILABLE다. 선택한 local trust 전제를 다시 승인받을 필요는 없지만, 이 결과를 설계 0.2 전체 완료로 표시하지 않는다.

보존 후검사의 `sha256sum -c`는 9개 역사 문서 OK, 사용자 `/home/lunardev/.pi/agent/settings.json`만 불일치로 exit 1이었다. 해당 파일을 수정하는 명령은 실행하지 않았지만 변경 원인을 추정하지 않는다. raw 설정을 출력/의미 분석하거나 과거 값으로 되돌리지 않고 현재 사용자 값을 유지했다. 실제 시험은 임시 HOME/PI_CODING_AGENT_DIR와 read-only 원래 home mount에서 수행했으며 원래 사용자 프로필은 NOT_RUN이다. 따라서 fixture 검증 범위를 사용자 원래 설정으로 확장하지 않는다. 관찰 metadata와 전/후 지문은 `logs/settings-change-observed.json`, 실패는 `logs/preservation-final.log`에 보존했다.

새 guide: [LOCAL_OPERATOR.md](LOCAL_OPERATOR.md). 증거 루트 `/tmp/veyrix-local-operator-Ehuh1L/`: `before/`, `preserved.sha256`, `contain.sh`, `logs/local-2.tap`, `logs/local-3.tap`, `logs/pi-3.tap`(실패), `pi-3/`, `logs/docker-4.tap`(실패), `docker-4/`, 중간 `*-5.*`, 최종 `logs/typecheck-final.log`, `logs/build-final.log`, `logs/tests-final.tap`, `logs/docker-final.tap`, `logs/pi-final.tap`, `local-final/`, `docker-final/`, `pi-final/`, pack/schema/보존/resource 후검사와 `verification-manifest.json`. manifest는 **STATIC_AFTER_TESTS**이며 `/tmp`의 장기 보존을 보장하지 않는다. 실제 프로젝트·사용자 인증·원본 settings를 fixture에 전달하지 않았다.

## 17. 기존 Pi TUI/RPC의 제한된 coding 경로 — `pi-coding-v1`

### 범위와 사용 의미

사용자의 계속 진행 요청에 따라, 더 많은 standalone 내부 기능보다 **Pi에서 수정하고 같은 작업으로 검증하는 사용 경로**를 구현했다. 기존 Pi가 모델/인증/대화/세션과 native 편집 알고리즘을 소유한다. Harness는 고정 조건·한도·guarded 파일 operations·기록을 결합한다. Codex/Claude/Web/새 agent runtime/새 UI를 추가하지 않았다. 원본 Atelier나 Veyrix-managed 프로젝트를 수정·실행하지 않았다.

새 `codingPolicy: {profile: 'pi-coding-v1', writePaths, maxMutations}`는 명시적으로 만든 local/v2/Docker task에만 적용한다. `--scope`만으로는 권한이 생기지 않는다. 별도 `--coding-scope`가 선언 scope와 read scope 안에 있어야 하며 최소 test Gate가 필요하다. 운영자 TTY 화면에서 실제 쓰기 정책·수정 누계·Docker 복사 조건을 확인한다. 기존 task/approval/baseline/evidence는 승격하거나 재작성하지 않는다.

`code --id ID --pi /absolute/pi/dist/bundle/cli.js --agent-dir /private/dedicated-pi-agent --model provider/model-id`는 기존 승인 task/config/plan/Gate/state root를 자동 결합하고 CLI 프로세스를 설치된 Pi로 **execve**한다. 사용자는 digest를 복사하지 않는다. 기존 대화에 무단 attach하지 않고 새 전용 최소 Pi 세션으로 진입한다. 인증을 복사하거나 계정/모델 연결을 재구현하지 않는다. packages/임의 extensions가 있는 공유 agent는 거절하고 project resource 신뢰/Skill/context/MCP를 자동 활성화하지 않는다.

활성 도구는 `read`, `write`, `edit`, `vh_verify` 네 개다. **검증 요청은 그대로 Gate ID 하나**이며 task/승인/argv/env/budget/waiver/session 입력을 받지 않는다. bash/삭제/rename/implicit mkdir/MCP/subagent/codemode는 없다. 기본 verifier-only 모드는 유지한다. 새 모드의 frontend는 설치된 Pi CLI **1.4.0 TUI/RPC**뿐이고, 일반 사용자 확장 조합/print/Web를 인증하지 않았다.

### 예방적 바인딩·수정 기록

- `src/coding-policy.ts`, `src/coding.ts`: 명시적 read 정책과 쓰기 정책을 분리한다. 요청을 첫 await 전에 복제하고 native에 전달하는 path/content/edits를 동결한다. `tool_call` fingerprint 변경은 execute 전에 거절한다. 실제 native filesystem callback의 target은 승인한 절대 경로 하나뿐이며 write bytes도 동결 content와 대조한다. read callback에는 write 권한이 없다.
- `pi/native-tools.ts`: 설치된 Pi의 native tool factories와 custom filesystem operations를 사용한다. text matching/diff/BOM/EOL 알고리즘을 새로 구현하지 않는다. 선택한 CLI/SDK/tool 관련 파일 bytes를 결합하고 disk drift/캐시 불일치를 거절한다. 전체 SDK 의존성/메모리/확장 attestation은 아니다.
- 일반 UTF-8 파일 최대 1 MiB, 요청 128 KiB, edit 최대 32개, 수정 예약 최대 100회다. exact ASCII 경로·기존 parent만 지원한다. 보호 이름/설정/manifest/lock/고정 launcher, binary/image/symlink/hardlink/모호한 경로는 차단한다. 하네스 자체 workspace와 알려진 Veyrix metadata workspace는 현재 미지원으로 거절하며, metadata 내용을 읽어 임의 소유권 판정을 하지 않는다.
- write/edit은 **효과 전 durable 수정 예약**과 같은 task/core mutex를 획득한다. 검증과 같은 cooperative barrier이며 native pending I/O가 끝날 때까지 유지한다. parent/leaf/descriptor·원본 identity를 재검사하고 마지막 effect 전에 stop/abort도 재검사한다. 기존 파일은 확인한 descriptor, 새 파일은 exclusive create다. fsync/after identity→immutable file-operation 공개→state 참조 commit 순서다.
- `file-operations/<uuid>.json`은 task/contract/admission/host binding, path/tool/request digest와 before/after metadata/hash/outcome/cancel/time을 저장한다. **원문 source/edits를 저장하지 않는다.** Pi 세션 자체의 원문/diff 보관은 기존 host 소유다. 수정 시도는 Gate 횟수/검증 ms와 별도 누계다. 예약 이후 matching 실패도 소비하며 새 session/재확인으로 reset하지 않는다.
- partial write/공개·참조·cleanup 불명/부모 사망은 active reservation/잠금/lease를 유지한다. 완료 file-operation을 만들어 효과 부재를 추정하거나 PID로 takeover하지 않는다. 기존 `diagnose`는 Gate/Docker 조사이며 source mutation orphan의 자동 복구가 아니다.

이는 **외부 writer가 없는 협조적 workspace의 guarded-tools 부분집합**이다. hostile same-UID/신뢰된 확장, concurrent directory rename, 다른 state root/host writer를 막는 OS sandbox/source lease가 아니다. multi-file source 원자성·A→B→A 배제·전체 dependency/environment closure·STRICT Modify를 주장하지 않는다. 검증 window는 모델/read/수정/전체 Pi 시간을 차감하지 않으며 host model usage/비용은 UNKNOWN이다.

### 실제 검사

기존과 같이 `env -i`, 별도 HOME/PI agent/XDG/npm 설정, user/mount/network namespace와 원래 home read-only mount에서 실행했다. Docker는 기존 명시 rootless endpoint/고정 image만 사용했다. pull/build/download/기존 application image/원본 workspace 또는 HOME/socket mount를 추가하지 않았다.

| 상태 | 방법·범위 | 결과 |
|---|---|---|
| **ACTUAL_PASS** | 최종 typecheck / build | 현재 TS와 compiled CLI/extension |
| **ACTUAL_PASS** | `npm test` | **201/201**, fail/cancelled/skipped/todo 0. 기존 179 + coding policy/path/operation/barrier/fault/compiled CLI/agent 부정 22 |
| **ACTUAL_PASS** | `npm run test:docker` | **16/16**, fail/cancelled/skipped/todo 0. 기존 backend/local budget/부모 사망 회귀 유지 |
| **ACTUAL_PASS** | `npm run test:pi` + 명시 Docker 변수 | **26/26**, fail/cancelled/skipped/todo 0. 기존 19 + coding TUI/RPC/native UTF-8/범위/전후 입력 rewrite/수정 intent 뒤 부모 사망 7 |
| **ACTUAL_PASS** | 같은 task의 실제 native read/edit/write + Docker red→repair→green | 같은 admission/계획, source 수정과 새 파일 생성, native multi-edit/BOM/CRLF·paginated UTF-8 read, 새 session의 baseline/누계 유지 |
| **ACTUAL_PASS** | 1A형 입력 rewrite의 예방 검사 | execute 전 변경은 fingerprint 거절; 첫 복제 이후 native open 지점에서 원 입력을 다시 바꾼 fixture도 승인 target/content만 효과 발생. 보호 marker 원본 유지 |
| **ACTUAL_PASS** | 범위/alias/secret/implicit parent/추가 정책/임의 bash 거절 | 거절 경로에 source 효과/Gate dispatch 없음. native callback target/content 재지정, read의 write 시도도 거절 |
| **ACTUAL_PASS** | 중단·공개/참조 fault·부모 사망 | known written/cancelled 보존, not-written 실패도 수정 누계 소비, 불명 효과는 잠금/active 예약 유지. source 수정을 자동 재실행하지 않음 |
| **ACTUAL_PASS** | `code`→실제 Pi TUI PTY + loopback provider | 자체 UI/runtime 없이 기존 Pi 화면/대화/native 도구/고정 Gate 연결. 정상 Ctrl+D 뒤 owned lease 해제와 실제 TUI exit 0 |
| **ACTUAL_PASS** | package dry-run | 새 compiled modules/PI_CODING guide 포함. 설치/게시 없음 |
| **ACTUAL_PASS — 후검사** | 이번 stage fixture ledger ID/name **190개** 조회 및 metadata의 원래 fixture root **115개**에 한정한 Node/Docker/Python process 확인 | 검사 시점 잔류 해당 자원/프로세스 0. 전체 시스템·다른 daemon 부재 인증 아님 |
| **STATIC** | schema/문서/허용 변경/build/보존 검산 | 예제·문서 JSON·coding input/TUI host schema, package lock/의존성/기존 관련 없는 코드, 9개 역사 문서와 §16까지 report prefix 유지 |
| **STATIC — 이전 예외 유지** | 사용자 Pi settings hash | 이번 단계 시작 hash와 일치. **§16의 원인 UNKNOWN 변경을 해결/복원한 것이 아니며 이전 보존 실패는 그대로**. 원본 설정 원문 출력·의미 분석/인증 복사/현재 값 덮어쓰기 없음 |
| **NOT_AVAILABLE — 역사 임시 링크** | PHASE_1A_REPORT의 기존 `/tmp/veyrix-phase1a-cajR6UZP/EVIDENCE_README.md` 링크 | 대상 부재 확인. 역사 문서/지문은 보존하고 파일을 가짜로 재생성하지 않음. 나머지 현재 문서 링크 검산과 구분 |
| **NOT_RUN** | 원본 프로젝트/사용자 원래 Pi·계정/외부 LLM/실사용 비용·품질 비교/독립 agent 리뷰 | 결정적 provider는 실제 LLM이 아니고 fixture 통과는 일반 보안/품질 인증이 아님 |

### 보존한 실패·직접 점검

초기 typecheck의 Config/Plan 인자 혼동, assert의 empty-array narrowing과 mock callback 타입, reservation definite assignment 오류를 기록하고 수정했다. targeted coding 최종 **22/22**와 Pi coding 최종 **7/7** 뒤 전체 **201/16/26**을 별도로 실행했다.

Pi coding 첫 실제 시험은 **5/6**이었다. RPC·음성·rewrite·부모 사망은 통과했지만 TUI fixture가 초기 model footer만 보고 `session_start` 완료 전에 Enter를 보냈다. Pi의 `Startup is still in progress`가 제출을 거절했고 provider 요청은 0이었다. **제품 통제는 바꾸지 않고 테스트만** 실제 admission 공개를 기다린 뒤 입력하도록 고쳤다. 단독 TUI 재검사와 최종 전체가 통과했으며 최초 실패/terminal transcript를 보존했다.

직접 점검에서 read operations의 write 차단, 단일 callback write, 최종 write content 대조, 전체 수정 reservation 일치, partial effect/settlement 불명의 보존, source FileRecord의 coding admission/epoch 참조 검사를 보강했다. 일반 Pi의 late handler/direct spawn 전체를 안전하다고 재해석하지 않았다. codemode는 `uv_cwd`로 도구 호출 전 실패했고 native tools로 작업했다. 위임은 실행하지 않았다. 문서 링크 후검사에서는 기존 1A 임시 evidence 링크 부재로 첫 validator가 실패했다. 이를 숨기지 않고 NOT_AVAILABLE 예외로 기록했으며 새 문서 링크 검사는 완화하지 않았다. 이전 report·settings 예외도 원래대로 보존했다.

사용 문서: [PI_CODING.md](PI_CODING.md). 임시 증거 `/tmp/veyrix-pi-coding-M2clvv/`에는 before/보존 지문, containment, 초기 오류/실패 logs, targeted/전체 TAP, source fixtures, 실제 TUI/RPC/provider/launch, schema/pack/resource/보존 검산과 `verification-manifest.json`을 둔다. 장기 검토용 선택 아카이브는 `evidence/pi-coding-M2clvv.tar.gz`이며 복사한 fixture node_modules와 containment runtime의 home/tmp/dist-write, symlink/special file 본문은 제외하고 현재 repository/source/build/test 사본도 함께 둔다. **STATIC_AFTER_TESTS** manifest는 런타임 attestation이 아니며 선택 아카이브가 전체 실행 환경 보존도 아니다.

핵심 1~7 전체는 아직 완료하지 않았다. 안전한 Veyrix 관리 소유권 지원, 외부 writer/전체 입력 closure, 의미 있는 acceptance·전체 usage·안전한 복구/finish, 원본 프로젝트/계정/상한을 정한 실사용 비교는 남아 있다. **freshness UNKNOWN, current STALE|UNKNOWN, completion UNAVAILABLE, assurance advisory, isolation none**을 유지한다.

## 18. Veyrix metadata workspace의 일반 소스 coding — 명시적 `veyrix-receipt-v1`

### 출발점과 권한 범위

사용자는 앞 단계 뒤 별도 임시 프로젝트에서 실제 Pi를 직접 실행해 실패 2→소스 한 줄 수정→통과 2, 실제 `CODING_WRITE_SCOPE` 거절/파일 미생성, 중단 후 launcher의 `TASK_STOPPED` 거절을 제공했다. assistant는 source/test/config/hash/status만 읽기 전용으로 대조했다. 이는 **사용자 수동 smoke 한 사례**이지 실제 프로젝트/10-task matched 비교나 모델 품질·비용의 근거가 아니다. 그 임시 agent에는 실제 로그인 정보가 생겼을 수 있으므로 **agent/auth/대화 원문을 이번 백업·archive에 읽거나 복사하지 않았다.**

계속 진행 요청에 따라 첫 우선순위인 Veyrix workspace의 제한된 지원을 추가했다. 원본 Veyrix source는 pin `9402904a6b5f4b50be712c0cd63d093c22f22f02`의 AGENTS/ownership producer를 읽기 전용으로 확인했다. sibling에 수정/install/sync/update를 하지 않았다. 제품 Node 코드가 Veyrix/Git/Python을 실행하는 방식도 추가하지 않았다. **tsx/Docker 확장은 아직 구현하지 않았다.**

### 구현한 부분집합

- `--coding-ownership veyrix-receipt-v1` / `codingPolicy.ownership`은 **새 coding task만** 선택하는 고정 control 읽기 grant다. 선택은 계획·초안 생성 때의 읽기도 명시적으로 허용한다. model tool/run 인자로 grant/binding을 전달하거나 old task를 승격하지 않는다.
- `src/managed-ownership.ts`는 `veyrix.lock.json`과 `.agents/veyrix/managed.json`만 bounded/no-follow/single-link/current-UID/stable-descriptor 읽기로 수집한다. YAML manifest/충돌 alias/write.lock은 존재·종류만 확인한다. **exclusions/보호 secret 규칙은 우선**이며 source snapshot readPaths를 확대하지 않는다. Skill body/실제 symlink target을 따라 읽거나 YAML을 parse하지 않는다.
- Veyrix schema1 legacy Pi/OMO와 schema2 explicit hosts 부분집합의 strict JSON(duplicate decoded keys 포함), raw lock SHA-256, 파일/역할/정의/선택 host/relative link map 구조를 검사한다. app source를 소유한다고 주장하는 receipt, unknown schema/host/path/field, alias/특수/누락/초과 metadata는 거절한다. 각 2 MiB, file 4096/link1024/path bytes256KiB/depth32다.
- CLI가 계산한 `codingOwnership`에 두 bytes digest/schema/개수를 불변 contract로 결합한다. local approval/admission도 contract digest로 이를 결합한다. caller의 계산 binding 주입은 거절한다. metadata body를 task record나 model context에 복사하지 않는다.
- task 생성/승인/launch/admission/Gate 예약/파일 동작 및 실제 쓰기 직전에 metadata를 대조한다. 알려진 Veyrix `write.lock`은 BUSY이며 PID/나이로 회수하거나 Veyrix lock을 직접 획득/삭제하지 않는다. 변경은 `CODING_OWNERSHIP_CHANGED`이며 자동 재바인딩하지 않는다.
- `.agents/.pi/.opencode/.claude/.zcode/.agent/.codex`, Git/Harness/secret, Veyrix manifest/lock은 native에서 계속 보호한다. source symlink/hardlink도 기존처럼 거절한다. 보호 확대로 과거 host-root write scope도 거절될 수 있으나 기존 계약을 수정하거나 허가를 늘리지 않는다.
- status는 fixed binding과 `MATCHED_METADATA|CHANGED|UNKNOWN|NOT_OBSERVED`를 표시하고 known change를 current STALE에 추가한다. DRAFT/list/stop은 추가 metadata를 읽지 않는다. raw effects/history/baseline은 바꾸지 않는다. 효과 이후의 authority drift는 known written record와 active reservation/barrier를 남기며 자동 reference 채택/재실행을 하지 않는다.

이 grant는 **Veyrix audit/Skill body integrity/실제 links/YAML manifest 일치/전체 관리 소유권 인증이 아니다**. 제품의 H mutex도 Veyrix sync와 공유하는 source lease가 아니며 concurrent writer/hostile rename/A→B→A를 배제하지 못한다. 추가 metadata 검사 일부는 reservation 전/settlement 후이며 전체 시간/model/token/cost 한도는 아니다.

소유권과 Gate 입력 coverage는 별개다. 새 grant는 metadata를 Docker input image에 자동 추가하거나 tracked-input 검사를 면제하지 않는다. tracked 관리 파일/aliases가 지원 관찰에 포함되지 않으면 기존 `INPUT_DOMAIN_UNOBSERVED`를 유지한다. 정책/ignore/index/metadata를 바꿔 숨기지 않는다. 따라서 임의 Veyrix 프로젝트나 Atelier가 바로 지원된다는 뜻은 아니다.

### 실제 검사

최종 검사는 기존 `env -i`/별도 HOME/XDG/agent/npm 설정과 user/mount/network namespace, 원래 home read-only mount에서 실행했다. Docker는 기존 명시 endpoint/base image만 사용하고 pull/build/download/원본 mount/native fallback을 추가하지 않았다.

| 상태 | 방법·범위 | 결과 |
|---|---|---|
| **ACTUAL_PASS** | typecheck/build | 현재 TS와 compiled CLI/extension/module |
| **ACTUAL_PASS** | 최종 `npm test` (file concurrency **2**) | **239/239**, fail/cancelled/skipped/todo 0. 기존 201 + ownership/control/실제 Veyrix producer/CLI/fault 38 |
| **ACTUAL_PASS** | `npm run test:docker` | **16/16**, fail/cancelled/skipped/todo 0. 기존 시간·부모 사망·취소·음성 회귀 유지 |
| **ACTUAL_PASS** | `npm run test:pi` + 명시 Docker 변수 | **28/28**, fail/cancelled/skipped/todo 0. 기존 26 + managed 최소 RPC/TUI 2 |
| **ACTUAL_PASS** | 기존 Veyrix CLI의 test-owned local Git source/cache/project 생성물 | 실제 Pi/OMO/skills-only 세 target의 schema1/2 metadata 수용. 기존 source body는 수정하지 않음. fixture-only commit/deploy이며 host/Skill activation은 NOT_RUN |
| **ACTUAL_PASS** | 최소 Pi 실제 TUI/RPC + 결정적 loopback provider | source-only red→native edit/write→green. managed file/lock/receipt/OMO user value/links 보존, metadata drift 뒤 source/Gate/injection 거절. test/계약/예산/승인 확대 없음 |
| **ACTUAL_PASS** | corruption/exclusions/alias/bounds/write.lock/immutable binding/전후 효과 fault | 사전 거절은 효과 없음, known non-effect 정산, 효과 후 변경은 immutable orphan written record + 예약 유지. 새 mandatory controls도 승인/dispatch 전에 차단 |
| **ACTUAL_PASS** | `npm pack --dry-run --ignore-scripts --json` | compiled 새 module와 MANAGED_WORKSPACE guide 포함; install/publish 없음 |
| **ACTUAL_PASS — 후검사** | stage ledger ID/name **201개** 및 원래 fixture root **264개**에 한정한 Node/Docker/Python 조사 | 검사 시점 해당 잔류 resource/process 0. global 부재 인증/owner death 추론/자동 recovery 아님 |
| **STATIC** | 예제/문서/API schema 9개, source/build/허용 변경/문서/보존 검산 | dependency/package-lock 불변, 기존 관련 없는 코드/9개 역사 문서/§17까지 report prefix 유지. Veyrix 현재 source pin 동일/working tree clean |
| **STATIC — 과거 예외 유지** | 사용자 Pi settings·역사 임시 링크 | 이번 stage 시작 hash와 일치하되 §16의 원인 UNKNOWN 변경은 미해결/복원 안 함. 1A의 사라진 임시 evidence 링크도 NOT_AVAILABLE로 유지; 가짜 재생성 없음 |
| **NOT_RUN** | 원본 Atelier/다른 실제 프로젝트, 원래 사용자 Pi/Web/임의 확장, 새 실제 계정/외부 모델, matched 비용/품질 비교, 독립 agent 리뷰 | 이번 stage는 fixture/선택 metadata 부분집합만 검증 |

### 실패와 검사 자원 한도

첫 typecheck에서 never-return helper의 TS narrowing과 fixture.put 반환 타입을 바로잡았다. 첫 ownership targeted **36/36**은 통과했다. 그 뒤 추가된 test-owned Python producer의 `/tmp` 직접 parent assertion이 containment의 TMPDIR 하위 경로를 거절해 targeted 합계 **56/60**이었다. fixture가 명시 TMPDIR을 전달/대조하도록 수정했고 실제 Veyrix 세 target 재검사는 **4/4**였다. 제품 path/ownership 통제를 완화하지 않았다.

managed Pi 첫 두 case는 **1/2**였다. RPC repair의 첫 Gate/metadata 준비에 약 10초가 걸렸고, 전체 여러 tool round trip을 기다리던 fixture의 15초 observation window가 먼저 만료됐다. driver 관찰을 45초로 늘리고 **새 managed fixture만** explicit 60000ms/20000ms policy로 생성했다. 기존 fixture의 30000/10000, 제품 기본값/한도/Gate timeout/requiredControls는 바꾸지 않았다. managed targeted **2/2** 후 최종 전체 28개를 실행했다.

확장 후 첫 무제한 file-worker 전체 일반 회귀는 **237/239**였다. 기존 SIGKILL fixture는 child PID marker 대기 안에 시작을 관찰하지 못했고, 별도 local session case는 실제 10초 verification window가 만료돼 CANCELLED를 기록했다. 이 실패를 성공으로 재분류하지 않았다. 두 관련 파일을 concurrency2에서 **22/22** 재검사하고, dev `npm test`에 **file worker 2개**를 명시했다. 제품 timeout/예산을 늘리거나 테스트를 skip하지 않았으며 각 test 내부의 명시적 concurrency/fault는 그대로다. 이 실행 조건의 최종 전체 **239/16/28**이 통과했다. 이를 무제한 병렬 조건 통과나 고부하 runtime 보장으로 일반화하지 않는다.

resource 후검사 helper도 의도적으로 만든 dangling metadata alias를 JSON 일반 파일처럼 stat하여 첫 시도가 실패했다. helper가 regular file만 읽도록 수정하고 전체 ledger를 다시 검사했다. 해당 로그도 보존했다. codegraph는 두 repository에 index가 없어 fallback했고 생성/재시도하지 않았다. codemode는 uv_cwd로 호출 전 실패했다. agent 위임은 실행하지 않았다.

### 기록과 다음 단계

사용 계약: [MANAGED_WORKSPACE.md](MANAGED_WORKSPACE.md). stage `/tmp/veyrix-managed-MxIUoN/`에 before/보존 지문/containment, 첫 오류·실패·targeted/전체 TAP, 실제 producer와 최소 Pi TUI/RPC fixture, schema/pack/resource 검산, `verification-manifest.json`을 둔다. 장기 검토용 선택 archive는 `evidence/managed-MxIUoN.tar.gz`다. copied node_modules/containment home/tmp/dist-write 및 symlink/special body를 제외하고 current source/build/test/docs를 포함한다. **STATIC_AFTER_TESTS**이며 전체 환경/loaded memory/runtime attestation이 아니다. 기존 사용자 수동 smoke의 실제 인증/대화는 archive 대상이 아니다.

이번 단계는 우선순위 1의 좁은 metadata/보호 경로 지원이다. 다음은 Docker의 tsx 지원과 Pi 시작/진단 안내 개선이며, 전체 입력 closure/외부 writer·안전한 recovery/meaningful acceptance/finish/실제 비용 비교는 남아 있다. **freshness UNKNOWN, current STALE|UNKNOWN, completion UNAVAILABLE, assurance advisory, isolation none**을 유지한다.

## 19. Docker tsx runtime 부분집합과 Pi 시작 오류 안내

### 명시적 runtime 계약

지속 진행 요청에 따라 기존 backend에 `snapshot.runtime: {profile:'tsx-esbuild-linux-x64-v1'}`을 추가했다. **새 설정·새 task의 opt-in**이다. 기존 Gate/태스크/정책을 바꾸거나 `--import tsx`만 보고 읽기 권한을 추측하지 않는다. 기본 verifier-only/native tsx 동작과 비어 있지 않은 `requiredControls`의 사전 차단은 유지한다.

기존 workspace에 실제 설치된 **tsx4.23.15 / esbuild0.28.2 / @esbuild/linux-x64 0.28.2** 일반 파일 배치만 지원한다. 세 `node_modules/...` root를 모두 dependencyRoots에 선언해야 하며 excludes가 root/자식과 겹치면 package 내용 읽기 전에 거절한다. package resolver나 설치된 코드를 inspection 중 import/실행하지 않는다. package manager/postinstall/다운로드/상위·global·Harness 설치 fallback/원본 mount를 추가하지 않았다.

설치된 Go compiler binary는 **11427952 bytes**로 기존 파일당 8 MiB보다 컸다. 전역 cap이나 테스트용 assertion을 늘리는 대신 **새 profile에서 고정 경로 한 개** `node_modules/@esbuild/linux-x64/bin/esbuild`에만 정확 크기와 `sha256:e1698a3d5c6c0798fee4fd3b5cc816651f460c63d390a7a26ea4beb0b1884100`를 요구하는 예외를 만들었다. 값은 이미 설치된 artifact의 실제 해시와 일치하며 upstream 서명/인증 claim이 아니다. 다른 파일/경로/프로필은 기존 8 MiB다. 전체 32 MiB·2048 observation entries·5초 cooperative 관찰 cap/기존 Gate timeout·누계는 그대로다.

`runtime-policy.ts`는 고정 부분집합/byte 예외를, `tsx-runtime.ts`는 bounded/no-follow/stable-descriptor package 수집과 normalized records 지문을 담당한다. 3개 tree 합계 최대512 entries/32MiB, manifest128KiB, tar path100bytes를 적용한다. version/export/main/dependency/platform·필수 loader/main/binary를 검사하고 중첩 node_modules/alias/hardlink/보호 secret/특수·과대 파일을 거절한다. directory enumeration도 opendir로 제한한다. 개별 확인은 협력적 filesystem의 관찰이며 원자적 collection/hostile rename/ABA 방어는 아니다.

materialization은 **실제로 관찰·복사한 같은 buffers**의 runtime 지문을 승인 binding과 대조한다. manifest.runtime에 identity를 결합하고 bootstrap의 전체 bytes/type/mode/membership 점검을 유지한다. image loader URL은 `file:///vh-workspace/node_modules/tsx/dist/loader.mjs`다. 고정 compiler 환경은 image 내부 binary path, `TSX_DISABLE_CACHE=1`, `ESBUILD_WORKER_THREADS=0`이며 임의 Gate env 허용이나 부모 환경 상속이 아니다. 예외를 포함한 runtime metadata도 local selected-file profile에 넣었다. 이는 loaded-memory/all-dependency attestation이 아니다.

### Pi 시작 안내

운영자가 실제로 겪었던 model 이름 단독 입력에 맞춰 `EXPLICIT_PI_MODEL_REQUIRED`에 **provider/model-id 형식**, 기존 전용 Pi의 `--list-models`, Pi provider와 별도 host adapter의 차이를 설명한다. 값 자체를 오류에 반사하지 않는다. 필수 code 인자 누락/비TTY도 준비 문서와 원인을 안내한다. validation 순서/거절 코드/TTY 요구/execve/native login 주체는 그대로며 provider 선택·인증 읽기/복사·모델 조회·설정 생성/수정을 자동화하지 않는다. 전체 startup/runtime 원인의 자동 진단을 구현한 것은 아니다.

### 실제 검사

앞 단계의 env-i/user/mount/network namespaces/원래 home read-only/별도 HOME/XDG/TMPDIR를 새 stage에 적용했다. Docker는 이미 승인된 명시 rootless endpoint/동일 Node base image만 사용했다. 새 모델·계정·원본 프로젝트 실행은 없다.

| 상태 | 방법·범위 | 결과 |
|---|---|---|
| **ACTUAL_PASS** | typecheck/build | TS source/compiled CLI·extension. dist 직접 수정 없음 |
| **ACTUAL_PASS** | 최종 `npm test`, 기존 file concurrency2 | **258/258** = 기존239 + runtime 계약·layout·bounds·동일 buffers·drift/controls 19. fail/cancel/skip/todo0 |
| **ACTUAL_PASS** | 최종 실제 Docker 전체 | **21/21** = 기존16 + enum/TSX multi-file red→green, nested loader/frozen runtime, compiler tar corruption 사전 거절, empty wrapper, timeout5. fail/cancel/skip/todo0 |
| **ACTUAL_PASS** | 최종 실제 Pi 전체 | **29/29** = 기존28 + **Veyrix receipt + tsx runtime을 함께 고정한** 최소 RPC coding1. native read→red→edit/write→green이 같은 task/admission, compiler 수정은 거절/미변경, 관리 bytes/metadata 보존. fail/cancel/skip/todo0 |
| **ACTUAL_PASS** | 실제 targeted backend/Pi | 초기 Docker5/5 및 최소 Pi runtime1/1. 그 뒤 directory 수집/오류 안내와 combined managed case를 포함해 관련 전체를 다시 검사 |
| **ACTUAL_PASS** | package dry-run, 기록 읽기·manifest 검증 | 새 compiled modules 포함; 설치/게시 없음. 큰 binary 포함 evidence를 Store reader로 재검증 |
| **ACTUAL_PASS — 후검사** | 이 stage ledger ID/name **530개**와 기록에서 얻은 원래 fixture root **178개** 한정 검사 | 해당 resources/process 잔류0. 전역 시스템·다른 daemon 부재/owner 사망 인증 아님 |
| **STATIC** | schema10, local links/변경/컴파일/보존 검산 | package·dependency lock 불변, 9개 역사 문서/§18까지 report prefix 보존, sibling Veyrix clean. 이번 settings 시작 hash 일치 |
| **STATIC — 과거 예외 유지** | 이전 settings 원인 UNKNOWN/사라진 1A 임시 링크 | 현재 stage 일치가 §16 보존 실패 해결은 아님. 복원/가짜 evidence 재생성하지 않음 |
| **NOT_RUN** | 원본 Atelier/실제 프로젝트, 원래 Pi/Web/임의 확장, 새 외부 모델/계정, matched 비용·품질 비교, 독립 agent 리뷰 | 이번 actual Pi provider는 결정적 loopback이며 실제 LLM/비용 절감 근거가 아님 |

### 실패·재검사와 남은 경계

초기 새 테스트 typecheck에서 optional snapshot narrowing 1건을 수정했다. 첫 schema helper는 예제 Gate ID가 `unit`이라고 잘못 가정해 실패했다. helper만 실제 test Gate를 선택하도록 고치고 schema10을 재검사했다. 두 최초 오류 logs를 보존했다. **제품의 필수 통제/기존 timeout·예산을 완화하거나 테스트를 skip해서 통과시키지 않았다.** 일반258/Docker21/Pi29 전체를 두 번 검사했고, 마지막 combined managed/runtime case 강화 후 Pi29 전체와 typecheck를 다시 검사했다. 관련 없는 code/state를 새로 실행한 것으로 재분류하지 않는다.

사용 계약과 설정 fragment는 [DOCKER_INPUTS.md](DOCKER_INPUTS.md), 시작 안내는 [PI_CODING.md](PI_CODING.md)다. stage `/tmp/veyrix-docker-tsx-sd0lXd/`에 before/hash/containment, 최초 오류/targeted/전체 TAP, native Pi/provider/fixture metadata, schema/pack/resource 검산과 `verification-manifest.json`을 보관한다. 선택 archive는 `evidence/docker-tsx-sd0lXd.tar.gz`다. copied node_modules/containment home/tmp/dist-write 및 symlink/special body를 제외하며 전체 환경 보존은 아니다. 실제 사용자 smoke agent/auth/대화는 읽거나 archive에 넣지 않았다. codegraph/codemode는 앞 실패/불가 지침 뒤 이번 단계에 재시도하지 않았고 위임하지 않았다.

compiler 부분집합을 지원해도 프로젝트의 추가 의존성/tsconfig/관측 한도·tracked holes/지원되지 않는 symlink는 그대로다. **Atelier 설정·trust·Veyrix artifacts·의존성을 자동 변경하거나 원본 프로젝트에서 실행하지 않았다.** 불일치하는 설치를 자동 교체하지 않는다. 모델 API는 여전히 `vh_verify({gateId})` 하나며 write grants/정책/예산/argv/env를 모델이 늘릴 수 없다. 외부 writer/전체 closure·recovery·의미 있는 acceptance·hard 전체 시간/사용량·완료/실사용 비교는 미완료다. **freshness UNKNOWN, current STALE|UNKNOWN, completion UNAVAILABLE, assurance advisory, isolation none**을 유지한다.

## 20. 파일 수정 예약·고립 결과의 읽기 전용 조사

### 해결한 공백과 유지한 권한

이전 `diagnose`는 Gate run/Docker journal용이었다. Pi의 source mutation UUID에는 active reservation, 아직 state가 참조하지 않은 written record, 효과 불명/record 부재가 따로 있어 개인 운영자가 raw 기록을 직접 읽어야 했다. 계속 진행 요청에 따라 **operator CLI/API만** 추가했다.

```sh
node /path/to/veyrix-harness/dist/src/cli.js task diagnose \
  --workspace /approved/workspace --state-dir /private/evidence-root \
  --id TASK_ID --operation MUTATION_UUID --json
```

`src/file-diagnose.ts`의 `diagnoseFileOperation({workspace,stateRoot,taskId,operationId})`는 정확히 네 필드만 허용하고 첫 await 전에 복제한다. task/UUID 경로 주입이나 config/file selector/정책·정리·재시도 인자는 거절한다. `--json`을 빼면 bounded metadata 요약이다. 기존 Pi 모델 tools/API는 추가하지 않았다. `local-profile`의 selected-file 목록에는 새 module을 포함했다.

- **기존 private store/명시한 task와 UUID만** 읽는다. 경로 alias/권한/크기/schema/checksum/계약/승인·admission 연결은 기존 TaskStore reader를 그대로 사용한다. 초기 task/committed 참조 손상을 우회하는 느슨한 reader를 만들지 않았다. 후보 폴더/다른 task/source를 검색해 채택하지 않는다.
- ACTIVE_RESERVATION / COMMITTED_REFERENCE / UNREFERENCED와 record PRESENT / ABSENT / INVALID를 나눈다. 선택한 active와 record의 tool/path/requestDigest/admission이 다르면 INVALID다. `written|not-written|unknown`과 before/after identity는 **과거 record의 주장**으로만 표시한다. ABSENT는 `value:null`이고 not-written을 합성하지 않는다.
- task operation lock에는 UUID가 없으므로 단순 PRESENT/ABSENT/INVALID다. workspace mutex만 기록된 UUID를 THIS/OTHER_OPERATION으로 나눈다. session lease는 공개 가능한 task/admission/epoch·연결만 표시하며 PID/nonce/인증/원 요청/source/diff를 내보내지 않는다. path/해시도 private 자료다.
- task/stop/선택 record/locks/lease를 두 번 읽어 MATCHED_RECORD_READS / CHANGED_DURING_READ / UNKNOWN을 구분한다. 값은 첫 관찰에 묶이고 후속 상태를 대표하지 않는다. **동일한 두 읽기는 원자적 snapshot/ABA 부재/owner 종료 증명이 아니다.** invalid/불일치는 BLOCKED/종료2다.
- **현재 source/config/Veyrix metadata/의존성/daemon/프로세스는 읽거나 실행하지 않는다.** source가 없어지거나 config가 손상돼도 기록이 유효하면 과거 기록을 조사할 수 있다. 현재 파일 identity와의 대조는 NOT_RUN이다. workspace 디렉터리 자체는 exact 검사에 필요하다.
- 새로운 store/lock/session/admission/reservation을 만들거나 기존 state/reference/stop/baseline/counter를 쓰지 않는다. orphan written record를 참조에 채택하거나, lock을 없애고 예산을 환불하거나, 효과를 재실행하지 않는다. 다른 current lease도 제거하지 않는다.

`status: OBSERVED`/종료0은 **조사 결과 생성 성공**이다. active/record 부재/unknown 효과에도 0일 수 있고 재실행 허가가 아니다. 항상 currentFileObservation NOT_RUN, ownerLiveness UNKNOWN, effectAbsence NOT_ESTABLISHED, recovery MANUAL_DECISION_REQUIRED다. 개인 로컬 신뢰/동일 UID 비적대 전제를 강화하지 않는다.

### 실제 검사

최종 검사는 기존 namespace/read-only 원래 home/별도 HOME·XDG·agent/명시 Docker fixture 범위다. 원본 프로젝트·사용자 auth/session·새 외부 모델/계정은 사용하지 않았다.

| 상태 | 방법·범위 | 결과 |
|---|---|---|
| **ACTUAL_PASS** | typecheck/build | 새 compiled module/task CLI 포함. dist 직접 수정 없음 |
| **ACTUAL_PASS** | 최종 일반 `npm test`, file concurrency2 | **289/289** = 기존258 + diagnosis31. fail/cancelled/skipped/todo0 |
| **ACTUAL_PASS** | 최종 Docker 회귀 전체 | **21/21**, fail/cancelled/skipped/todo0. 기존 direct/tsx/불명 효과·시간·정리 통제 유지 |
| **ACTUAL_PASS** | 최종 실제 Pi 전체 | **29/29**, fail/cancelled/skipped/todo0. 기존 실제 mutation 부모 SIGKILL case에 **API+compiled CLI** 기록 조사를 추가. active+record ABSENT+현재 기록된 mutex/session, state 불변, 이후 Gate BUSY를 확인. owner 사망 추론/가짜 결과 없음 |
| **ACTUAL_PASS** | unit fault/reader 검사 | committed/known not-written/live intent/publication 실패/written·unknown orphan, tuple 불일치, 손상 JSON/checksum/추가 필드/alias/hardlink/권한/크기, 손상 locks/lease, 다른 UUID·session, 중단 task, 읽기 중 stop 변경/두 번째 읽기 실패, API/CLI 주입·미존재 store. bytes/modes/entries 검산으로 조사에 의한 store 변경 없음 |
| **ACTUAL_PASS** | targeted 기존+신규 diagnose | 초기 **34/34**. stop/다른 session/비coding 추가3 뒤 일반 전체로 재검사 |
| **ACTUAL_PASS — 후검사** | stage ledger ID/name **280개**와 metadata에서 얻은 원래 fixture root **157개** 한정 | 검사 시점 해당 잔류 resource/process0. 전체 시스템/다른 daemon 부재 인증 아님 |
| **ACTUAL_PASS / STATIC** | package dry-run / schema10·링크·허용 변경·source/build·지문 검산 | 새 module 포함; package/lock 불변, 기존 관련 없는 source와 9개 역사 문서/§19까지 report prefix 보존. Veyrix source working tree clean |
| **STATIC — 과거 예외 유지** | 사용자 settings와 1A 임시 링크 | 이번 시작 hash 일치가 §16 원인 UNKNOWN 보존 실패를 해결한 것은 아님. 1A 기존 링크 NOT_AVAILABLE 유지/가짜 재생성 안 함 |
| **NOT_RUN** | 원본 프로젝트, 원래 Pi/Web/임의 확장, 새 외부 모델/실사용 비용·품질 비교, 독립 agent 리뷰 | 결정적 provider/fixture 검사는 일반 보안·품질·loaded-memory attestation이 아님 |

첫 실제 Pi 전체는 **28/29**였다. 새 조사 호출에 기존 `taskContext`를 spread해 금지된 `configPath`까지 넘겼고 strict API가 `INVALID_FILE_DIAGNOSIS_REQUEST`로 거절했다. **제품 schema를 느슨하게 하지 않고**, 테스트 호출을 정확한 네 필드로 고쳤다. 최초 실패/TAP를 보존하고 typecheck/Pi 전체29를 재검사했다. 일반289/Docker21이 검사한 제품 source는 그 뒤 바뀌지 않았다. 테스트용 timeout/예산/requiredControls를 완화하거나 skip하지 않았다.

### 보존과 남은 작업

계약/호출·필드 의미는 [INVESTIGATION.md](INVESTIGATION.md)를 따른다. stage `/tmp/veyrix-file-diagnose-RawcxA/`에 before/지문/containment, unit·최초 Pi 실패·최종 TAP, 실제 Pi 사망 fixture의 `file-diagnosis.json`, schema/pack/resource 검사와 `verification-manifest.json`을 둔다. 선택 archive는 `evidence/file-diagnose-RawcxA.tar.gz`다. copied node_modules/containment home/tmp/dist-write와 symlink/special body를 제외하며 전체 환경 보존은 아니다. 원래 사용자 agent/auth/대화는 읽거나 archive하지 않았다. codegraph/codemode는 앞선 불가/실패 지침을 따라 재시도하지 않았고 위임하지 않았다.

이 기능은 핵심5의 **설명 가능성**을 개선한 것이며 복구 authority를 확보한 것이 아니다. 현재 source와 효과의 일치, live owner 부재, 원자적 source ownership·전체 closure, 의미 있는 acceptance/사용량·hard 전체 deadline, 안전한 reconciliation/finish, 실사용 비교는 여전히 남아 있다. **freshness UNKNOWN, current STALE|UNKNOWN, completion UNAVAILABLE, assurance advisory, isolation none**을 유지한다.

## 21. Pi live main-assistant 사용량 metadata의 명시적 부분 관찰

### 소유권과 수집 경계

지속 진행 요청에 따라 완료 선행 조건의 사용량 공백을 일부 관찰하되 **전체 사용량·과금·예산 강제로 승격하지 않았다.** 설치된 Pi CLI1.4.0의 extension/SDK/RPC/message/session 문서와 선언·구현을 읽기 전용으로 대조했다. `getSessionStats`는 RPC/AgentSession에 있지만 ExtensionContext에는 없고 전체 session entries를 합산한다. 이를 호출하려고 새 RPC supervisor/모델 runtime을 추가하거나 session history를 읽는 대신, 기존 `turn_end`의 live main assistant numeric metadata만 투영했다.

새 local task의 `usagePolicy: {profile:'pi-live-usage-v1',maxSamples:32}` / `--usage-profile pi-live-usage-v1 --max-usage-samples 32`만 활성화한다. 기본32/범위1~64는 **task 누적 저장 개수**다. 기존 task나 재승인/run/code 인자로 켜지지 않는다. local policy와 원래 approval/실제 Pi session binding이 필요하고 모델 API는 늘어나지 않는다. cap에 닿아도 모델·Gate·수정을 중단하지 않으며 강제 cost/token budget이 아니다.

- `usage-policy.ts`는 입력/record/state schema와 metadata 투영·view를, `usage.ts`는 현재 host/profile/lease/계약을 확인한 저장을 담당한다. 본문/thinking/diagnostics/model/provider/response ID/raw event를 clone/serialize하지 않는다. 원래 auth/history/session 파일·model registry·실제 과금 API도 읽지 않는다.
- input/output/cacheRead/cacheWrite의 bounded safe numeric 값과 일치하는 양수 total만 known token으로 인정한다. reasoning은 output, cacheWrite1h는 cacheWrite의 부분집합이므로 다시 더하지 않는다. 0-only/누락/형식·합계 불일치는 null/UNKNOWN이다. 유효한 양수 host cost estimate만 별도 부분합으로 표시하며 0/누락을 실제 무료 사용으로 간주하지 않는다. **가격·할인·구독·실제 청구 검증은 NOT_RUN**이다.
- policy와 state를 새 계약에 추가하고 `usage.samples` append-only refs를 유지한다. UUID record는 task/contract/admission/host digest/source key/origin/숫자/terminal stop/시각만 private immutable 저장한다. native session UUID+entry ID 해시로 중복을 구분한다. 동일 event 재관찰은 idempotent, 같은 key의 값 변경은 USAGE_SOURCE_CHANGED다. 원 native entry ID는 보관하지 않는다.
- reference publication 한 번마다 revision+1을 더한다. 최대 revision은 새 feature 64개를 합친2465이며, 기존 작업은 usage가 없어 종전 합계/예산을 그대로 유지한다. 재승인/새 native session/epoch로 관찰 refs·baseline·Gate/수정/검증 누계를 reset하지 않는다. 참조의 schema/checksum/계약/admission/source key/개수/중복/순서를 검사한다.
- task operation lock으로 serialize한다. pending 실행/수정을 우회해 수집하거나 source writer/core lease를 새로 얻지 않는다. 원래 workspace/state root와 current Pi admission/profile을 재검사한다. 알려진 stop 후 이미 관찰한 과거 metadata는 commit될 수 있지만 새 capture는 거절한다. immutable publication/reference/정리 불명은 task barrier/기록을 남긴다. orphan을 자동 합산·채택·재시도/삭제/환불하지 않는다.
- `task status`의 optional `usage`만 PARTIAL_HOST_REPORTED/UNKNOWN과 known 부분합·불명 sample 수/cap을 보여준다. `local.hostModelUsage`의 전체 의미는 여전히 UNKNOWN이다. `/vh`는 마지막 capture 상태만 설명한다. capture 비용/metadata 저장 시간도 기존 verification window 밖이다.

항상 coverage partial-live-main-assistant-metadata / fullTaskUsage UNKNOWN / actualBilling UNKNOWN / enforcement none이다. 누락·cap 이후·부모 사망·미완료 request·다른 host·compaction/branch summary·tool 별도 모델 등은 닫지 못한다. native 보고 자체도 provider 영수증/loaded-memory attestation이 아니다. **관찰 없음·알 수 없음은 사용량0이 아니다.**

### 실제 검사

새 stage에서도 env-i/임시 HOME·XDG·agent/user-mount-network namespace/원래 home read-only/기존 승인 Docker endpoint·base image를 사용했다. 기존 실제 사용자 smoke agent/auth/대화는 읽거나 archive하지 않았다. 계정·외부 모델·과금 호출 없이 결정적 loopback provider만 사용했다.

| 상태 | 방법·범위 | 결과 |
|---|---|---|
| **ACTUAL_PASS** | typecheck/build | 현재 TS/compiled CLI·extension/modules. dist 직접 수정 없음 |
| **ACTUAL_PASS** | 최종 일반 `npm test`, file concurrency2 | **312/312** = 기존289 + usage23. fail/cancelled/skipped/todo0 |
| **ACTUAL_PASS** | 최종 실제 Docker 전체 | **21/21**, fail/cancelled/skipped/todo0. direct/tsx/requiredControls·budget/부모 사망·정리 회귀 유지 |
| **ACTUAL_PASS** | 최종 실제 Pi 전체 | **32/32** = 기존29 + live usage3. fail/cancelled/skipped/todo0 |
| **ACTUAL_PASS** | 새 실제 Pi RPC | synthetic prompt100/completion10/cached20을 native input80/output10/cacheRead20/total110으로 관찰. 2응답220, 새 session 뒤 task 부분합440/최초 baseline·Gate 누계 유지. native RPC의 **fixture-only** get_session_stats220과 범위 차이 대조. 사용자 transcript/계정 조회 아님 |
| **ACTUAL_PASS** | 새 실제 Pi 누락·저장 cap 및 TUI coding | usage 누락은 null/UNKNOWN. cap1 뒤에도 후속 모델/Gate2 실행, cost cap으로 속이지 않음. TUI read→red→edit/write→green의 6 native assistant metadata 부분합660과 수정2/Gate2 별도 확인 |
| **ACTUAL_PASS** | unit23/targeted 실제 Pi3 | 본문/property getter 비접근, zero/malformed/inconsistent/cost unknown, 정책·host/lease/session/계약/입력 주입, idempotence/값변경/cap, 재승인·새세션 누계, publication/reference fault의 lock/orphan 유지, 손상 record/refs/권한/alias/hardlink, known stop/clone/CLI DRAFT-only |
| **ACTUAL_PASS — 후검사** | stage ledger ID/name **226개**와 metadata의 원래 fixture root **158개** 한정 검사 | 해당 잔류 resource/process0. 전체 시스템·다른 daemon 부재/owner 종료 인증 아님 |
| **ACTUAL_PASS / STATIC** | package dry-run / schema11·링크·source/build·허용 변경·지문 검산 | package는 guide1개만 추가, dependencies/package-lock 불변. 9개 역사 문서/§20까지 report prefix 보존, sibling Veyrix clean. 이번 시작 settings 지문 일치 |
| **STATIC — 과거 예외 유지** | 기존 settings 보존 예외/1A 임시 링크 | §16 원인 UNKNOWN은 해결/복원 안 함. 1A 역사 evidence 링크 NOT_AVAILABLE 유지/가짜 재생성 없음 |
| **NOT_RUN** | 실제 사용자/원본 프로젝트·원래 Pi/Web·임의 확장, 외부 모델·가격/계정/실제 청구, matched 비용·품질 비교, 독립 agent 리뷰 | 이번 숫자는 deterministic transport의 합산 검증이지 실제 모델 사용량/절감/품질 근거가 아님 |

초기 새 테스트 typecheck에서 helper의 UsageContext와 configPath를 포함한 TaskContext를 혼동한2건을 고쳤다. 제품 정책을 완화하지 않고 테스트 create 호출에 명시한 configPath를 전달했다. 최초 오류 log를 보존했고 unit23/실제 Pi3 targeted 및 최종 전체312/21/32를 검사했다. 문서 edit의 matcher 불일치는 파일 변경 없이 종료했으며 정확한 구간으로 다시 적용했다. unsupported controls·기존 timeout/예산/skip으로 통과시키지 않았다.

### 보존과 남은 한계

계약/선택/값 의미는 [HOST_USAGE.md](HOST_USAGE.md), coding 사용은 [PI_CODING.md](PI_CODING.md)다. stage `/tmp/veyrix-usage-4EWkRc/`에 before/hash/containment, API/source 검토 메모, 최초 typecheck/targeted/최종 TAP, synthetic provider/TUI/RPC/native record, schema/pack/resource 검산과 `verification-manifest.json`을 둔다. 선택 archive는 `evidence/usage-4EWkRc.tar.gz`이며 copied node_modules/containment home/tmp/dist-write와 symlink/special body를 제외한다. 이는 전체 환경·runtime 보존/attestation이 아니다. codegraph/codemode는 앞 불가/실패 뒤 재시도하지 않았고 위임하지 않았다.

사용량 관찰의 부분집합이 생겼어도 **의미 있는 acceptance·전체 입력/사용량/실제 과금 closure·hard 전체 deadline·source ownership·안전한 recovery/finish·실사용 비교는 미완료**다. 별도 계정/프로젝트/비용 범위를 정하지 않고 실제 실험을 시작하지 않는다. **freshness UNKNOWN, current STALE|UNKNOWN, completion UNAVAILABLE, assurance advisory, isolation none**을 유지한다.

## 22. 고정 required test leaf inventory — 같은 통과 수의 테스트 대체 차단

### 구현한 공백과 명시적 조건

`minimumTests`는 eligible passing leaf의 수를 검산하지만 **의도한 회귀가 제거되고 다른 test가 같은 수만큼 통과**한 경우를 구별하지 못한다. 계속 진행 요청에 따라 새 test Gate의 선택적 조건 `testExpectations: {profile:'node-required-leaves-v1',requiredPaths:[['suite','required leaf']]}`를 추가했다. formal acceptance나 assertion 품질을 자동 판단하는 기능은 아니다.

먼저 보존된 설계0.2의 SPEC §3/9/10과 구현계획의 최소 의미/false completion 조건을 현재 config/parser/runner/store에 대조했다. 역사 문서를 새 구현에 맞춰 고치거나 완료 규격을 낮추지 않았다. **새로 검토한 설정/계획만 opt-in**하며 기존 Gate/task/evidence는 승격하지 않는다. 기준 변경은 config/plan/Gate spec digest 변경이고 기존 task는 PLAN_DRIFT다. 모델은 계속 Gate ID만 입력하며 이 정책·이름/waiver를 제출하지 못한다.

- `test-expectations.ts`는 bounded schema·정책 지문·required-only tracker/result semantic validator다. 최소1/최대32 paths, depth1~8, segment1~200자, JSON8192bytes, printable ASCII exact 이름 부분집합만 지원한다. Unicode/control/앞뒤 whitespace/`#`/backslash/중복 path/unknown profile·필드는 거절한다. glob/regex/fuzzy/정규화/소스 탐색은 없다.
- 기존 `node-test-tap-v1`이 **완전한 footer/번호/type/outcome을 교차 검산한 tree만** 평가한다. suite/부모 test/file wrapper는 qualifying leaf가 아니다. 전체 ancestor 이름+leaf 이름이 exact 일치하고 자신·ancestor가 모두 passed여야 한다. 같은 전체 경로가 여러 번 나타나면 전부 pass여도 AMBIGUOUS다. 여러 파일의 identity를 이름만 보고 추측하지 않는다.
- native/Docker/tsx/기존 task/Pi 모두 같은 parser/조건을 호출한다. `minimumTests`, exit/실패/취소/정리/output bounds·requiredControls는 독립 조건으로 유지한다. 완전한 TAP의 numeric floor가 충분해도 profile 불충족이면 BLOCKED / REQUIRED_TESTS_UNSATISFIED다. 다른 assertion 실패는 기존 ACTUAL_FAIL/TEST_FAILURE이며 required names SATISFIED로 덮지 못한다.
- evidence/result/report와 Task history/Gate view에는 profile/policyDigest/state/expected/matched/불충족 index·reason만 추가한다. 실제 이름 전체/새 raw inventory는 저장하지 않는다. 기존 bounded scrubbed log에는 TAP 이름이 있을 수 있다. NOT_OBSERVED는 유효 inventory를 평가하지 않았다는 의미로 predispatch 거절/timeout·취소/미완전 parser 등을 MISSING 또는 0pass로 합성하지 않는다.
- Store reader는 schema/상태/개수/유일한 index/claim/실행·tests 관계를 검사하고, UNSATISFIED/NOT_OBSERVED metadata를 ACTUAL_PASS로 읽지 않는다. SATISFIED여도 별도 minimum 미달/다른 실패가 있으면 Gate가 차단·실패할 수 있다. policy가 없는 과거 record에는 metadata를 추가하지 않는다.

**이름을 유지한 빈 assertion·악의적 출력·전체 의미/커버리지를 인증하지 않는다.** trusted project code 전제와 일반 보장 경계가 그대로다. 필수 test identity의 일부 누락을 줄인 것이지 설계의 formal acceptance/finish/source 안정성을 충족시킨 것은 아니다.

### 실제 검사

앞 단계와 같은 env-i/새 HOME·XDG·agent/별도 namespace/원래 home read-only/이미 승인된 명시 Docker daemon·Node base image만 사용했다. 원본 프로젝트·실제 사용자 auth/session·외부 모델·추가 image pull/install은 사용하지 않았다.

| 상태 | 방법·범위 | 결과 |
|---|---|---|
| **ACTUAL_PASS** | typecheck/build | 현재 TS source·compiled CLI/extension/modules. dist 직접 수정 없음 |
| **ACTUAL_PASS** | 최종 일반 `npm test`, file concurrency2 | **334/334** = 기존312 + required inventory22. fail/cancelled/skipped/todo0 |
| **ACTUAL_PASS** | 최종 실제 Docker 전체 | **23/23** = 기존21 + direct 같은 수의 다른 passing leaf 거절, tsx assertion red→source repair→같은 leaf green2. fail/cancelled/skipped/todo0 |
| **ACTUAL_PASS** | 최종 실제 Pi 전체 | **33/33** = 기존32 + native read→red→edit/write→green 뒤 **test-owner가** 필수 leaf를 다른 passing test로 바꿨을 때 추가 Gate BLOCKED1. 수정2/검증3 누계와 과거 SATISFIED·현재 UNSATISFIED history 유지. 모델의 test 쓰기 권한을 늘리지 않음 |
| **ACTUAL_PASS** | 초기 targeted parser/native/tsx35, 실제 Docker2/Pi1 | case/부모 계층/중복/skip/todo/부모 TODO/suite/wrapper/빈·불완전 TAP, 기본 최소 수·다른 assertion 실패/mandatory controls/injection/drift/record 손상·reader/report 검산. 독립 numeric floor 추가 case 뒤 최종 전체에서22 신규 검사 |
| **ACTUAL_PASS — 후검사** | stage ledger ID/name **298개**와 metadata의 원래 fixture root **142개** 한정 | 검사 시점 해당 잔류 resource/process0. 전체 시스템/다른 daemon 부재 인증 아님 |
| **ACTUAL_PASS / STATIC** | package dry-run / schema12·문서·허용 변경·source/build/지문 검산 | guide1개만 package에 추가; dependencies/lock 불변. 9개 역사 문서와 §21까지 report prefix 보존, Veyrix source working tree clean. 이번 시작 settings 지문 일치 |
| **STATIC — 과거 예외 유지** | 기존 settings 원인 UNKNOWN/1A 역사 임시 링크 | §16 보존 실패를 해결/복원한 것이 아님. 사라진 1A 링크는 NOT_AVAILABLE 유지/가짜 재생성 없음 |
| **NOT_RUN** | 원본 Atelier/실제 프로젝트·원래 Pi/Web/임의 확장, 외부 모델/계정/과금·matched 비용/품질 비교, 독립 agent 리뷰 | synthetic provider/fixture 결과를 일반 품질·보안·절감 인증으로 올리지 않음 |

초기 native/Docker/Pi targeted와 최종 전체는 모두 통과했다. config edit의 첫 exact matcher 실패는 atomic하게 파일 변경 없이 종료했고 필요한 구간으로 다시 적용했다. 제품 통제/timeout·예산/기준을 완화하거나 테스트를 skip해 통과시키지 않았다. 자동 재실행/면제/기존 task rebind도 추가하지 않았다.

### 보존과 남은 조건

상세 조건/설정 fragment/결과 해석은 [TEST_EXPECTATIONS.md](TEST_EXPECTATIONS.md)를 따른다. stage `/tmp/veyrix-test-expectations-l723MA/`에 before/hash/containment, targeted/전체 TAP, 실제 Docker/Pi fixture·provider, schema/pack/resource 검사와 `verification-manifest.json`을 둔다. 선택 archive는 `evidence/test-expectations-l723MA.tar.gz`이며 copied node_modules/containment home/tmp/dist-write 및 symlink/special body를 제외한다. 전체 환경/runtime attestation은 아니다. 실제 사용자 smoke agent/auth/대화는 archive하지 않았으며 codegraph/codemode는 앞선 불가/실패 지침 뒤 재시도하지 않았고 위임하지 않았다.

다음의 의미 있는 acceptance는 여전히 test body/산출물·목표와의 관계를 운영자가 검토해야 한다. 전체 입력/실제 사용량·과금·hard deadline/source ownership·안전한 recovery/완료/실사용 비교도 미완료다. **freshness UNKNOWN, current STALE|UNKNOWN, completion UNAVAILABLE, assurance advisory, isolation none**을 유지한다.

## 23. 운영자 고정 주장–named test Gate 매핑 — 역사적 evidence 참조 연결

### 구현한 범위

계속 진행 요청에 따라 다음의 좁은 acceptance 선행 조건을 추가했다. 운영자가 새 task의 **주장 → 이미 선택한 필수 test Gate** 관계를 고정하고 criterion별 최근 참조 기록을 조회할 수 있다. 보존된 설계0.2의 AcceptanceCriterion/최소 Gate/의미 검증 요구와 현재 task 저장·권한 경계를 대조했다. 역사 문서를 고치거나 full acceptance/finish가 구현됐다고 선언하지 않았다.

- `src/acceptance.ts`: 새 선택적 `acceptancePolicy: {profile:'test-gate-claims-v1',criteria:[{id,claim,gateIds}]}`. criteria1~16, claim1~512 Unicode code points/앞뒤 whitespace·control/format/비정상 surrogate 금지, criterion별 고유 Gate1~32, 전체 JSON16384 UTF-8 bytes. 고유 criterion ID/정확한 schema·profile를 검사한다. 자동 source 탐색/정규화/유사 매칭은 없다.
- CLI `task start/create --acceptance-json JSON`은 inline 값만 받는다. 파일 경로·JSONC·decoded duplicate key를 거절하며 새 파일 읽기 권한을 만들지 않는다. 참조 Gate는 task가 **이미 선택한** Gate이며 각각 명시적 testExpectations가 있는 test여야 한다. check/exit-only/숫자 최소 수만으로 매핑하지 않는다. 전체 선택 Gate 목록/기존 모든 조건은 유지한다.
- core가 `acceptanceBinding`으로 정렬된 mapped Gate 합집합과 각 Gate spec/required-leaf policy digest를 계산해 불변 contract에 결합한다. caller/model의 계산 binding 주입을 거절하고 policy/binding pairing·유일성·정렬을 reader에서 검사한다. 해당 task evidence의 Gate/leaf digest도 검사한다. config/required leaf 변경은 기존 PLAN_DRIFT이며 자동 재바인딩하지 않는다.
- 승인 TTY에 주장/관계와 실제 Gate 계획을 표시한다. 기존 Pi coding prompt에는 고정 관계/참 미판정 조건만 추가한다. 모델 도구는 기존 `vh_verify({gateId})` 그대로이며 정책·주장·waiver/참 판정을 입력하지 못한다. 새 model client/host runtime/추가 tool/continuation 제어는 없다.
- `task status/list/run` 및 task-bound Pi 결과의 `task.acceptance`는 이미 검증된 **task evidence 참조만** 투영한다. 별도 acceptance 결과 record/상태 transition·source scan·read grant를 추가하지 않는다. 기존 opt-in 현재 관찰과 Gate별 STALE/UNKNOWN을 재사용하고, view에는 간단한 status/evidence ID/freshness/leaf assessment state만 넣어 path/log inventory를 중복 복사하지 않는다.
- criterion의 `ALL_LATEST_PASS`는 각 mapped Gate의 **마지막 참조**가 ACTUAL_PASS 및 SATISFIED라는 역사적 coverage다. 기록 없음/fail/blocked는 INCOMPLETE이며 과거 PASS로 fallback하지 않는다. SATISFIED 이름만으로 numeric floor·다른 실패·exit/정리·통제/입력/예산 차단을 숨기지 못한다. orphan/unreferenced 결과는 채택하지 않는다.

**mapping operator-asserted / assessment historical-latest-gate-records / claimTruth NOT_ESTABLISHED**다. 이름이 같은 빈 assertion·잘못된 관계·목표 전체/산출물의 의미를 인증하지 않는다. 서로 다른 Gate 기록은 다른 입력/시점/admission일 수 있다. ALL_LATEST_PASS와 STALE/pending/stop이 공존할 수 있으며 공통 snapshot/현재 유효성/실행 허가/완료를 의미하지 않는다. 기존 phase/operationPending/stop/누계도 별도로 확인해야 한다. 새 정책 없는 과거 task/evidence는 그대로이고 기준/횟수·usage/예산을 reset하지 않는다.

### 실제 검사

새 stage에서도 env-i/새 HOME·XDG·agent/사용자·mount·network namespace/원래 home read-only를 사용했다. Docker는 기존 승인 endpoint/base image만 사용했고 pull/install/download/native fallback은 없었다. fixture Git/Python/Veyrix producer는 기존 test 범위의 임시 대상만 사용한다. 원본 Atelier·실제 사용자 smoke agent/auth/session·외부 모델/계정은 읽거나 실행/복사하지 않았다.

| 상태 | 방법·범위 | 결과 |
|---|---|---|
| **ACTUAL_PASS** | 최종 typecheck/build | 현재 TS/compiled CLI·extension/modules. dist 직접 수정 없음 |
| **ACTUAL_PASS** | 최종 일반 `npm test`, file concurrency2 | **366/366** = 기존334 + 새32. fail/cancelled/skipped/todo0 |
| **ACTUAL_PASS** | 최종 실제 Docker 전체 | **24/24** = 기존23 + task-bound named tsx assertion red→source repair/green→test-owner의 다른 passing leaf 대체/BLOCKED1. 최근 reference/누계/정리 유지 |
| **ACTUAL_PASS** | 최종 실제 Pi 전체 | **34/34** = 기존33 + 실제 native read→red→edit/write→green, 고정 관계 응답/새 session의 STALE·동일 baseline/누계, 모델의 acceptance 교체 주입 거절, 추가 같은 Gate PASS1. fail/cancelled/skipped/todo0 |
| **ACTUAL_PASS** | 새 일반32 | schema/한도/duplicate JSON·필드/잘못된 Gate·binding 주입, input clone, 다중 criterion/Gate all-of, 마지막 fail/동수 대체/독립 numeric floor, STALE/stop/old-task 생략, 재계산 checksum의 record/binding 손상, orphan reference publication fault/barrier, record-only 조회, 통제·trust 유지, compiled PTY 승인 표시/CLI runtime flag 거절 |
| **ACTUAL_PASS — 후검사** | stage ledger ID/name **340개**, metadata의 원래 fixture root **194개** 한정 | 검사 시점 해당 잔류 resource/process0. 전체 시스템/다른 daemon·owner 종료 인증 아님 |
| **ACTUAL_PASS / STATIC** | package dry-run/schema13/문서 링크·허용 변경·source/build/지문 검산 | guide1개만 package에 추가; dependencies/package-lock 불변. 9개 역사 문서/§22까지 report prefix 보존. Veyrix source tree clean, 이번 시작 settings 지문 일치 |
| **STATIC — 과거 예외 유지** | §16 settings 지문 변경 원인 UNKNOWN/1A 임시 evidence 링크 | 복원/해결한 것이 아님. 역사 링크 NOT_AVAILABLE 유지/가짜 생성 없음 |
| **NOT_RUN** | 원본 프로젝트·원래 Pi/Web/임의 확장, 외부 모델/가격/계정/과금·matched 실사용 품질·비용 비교, 독립 agent 리뷰 | deterministic fixture를 실제 모델 품질·절감/일반 보안 인증으로 올리지 않음 |

초기 targeted 일반48/실제 Docker1은 통과했다. **첫 실제 Pi targeted는 ACTUAL_FAIL1**이었다. acceptance 주입이 Pi 도구 schema에서 먼저 차단되어 `{details:{},isError:true}`였는데 test가 Harness의 INVALID_REQUEST reason을 기대했다. synthetic RPC terminal event로 사전 차단/예약 미소비를 확인했고 **fixture assertion만** actual isError/validation failure로 고쳤다. 실패 TAP/fixture를 보존했으며 제품 schema/정책을 완화하지 않았다. 이후 Pi targeted1/추가 일반 targeted31, 마지막 추가 binding corruption case를 포함한 전체366/24/34가 통과했다. 통제/timeout·예산/기준을 낮추거나 skip하지 않았다.

### 보존과 미완료 조건

상세 계약은 [ACCEPTANCE_MAP.md](ACCEPTANCE_MAP.md)를 따른다. stage `/tmp/veyrix-acceptance-u4capC/`에 before/hash/containment, 최초 실패/targeted/전체 TAP, synthetic provider/실제 Docker·Pi fixture, schema/pack/resource 검사와 `verification-manifest.json`을 둔다. 선택 archive는 `evidence/acceptance-u4capC.tar.gz`다. copied node_modules/containment home/tmp/dist-write 및 symlink/special body는 제외하며 전체 runtime/환경 attestation은 아니다. codegraph/codemode는 앞선 불가/실패 뒤 재시도하지 않았고 위임하지 않았다.

주장과 test body/산출물·전체 목표의 **의미 관계**, 전체 source 소유권·입력/사용량·과금 closure/hard deadline/안전한 recovery/완료/실사용 비교는 남아 있다. 새 opt-in은 이 관계를 운영자가 명시하고 증거 참조를 잇는 부분집합이며 formal acceptance resolver/최소 Gate 정책/finish를 대신하지 않는다. **freshness UNKNOWN, current STALE|UNKNOWN, completion UNAVAILABLE, assurance advisory, isolation none**을 유지한다.

## 24. 전체 회고 — callback·상태 전이·evidence 결함 수정, 고정 테스트 bytes와 container Gate timer

기존 작업 전반의 구현/계약/시험/진행 보고를 다시 검토했다. 완료된 increment와 많은 PASS가 설계 0.2 전체 완료나 결함 부재를 증명하지는 않았다. Harness·일회용 fixture 범위에서 발견한 결함을 **먼저 실패 회귀로 재현**하고 수정했으며, 미완료 조건은 [RETROSPECTIVE.md](RETROSPECTIVE.md)에 따로 정리했다. 개인 로컬 operator-CLI 신뢰를 다시 승인받거나 원본 프로젝트/실제 과금 실험으로 범위를 확대하지 않았다.

### 재현한 5개 결함

`/tmp/veyrix-retrospective-vgRods/logs/reproductions-red.tap`: **ACTUAL_FAIL 5/5**, pass 0. 실패 원본을 보존한다.

1. native invocation 반환 뒤 보관한 파일 callback이 계속 유효했다. 지금은 등록을 닫은 뒤 등록된 I/O를 전부 정착시키며 늦은 callback은 `NATIVE_OPERATION_CLOSED`다. callback Promise가 무시되어도 rejection을 즉시 처리하고 실패를 성공으로 숨기지 않는다.
2. `TaskStore.writeState`가 unresolved active 예약을 관계없는 완료 attempt로 바꿀 수 있었다. 새 `task-transition.ts`는 한 publication당 승인/예약/정착/세션 open·close/usage/coding 중 **하나의 허용 사건**만 허용한다. revision 증가를 범용 patch/reset/recovery 권한으로 보지 않는다.
3. Gate 예약과 함께 기존 승인 metadata가 변경될 수 있었다. 이전 승인·참조·관련 없는 필드 불변과 예약–결과 ID/Gate/admission 연결을 검사한다. 입력은 await 전에 clone하고 state 의미 검사를 read/write에 공통 적용한다. 추가 evidence/observation/coding 결과 참조를 출판 전에 검증한다.
4. 기존 evidence reader가 공개 읽기 권한의 record를 수용했다. 기존 root/run/file의 private UID/mode를 검사하고 잘못된 권한을 자동 수리하지 않는다. 크기 전후 검사와 malformed JSON 진단도 보강했다.
5. checksum을 재계산한 모순 PASS의 Gate/claim identity·reason/signal 일관성 검사가 불충분했다. 테스트는 원래 PASS를 fixture에서 변조해 재체크섬했고 지금은 `CORRUPT_EVIDENCE`로 거절한다. checksum이 출처/인간 인증이라는 주장은 하지 않는다.

이 결함은 신뢰된 내부 API·callback·기록 경계의 방어 누락이며 임의 모델에 해당 내부 API를 노출했다는 의미는 아니다. 수정 후 표적 회귀 **82/82**, 추가 pins/회고/coding **45/45**를 통과했다. 미승인 dispatch, 관계없는 state 변경, native가 무시한 callback 실패도 추가 검사했다. 최종 일반 회귀는 아래와 별도다.

### 고정 참조 테스트 입력 — 새 명시 opt-in

- 새 `src/test-inputs.ts`, `Gate.testInputs: {profile:'fixed-test-inputs-v1',files:[{path,digest}]}`. files 1–64, JSON 16KiB, exact SHA256, 고유 path. unknown field/profile/glob/alias/중복·Gate 간 상충 해시를 거절한다.
- Docker + v2 snapshot + test claim + 명시 required-leaf 정책에서만 허용한다. Gate cwd를 반영한 직접 argv 테스트 파일 전체가 pin에 포함되어야 한다. 명시 helper/golden bytes도 가능하지만 자동 import 탐색/읽기 grant 확장은 없다.
- 기존 승인 config/plan/Gate digest에 결합하고 plan에 표시한다. acceptance mapping의 기존 Gate-spec digest에도 포함된다. 모델이 hash/정책을 공급하거나 실패 뒤 refresh하는 API는 없다.
- materialization 전 **설정 내 모든 Gate pin**을 실제 수집 buffer에서 비교한다. 범위 밖/제외/부재는 `TEST_INPUTS_UNOBSERVED`, byte mismatch는 `TEST_INPUTS_CHANGED`다. 기존 domain 거절이 먼저 적용될 수 있다. 새 파일을 읽지 않고 같은 buffer를 tar/manifest에 사용한다.
- Pi write/edit는 write scope 안이어도 pin 경로를 `CODING_FIXED_TEST_INPUT`으로 수정 예약 전에 거절한다. read 권한은 기존 scope다. 검증 mismatch는 이미 Gate 예약을 사용했을 수 있어 무료 재시도가 아니다.
- 실제 Docker tsx red→source-only repair→green, 같은 이름의 빈 assertion 교체 차단, host test의 사후 변경과 실행 image bytes 분리, 실제 Pi 허용 write scope 안의 고정 test 수정 거절을 검사했다.
- assertion을 원래부터 비워 둔 경우·고정하지 않은 helper/import·기대값의 의미·악의적 출력은 인증하지 않는다. **claimTruth NOT_ESTABLISHED**, common snapshot/현재성/완료 미충족이다. 상세: [FIXED_TEST_INPUTS.md](FIXED_TEST_INPUTS.md).

### container 내부 Gate timer — 새 backend opt-in

`execution.backend.watchdog: 'container-gate-timeout-v1'`은 manifest 검사를 마친 container bootstrap에서 Gate spawn 직전 기존 `gate.timeoutMs` timer를 설치한다. timer가 실행되면 launcher는 reserved exit122로 종료된다. 부모가 해당 결과를 받으면 `ACTUAL_FAIL / TIMEOUT`으로 분류하고 기존 소유 자원 정리를 따른다. 기존 host timeout·window를 늘리지 않았고 model supervisor를 추가하지 않았다.

실제 compiled CLI를 SIGKILL한 fixture에서 runner가 **exited / exit122**로 바뀌는 것을 확인했다. journal bytes와 unresolved lock·예약은 그대로이며 evidence를 만들지 않는다. 다음 Gate는 **BUSY**였다. 정상 PASS fixture도 검사했다. 기본(미선택) 부모 사망 fixture는 기존 실행 잔존 의미를 유지한다. 이후 자원 정리는 테스트 소유자가 자신의 확인된 자원에만 수행했다.

이것은 daemon 독립 watchdog이나 hard 총 wall-clock lease가 아니다. daemon/container/launcher pause·CPU starvation·신뢰된 자식의 launcher signal, timer 설치 이전 준비/manifest 검증, 모델/원본 수정/cleanup/응답 유실은 해결하지 않는다. container 정지는 효과 부재나 자동 회수·재실행 허가가 아니다. [DOCKER_INPUTS.md](DOCKER_INPUTS.md).

### 최종 검증·보존

| 범위 | 결과 |
|---|---|
| typecheck / build | **ACTUAL_PASS** |
| 일반 전체, worker2 | **390/390 ACTUAL_PASS** |
| 실제 Docker 전체 | **28/28 ACTUAL_PASS** |
| 실제 Pi CLI1.4.0 전체 | **35/35 ACTUAL_PASS** |
| 새 Docker 표적 / Pi 표적 | **4/4 / 1/1 ACTUAL_PASS** |
| 최종 fail/cancel/skip/todo | 모두 **0** |
| 기록된 fixture 자원 후검사 | **376개 IDs/names ABSENT**, 원래 fixture root **260개**, 해당 Node/Docker/Python process **0** |
| schema/문서 예시 | **15개 STATIC**, 테스트 예시 body와 pin 해시도 비교 |
| 원본 프로젝트·외부 모델/계정·독립 agent review | **NOT_RUN** |

TypeScript에서 dist를 다시 생성했다. source/test는 최종 typecheck/build/실행 이후 바꾸지 않았다. 일반적으로 원본 HOME readonly·폐기 가능한 HOME/TMPDIR·namespace containment를 사용했고 이것을 제품 isolation으로 재명명하지 않는다. Docker는 기존 승인 endpoint/image만 사용했다. Pi는 결정적 loopback provider의 최소 전용 profile이며 실제 사용자 smoke agent/auth/session은 읽거나 archive하지 않았다.

9개 역사 문서와 report §23까지의 prefix, package-lock 및 이번 stage 시작 settings hash를 보존했고 sibling Veyrix는 전후 clean이었다. **§16 settings 변경 원인 UNKNOWN**, Phase1A 임시 evidence 링크 **NOT_AVAILABLE**는 유지한다. codegraph는 index 부재로 사용할 수 없었고 재시도/생성하지 않았으며 codemode는 sandbox cwd/uv_cwd 오류로 호출 전에 실패하여 직접 도구를 사용했다. 일부 exact edit matcher 실패는 파일을 쓰지 않았고 정확한 match로 다시 적용했다. 위임/독립 agent review는 하지 않았다.

Stage `/tmp/veyrix-retrospective-vgRods`에 before, 보존 해시, containment, 최초 재현 실패와 후속 전체 TAP/fixture, schema/pack/resource 결과, `verification-manifest.json`을 둔다. archive `evidence/retrospective-vgRods.tar.gz`와 sidecar는 선별 regular bytes의 **STATIC_AFTER_TESTS** 검증이다. copied dependencies·containment home/tmp/dist-write·symlink/special body는 제외하며 전체 환경/메모리 attestation은 아니다.

남은 의미적 acceptance, 외부 source writer/입력 closure, 전체 사용량·비용/총 시간, 안전한 reconciliation, 정당한 completion, 별도 원본/실계정 비교를 완료로 표시하지 않는다. 구체 상태와 다음에 필요한 근거는 [RETROSPECTIVE.md](RETROSPECTIVE.md)의 미완료 표를 따른다. **freshness UNKNOWN, current STALE|UNKNOWN, completion UNAVAILABLE, assurance advisory, isolation none**을 유지한다.

## 25. 사용자 인계 준비 — 프로젝트 최소 Gate, 관측 사용량 중단, 읽기 전용 handoff

사용자는 에이전트가 직접 할 수 있는 구현·검증을 수행하고 사용자 판단/인증만 남긴 가이드를 요청했다. 기존 설계·회고·권한 경계와 현재 코드를 검토하고, 지원 부분집합의 세 가지 선행 기능 및 인계 문서를 완료했다. **원본 프로젝트·실계정·새 비용 범위는 임의로 실행하지 않았고, 기술적으로 미지원인 기능을 사용자 수동시험 숙제로 바꾸지 않았다.** 사용자 순서/답변 양식/명령/문제별 대응은 [USER_HANDOFF.md](USER_HANDOFF.md)다.

### 프로젝트 최소 Gate

새 config opt-in `taskGatePolicy: {profile:'required-test-gates-v1',requiredGateIds:[...]}`는 1–32개 고유 ID의 최소 task 선택 기준이다. 모든 reference가 기존 test Gate이고 `testExpectations`와 `testInputs`가 있어야 한다. unknown field/profile, 빈 배열/중복/없는 Gate/약한 Gate를 거절한다. create/review/run/admission에서 선택 누락을 `REQUIRED_TASK_GATES_MISSING`으로 차단한다. 모델 입력이나 task 초안이 프로젝트 기준을 낮출 수 없다.

Gate/예산을 자동 추가하거나 기존 task를 승격하지 않는다. CLI 기본 선택은 기존처럼 모든 config Gate이며 계획/승인에 최소 기준을 표시한다. config/plan digest에 결합하고 drift는 새 검토 대상이다. 단일 standalone 실행을 task 전체 충족으로 재명명하지 않는다. 상세: [TASK_MVP.md](TASK_MVP.md).

### 관측 사용량의 선택적 영구 중단

새 `usagePolicy.stopPolicy: {profile:'observed-usage-stop-v1',maxKnownTokens,maxPositiveCostEstimate?}`와 creation CLI flag를 추가했다. token 정수1–10^12, 선택 비용 추정 양수≤10^6. 기존 maxSamples1–64와 누적 기록/수정/Gate/verification counter는 유지한다. unknown metadata를 허용하는 waiver/자동 리셋은 없다.

- 기본 usage task는 관찰 전용 그대로다. opt-in만 `enforcement: observed-turn-boundary`, `stopControl`을 출력한다. 실제 청구/전체 사용량은 여전히 UNKNOWN이고 `hardBillingCap:false`다.
- committed samples에서 누적 알려진 token/선택 비용 추정 한도 이상, token 불명, 비용 한도 선택 시 비용 불명, sample cap을 중단 조건으로 쓴다. 미관찰0을 무료로 취급하지 않는다.
- sample record→state reference 뒤 영구 stop을 저장한다. 저장 불명은 task barrier를 보존한다. admission/Gate/coding도 committed records의 조건을 다시 검사하여 stop 출판 전 사망 공백으로 계속하지 않는다. 이전 effect·예약/차감을 되돌리거나 환급하지 않는다.
- 전용 Pi의 `turn_end`에서 조건 도달 시 native `ctx.abort()`를 요청하고 이후 input을 소비한다. provider 요청 전에도 fixed task 상태를 검사한다. metadata 오류/중단 출판 불명은 표시하고 새 요청을 보수적으로 차단한다. UI notification 실패를 입력 허용으로 바꾸지 않는다.
- 설치된 CLI1.4.0 `extensions.md`/types/runner 및 관련 examples를 읽었다. `before_provider_request` 예외는 Pi가 보고 후 계속할 수 있으므로 **throw 자체를 request gate로 가정하지 않았다**. payload/headers/본문을 읽거나 변조하지 않고 Pi native abort를 사용한다.

최초 실제 Pi 표적은 **1 PASS / 2 ACTUAL_FAIL**이었다. 첫 관측 뒤 현재 세션은 중단했지만 `/new`가 extension runtime을 교체하면서 메모리 flag가 초기화되어 fixture provider 요청 수가 **1→3**으로 늘었다. task stop/counter가 리셋된 것은 아니지만 모델 요청 차단은 실패했다. **제품 수정:** 새 runtime은 admission 전에 불변 task 정책을 다시 읽고, 확인 전 요청과 stopped task의 input을 차단한다. 이후 표적 **3/3**, 최종 token/불명 token/sample cap/불명 비용 네 경우 모두 후속 자동 요청·추가 prompt·새 session 뒤 provider 요청 **1 유지**를 확인했다.

이는 이 최소 profile/loopback transport에서 확인한 **협력적 관측 경계**다. 현재 응답과 tool effect는 이미 발생했을 수 있고, 모든 provider transport·retry·compaction·pause·부모 사망의 사용량을 닫지 않는다. 실제 청구 hard cap/총 task wall time을 주장하지 않는다. 상세: [HOST_USAGE.md](HOST_USAGE.md).

### `task handoff` — 완료가 아닌 검토 자료

새 `src/handoff.ts` / `task handoff --id ID [--current-inputs observe] [--json]`를 추가했다. API는 정확히 workspace/stateRoot/taskId/currentInputs 네 필드를 clone해 받는다. 기본은 기록만 조회하며 current mode도 기존 동결 snapshot/명시 ownership grant에서만 관찰한다. Gate/model/daemon 실행, 새 디렉터리/승인/state/counter/stop/lock 변경, loose evidence 탐색·채택은 하지 않는다.

- validated task의 각 Gate **최신 참조**만 사용한다. 이전 PASS로 대체하거나 orphan을 승격하지 않는다. leaf SATISFIED만으로 assertion/숫자/cleanup 실패를 무시하지 않는다.
- manifest를 검증한 동일 buffer에서 반환하도록 Store reader를 분리했다. shared normalized materialized entries 생성 함수를 사용해 **plan/domain/관측 지문 + entries + 선택 runtime** 전체 identity를 비교한다. 관측 digest만 같고 entries가 다른 재체크섬 fixture도 현재 입력 일치로 처리하지 않는다.
- current mode는 동결 config/plan 및 Gate spec/leaf policy digest/필수 leaf 개수를 확인한다. 프로젝트 최소 기준·고정 test/required files가 없으면 자동 추가 대신 이유를 보고한다. requiredFiles는 존재/hash의 부분 자료이며 산출물 의미 인증이 아니다.
- 처음과 마지막 task/status/stop/lock/session metadata를 비교한다. source 관찰이 pending task/workspace barrier와 충돌하면 관찰하지 않는다. session이 남으면 정상 종료를 요구하며 죽은 PID/오래된 시각으로 해제하지 않는다. baseline 범위 밖 변경도 소급 승인하지 않는다.
- 모든 관측된 검토 자료 조건을 만족하면 `REVIEW_INPUTS_AVAILABLE`, 아니면 `INCOMPLETE`. **둘 다 완료 승인 아님**. exit0은 보고서 생성 성공이며 손상/인자 오류는 exit2다. 기록된 입력 일치도 원자적 공동 실행 snapshot·ABA 부재·조회 뒤 안정성·외부 writer 배제의 증명은 아니다.
- stopped/예산 소진 task의 과거 자료도 검토할 수 있으나 신규 실행 권한은 없다. 새 보고서는 원래 evidence bytes·현재 Task phase·상태 전이를 바꾸지 않는다. 파일 내용/원문 로그/대화/auth/PID/nonce는 출력하지 않는다.

일회용 실제 Docker에서 red→source-only repair→green→검토 자료 준비→test/source drift 차단, 서로 다른 입력의 두 PASS가 historical coverage를 충족해도 handoff는 INCOMPLETE인 경우를 검사했다. 실제 Pi native repair 후 활성 session의 handoff는 INCOMPLETE, 정상 종료 뒤에는 REVIEW_INPUTS_AVAILABLE이며 completion UNAVAILABLE/claimTruth NOT_ESTABLISHED였다. 일반 reader tests의 일부 PASS metadata는 명시적으로 synthetic seed이며 실제 Docker 실행 근거와 구분했다.

### 검증·실패 보존·인계

| 범위 | 결과 |
|---|---|
| typecheck / build | **ACTUAL_PASS** |
| 최종 일반 전체, worker2 | **417/417 ACTUAL_PASS** |
| 최종 실제 Docker 전체 | **30/30 ACTUAL_PASS** |
| 최종 실제 Pi CLI1.4.0 전체 | **40/40 ACTUAL_PASS** |
| 최종 fail/cancel/skip/todo | 모두 **0** |
| 최초 general 표적 / Docker 표적 | **46/46 / 2/2 ACTUAL_PASS** |
| fixture resource 후검사 | **788개 IDs/names ABSENT**, 원래 fixture root **589개**, 해당 Node/Docker/Python process **0** |
| schema/문서 예시 / package dry-run | **17개 STATIC / STATIC_PASS** |
| 원본 프로젝트·실계정 외부 모델·독립 agent review | **NOT_RUN** |

초기 typecheck의 의도적 invalid-policy test TS2322는 fixture cast로 고쳤으며 schema를 완화하지 않았다. 최초 일반 전체 실행은 외부 도구의 **300초 command 대기 timeout**으로 최종 TAP 없이 중단되었다. 해당 partial TAP/fixture는 보존하고 PASS로 세지 않았다. scoped process metadata 검사 후 수집 대기만 늘려 재실행했다. 제품 timeout/window/budget과 worker2는 바꾸지 않았다. 이후 전체 **416/30/40**을 통과한 뒤 manifest/leaf 일관성 회귀와 UI 중단 안내를 보강하고 **417/30/40 전체를 다시 실행**했다. 최종 source/test/dist는 그 뒤 변경하지 않았다.

최초 Pi 표적의 reported/missing case가 같은 `pi-local` 보존 경로를 사용해 일부 top-level raw 로그가 뒤 case로 덮였다. 실패 TAP와 남은 fixture는 보존했으며 누락된 첫 raw 로그는 **NOT_AVAILABLE**로 둔다. 이후 local Pi archive 이름에 fixture root를 포함하여 충돌을 제거했다. 이것을 사용자 세션이나 원본 증거로 보완하지 않았다. 상세 scope/failure provenance는 stage `logs/tool-and-scope-notes.json`이다.

9개 역사 문서, report §24까지의 prefix, package-lock 및 stage 시작 settings hash를 보존했다. sibling Veyrix는 전후 clean이다. **§16 settings 변경 원인 UNKNOWN**, Phase1A 임시 evidence 링크 **NOT_AVAILABLE**는 계속 별도 유지한다. codegraph/codemode는 이전 unavailable/no-retry·uv_cwd 상태를 우회하지 않고 직접 도구로 작업했으며 위임하지 않았다.

Stage `/tmp/veyrix-handoff-ZLUVZY`와 선별 archive `evidence/handoff-ZLUVZY.tar.gz`/sidecar는 source/build/tests, 보존 비교, 실패/최종 TAP, fixture, schema/pack/resource metadata를 연결한다. copied dependencies·containment home/tmp/dist-write·symlink/special body는 제외하며 **STATIC_AFTER_TESTS** bytes 검증이지 전체 환경/메모리 attestation은 아니다.

사용자가 할 일은 **대상·목표·성공 기준·허용 범위 결정 → 표시된 계획 확인·필요 시 본인 인증 → 결과의 의미 검토**다. 설정 초안·테스트·인계 보고서는 에이전트가 준비한다. 기존 smoke 세 검사를 다시 요구하지 않는다. 전체 source/input closure·실제 과금 hard cap·안전한 자동 recovery·정식 완료·일반 host 지원은 현재 기술적 미지원으로 명시했으며 사용자 체크리스트로 해결됐다고 하지 않는다. **freshness UNKNOWN, current STALE|UNKNOWN, completion UNAVAILABLE, claimTruth NOT_ESTABLISHED, assurance advisory, isolation none**을 유지한다.

## 26. 인계 근거 강화 — Gate의 실행 전후 기록과 실행 복사본을 각각 대조

실제 Docker에서 복사본 생성 직후 fixture 원본 소스에 다른 값을 썼다. Gate는 먼저 복사한 값으로 `ACTUAL_PASS`, task 기록에는 `INPUTS_CHANGED_DURING_WINDOW`가 남았다. 원래 값으로 돌아온 후 구 구현은 현재 관측과 복사본이 일치한다며 `REVIEW_INPUTS_AVAILABLE`을 냈다. 이를 **Docker 회귀 1건, 수정 전 ACTUAL_FAIL**로 보존했다. 외부 writer 앞에서 복사본이 바뀌었다는 의미는 아니며, 인계 판단이 이미 수집된 차이를 놓친 문제다.

`src/handoff.ts`는 각 최신 참조 PASS의 before/after 관측을 해당 manifest와 각각 비교한다. v2 입력 관측이 준비된 경우에만 관측 지문·정규화 entries·선택 runtime의 identity를 계산한다. 같은 시점 파일을 새로 읽어 historical observation을 대체하지 않는다. 실행 뒤 plan은 `MATCH` 상태, 승인 digest 일치, reason null을 함께 확인한다. `GATE_WINDOW_INPUTS_DIFFER`, `GATE_WINDOW_INPUTS_UNOBSERVED`, `GATE_WINDOW_PLAN_CHANGED`, `GATE_WINDOW_PLAN_UNCONFIRMED`이면 보고서 `INCOMPLETE`다. JSON의 `gates[].window`와 CLI 표시에 Gate별 상태를 넣었다. 실행 전후 자료 digest는 전후 기록 일치 검사에 포함한다.

새 모델 도구·실행 권한·Gate 상태 변경·자동 실행·쓰기·잠금 조작·저장 schema migration은 없다. 같은 bytes가 나중에 복원되더라도 이미 관측한 차이는 유지한다. 반대로 관측 사이에 일어난 ABA·외부 writer·전체 환경 closure는 이 비교로 증명할 수 없다. 종료된 과거 admission에 대한 STALE과 인계 자료 준비 여부는 여전히 별개다. `claimTruth NOT_ESTABLISHED`, `completion UNAVAILABLE`, `freshness UNKNOWN`을 유지한다.

- **ACTUAL_PASS:** `npm run typecheck` / `npm run build`; 일반 **425/425** (worker2), 실제 Docker **31/31**, 실제 Pi **40/40**. 최종 fail/cancel/skip/todo 모두 0. Pi는 기존 CLI1.4.0 loopback fixture이며 실제 모델 계정은 쓰지 않았다.
- Docker 수정 후: 같은 실행의 PASS와 현재 입력 일치를 보존하면서 `INCOMPLETE / GATE_WINDOW_INPUTS_DIFFER`. fixture를 통제한 새 검증에서만 `REVIEW_INPUTS_AVAILABLE`. 일반 회귀는 before/after 각각의 차이, 양쪽에 같은 차이, 불완전 관측, 실행 뒤 계획 변경/불명/다른 digest, report 중 관측 기록 변경도 구분했다.
- 첫 typecheck의 fixture mock `unknown`(TS18046)은 검증된 journal의 테스트용 타입 좁히기로 수정했다. 제품 제한은 바꾸지 않았다. 타입 검사·빌드·전체 시험은 read-only HOME/별도 네임스페이스와 disposable HOME으로 수행했다. 이 containment는 제품 isolation이 아니다.
- 새 추출 패키지에서 도입 평가 **17/17 ACTUAL_PASS**. 기존 Docker endpoint/고정 image만 사용했다. fixture journal에서 얻은 실행 label **71개**, 안내 문구 수정 뒤 다시 포장해 검증한 최종 패키지 실행 label **4개**를 그 daemon의 컨테이너와 이미지에 대해 각각 후검사: 해당 label 잔존 0. 스코프 밖 아티팩트·자동 복구 검증은 아니다.
- 선별 증거/패키지: `evidence/window-aC3oqUZ7/`, 임시 작업: `/tmp/veyrix-evidence-window-aC3oqUZ7`. 이전 패키지/보고서를 덮어쓰지 않았다. 역사 문서 9개, 이전 보고서 prefix, lockfile 및 이 단계 시작 settings hash 보존; sibling Veyrix 전후 clean. 역사적 settings 예외 및 Phase1A 링크 누락은 별개로 남는다.

이번 보강은 정식 완료의 근거 한 가지를 단단하게 만든 것이다. 임의 writer 배제·완전한 입력 closure·실계정 총 지출 cap·불명 효과의 자동 복구·실사용 비교는 완료 선언에서 계속 제외한다.
