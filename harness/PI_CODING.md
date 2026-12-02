# Pi에서 수정하고 같은 작업으로 검증하기 — `pi-coding-v1`

**새 opt-in 부분집합**이다. 기존 Pi의 TUI/RPC·모델·로그인·대화·세션과 native 파일 편집 알고리즘을 사용한다. Harness는 승인 범위, 수정 예약/기록, 고정 Gate와 검증 세션을 연결한다. 다른 에이전트 실행기나 모델 API client를 만들지 않는다.

기존 verifier-only 모드와 기존 작업은 그대로다. `--scope`만으로 쓰기가 열리지 않는다. **일반 사용자 Pi 설정/확장 전체, Pi Web, Codex/Claude 연결은 아직 지원하지 않는다.**

## 실제 사용 순서

### 1. 대상 프로젝트의 검증 조건 준비

운영자가 미리 검토한 `.veyrix-harness/config.json`이 필요하다.

- Linux / Node **24.15.0** / 설치된 Pi CLI **1.4.0**.
- `workspace-inputs-v2`의 명시적 read/exclude/선택 의존성/출력 정책과 지원되는 root Git index.
- [DOCKER_INPUTS.md](DOCKER_INPUTS.md)의 **명시한 로컬 Docker backend**. 자동 pull/build/install/native fallback 없음.
- 적어도 하나의 `claimKind: test` Gate. 고정 Node 직접 실행 또는 [DOCKER_INPUTS.md](DOCKER_INPUTS.md)의 명시 `tsx-esbuild-linux-x64-v1` 부분집합이 가능하다. 임의 executable/Gate env는 미지원이다. 기존 Atelier native tsx 설정을 자동 변경하거나, 원본 프로젝트 호환성을 보장하지 않는다.
- `trustedProjectCode` 검토와 필수 통제를 유지한다. 비어 있지 않은 `requiredControls`는 여전히 차단하며 지원되지 않는 통제를 없애서 통과시키지 않는다.
- workspace는 ASCII 경로여야 한다. 하네스 설치와 중첩할 수 없다. Git/호스트/하네스 설정·알려진 secret 이름·package manifest/lock·tsconfig·고정 launcher는 수정할 수 없다.
- Veyrix metadata workspace는 새 작업의 **`--coding-ownership veyrix-receipt-v1`**로 제한적으로 지원한다. lock/receipt 두 control 파일의 추가 읽기·고정 지문·관리 경로 보호가 필요하다. flag 없는 기존 작업은 계속 차단한다. 지원 schema/입력 coverage/별도 읽기 권한은 [MANAGED_WORKSPACE.md](MANAGED_WORKSPACE.md)를 따른다. metadata를 삭제·이동하거나 기존 기록을 승격해 우회하지 않는다.

실제 프로젝트의 설정·trust·의존성을 Harness가 자동 준비하지 않는다. 의도한 회귀 test가 다른 passing test로 대체되는 것을 줄이려면 새 Gate 설정에 [TEST_EXPECTATIONS.md](TEST_EXPECTATIONS.md)의 필수 leaf 계층 이름을 운영자가 고정할 수 있다. 모델 입력으로 추가/삭제할 수 없고 이름 일치는 assertion 품질/전체 acceptance 증명이 아니다.

### 2. 별도의 최소 Pi agent 디렉터리 준비

기존 사용자 Pi 설정/인증을 복사하거나 덮어쓰지 않는다. 아래는 **사용자가 새 전용 디렉터리를 만드는 예시**다. 이미 준비했다면 그 디렉터리를 재사용한다.

```sh
AGENT=$(mktemp -d "$HOME/.pi-harness-agent.XXXXXX")
(umask 077; printf '%s\n' '{"packages":[],"extensions":["-builtin:codemode","-builtin:tool-search","-builtin:mcp"]}' > "$AGENT/settings.json")
PI=/home/lunardev/.nvm/versions/node/v24.15.0/lib/node_modules/@earendil-works/pi-coding-agent/dist/bundle/cli.js

# 해당 전용 디렉터리에서 필요한 로그인/모델 설정은 기존 Pi로 직접 수행한다.
PI_CODING_AGENT_DIR="$AGENT" node "$PI"
```

