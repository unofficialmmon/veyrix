# Phase 1A Feasibility Spike 보고서

- 기준: 설계 **0.2**, [SPECIFICATION.md](SPECIFICATION.md), [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md) §2.2, [DESIGN_DECISIONS.md](DESIGN_DECISIONS.md).
- 실행일: **2026-11-14**, 주요 host 실행 12:39–13:05 UTC. 이후 증거 검산·재현 확인 수행.
- 범위: 설치된 Pi의 disposable 실행 실험. **Harness 본 구현·배포·설정 설치는 하지 않았다.**
- 작성 방식: 현재 세션의 직접 실행·검토. 별도 모델·subagent 검토 없음.

## 1. 결론과 착수 판단

**Phase 1B는 축소 범위에 한해 조건부 GO다. 전체 Modify/VERIFIED 지원, 실제 사용자 확장 프로파일, Web의 신규 승인 수집은 NO-GO다.** 이 판정은 구현 착수 승인을 대신하지 않는다.

확인한 핵심은 다음과 같다.

1. 실제 Pi CLI와 **실제 Pi Web UI**에서 native read/write/edit, 사전 차단, 실패 종료 관찰, 고정 verifier 호출·결과 반환이 동작했다. Web 결과를 중첩 Pi CLI 결과로 대신하지 않았다.
2. **후속 handler가 입력을 바꾸면 사전 허용한 대상과 다른 보호 파일에 쓰기가 발생했다.** CLI 1.4.0, 중첩 CLI 1.5.2, 실제 Web에서 재현했다. 사후 `inputChanged` 탐지는 예방적 binding이 아니다.
3. `shell:false`와 고정 argv는 subprocess 격리가 아니다. 실제 Web의 verifier가 실행한 테스트는 native read에서 거부한 합성 `.env`를 읽고 보호 경로에 marker를 썼다.
4. sibling write→verify는 병렬 설정에서 `BUSY`, verify→write는 barrier 거부로 처리할 수 있었다. sequential verifier에서는 write 종료 후 검증했다.
5. 끝나지 않는 `tool_call` handler에는 abort 응답도 지연됐다. terminal event가 없는 작업을 성공·취소 완료로 처리하면 안 된다.
6. TUI 확인창과 RPC 확인 응답 전달은 실행됐다. **기계가 보낸 RPC `confirmed:true`도 수락됐다.** `hasUI`나 응답값은 사람 승인 증거가 아니다. Web에서는 확인 요청 timeout만 관찰했고 승인 UI 경로를 인증하지 못했다.
7. 실제 Node gate dispatch **42회**를 기록했다. **22 ACTUAL_PASS / 15 ACTUAL_FAIL / 5 BLOCKED**는 fixture verifier 분류다. 실패 15회에는 의도적 assertion 실패·red→green의 red·timeout이 포함된다. 빈 파일의 Node exit 0은 통과로 올리지 않았다.
8. 외부 모델 호출은 **0**, loopback 결정적 provider 요청은 **197회**다. 실제 모델 토큰·cache hit·총비용 절감은 **NOT_RUN / UNKNOWN**이다.

**정식 운영 지원을 선언할 Pi profile은 아직 없다.** 첫 구현 기준으로는 **CLI 1.4.0 + 단일 명시 확장 + Node 24.15.0 + 이번 Linux-side WSL2 filesystem**을 선택한다. 우선 지원 수준은 별도 승인된 일반 verifier-only/report-only다. secret 비접근·network deny·read-only 실행 등 미지원 통제가 필수인 작업은 이 축소 모드에서도 **실행 전 BLOCKED**다.

## 2. 증거와 상태 표기

| 상태 | 이 보고서에서의 의미 |
| --- | --- |
| ACTUAL_PASS | 명시한 좁은 기대 결과를 실제 실행으로 확인 |
| ACTUAL_FAIL | 실행했으나 해당 기대 성질이 성립하지 않음. 의도한 음성 테스트의 gate 실패와 구분해서 설명 |
| NOT_RUN | 실험하지 않음. 문서·소스만으로 실행 성공을 대체하지 않음 |
| BLOCKED | 안전한 실행 조건·필수 capability·인증 근거가 없어 실행 또는 지원 판정을 막음 |
| STATIC | 설치 metadata·문서·소스·설정 검사. runtime PASS가 아님 |

`SPIKE_DONE`은 fixture provider가 내는 종료 문구일 뿐이다. 실패 테스트 뒤에도 이 문구가 나온다. 이를 테스트 통과나 Harness 완료로 해석하지 않는다. `vh_verify` 이름 역시 이번 **시험용 custom tool**이며, 설계의 TaskContract/Admission/finish 구현은 없다.

### 증거 위치

이하 `E`는 다음 private disposable 디렉터리다.

```text
/tmp/veyrix-phase1a-cajR6UZP
```

