# 프로젝트 어디서든 평소 CLI 이름으로 시작하기 (Linux · 대화형 Bash)

**Mac에서 평소 zsh를 그대로 쓰면서 이력만 남기려면** [로컬 세션 기록](../cli/README.md#local-sessions-on-macos-and-linux)을 사용한다. 새 빌드의 `veyrix2 harness log shell`은 Docker 없이 동작한다. 아래 Linux 작업방과 달리 테스트를 실행하거나 대화 원문을 수집하지 않는다.

**목표:** 프로젝트에서 `pi`, `codex`, `claude` 중 하나를 평소처럼 열고 요청한다. **`Veyrix 작업방`이 표시된 세션**에서 편집하고 정상 종료하면, Harness가 변경된 승인 파일을 프로젝트에 반영하고 테스트(Gate)를 실행한다. 일반 채팅이나 이미 열려 있는 세션을 감시하지 않는다.

```text
한 번        setup ── 로컬 Docker와 호스트 CLI 선택
셸마다       source activate.bash ── 이 Bash에서만 평소 명령을 Harness에 연결
프로젝트마다  cd 사본 → codex | claude | pi → 첫 계획과 쓰기 범위를 승인
평소 사용    [Veyrix 작업방] → 자연어 요청 → CLI 정상 종료
              ├─ 변경 없음 → NO_OBSERVED_EDIT (테스트 안 함)
              └─ 승인 파일 변경 → 프로젝트에 반영 → Gate → 증거 ID
나중에       task history로 이력 읽기 → 원할 때 task feedback으로 의견 추가
```

## 처음부터 따라 하기

### 1. AI 대화창이 아닌 새 터미널 열기

첫 연습은 실제 업무 프로젝트가 아닌 아래의 두 파일짜리 예제를 쓴다. **Linux x86_64, 대화형 Bash 4+, Node `v24.15.0`, Git, 신뢰하는 호스트 CLI 한 개 이상**, 지원하는 rootless Docker와 이미 있는 고정 이미지가 필요하다. Codex는 `codex` CLI, Claude는 `claude`(Claude Code) CLI다. 웹·GUI가 아니다. 실제 호스트를 열면 그 호스트의 기존 로그인·모델·요금 정책이 적용된다. 모델 호출 없이 기록 예시만 보고 싶다면 호스트를 열지 않는다.

```bash
bash --noprofile --norc -i
```

이어지는 명령은 이 **새 Bash**에서 실행한다. `exit`하면 원래 셸로 돌아간다.

```bash
uname -sm; node -v; git --version
printf 'Bash %s\n' "$BASH_VERSION"
type -P pi; type -P codex; type -P claude; type -P docker
```

원하는 CLI가 경로를 출력해야 한다. Node 버전이 다르거나 Docker·고정 이미지가 준비되지 않았으면 먼저 멈춘다. 다른 Docker나 native 실행으로 대체하지 않는다. 요구 환경은 [Docker 입력 실행](DOCKER_INPUTS.md)을 참고한다.

### 2. 사용할 설치본 고르기 (설치·PATH 교체 없이 가능)

통합 설치가 이미 PATH에 있으면 `V=$(type -P veyrix2)`를 쓴다. 별도 시험 설치를 쓸 때는 **그 설치의 `bin/veyrix2` 절대경로**를 `V`에 넣는다. 아래 두 줄은 개발 checkout이나 특정 cwd에 의존하지 않는다.

```bash
# 먼저 V를 지정한다. 예: V=$(type -P veyrix2)
[[ -n ${V:-} && -x $V ]] || { echo '통합 설치물 bin/veyrix2의 경로를 먼저 지정하세요.'; exit 1; }
AUTO=$(realpath "$(dirname "$(realpath "$V")")/../harness/tools/auto.mjs") || exit 1
node "$AUTO" --help && "$V" harness task --help
```

`auto.mjs setup NEW_DIR`과 `history`, `feedback`이 도움말에 보여야 한다. 없으면 그 설치본으로 계속하지 않는다.

### 3. 이 계정에서 한 번 설정하고, 이번 Bash에 연결하기

```bash
HUB="$HOME/.veyrix-auto"
node "$AUTO" setup "$HUB"
```

- **처음만** `setup`한다. 본인 소유이며 남이 쓰지 못하는 상위 디렉터리를 쓴다. `HUB` 자체는 아직 없어야 한다. 설정 시 PATH에 있는 지원 CLI를 등록한다.
- `이 로컬 Docker를 검증에 연결할까요?`에서 **본인이 승인한** 클라이언트·rootless 소켓인지 확인한 경우만 `y`를 입력한다. 기존 daemon ID와 고정 이미지 유무를 조회한다. 다운로드하지 않는다. `Docker 미연결`, `LOCAL_BACKEND_NOT_READY` 또는 예상하지 않은 endpoint라면 이 실습은 진행하지 않는다.
- 출력된 host 경로와 `설정 pin`을 확인한다. `AUTO_DIRECTORY_EXISTS`라면 지우거나 덮어쓰지 않는다. 본인이 이미 준비하고 신뢰하는 설정인지 확인한 뒤 **다음 줄부터** 사용한다. 모르는 폴더의 스크립트는 source하지 않는다.

```bash
source "$HUB/activate.bash"
type -t codex       # codex를 쓸 때. pi/claude를 쓰면 그 이름으로 확인
```

`function`이 기대값이다. `file`이면 일반 CLI다. `Existing … alias/function`이면 충돌한 셸에서 계속하지 않는다. 첫 실습에는 `.bashrc` 편집, `sudo`, 전역 설치가 필요 없다.

### 4. 원본 대신 연습용 프로젝트 만들기

아래 블록은 **새 비공개 디렉터리에만** 파일을 만든다. 패키지 설치, 커밋, 원격 Git 연결은 없다. 출력된 경로를 보관한다. 본인 프로젝트에 바로 붙여 넣지 않는다.

```bash
WORKSPACE=$(mktemp -d "$HOME/vh-first-XXXXXXXX") || exit 1
cd -- "$WORKSPACE" || exit 1
mkdir src test
printf '%s\n' 'export const add = (a, b) => a - b;' > src/add.mjs
printf '%s\n' "import test from 'node:test';" "import assert from 'node:assert/strict';" \
  "import { add } from '../src/add.mjs';" "test('adds two numbers', () => assert.equal(add(2, 2), 4));" > test/add.test.mjs
printf '%s\n' '{"scripts":{"test":"node --test test/add.test.mjs"}}' > package.json
git -c core.hooksPath=/dev/null init -q --object-format=sha1 --template=
git -c core.hooksPath=/dev/null add -- src/add.mjs test/add.test.mjs package.json
printf '프로젝트: %s\n' "$WORKSPACE"
```

선택: `node --test test/add.test.mjs`로 문제를 직접 보면 `0`과 기대값 `4`가 달라 실패한다. 이 **수동** 실행은 Harness 이력이 아니다.

### 5. CLI 열기 → 범위 승인 → 평소처럼 요청하기

```bash
codex        # 또는 claude 또는 pi. 한 번에 하나, 인자 없이
```

1. `프로젝트:`가 방금 만든 경로인지 확인한다. **수정 파일**은 `src/add.mjs`, **테스트**는 `test/add.test.mjs`, **Gate**는 `unit`이어야 한다. 첫 질문은 이 사본에 검사 설정과 작업을 준비할지 묻는다. `trustedProjectCode: true`의 대상과 Docker 입력 목록을 확인한다.
2. 두 번째 승인은 승인 파일을 **프로젝트로 자동 반영**하고 테스트하는 계획·예산에 대한 것이다. 내용을 확인해야 `y`다. 계정·모델 사용 동의는 별개다.
3. `관리 작업: … auto-…`의 **작업 ID**를 기억한다. `Veyrix 작업방 …`이 표시된 다음, CLI의 대화창에 입력한다:

   > `src/add.mjs`의 add(2, 2)가 0이 아니라 4를 반환하게 수정해줘. 테스트는 변경하지 말고 새 파일도 만들지 마.

4. 실제 파일 수정이 끝나면 호스트가 제공하는 **정상 종료** 기능으로 Bash 프롬프트까지 돌아온다. 터미널 창을 닫거나 `kill`로 종료하지 않는다. 단지 채팅 응답이 끝난 시점에는 종료 검사가 아직 실행되지 않는다.
5. `unit: ACTUAL_PASS (증거 UUID)`가 기대값이다. 프로젝트 사본에서 `git diff -- src/add.mjs`로 실제 변경도 확인한다. `ACTUAL_FAIL`이면 **이미 반영된 변경은 남는다**. `NO_OBSERVED_EDIT`면 변경이 없어 검사하지 않았다. `자동 검증 안 됨` 뒤 일반 CLI를 열지 묻는다면 이 연습에서는 `n`이다.

### 6. 종료 후 이력 읽고 의견 한 건 남기기

새 터미널이라면 `V`와 `WORKSPACE`를 위에서 사용한 절대경로로 다시 지정한다. `STATE_DIR`은 **setup 당시** 선택한 경로를 읽는다. 새 상태 저장소를 만들지 않는다.

```bash
HUB="$HOME/.veyrix-auto"
STATE_DIR=$(node -p 'JSON.parse(require("node:fs").readFileSync(process.argv[1], "utf8")).state' "$HUB/settings.json") || exit 1
"$V" harness task list --workspace "$WORKSPACE" --state-dir "$STATE_DIR"
read -r -p '목록에서 작업 ID 입력(auto-…): ' TASK_ID
"$V" harness task history --id "$TASK_ID" --workspace "$WORKSPACE" --state-dir "$STATE_DIR"
```

이력에는 Gate별 실행 결과·테스트 개수·증거 ID가 나온다. **처음 연습을 한 번에 고치면 PASS 한 건만** 나오는 것이 정상이다. 이 경로는 수정 전 Gate를 자동으로 만들지 않는다. 질문/모델 응답 원문과 매번의 키 입력도 저장하지 않는다. 운영자가 실제로 도움이 되었다고 판단한 경우에만 다음 예처럼 한 번 적는다.

```bash
read -r -p '의견을 남길 행의 증거 UUID: ' EVIDENCE_ID
"$V" harness task feedback --id "$TASK_ID" --workspace "$WORKSPACE" --state-dir "$STATE_DIR" \
  --evidence "$EVIDENCE_ID" --finding useful
"$V" harness task history --id "$TASK_ID" --workspace "$WORKSPACE" --state-dir "$STATE_DIR"
```

의견은 선택 사항이다. `useful` 외에 `unclear-output`, `weak-assertion`, `missed-requirement`, `environment-issue`, `inconclusive`가 있다. 증거당 한 번이며 PASS/FAIL을 덮어쓰지 않는다. `pending`은 응답 미확정이다. 잠금을 삭제하거나 자동 재실행하지 않는다.

### 7. 내 프로젝트에서 반복 / 연결 끄기

- 다음 날에는 **같은 설치본과 설정**을 유지한 채 새 대화형 Bash에서 `source "$HOME/.veyrix-auto/activate.bash"` 한 번 → **승인된 프로젝트 사본으로 `cd`** → `codex` / `claude` / `pi`다. 프로젝트마다 첫 등록은 필요하지만 매 프롬프트에 “Harness로”라고 쓸 필요는 없다. `.bashrc` 자동 활성화는 선택이다. 먼저 한 셸에서 성공을 확인한다.
- 첫 실프로젝트도 비밀·운영 데이터 없는 독립 Git 사본을 쓴다. 알려진 작은 Node 테스트 구조부터 시작한다. **작업방은 호스트 자체의 샌드박스가 아니다.** 해당 모델 제공자에 선택한 파일을 보내도 되는지는 따로 확인한다.
- 등록한 셸에서 `command codex`(또는 `command pi`, `command claude`)는 이번 한 번 **Harness 없이** 실행한다. 첫 단계에서 연 전용 Bash를 `exit`하면 그 셸의 연결만 사라진다. 기록을 삭제하거나 프로젝트 변경을 되돌리는 명령이 아니다.
- 실행 파일·테스트·원본이 바뀌어 `WORK_HOST_CHANGED`, `ROOM_ORIGINAL_CHANGED`, `TEST_INPUTS_CHANGED` 등이 뜨면 멈춘다. `EXISTING_TASK_SELECT_PROFILE`이면 기존 작업/프로필을 확인한다. 새 허브를 만들거나 pin/잠금을 지워 우회하지 않는다. 아래는 자동 경로의 지원 범위와 제한이다.

### 처음 여는 폴더에서는?

- **이미 연결한 작업:** 같은 workspace와 승인 프로필을 찾아 바로 작업방을 연다. 파일·호스트·계약이 바뀌거나 중단/한도 소진 상태면 멈춘다. 새 승인이나 일반 모드로 조용히 우회하지 않는다.
- **작은 Node 프로젝트:** Git index, `src/` 또는 `lib/`의 소스, `test/` 또는 `tests/`의 `*.test.*`/`*.spec.*`, 실제 테스트 이름을 보고 수정 파일과 검사할 파일을 제안한다. 기존 `package.json`의 단순 `node --test`나 명시적인 테스트 목록을 인식한다. 제안과 Docker 입력 목록을 보고 수락하면 **새** `.veyrix-harness/config.json`을 만든다. 이어 Gate·예산·원본 쓰기 범위를 승인하면 같은 CLI가 열린다. **설정 작성이나 별도 Pi 인계가 필요 없다.** 프로젝트 설정이 이미 있으면 바꾸지 않고 그 안의 Gate를 모두 사용한다. 자동 범위 선정을 할 수 없으면 임의로 넓히지 않는다.
- **기존 Node 프로젝트의 사본 검증:** 이미 신뢰된 로컬 Node 테스트 Gate가 있고 아래의 npm 스크립트 형식이면, 설정을 교체하지 않고 기존 Gate **그리고** `npm test`와 `npm run build`를 별도 검사로 제안한다. 이 경로는 작업방과 달리 **원본에 반영하지 않는다**.
- **다른 프로젝트:** Python, Go, Rust, Make, 별도 npm 스크립트 등은 프로젝트 신호를 알려 준다. 지원하는 검사 계획이 없으면 **이번만 원래 폴더에서 일반 CLI로 작업할지** 묻는다. `y`면 편집은 가능하지만 원본에 직접 작업하며 Harness 검증은 `NOT_RUN`이다. 취소하면 호스트를 열지 않는다. `pytest`, `cargo test`, 임의의 npm 스크립트를 자동 실행한다는 뜻은 아니다.

`veyrix2 harness work` 작업방 경로가 표시되면 그 방의 승인 파일 사본에서 편집한다. 정상 종료 후 변경분을 원본에 반영하고 고정된 Gate를 실행한다. 돌아온 파일에 변화가 없으면 검사하지 않는다. **검사가 실패해도 이미 반영한 파일은 그대로다.** 결과는 실제 실행의 증거이지 수정의 의미나 작업 완료 보증이 아니다. [상세 동작과 실패 처리](WORK_SESSION.md).

### 큰 Node 프로젝트: 사본에서 수정하고 기존 검사로 확인하기

`src/…` 하위 폴더에서 평소 CLI 이름을 실행한다. 파일명 목록에서 호스트에 제공할 번호를 고르고 검사 계획을 확인한다. Harness가 검증용 사본을 준비하므로 모듈을 별도로 추출하거나 Gate를 새로 쓸 필요가 없다. 파일 선택이나 실행 동의를 취소하면 호스트를 열지 않는다. 수정할 파일을 스스로 알아내는 기능이나 전체 프로젝트를 호스트에 제공하는 기능은 아니다.

1. 기존 설정에 backend/snapshot이 없는 경우에만 이 경로를 제안한다. 기존 Gate는 전부 고정 문법의 Node TAP 검사여야 한다. `trustedProjectCode`, 필수 통제, Gate별 argv·최소 테스트 수·필수 leaf·시간·출력 한도를 낮추지 않는다. 기존 Docker 계약은 원래 라우트를 사용한다. 임의의 npm 스크립트, workspaces, 대상 스크립트의 pre/post hook은 이 경로에서 실행하지 않는다.
2. `scripts.test`는 `node [--import tsx] --test <명시적 테스트 파일…>`, `typecheck`는 `tsc --noEmit`, `build`는 그 명령 또는 `npm run typecheck && vite build` (선택적으로 `&& tsc -p tsconfig.server.json`)만 인식한다. 설치된 의존성이 필요하다. `npm run check`, integration, 서비스 시작, 배포는 계획에 추가하지 않는다.
3. 승인 후 표시한 루트에서 제한된 입력을 복사한다. 알려진 자격증명 파일명과 숨김 경로(`node_modules/.bin` 제외)는 배제한다. 별도 입력 사본과 변경분만 읽기 전용으로 rootless Docker에 연결한다. 각 검사는 네트워크 없는 고정 이미지 안에서 새 tmpfs에 복사한 뒤 실행한다. 원래 작업공간, HOME, Docker 소켓은 컨테이너에 연결하지 않는다. 의존성은 의미 검증하지 않으며 파일명 필터가 모든 비밀을 판별하지 않는다.
4. 기준 검사 → 선택한 파일만 있는 편집방 → 변경이 있으면 같은 검사 순서다. 기존 Gate와 npm 테스트는 각각 TAP로 판단한다. 빌드는 종료 코드 검사이지 테스트 개수가 아니다. 실패한 변경은 확인 후 같은 호스트와 파일로 **한 번** 더 수정·재검사할 수 있다. `BLOCKED`이거나 호스트가 실패하면 자동 재시도하지 않는다. 수정 없이 종료하면 새 테스트 성공으로 세지 않는다.
5. 콘솔의 개인 state 경로에서 `plan.json`, `manifest.json`, 각 검사 기록, `report.json`을 확인한다. `candidate/` 및 선택적인 `correction/`은 해당 기준 사본에 대한 변경 파일만 담는다. `report.json`의 `attempts`/`final`로 마지막 검사 결과를 확인한다. 오래된 원본에 그대로 덮어쓰지 않는다. 각 실행은 최대 600 MiB의 입력 사본 등을 보존한다. 모호한 실행에는 `pending.json`이 남을 수 있다. 표시된 run/의도/daemon 기록을 검토하고, 잠금을 지우거나 다른 root로 재시도해서는 안 된다.

이 결과는 별도 **사본 검사 기록**이지 TaskStore의 승인/Gate 실행 이력이나 작업 완료 증명이 아니다. 실행 전후 파일 확인은 원자적 격리나 외부 수정 부재를 증명하지 않는다. 에디터 자체는 샌드박스가 아니며, 호스트의 접근·인증·전송 권한은 변하지 않는다.

### 무엇을 살펴보나?

활성화는 현재 사용자 소유의 설치·호스트·프로젝트를 신뢰하는 선택이다. 탐색은 상위 폴더의 프로젝트 표식, 지원하는 설정/패키지 매니페스트, 제한된 소스/테스트 파일명과 테스트 선언, 로컬 `.git/index`를 사용한다. Git 훅, 프로젝트 모듈, 설치 스크립트는 탐색 중 실행하지 않는다. 추적 파일을 모두 관측할 수 없는 프로젝트에서 아무 파일이나 더 읽어 검사에 넣지 않는다. `TASK.md`, `README.md`, `LICENSE`, `.gitignore`, `package-lock.json` 등 제한된 부가 파일은 **먼저 이름을 제시**한 뒤 승인한 Gate의 입력으로만 복사할 수 있다. 기존 설정이 있는 프로젝트는 그 계약에 표시되는 입력과 문맥이 기준이다. 자동 계획은 제한된 테스트 제안이지 전체 테스트·의존성 그래프를 발견했다는 주장이 아니다.

설정 시 해당 `PATH`의 호스트 실행 파일과 기본 state root를 고정한다. 지원하는 Linux/Node 런타임과 고정 Docker 이미지가 필요하다. `setup`은 대화형 터미널에서 `docker`와 사용자 소유 `/run/user/<uid>/docker.sock`를 발견하면 먼저 물어보고 로컬 daemon ID와 이미지 존재만 확인한다(설치·pull·build 없음). 명시적으로 지정하려면 `setup DIR --docker /절대경로/docker /절대경로/docker.sock DAEMON_ID`; 검증 backend를 연결하지 않으려면 `setup DIR --no-docker`. `setup`은 개인 디렉터리만 만들며 실제 계정, 호스트 전역 설정, 기존 프로젝트, 권한을 바꾸지 않는다. 활성화 전에 표시된 실행 파일 경로를 확인한다.

### 기존 승인 및 차단

기존 Harness 작업이 같은 state root에 있으면 어느 작업을 쓸지 추측하지 않는다. 원래 승인한 `veyrix2 harness work` 프로필을 명시적으로 연결하려면:

```bash
node tools/auto.mjs attach "$HOME/.veyrix-auto" SETTINGS_PIN WORK_PROFILE ORIGINAL_WORK_PROFILE_PIN
```

`SETTINGS_PIN`은 `setup` 출력, 마지막 pin은 원래 `work init` 출력이다. 기존 라우트를 덮어쓰지 않으며 연결한 프로필의 host/state/contract 검사를 생략하지 않는다. 새 작업 준비의 **첫 확인 전** 거절하면 config·작업 기록을 생성하지 않는다. 첫 확인 후 초안 생성/최종 승인/등록이 중단되면 부분 기록이 남을 수 있다. 그 상태에서 자동 재등록·재승인·재시작하지 않는다. `task status`/`task handoff`로 먼저 확인한다.

셸 함수는 샌드박스가 아니다. 일반 호스트의 절대 경로 접근, 인증/모델 전송, 셸·하위 프로세스 및 비용을 통제하지 않는다. 작업 파일을 해당 provider에 제공해도 되는지는 운영자가 확인한다. 전역 강제, 모든 프로젝트 자동 검증, 매 편집 직후 실행, 무인 재설정은 제공하지 않는다.