로그인/모델 설정 방법은 설치된 Pi의 `/login` 및 문서를 따른다. 같은 `PI_CODING_AGENT_DIR`에서 기존 Pi의 `--list-models`로 provider와 model ID를 확인한다. `code --model`은 이름만이 아니라 **`provider/model-id`**를 요구한다. `openai-codex`는 Pi provider 이름이지 Harness의 별도 Codex host 연결이 아니다. provider를 추측하거나 인증/모델 조회를 자동 실행하지 않는다. Harness는 인증 저장소를 읽거나 복사하지 않는다. model/provider 정보도 기존 Pi가 관리한다. 선택한 agent 디렉터리의 Pi 설정·인증·세션은 **Pi와 사용자 소유**이며 Pi가 정상적으로 기록할 수 있다.

디렉터리는 현재 사용자 소유/0700, settings는 alias 없는 일반 파일이어야 한다. launcher는 packages 또는 임의 extensions가 든 프로필을 거절한다. 이 검사는 전체 메모리/의존성 attestation이 아니다.

### 3. 작업 확인 → Pi 진입 → 대화하며 수정/검증

**준비한 대상 프로젝트 디렉터리**에서:

```sh
VH=/home/lunardev/development/tools/veyrix-harness/dist/src/cli.js

node "$VH" task start --id fix-01 --goal '해당 버그를 수정하고 고정 테스트로 재검증' \
  --trust-profile local-operator-v1 --coding-scope src,tests \
  --max-mutations 50 --max-attempts 5 \
  --max-verification-ms 300000 --attempt-window-ms 60000
# 표시한 실제 쓰기 범위/예산/Gate/Docker 복사 조건을 검토한 뒤 y + Enter.
# 아직 모델이나 Gate를 실행하지 않는다.

node "$VH" code --id fix-01 --pi "$PI" --agent-dir "$AGENT" \
  --model provider/model-id
```

`src,tests`는 프로젝트의 실제 read scope 안에 있는 이름으로 바꾼다. `--coding-scope`가 실제 opt-in 쓰기 정책이며 `--scope` 미지정 시 같은 선언 범위를 기록한다. 별도 `--scope`를 주면 coding 범위는 그 안이어야 한다. 새 승인 계약에 고정되므로 모델이 늘리거나 재확인으로 초기화할 수 없다.

`code`는 새 모델 런타임을 띄우지 않고 **현재 CLI 프로세스를 기존 Pi로 교체(execve)**한다. digest를 복사할 필요가 없다. TTY가 필요하며 task/config/plan/Gate/state root는 운영자 선택으로 고정된다. 프로젝트 resource 신뢰, 자동 context/Skill/extension/MCP 로딩을 열지 않는다. 추가 플래그/임의 extension/재개 shortcut도 넘기지 않는다.

Veyrix 관리 프로젝트에서는 새 `task start`에 `--coding-ownership veyrix-receipt-v1`을 추가하고 두 control 파일의 읽기/지문 결합을 확인한다. 이것이 Skill 활성화나 전체 Veyrix audit는 아니다. tsx runtime의 명시 읽기 정책/고정 설치와 미관찰 tracked 입력·symlink 제한은 별도로 유지된다.

Pi 안에서는 평소처럼 목표를 말한다. 활성 도구는 `read`, `write`, `edit`, `vh_verify` 네 개다. 모델이 소스를 읽고, 같은 작업의 Gate를 실행하고, 허용 파일을 고친 뒤 같은 Gate를 재실행할 수 있다. `/vh`는 상태만 보여준다. **bash·삭제·rename·자동 부모 directory 생성·subagent/MCP/codemode는 없다.** Veyrix Skill 자동 적용도 하지 않는다.

다른 터미널에서:

```sh
node "$VH" task status --id fix-01
node "$VH" task stop --id fix-01
```

별도 `--workspace`/`--state-dir`을 사용했다면 모든 명령에 동일하게 지정한다. 정상 종료는 Pi의 Ctrl+D다. 새 Pi 세션은 새 admission/epoch를 만들되 최초 baseline·검증/수정 누계를 유지한다. 임의 resume/adopt/takeover는 제공하지 않는다.

## 수정 경로의 실제 경계