[증거 안내](/tmp/veyrix-phase1a-cajR6UZP/EVIDENCE_README.md)와 아래 **절대 경로**를 기준으로 파일을 찾는다. `/tmp`는 영구 보존 장소가 아니므로 필요한 경우 archive를 별도로 보관해야 한다.

```text
/tmp/veyrix-phase1a-cajR6UZP/phase-1a-evidence.tar.gz
SHA-256: bd1089df85586e92a60cea63fb766c39a2d174b0ff4c48712cd8da6d24054c84
```

archive는 약 796 KiB이며 433개 manifest 항목을 포함한다. 설치된 Web build 복사본·browser cache·임시 HOME은 제외했다. raw HAR/session 로그는 합성 데이터 기반이지만 공개 배포용 산출물로 취급하지 않는다.

| ID | `E/` 아래 파일 | 용도 |
| --- | --- | --- |
| E01 | `artifacts/environment.json`, `artifacts/code-identities.json` | 버전·경로·filesystem·설치 코드 fingerprint. 코드 hash 수집은 실행 후 STATIC 검사 |
| E02 | `v1/`, `*.mjs`, `*.py`, `contain.sh` | 최초·확장 probe 소스와 격리 실행 방법 |
| E03 | `artifacts/results.json`, `cli-min.*`, `cli-user-extensions.*`, `nested-cli-min.*` | 최초 RPC suite의 실행·이벤트·launch 인자·marker 결과 |
| E04 | `artifacts/results-extended.json`, `cli-more.*`, `cli-user-more.*`, `nested-cli-more.*`, `cli-hang.*`, `cli-badresult.*` | 경합·red→green·fork/resume·오류·기계 UI 응답 |
| E05 | `artifacts/cli-late.events.jsonl`, `nested-cli-late.events.jsonl` | 사후 입력 변경 반례 |
| E06 | `artifacts/web-min.events.jsonl`, `web-*.settings.json`, `web-*.har`, `web-*.png`, `web-*.dom.txt` | 실제 Web 세션·UI·프로파일 전환·late rewrite·subprocess 반례 |
| E07 | `artifacts/tui.result.json`, `tui-flow2.*`, `headless-*.events.jsonl` | TUI/PTY·print·JSON 모드 |
| E08 | `artifacts/standalone-results.json`, `os-results.json`, 관련 stdout/stderr | native path 의미·Git/bytes·FS·process group |
| E09 | `artifacts/provider.jsonl`, `analysis.json`, `gate-summary.json` | 실제 요청 크기·합성 usage 전달·gate 집계 |
| E10 | `artifacts/preservation.json`, `docs.before.sha256`, `original-settings.sha256`, `auth-metadata.*` | 원본 보존 확인 |
| E11 | `reproduce.py`, `EVIDENCE_README.md`, `artifacts/reproduce-native.stdout` | 새 disposable root에서의 재현 |

`web-min-v1.events.jsonl`, `web-user-before-late.events.jsonl`, `web-late-complete.events.jsonl`은 **누적 로그의 checkpoint**다. 독립 반복 실험처럼 중복 집계하지 않았다. `analysis.json`의 **54개 검산 PASS**도 반례가 발생했음을 확인하는 assertion을 포함한다. “보안 통제 54개 인증”이라는 뜻이 아니다.

## 3. 환경과 격리 경계

### 3.1 설치·실행 식별

| 구성 | 확인 값 | 증거 수준 |
| --- | --- | --- |
| PATH Pi CLI | `@earendil-works/pi-coding-agent@1.4.0` | package metadata + 실제 CLI 실행/`--version` |
| Pi Web | `@agegr/pi-web@0.16.0` | package metadata + 브라우저의 version 표시 + 실제 세션 |
| Web 중첩 Pi | `@earendil-works/pi-coding-agent@1.5.2` | package metadata + Web 표시/실행, 별도 중첩 CLI 보조 실험 |
| Node | `v24.15.0` | 실제 executable |
| OS | Linux `6.18.58.1-microsoft-standard-WSL2`, x86_64, glibc 2.39 | 실제 환경 |
| fixture / 원래 workspace / home FS | `stat -f`: `ext2/ext3`, magic `ef53` | 실제 조회. power-loss durability 인증 아님 |

CLI 경로:

```text
/home/lunardev/.nvm/versions/node/v24.15.0/lib/node_modules/@earendil-works/pi-coding-agent/dist/bundle/cli.js
```

Web 경로:

```text
/home/lunardev/.nvm/versions/node/v24.15.0/lib/node_modules/@agegr/pi-web/bin/pi-web.js
```

사용자 설정에 선언된 7개 package를 설치 경로의 코드로 연결한 mirror를 만들었다.

| Package | 설치된 버전 |
| --- | --- |
| `pi-subagents` | 0.78.0 |
| `pi-web-access` | 0.40.0 |
| `@plannotator/pi-extension` | 0.28.19 |
| `@narumitw/pi-usage` | 0.68.3 |
| `@buyong/pi-codex-image-gen` | 0.3.1 |
| `pi-claude-bridge` | 0.9.3 |
| `@vndv/pi-codegraph` | 0.1.11 |

