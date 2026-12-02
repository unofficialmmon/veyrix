# RG-01: 공개 사본으로 Harness 편집을 시작하는 법 (운영자용)

공개 tar (원본 보관: `../../../evidence/room-gaps-zxZPMZnL/RG-01-public.tar`)만으로는 Node 공개 테스트를 실행할 수 있다. 하지만 그 tar에는 의도적으로 Harness config, Git index, 모델 설정, 추가 채점기가 없다. **작업자에게 설정 작성을 맡기지 않는다.** 운영자가 아래 조건을 먼저 준비하고 원본이 아닌 새 사본만 넘긴다. 자동 실행/자동 승인 스크립트가 아니다.

### 1. 작업 공간 준비

- 저장소 루트에서 시작. 이 예시는 이번에 검증한 기존 로컬 rootless Docker endpoint/daemon, 기존 고정 이미지, Node 24.15.0, Pi CLI 1.4.0에 한정한다. 다른 환경에서 config를 그대로 신뢰하거나 부족한 통제를 끄지 않는다.
- `VH`는 C 보관본 (원본 보관: `../../../evidence/holdout-bind-nKwuKvOU/`)에서 추출해 기존 로컬 runtime 의존성을 준비한 `dist/src/cli.js`의 **절대 경로**다. `node "$VH" inspect`는 이미 JSON을 출력한다 (`--json`을 붙이면 `INVALID_CLI_ARGUMENTS`). config 없이 올바른 형식으로 실행하면 `PATH_NOT_FOUND`다.

```sh
root=$PWD
R=$(mktemp -d /tmp/vh-room-edit-XXXXXXXX) || exit 1
(umask 077
 set -eu
 cd "$root/evidence/room-gaps-zxZPMZnL" && sha256sum -c --quiet SHA256SUMS
 tar -xf RG-01-public.tar -C "$R"
 cd "$R/workspace"
 mkdir -m700 .veyrix-harness "$R/state"
 cp "$root/studies/room-gaps/operator/harness-config.local.json" .veyrix-harness/config.json
 export GIT_CONFIG_NOSYSTEM=1 GIT_CONFIG_GLOBAL=/dev/null
 git -c core.hooksPath=/dev/null init -q --object-format=sha1 --template=
 git -c core.hooksPath=/dev/null add -- TASK.md src/free-slots.mjs test/free-slots.test.mjs
 node "$VH" inspect
)
```

준비가 실패하면 진행하지 않는다. 출력 `NO_STATIC_BLOCK`는 승인이나 실행 보장이 아니다. config는 공개 테스트와 TASK.md의 **원래 지문**, 5개 leaf 이름, 필수 Gate `public-slots`, read 대상 3개를 고정한다. `operator/grid.test.mjs`는 workspace나 모델 도구 입력에 넣지 않는다. 실험에서 로컬 daemon ID와 기존 image ID를 읽어 일치를 따로 확인했다. 자동 pull·설치·fallback은 없다.

### 2. 새 작업에서 편집·검증

`$R/workspace`에서 다음과 같이 등록한다. 사용자 실제 계정으로의 모델 호출을 승인하는 예시는 아니다.

```sh
cd "$R/workspace"
node "$VH" task create --id rg-01 --state-dir "$R/state" \
  --goal 'RG-01: list only unoccupied maximal slots, preserving caller inputs' \
  --gates public-slots --trust-profile local-operator-v1 \
  --coding-scope src/free-slots.mjs --max-mutations 1 --max-attempts 2 \
  --max-verification-ms 60000 --attempt-window-ms 30000 --run-binding task-gate-run-v1 \
  --acceptance-json '{"profile":"test-gate-claims-v1","criteria":[{"id":"availability","claim":"Nested bookings must not release the room early; preserve all public slot behaviors.","gateIds":["public-slots"]}]}'
node "$VH" task approve --id rg-01 --state-dir "$R/state"
```

표시된 경로와 예산을 확인한다. 실제 [전용 Pi](../../../PI_CODING.md)와 허용된 `provider/model-id`가 별도로 있는 경우에만 `code --id rg-01 --state-dir "$R/state" --pi "$PI" --agent-dir "$AGENT" --model "$MODEL"`을 `node "$VH"` 뒤에 붙여 TTY에서 실행한다. 이번에는 새 전용 프로필과 결정적인 loopback fixture를 사용했다. 실제 계정·인증 복사 불필요. 작업 지시: **TASK.md 읽기 → 같은 `public-slots`에서 실패 관찰 → 허용 파일 하나만 편집 → 같은 Gate 재검증 → Ctrl+D 정상 종료**. 이름이 비슷한 다른 테스트나 수동 PASS로 바꾸지 않는다.

### 3. 제출·검토

```sh
node "$VH" task handoff --id rg-01 --state-dir "$R/state" --current-inputs observe --json
node "$VH" task workflow --id rg-01 --state-dir "$R/state" --current-inputs observe --json
```

두 번 사용한 뒤 `ATTEMPT_LIMIT` / 남은 슬롯 0은 **새 Gate를 더 돌릴 수 없다**는 뜻이다. 정상 종료 후 `LOCAL_ADMISSION_NOT_CURRENT`도 나올 수 있다. 최신 PASS, 인계의 `REVIEW_INPUTS_AVAILABLE`, workflow의 `HUMAN_ARTIFACT_REVIEW`를 따로 확인한다. 추가 검사에는 최신 `scopedRequiredFiles`와 지문이 같은 `src/free-slots.mjs` 사본만 사용한다. submission 교체, 미해결 예약, digest 불일치 시 통과로 보지 않는다. `completion`은 승인되지 않는다.

[이번 실제 편집·검증 기록과 한계](../../../evidence/rg01-edit-OeGAOLZF/RESULTS.md). 이 안내는 기존 RG-01 연습 편의를 위한 것이며 외부 pack, 범용 실행기, 실사용 비교 모집단에 RG-01을 추가하는 절차가 아니다.