1. `tool_call` 입력 fingerprint를 execute 직전에 대조한다. 이름/입력 변경은 실행 전에 거절한다.
2. 입력을 첫 await 전에 복제하고, native에 주는 path/content/edits도 동결한다. native filesystem callback에는 승인된 절대 target 하나만 허용한다. write callback의 bytes는 동결한 write content와 일치해야 한다.
3. 설치된 Pi의 `createReadToolDefinition`/`createWriteToolDefinition`/`createEditToolDefinition`을 custom filesystem operations로 사용한다. 편집 matching/diff/BOM/EOL 알고리즘을 새로 만들지 않는다. edit은 동결한 요청과 확인한 원본 bytes에 Pi의 알고리즘을 적용한다.
4. 명시적 read scope와 exclusions는 쓰기 범위와 별개다. read가 write 권한을 얻지 않는다. 지원 파일은 UTF-8 일반 파일/최대 **1 MiB**, 요청 **128 KiB**, edit 최대 **32**개다. binary/image/alias/모호한 경로는 차단한다.
5. write/edit은 효과 전에 task operation lock + 같은 workspace/state root의 core mutex와 durable 수정 예약을 얻는다. Gate 실행/다른 수정과 같은 cooperative barrier를 사용한다. actual I/O 종료까지 유지한다.
6. parent/leaf/파일 descriptor의 종류·inode/mode/time/크기·원본 bytes를 확인하고 leaf에는 `O_NOFOLLOW`를 사용한다. native read 이후 관측 가능한 원본 변경은 쓰기 전에 거절한다. 새 파일은 기존 parent에서 exclusive create, 기존 파일은 확인한 descriptor에 쓴다. implicit mkdir/replace/rename을 사용하지 않는다.
7. fsync와 after identity 확인 후 불변 operation record를 먼저 저장하고 task reference를 commit한다. partial write/저장·reference·정리 불명은 예약/잠금을 남기고 `TASK_NEEDS_RECONCILIATION`으로 차단한다. 모델이 재시도로 덮어쓰지 못한다.

**이 경로는 악의적인 동일 UID 프로그램/신뢰된 확장, 동시 external rename/쓰기와 경쟁하는 filesystem sandbox가 아니다.** 외부 writer가 없는 협조적 workspace 부분집합이다. 여러 directory/file 확인과 쓰기는 원자적 source transaction이 아니며 A→B→A를 배제하지 못한다. 별도 상태 root/다른 host의 writer를 막지 않는다. native 도구 이름 제한이나 파일 해시를 OS 격리·강한 인간 인증으로 해석하지 않는다.

새 ownership opt-in은 `.agents/.pi/.opencode/.claude/.zcode/.agent`와 Veyrix manifest/lock을 native에서 계속 보호한다. 선택한 고정 control reader만 별도로 허용하며 내용·Skill·실제 링크를 모델 읽기 권한으로 승격하지 않는다.

일반 Pi의 다른 코드/렌더러/extension/MCP/외부 편집기 경로를 전부 중재하지 않는다. 전용 최소 launcher 밖의 프로필은 인증하지 않았다. selected Pi 파일 지문은 모든 의존성이나 loaded memory를 attestation하지 않는다. Git footer 등 **host 자체 동작도 전체 입력 관찰 계약과 별개**다.

## 수정 기록·중단·예산

`tasks/<workspace-id>/<task-id>/file-operations/<uuid>.json`:

- task/contract/admission/host binding, `write|edit`, 정규화 상대 path, 원 요청 digest.
- before/after type/size/mode/content digest, `written|not-written|unknown`, cancellation, 호출 관측 시간.
- 원문 source/content/edits를 Harness operation record에 저장하지 않는다. **Pi 대화/세션은 원문 read/diff를 보관할 수 있다.**

state의 `coding.active`와 `coding.operations` reference는 Gate attempt와 별도다. 예약 이후 matching 실패 등 `not-written`도 **수정 시도 한 회**를 소비한다. 사전 범위/형식/미지원 파일 차단은 예약하지 않는다. 누계는 최대 100이며 재확인/새 세션으로 reset하지 않는다. read는 수정 시도나 Gate attempt를 소비하지 않는다.

native invocation이 종료되면 callback 등록을 닫고 이미 등록한 모든 I/O를 정착시킨 뒤 잠금을 반환한다. 보관한 callback의 늦은 호출은 `NATIVE_OPERATION_CLOSED`로 거절하며, native가 무시한 callback 실패도 성공으로 바꾸지 않는다. 미래의 임의 확장/같은 UID 코드 전체를 격리하는 기능은 아니다.

새 Docker Gate의 고정 참조 입력은 [FIXED_TEST_INPUTS.md](FIXED_TEST_INPUTS.md)를 따른다. write scope 안이어도 `testInputs` 경로의 `write`/`edit`는 `CODING_FIXED_TEST_INPUT`으로 예약 전에 거절한다. read scope는 확대하지 않는다.