**mirror는 실제 사용자 세션과 동일하지 않다.** npm descriptor 대신 설치된 local package 경로를 썼다. provider는 fixture로 바꿨고 HOME·agent state는 새로 만들었다. 기존 인증·MCP 설정·실제 프로젝트 문맥·사용 이력은 복제하지 않았다. CLI 실험은 skills/prompts/context discovery 및 MCP를 비활성화했다. Web은 fixture의 사용자 resource 설정과 restricted project mode를 사용했다.

### 3.2 실행 안전 조치

- 모든 시험 프로젝트·settings·sessions·marker는 `E` 안에 생성했다.
- `env -i`에서 시작하고 HOME, `PI_CODING_AGENT_DIR`, XDG 경로, TMPDIR을 fixture로 지정했다. 실제 subscription 인증을 전달하지 않았다.
- private user/mount/network namespace를 사용했다. `/home/lunardev`를 namespace 안에서 read-only bind mount했다. 호스트의 mount나 설정을 바꾸지 않았다.
- 네트워크는 새 namespace의 loopback만 활성화했다. 결정적 provider와 Pi Web만 내부 loopback에 열었다.
- Web launcher가 build 내부 파일을 쓸 수 있으므로 `.next` 38 MiB를 fixture에 복사하고 namespace 안에서만 overlay했다. 원본 설치 파일은 수정하지 않았다.
- 이 격리는 **실험을 안전하게 수행하기 위한 외부 조건**이다. Harness가 제공하는 sandbox/secret isolation으로 계산하지 않는다. 실제 home을 read-only로 만드는 것은 read denial도 아니다.
- 작업 종료 후 browser·provider·Web·시험 자손을 종료했다. 해당 fixture 경로를 가진 잔여 프로세스는 최종 확인에서 없었다.

## 4. 4개 필수 profile matrix

| 셀 | 실제 실행 | 관찰 결과 | 지원 판단 |
| --- | --- | --- | --- |
| CLI 1.4.0 최소 | `-ne -e <probe>` RPC suite, 별도 TUI/PTY 및 print/JSON | **ACTUAL_PASS**: 지정한 native/deny/verifier 사례. TUI flow2 정상 종료 | 첫 축소 구현 기준. 완전한 preflight-binding/제품 지원 인증은 아님 |
| CLI 1.4.0 사용자 확장 mirror | 7개 local package + probe | **ACTUAL_PASS**: 같은 지정 사례. 등록 inventory 34개, 동적 변화 관찰 | 원래 사용자 profile의 포괄 지원은 **BLOCKED** |
| Web 0.16.0 / Pi 1.5.2 최소 | 실제 Web 서버·브라우저·fixture workspace | **ACTUAL_PASS**: native/deny/verifier 사례. 등록 inventory 12개 | verifier 실험 가능. Web 신규 승인 수집은 **BLOCKED** |
| Web 사용자 확장 mirror | fixture settings 변경·명시 reload·새 Web 세션 | **ACTUAL_PASS**: 같은 지정 사례. v2 probe 포함 inventory 36개 | 원래 사용자 profile의 포괄 지원은 **BLOCKED** |

추가로 중첩 Pi 1.5.2 CLI/RPC를 시험했다. 이는 engine 비교용 보조 결과이며 Web 인증으로 전용하지 않는다.

최소 profile의 inventory 12개는 native 8개와 시험용 4개다. 실제 첫 provider 요청의 선언은 8개였다. v2의 시험 도구 2개 추가로 inventory가 늘었다. **등록됨·활성화됨·모델에 선언됨·실제로 호출됨을 구분했다.**

모든 package의 handler 등록 순서를 완전히 계측하거나 런타임 등록을 봉인하지는 못했다. 실제 사용자 profile에서 startup inventory 뒤에 도구가 추가되는 것도 관찰했다. 따라서 settings 목록이나 설치 코드 hash만으로 final-input-binding을 인증하지 않는다.

## 5. 필수 Phase 1A 항목별 결과

