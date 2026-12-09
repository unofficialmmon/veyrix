# Claude Code 2.1.339 · Codex CLI 0.172.0 사본 편집 재검증 (2026-12-09)

**판정:** 두 host 모두 기존 RG-01 사본 편집 시험의 다섯 경우에서 예상 결과를 다시 관찰했다(`ACTUAL_PASS`, fixture only). Codex 0.172.0은 처음에 `BLOCKED`였다. 원인은 Codex sandbox가 새로 가리는 보호 경로 `.aws`의 mount point가 시험 장치에 없었던 것이다. 그 빈 디렉터리 하나를 추가해 통과시켰다. Codex 자체 `workspace-write` sandbox는 끄지 않았다. 이전 판정([editor-recheck-36gqd0n8](../editor-recheck-36gqd0n8/RESULTS.md), 원본 보관)은 2.1.331/0.145.0에 대한 기록이며 고치지 않는다.

조건: 로컬 Linux(WSL2), Node 24.15.0, Pi 1.4.0, 기존 rootless Docker daemon과 고정 image. 모델 응답은 로컬 고정 provider, TTY 확인은 합성 입력이다. 실제 모델 호출·과금·외부 전송·원본 프로젝트 변경은 없다. 시험 명령은 `bash test/run-rg01-multihost.sh <case>`이고 매번 새 stage·task·상태를 만든다.

## 결과

|경우|결과|관찰|
|---|---|---|
|`claude`|`ACTUAL_PASS`|`Read` → `Edit` → 정상 종료. 후보 `sha256:fd9454cb…495e25`(이전과 같음). 부모 Gate 4통과·1실패 `ACTUAL_FAIL` → 5통과·0실패 `ACTUAL_PASS`. grid 1/1. 인계 `REVIEW_INPUTS_AVAILABLE`, `completion: UNAVAILABLE`. (`claude/`)|
|`claude-interrupted`|예상값 관찰|실제 편집 후 마지막 응답 거부. 후보·영수증 미발행, 부모 `DRAFT`. (`claude-interrupted/`)|
|`codex`|`ACTUAL_PASS`|`apply_patch` → 정상 종료. 후보 `fd9454…`(이전과 같음). Gate 4·1 → 5·0, grid 1/1, `REVIEW_INPUTS_AVAILABLE`. (`codex/`)|
|`codex-regression`|예상값 관찰|오답 후보 `sha256:e322cdc3…7dfd5b`(이전과 같음). 반영 후에도 Gate 4·1 `ACTUAL_FAIL`, grid 실패, 인계 `INCOMPLETE` (`LATEST_GATE_NOT_PASS`, `NAMED_TESTS_NOT_SATISFIED`). (`codex-regression/`)|
|`codex-interrupted`|예상값 관찰|실제 편집 후 마지막 응답 거부. 후보 미발행, 부모 `DRAFT`. (`codex-interrupted/`)|

## Codex 0.172.0에서 바뀐 것과 시험 장치 변경

1. **바이너리 pin.** `codex` 실행 파일과 함께 배포되는 `codex-resources/bwrap`이 모두 바뀌었다. 두 SHA-256과 버전 문자열을 갱신했다. Claude도 같은 방식으로 갱신했다.
2. **모델 이름.** 내장 모델 목록에서 `gpt-5.4`가 빠졌다. 목록에 없는 모델에는 `apply_patch`가 광고되지 않고 `exec_command` 등만 광고되어 fixture provider가 거부했다. 남은 가장 오래된 항목 `gpt-5.5`(`apply_patch_tool_type: freeform`)로 바꿨다. 요청은 로컬 provider로만 가며 이름은 도구 구성을 고르는 라벨이다.
3. **보호 경로 `.aws`.** Codex의 `workspace-write` sandbox는 `bwrap`으로 작업 디렉터리 안의 보호 경로를 읽기 전용 mount로 가린다. 0.145.0은 `.git`, `.codex`, `.agents`를 가렸고, 시험 장치는 그 셋을 빈 mount point로 미리 만들어 두었다. 0.172.0은 `.aws`도 가린다. 시험 장치의 `/work`는 읽기 전용이라 `bwrap`이 `/work/.aws`를 만들지 못하고 명령 전체가 실패했다. `apply_patch`는 이것을 `Failed to write file`로 보고했다. 빈 `.aws` 디렉터리를 같은 목록에 추가했다.

### 원인을 좁힌 순서

|단계|결과|
|---|---|
|시험 장치 밖 일회용 디렉터리, 같은 로컬 provider, `workspace-write`|파일 수정 성공. Codex 단독 기능은 정상.|
|시험 장치 안, `src/` 디렉터리 전체 쓰기 허용|같은 실패. 임시 파일 rename 문제가 아니다. 되돌렸다.|
|시험 장치 안, `-c features.use_linux_sandbox_bwrap=true`|같은 실패. 되돌렸다.|
|시험 장치 안, `-s danger-full-access` (Codex sandbox 끔)|전체 흐름 통과. 진단 전용, 반영하지 않음. (`codex-diagnostic-danger-full-access/`)|
|시험 장치 안, `codex sandbox -c sandbox_mode="workspace-write" -- sh -c …` 직접 실행|`bwrap: Can't mkdir /work/.aws: Read-only file system`. 원인 특정. (`codex-probe/`)|
|같은 probe에서 실패 경로를 만들고 반복|필요한 추가 경로는 `.aws` 하나. 그 뒤 대상 파일 쓰기 성공, `src/` 새 파일·`/work` 쓰기는 시험 장치가 계속 거부.|

처음 기록한 `codex-workspace-write/` 로그는 수정 전 실패 자료로 보존한다.

## 범위와 한계

- 원시 로그(`*.json`, `fixture.*`, `grid.tap`, probe 로그)는 이 디렉터리에 로컬로만 남고 `.gitignore` 규칙에 따라 커밋되지 않는다.
- 고정 입력 `host-link-7JC7i7Lq/veyrix-harness-0.1.0.tgz`와 `room-gaps-zxZPMZnL/RG-01-public.tar`는 반입 때 제외된 원시 증거라 독립 보관본에서 복사했다. 스크립트의 SHA-256 검사를 통과했다.
- `.aws` 변경은 Codex 분기에만 있다. Claude 두 경우는 그 전에 실행했고 다시 돌리지 않았다.
- Codex 보호 경로 목록은 버전마다 바뀔 수 있다. 다음 버전에서 같은 증상이 나오면 위 probe로 먼저 확인한다.
- TS 소스와 `dist/`는 바뀌지 않았다. 전체 Harness suite(491)와 auto-plan/v2 소유권 통합(7), 설치물 시험은 같은 날 main에서 통과했다.
- 이 시험은 고정 응답 fixture다. 모델 성능, 실사용 효용, 일반 Codex/Claude adapter를 입증하지 않는다.