`stop`/abort를 효과 직전에 다시 확인한다. 이미 효과가 확정된 뒤 abort되면 `written, cancelled: true`를 보존할 수 있다. 불명 효과는 추측하지 않는다. 부모 사망 시 watchdog/TTL/죽은 PID 기반 회수는 없다. `task status`의 pending operation ID와 private 기록을 보존하고 수동 조사한다. 기존 `diagnose`는 Gate/Docker run 조사다. 수정 UUID는 `task diagnose --id TASK_ID --operation MUTATION_UUID --json`으로 **기록만** 읽기 전용 조사할 수 있다. source/현재 config/프로세스 조회 없이 active·고립 record·잠금·lease 연결을 표시한다. record 부재를 not-written으로 추정하거나 reference/잠금/예산을 자동 복구하지 않는다. 상세는 [INVESTIGATION.md](INVESTIGATION.md)를 따른다.

최초 baseline 대비 `outsideObservedChanges`는 **관측 가능한 차이**뿐이다. 과거 dirty/untracked나 타 writer 변경을 Harness에 귀속하지 않으며 coverage 전체를 증명하지 않는다.

새 task에 `--usage-profile pi-live-usage-v1 --max-usage-samples 32`를 추가하면 live main-assistant의 **숫자 metadata만** 별도 관찰할 수 있다. 기본 관찰32/최대64는 task 누적 저장 개수이며 모델/token/비용 예산이 아니다. 0·누락을 확인된 무료 사용으로 표시하지 않는다. `usage`의 부분합과 불명 관찰만 보고하고 전체 task 사용량/실제 과금 UNKNOWN은 유지한다. 기존 task는 자동 활성화되지 않는다. 별도 `--usage-stop-profile observed-usage-stop-v1 --stop-known-tokens N`은 관측 경계에서 한도/불명 metadata/sample cap에 따른 영구 중단과 native abort를 추가한다. 새 runtime도 정책을 다시 읽어 `/new`로 중단을 우회하지 못하게 하지만 모든 provider/실제 과금 hard cap은 아니다. 상세는 [HOST_USAGE.md](HOST_USAGE.md)를 따른다.

작업 뒤 정상 Pi 종료와 검토 자료 준비는 [USER_HANDOFF.md](USER_HANDOFF.md)를 따른다. `task handoff`는 원래 승인한 read 범위 안의 자료를 비교할 뿐 새로운 쓰기·실행·승인·완료 권한을 주지 않는다.

`maxVerificationMs`는 기존 **cooperative verification window**다. 모델 응답·read/수정·Pi startup/대화 전체 시간을 포함하지 않는다. 수정 시간은 별도 관측치이며 hard deadline/원자적 저장 보장이 아니다. 모델/token/비용은 **UNKNOWN**이고 기존 Pi 사용과 마찬가지로 사용자가 관리한다.

## 결과의 의미

- 실제 Pi CLI1.4.0 RPC와 `code` → 기존 Pi **TUI** 진입을 임시 fixture/loopback 결정적 provider로 검사했다. 실제 LLM/구독 인증/원본 프로젝트 실행·수정은 **NOT_RUN**이다.
- native read/multi-edit/write, BOM/CRLF/UTF-8, red→repair→green, 입력 rewrite 전/후, 범위/alias/secret/임의 bash 거절, 부모 사망 뒤 예약 보존을 검사했다. fixture 통과가 일반 보안 인증은 아니다.
- Gate의 PASS는 테스트 관측 결과다. `freshness: UNKNOWN`, 현재 view `STALE|UNKNOWN`, **completion: UNAVAILABLE / assurance: advisory / isolation: none**을 유지한다. STRICT Modify, FRESH, VERIFIED, finish는 제공하지 않는다.

`EXPLICIT_PI_MODEL_REQUIRED`는 provider/model 형식을 고치라는 사전 거절이다. `INTERACTIVE_TTY_REQUIRED`는 일반 터미널에서 실행하라는 뜻이며 pipe/자동 승인으로 우회하지 않는다. `PI_LAUNCH_ARGUMENTS_REQUIRED`는 id/Pi 경로/전용 agent/model 네 인자를 확인한다. 이 오류로 세션이 열리지 않았다면 재로그인·재승인·예산 reset이 필요한 것이 아니다. 다른 오류(특히 영구 `TASK_STOPPED`, BUSY/불명 효과)는 별도 원인을 유지하며 우회하지 않는다.

검사 결과/실패 기록: [PHASE_1B_REPORT.md](PHASE_1B_REPORT.md) §17~22. 권한 전제: [LOCAL_OPERATOR.md](LOCAL_OPERATOR.md), [AUTHORITY_BOUNDARY.md](AUTHORITY_BOUNDARY.md).