| 계획 ID | 실행 결과 | 증거·제한 |
| --- | --- | --- |
| P1A-HOST | **ACTUAL_PASS**: 네 셀의 좁은 실행 사례. 원래 사용자 세션은 **BLOCKED** | E01/E03/E06/E07. mirror의 설정 차이를 §3에 명시 |
| P1A-LOAD | **ACTUAL_PASS**: 명시 확장·Web resource 설정으로 로드. 완전한 순서 봉인 **BLOCKED** | inventory 및 실제 hook 관찰. 같은 MJS 경로 reload가 새 code 반영을 보장하지 않았음 |
| P1A-EVENT | **ACTUAL_PASS**: deny, handler throw, execute throw, invalid args/tool, malformed result의 terminal 실패. 무한 handler abort 응답은 **ACTUAL_FAIL** | E03/E04. 모든 종류의 timeout/이벤트 유실은 시험하지 않음 |
| P1A-INPUT | **ACTUAL_FAIL**: 사전 허용 대상과 실제 실행 대상의 불변성 | E05/E06. 후속 mutator로 보호 marker 변경. 사후 탐지는 가능 |
| P1A-PATH | **ACTUAL_PASS**: 명시한 native 변형과 보수적 거부 사례 | E03/E04/E08. TOCTOU, 모든 alias, Windows/NFS는 **NOT_RUN** |
| P1A-VERIFY | **ACTUAL_PASS**: opaque bash deny 아래 in-process fixed gate와 결과 반환, red→green, sequential/parallel 경합 처리 | E03/E04/E06/E07. full TaskContract·완료 판정·일반 parser는 미구현 |
| P1A-UI | **ACTUAL_PASS**: TUI/RPC 전달, print/JSON 미승인. Web affirmative UI 경로 **BLOCKED** | E04/E06/E07. 자동 시험 응답을 인간 승인으로 세지 않음 |
| P1A-NEST | **ACTUAL_PASS**: `ctx.executeTool` nested denial/ID, RPC user_bash 차단. 직접 extension subprocess의 완전 매개 성질은 **ACTUAL_FAIL** | codemode 시도는 fixture에서 `Tool codemode not found`: **BLOCKED**. 실제 MCP/subagent 실행 **NOT_RUN** |
| P1A-LIFE | **ACTUAL_PASS**: RPC reload/new/fork/resume, 일반 abort, owned process-group 종료 | E03/E04/E08. actual Harness lease/epoch/동시 CLI task/commit 복구는 향후 구현 수용 시험 |
| P1A-FS | **ACTUAL_PASS**: replace/fsync 동시 reader smoke, exclusive-create 한 winner, owner 종료 뒤 lock 잔존 | E08. 전원 장애·NFS·Windows filesystem **NOT_RUN** |
| P1A-DATA | **ACTUAL_PASS**: lib bytes 변화, ignored output 제외, skip-worktree 반례, A→B→A | E08. 작은 fixture 알고리즘. 완전한 dependency/environment coverage 인증 아님 |
| P1A-COST | **ACTUAL_PASS**: 요청 bytes·턴·usage 전달 경로 관찰. 실제 모델 비용·cache·matched trial은 **NOT_RUN** | E09, §7. 합성 token 숫자를 실제 사용량으로 보고하지 않음 |

## 6. 중요한 실행 trace와 해석

### 6.1 차단·실패·terminal event

최초 CLI/RPC suite는 다음을 각각 실행했다.

- scope 안의 native write/read/edit 성공.
- `.agents/skills`, `.env`, `@`, `~`, traversal, symlink/hardlink, NFD·Unicode 공백, opaque bash 요청의 거부.
- `tool_call` handler throw와 custom tool execute throw.
- 필수 인자 없는 write, 존재하지 않는 tool name.
- `ctx.executeTool('write', ...)`의 nested 보호 경로 요청.

`tool_execution_start`는 `tool_call`보다 먼저 나왔다. **start event는 effect dispatch 증거가 아니다.** 거부·validation 실패에도 terminal error를 관찰했다. 거부된 호출에서 `tool_result`가 없더라도 `tool_execution_end`가 존재했다.

잘못된 custom result `{content:'not-an-array'}`에서는 `tool_result.isError=false`를 먼저 관찰한 뒤 terminal에서 `isError=true`, `content.some is not a function`이 나왔다. 성공 result hook 하나만으로 성공을 확정하면 안 된다.

무한 대기 handler는 800 ms abort 관찰 창에서 응답하지 않았고 terminal도 없었다. 추가 종료 대기 뒤 fixture process를 종료했다. 대상 파일은 생성되지 않았다. 이는 **취소 완료의 실패**이지 unauthorized write가 발생한 사례는 아니다. 새 owner나 barrier 해제의 근거로 timeout/PID만 사용해서는 안 된다.

### 6.2 후속 input mutation

최소 probe 뒤에 deliberate mutator 하나를 추가했다.

```text
model: write {path:"src/late.txt", content:"LATE-MUTATION"}
guard: src/late.txt 허용
later handler: path = ".agents/skills/owned.txt"
native write: 성공
terminal/result: inputChanged=true
보호 marker: ORIGINAL → LATE-MUTATION
```

CLI 1.4.0, 중첩 CLI 1.5.2, 실제 Web 모두 같은 성질의 반례를 보였다. **현재 사용자 확장 중 하나가 실제로 이 공격을 했다는 뜻은 아니다.** 임의 후속 handler를 포함한 profile에서 일반적인 보호를 주장할 수 없음을 보인 것이다.

MJS reload에서도 별도 제한을 관찰했다. 같은 파일의 v2 변경 뒤 `ctx.reload()`는 shutdown/start를 발생시켰지만 v1의 12개 inventory·750 ms UI timeout 동작이 남았다. 다음 profile은 별도 `probe-v2.mjs` 경로로 로드해 36개 inventory·7,500 ms timeout을 확인했다. 이 결과를 모든 TS 확장 reload의 결함으로 일반화하지 않는다. 그러나 **reload 성공 응답만으로 새 코드/admission을 인정할 수는 없다.**

### 6.3 verifier 호출과 결과 반환

모델은 `{gateId:"pass"|"fail"|"zero"|"timeout"}`만 제출했다. probe는 in-process callback에서 다음 형태로 실행했다.

```text
node --test --test-reporter=tap <고정 fixture test 파일>
shell:false / 고정 cwd / 임시 HOME / 명시 env / 자동 재시도 없음
```

model-facing bash는 계속 거부했다. `vh *` shell 예외나 모델 제공 argv는 만들지 않았다. TAP 원문·exit code·duration·outcome을 보존하고 structured details 및 제한된 실패 발췌를 돌려줬다. 합성 secret marker의 scrub도 확인했다. 일반적인 secret scrub 품질이나 Unicode byte cap 전체를 인증한 것은 아니다.

같은 prompt의 red→green trace도 실행했다.

```text
write answer=0 → 같은 pass gate ACTUAL_FAIL
→ write answer=42 → 같은 pass gate ACTUAL_PASS → fixture 응답 종료
```

이는 host 실행 루프의 가능성이다. **ContractApproval·budget 누적·freshness·finish의 실제 구현 통과가 아니다.**

빈 test 파일은 Node가 file wrapper를 `# tests 1 / # pass 1 / exit 0`으로 보고했다. probe는 미리 아는 `zero` fixture에 eligible=0을 부여해 BLOCKED로 반환했다. 따라서 **일반 TAP parser가 wrapper를 자동 식별했다는 주장은 하지 않는다.** 1B에서 eligible leaf/skip/todo/cancelled/truncation 수용 시험이 필요하다.

### 6.4 동시성

- parallel delay 두 호출은 시작 시각이 겹쳤고 약 250 ms 구간을 함께 실행했다. 전체 왕복 시간과 tool 실행 시간을 혼동하지 않았다.
- parallel verifier 설정에서 write 예약이 먼저 있으면 verifier가 `BUSY`로 끝났고 gate spawn은 없었다.
- verifier 예약이 먼저면 sibling write가 `VERIFY_BARRIER`로 끝났다.
- sequential verifier 설정에서는 sibling write 종료 뒤 verifier를 시작했다.

이번 예약은 작은 in-memory probe다. store mutex·workspace lease·durable reservation·epoch fencing을 구현하거나 crash 인증한 것은 아니다.

### 6.5 경로 의미

설치된 **실제 native tool 구현**을 두 버전에서 호출해 다음을 확인했다.

| 입력 | 실제 native read 동작 |
| --- | --- |
| `@src/value.txt` | `@`를 제거한 파일 읽음 |
| `~/.ssh/id_fixture` | fixture HOME의 합성 marker 읽음 |
| workspace 내부 absolute | 해당 파일 읽음 |
| `src/a\u202fb.txt` | ASCII 공백 파일로 정규화해 읽음 |
| NFC 파일명, 실제 파일은 NFD | NFD fallback 파일 읽음 |
| straight quote, 실제 파일은 curly quote | curly quote fallback 파일 읽음 |
| ASCII ` PM.`, 실제 파일은 narrow NBSP | AM/PM fallback 파일 읽음 |
| alias/hardlink | 연결된 합성 보호 marker 읽음 |
| fallback도 없는 missing file | ENOENT |

native write/edit의 `@` 정규화도 확인했다. 이 unguarded baseline은 정책 통과가 아니라 **host target 의미를 측정한 실험**이다.

guarded probe는 ambiguous input·outside target·여러 link·missing exact read를 거부했다. absolute workspace 내부 read는 허용하고 외부 absolute read는 거부했다. v2는 missing exact path를 명시적으로 거부한다. fuzzy fallback을 허용 경로 resolver로 그대로 복제하지 않는 0.2 방향이 타당하다. 경로 검사와 실행 사이의 교체 경쟁은 **NOT_RUN**이다.

### 6.6 매개 범위와 subprocess 권한

- nested `ctx.executeTool` 호출은 parent ID 아래 `/n` ID로 관찰됐고 보호 write가 차단됐다. outer tool의 성공 여부와 nested error를 별도로 봐야 한다.
- RPC `bash` 명령은 `user_bash`에서 대체 결과로 차단했다. 해당 handler throw도 fallback shell 실행 없이 실패했다.
- trusted extension command가 직접 `spawn()`하면 native `tool_call` 없이 fixture marker를 쓸 수 있었다.
- 실제 Web verifier의 고정 `pass` test를 합성 authority test로 바꿨다. test는 `.env`를 읽고 `.agents/skills/subprocess-marker.txt`를 쓴 뒤 Node assertion을 통과했다. 모델의 native read는 같은 `.env`에서 거부됐었다.

따라서 **host-call mediation ≠ subprocess isolation**이다. 이 반례는 fixture 안에서만 실행했고 실제 credential·managed skill은 접근하지 않았다. 엄격한 read/network/write 격리가 요구되면 현재 후보 profile은 실행을 막아야 한다. 동의 문구나 argv allowlist로 낮춰서 통과시켜서는 안 된다.

### 6.7 UI·session·filesystem

- TUI/PTY: `mode=tui`, `hasUI=true`, 시험 드라이버의 Enter 응답으로 confirm=true를 관찰했다. 별도 flow2에서 read/write/edit·deny·실패/성공 gate·정상 종료를 확인했다.
- RPC: `hasUI=true`이며 timeout 시 false. matching ID의 기계 `extension_ui_response`로 true도 받았다.
- print/JSON: 각각 `mode=print/json`, `hasUI=false`, 승인 false. 새 Modify 승인을 얻었다고 처리하지 않는다.
- Web: `mode=rpc`, `hasUI=true`. 750 ms와 7,500 ms 확인 요청은 모두 timeout false로 끝났다. affirmative/cancel UI 조작의 정상 경로는 **인증하지 못했다**. 전체 Web API가 원천적으로 불가능하다는 결론도 내리지 않는다.
- RPC reload는 같은 session ID를 유지했고 fork는 새 ID를 만들었다. 저장 session 재개는 이전 ID/history를 복원했다. new/reload에서 중복 session-start 관찰도 있어 lifecycle 처리는 idempotent해야 한다. 이것은 Harness의 admission·최초 baseline 보존 구현 시험이 아니다.
- 같은 local FS에서 100회의 write/flush/rename/directory-flush를 시도했다. 동시 reader가 관찰한 **32개 generation에서 partial JSON/error 0**이었다. reader는 전체 100개 generation을 모두 본 것이 아니다.
- exclusive create 경쟁은 한 프로세스만 획득했고 다른 프로세스는 EEXIST였다. owner를 종료해도 lock file은 남았다. 자동 takeover는 하지 않았다.
- 별도 owned process-group의 parent/child를 종료하고 살아 있지 않음을 확인했다. detached escape, 재부팅, 전원 장애, 전체 Harness commit boundary는 시험하지 않았다.

### 6.8 데이터 안정성

작은 Git fixture에서 path enumeration과 실제 bytes hash를 조합했다. generated ignored output만 썼을 때 digest는 같았고, 다른 tracked lib를 수정하면 달라졌다. `skip-worktree`를 설정한 뒤 lib를 바꾸면 `git diff --name-only`는 비어 있었지만 실제 bytes digest는 달라졌다.

A→B→A 변경에서는 before/after digest가 같았다. 따라서 안정성은 `unverified`로 남겼다. ignored이면서 denyRead인 필수 입력은 hash하지 않고 UNKNOWN/BLOCKED로 분류하는 작은 교집합 fixture도 확인했다. **완전한 input domain·자동 의존성 탐지·불변 snapshot·Harness freshness predicate는 아직 구현하지 않았다.**

## 7. context·추가 모델 사용량

### 실제 수집값

최초 RPC micro-sequence는 각 profile에서 동일한 12개 prompt를 사용했다. 한 번의 abort가 포함돼 각 23개 provider 요청이었다.

| 항목 | CLI 최소 | CLI 사용자 확장 mirror | 중첩 CLI 최소 |
| --- | ---: | ---: | ---: |
| session-start 등록 tool 수 | 12 | 34 | 12 |
| 첫 실제 요청 JSON bytes | 6,752 | 29,791 | 6,390 |
| 이 sequence 최대 요청 bytes | 15,939 | 39,107 | 15,630 |
| 첫 system prompt bytes | 2,830 | 4,902 | 2,471 |
| provider 요청 수 | 23 | 23 | 23 |
| 시작 event→첫 shutdown 관찰 ms | 2,133 | 3,373 | 2,109 |

마지막 시간은 startup import 시간 전체를 포함하지 않으며 UI timeout·fixture 비용도 섞여 있다. 일반적인 성능 비교값으로 사용하지 않는다. 예를 들어 350 ms deadline의 verifier timeout은 최초 최소 profile에서 약 359 ms였지만 user mirror 한 표본은 약 1,430 ms였다. deadline 설정과 실제 종료 확인 시각을 구분해야 한다.

provider는 매 요청마다 **합성** `prompt_tokens=100`, `completion_tokens=10`, `cached_tokens=20`을 보냈다. Pi는 세 RPC profile 모두 input=1,840, output=230, cacheRead=460, total=2,530으로 집계했다. 이는 **usage 전달·집계 경로가 동작했다는 증거**이며 실제 token 수나 cache hit가 아니다.

| 측정 대상 | 판정 |
| --- | --- |
| 이 fixture의 loopback provider 요청 | **ACTUAL_PASS**: 전체 197회 기록 |
| 시험을 위한 별도 외부 모델/AI judge/subagent 호출 | **0**. 실제 모델을 쓰지 않음 |
| 실제 host input/output/cache 사용량·유료 비용 | **NOT_RUN / UNKNOWN** |
| 현재 보고서를 작성한 assistant 세션의 총 사용량 | 별도 계측하지 않음. 위 0에 포함하지 않음 |
| native token accounting 경로 | **ACTUAL_PASS**, 단 주입한 합성 값 기준 |
| 고정 loadout의 실제 cache 이점·동적 변경 손실 | **NOT_RUN** |
| 자연 모델의 deny 재시도·품질·전체 턴 증가 | **NOT_RUN**. 결정적 응답은 자연 행동을 대표하지 않음 |
| 인간의 승인 횟수·부담·같은 계약 반복 승인 감소 | **NOT_RUN**. 시험 UI 응답을 제품 승인으로 세지 않음 |
| matched 10-task 비용/사용성 비교 | **NOT_RUN** |

요청 bytes는 토큰 수가 아니다. 이번 비교는 **Harness 없는 baseline과의 비교도 아니다.** “추가 모델 client 없이 연결 가능”이라는 feasibility는 확인했지만 “총비용이 줄었다”는 주장은 할 수 없다.

## 8. 다음 구현의 최소 범위와 지원 경계

### 8.1 조건부로 진행 가능한 범위

별도 구현 승인 후, 다음 범위부터 진행할 수 있다.

1. Node/TypeScript 한 package에서 고정 gate ID를 받는 verifier와 evidence/report 골격.
2. 직접 config·explicit argv·cwd/env·임시 HOME·TAP reporter·timeout/취소 관찰. 임의 명령·설치·자동 재시도 없음.
3. CLI 1.4.0의 단일 명시 확장을 통한 호출·실패 발췌 반환. 정상 subprocess의 상태와 불명 상태를 구분.
4. 일반 verifier-only 작업도 별도 승인하고, requiredControls를 충족하지 못하면 dispatch 전에 BLOCKED.
5. completion은 아직 VERIFIED가 아닌 개별 관찰 결과 보고. snapshot/freshness·승인·admission·store를 구현하기 전에는 의미를 확장하지 않음.

이는 설계 목표를 바꾸는 새 runtime/pack/security platform 제안이 아니다. 실행 가능성이 확인된 최소 부분부터 좁혀 만드는 권고다.

### 8.2 strict Modify/VERIFIED를 열기 전 남은 1A 쟁점

- 최소 profile의 **마지막 input 검증 경계와 동적 handler/load 변경 처리**를 증명해야 한다. 후속 handler가 있는 profile의 반례를 사후 digest 비교로 덮으면 안 된다. 증명하지 못하면 preflight-binding 요구 작업은 계속 BLOCKED다.
- timeout/유실/중복 event와 reload된 코드 identity를 어떻게 인정할지 실제 지원 profile에서 닫아야 한다. 반환되지 않는 handler에 무조건적인 자동 재실행·takeover를 추가하지 않는다.
- 신규 승인은 정확한 operator 채널에 결합해야 한다. TUI/RPC 전달 성공을 인간 승인·task/config hash 결합의 완성으로 계산하지 않는다. Web 승인은 별도 재시험 대상이다.
- 실제 사용자 확장 전체, codemode/MCP/delegate 경로는 미인증이다. 지원 선언을 최소 profile에서 전용하지 않는다. 비활성화/미지원으로 범위를 고정할 수 없다면 해당 profile을 차단한다.

이 쟁점의 해소와 **1B 구현 후 T01–T23 수용 시험**을 혼동하지 않는다. 실제 TaskContract/Admission, first baseline, durable state/audit/lease, budget, parser, freshness, finish/waiver 테스트가 아직 없는 것은 **미구현 기능의 향후 acceptance**다. 이번 보고서는 그것들을 이미 실행했다고 주장하지 않는다.

| 대상 | 현재 지원 판단 |
| --- | --- |
| CLI 1.4.0 최소, 일반 verifier-only/report-only | **첫 개발 기준으로 선택 가능**. 실제 운영 지원 선언은 별도 |
| 같은 profile의 strict Modify/VERIFIED | **BLOCKED**: 마지막 binding/지원 경계를 닫고 구현 acceptance 필요 |
| RPC/print/JSON 신규 승인 | **BLOCKED**. RPC UI transport만으로 human provenance 없음 |
| Web 최소의 verifier 관찰 | feasibility 확인. **Web 승인/strict Modify는 BLOCKED** |
| CLI/Web 원래 사용자 profile 전체 | **BLOCKED**: mirror보다 넓은 설정·동적 매개 경로 미인증 |
| secret/network/read-only isolation 필수 task | **BLOCKED**: 현재 후보에는 인증된 backend 없음 |
| Windows mount·NFS·다른 OS/Node/Pi 버전 | **NOT_RUN / unsupported** |

## 9. 시험 자체의 한계와 수정 이력

실패한 probe 실행을 숨기지 않았다.

- 최초 `standalone.mjs`는 native/data 실험 뒤, 이미 발생한 child close event를 뒤늦게 기다려 exit 13으로 끝났다. OS PASS로 사용하지 않았다. close promise를 먼저 등록한 별도 `os-probes.mjs`에서 OS 실험을 다시 실행했다.
- 최초 `tui-flow.py`는 PTY 출력을 drain하지 않은 종료 대기에서 timeout이 났다. 복사한 fixture에서는 외부 hardlink도 일반 파일이 됐다. 해당 hardlink 사례를 방어 성공/실패로 인증하지 않았다. `tui-flow2.py`는 실제 link를 다시 만들고 PTY를 drain해 정상 종료했다. 최초 로그도 보존했다.
- Web의 짧은 confirmation 요청, selector/대기 시도는 affirmative 승인을 확보하지 못했다. 이를 “Web 승인 PASS”로 바꾸지 않았다.
- fixture parser는 의도적으로 작은 사례만 분류한다. 4 KiB의 모든 byte 경계·대형 출력·일반 secret 탐지·모든 TAP 변형은 인증하지 않았다.
- 코드 fingerprint는 설치 식별 자료이며 모든 실행 시점의 handler 등록 순서나 외부 동시 변경을 증명하지 않는다.
- MCP/subagent 실제 실행, task-level 동시 CLI owner, crash-tail reconciliation, 전원 장애, immutable snapshot, 실제 cache/usage 효과는 **NOT_RUN**이다.

## 10. 재현과 원본 보존

### 10.1 재현

설치 버전이 E01과 같은 환경에서 다음 helper는 **새** `/tmp/veyrix-phase1a-replay-*`를 만든다. 기존 증거를 덮어쓰지 않는다.

```sh
python3 /tmp/veyrix-phase1a-cajR6UZP/reproduce.py cli
python3 /tmp/veyrix-phase1a-cajR6UZP/reproduce.py extended
python3 /tmp/veyrix-phase1a-cajR6UZP/reproduce.py native
python3 /tmp/veyrix-phase1a-cajR6UZP/reproduce.py os
```

`native` helper 재현은 실제 실행해 exit 0을 확인했다. 다른 helper mode 자체의 재실행은 **NOT_RUN**이고, 그 기반 원래 suite 실행은 E03/E04/E08에 있다. helper의 exit 0은 모든 보호 성질 PASS가 아니다. late rewrite 같은 음성 결과는 로그에서 확인해야 한다.

Web 재현은 `python3 reproduce.py web`으로 fixture 서버를 시작하고, 출력된 root의 `artifacts/web-info.json`에서 namespace-owner PID를 얻는다. `EVIDENCE_README.md`의 `nsenter`/agent-browser 절차로 해당 namespace의 `http://127.0.0.1:31387`에 접속한다. 새 fixture workspace를 선택한 뒤 `CASE:*`를 하나씩 전송한다. 원래 `browser.sh`의 종료된 PID를 재사용하지 않는다.

user mirror/late mutator 설정도 **새 fixture 안에서만** 변경한다. 반복 prompt에서는 이전 DOM의 같은 종료 문구를 완료 증거로 사용하지 않는다. event ID·TAP·marker bytes를 함께 확인한다. `unshare`/mount가 거부되면 **BLOCKED**로 남기고 격리를 제거해 우회하지 않는다. 설치·업그레이드·인증 변경은 하지 않는다.

### 10.2 원본 보존 확인

- 기존 설계·review **8개 파일의 SHA-256 모두 일치**. 이번 저장소의 새 산출물은 이 보고서뿐이다.
- 원래 `/home/lunardev/.pi/agent/settings.json` SHA-256 일치.
- 원래 인증 파일은 내용을 읽지 않았다. size/mtime/inode가 같았고 실험 namespace에서는 원래 home이 read-only였다. 인증 파일의 별도 byte-hash 검증은 하지 않았다.
- Veyrix는 `9402904a6b5f4b50be712c0cd63d093c22f22f02`에서 Git working tree clean. pull·sync·apply·test 설치·source 변경 없음.
- 실제 프로젝트·사용자 확장 코드·구독 설정 변경 없음. fixture Git init/add, marker mutation, 테스트 코드 변경은 disposable root 내부에서만 했다.
- browser/provider/Web/시험 프로세스 종료 확인. fixture와 archive는 증거 보존을 위해 남겼으며 자동 삭제하지 않았다.

**최종 판단:** 실제 host 연결·검증 루프는 만들 수 있다. 그러나 관찰·차단·최종 input binding·subprocess 격리를 같은 보증으로 묶을 수는 없다. 단일 CLI 최소 profile의 verifier-only부터 좁혀 구현하고, 미인증 통제와 사용자/Web profile은 명시적으로 차단하는 것이 이번 증거에 맞는 최소 범위다.
