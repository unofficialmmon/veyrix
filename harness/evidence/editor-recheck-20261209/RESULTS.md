# Claude Code 2.1.339 · Codex CLI 0.172.0 사본 편집 재검증 (2026-12-09)

**판정:** Claude Code 2.1.339는 기존 RG-01 사본 편집 시험을 그대로 통과했다(`ACTUAL_PASS`, fixture only). Codex CLI 0.172.0은 기존 프로필(`-s workspace-write`)에서 `apply_patch`가 Codex 자체 sandbox에 거부되어 후보를 만들지 못했다(`BLOCKED`). 이전 판정([editor-recheck-36gqd0n8](../editor-recheck-36gqd0n8/RESULTS.md), 원본 보관)은 2.1.331/0.145.0에 대한 기록이며 고치지 않는다.

조건: 로컬 Linux(WSL2), Node 24.15.0, Pi 1.4.0, 기존 rootless Docker daemon과 고정 image. 모델 응답은 로컬 고정 provider, TTY 확인은 합성 입력이다. 실제 모델 호출·과금·외부 전송·원본 프로젝트 변경은 없다. 시험 명령은 `bash test/run-rg01-multihost.sh <case>`이고 매번 새 stage·task·상태를 만든다.

## 결과

|경우|결과|관찰|
|---|---|---|
|`claude`|`ACTUAL_PASS`|`Read` → `Edit` → 정상 종료. 후보 `sha256:fd9454cb…495e25`(이전과 같음). 부모 Gate 4통과·1실패 `ACTUAL_FAIL` → 5통과·0실패 `ACTUAL_PASS`. grid 1/1. 인계 `REVIEW_INPUTS_AVAILABLE`, `completion: UNAVAILABLE`. (`claude/`)|
|`claude-interrupted`|예상값 관찰|실제 편집 후 마지막 응답 거부. 후보·영수증 미발행, 부모 `DRAFT`. (`claude-interrupted/`)|
|`codex`|`BLOCKED`|`apply_patch` 호출됨. Codex가 `codex_sandboxing::violation … backend=linux_sandbox reason=failed_to_write_file`, `sandbox_outcome=denied`를 기록하고 `Failed to write file /work/src/free-slots.mjs`로 실패. 후보 미발행. (`codex-workspace-write/`)|
|`codex-regression`, `codex-interrupted`|`BLOCKED`|같은 지점에서 실패. 오답 대조군과 중단 시나리오의 뒷부분은 실행되지 않았다. `NOT_RUN`으로 센다.|

## Codex 0.172.0에서 바뀐 것과 시험 장치 변경

1. **바이너리 pin.** `codex` 실행 파일과 함께 배포되는 `codex-resources/bwrap`이 모두 바뀌었다. 두 SHA-256과 버전 문자열을 갱신했다. Claude도 같은 방식으로 갱신했다.
2. **모델 이름.** 내장 모델 목록에서 `gpt-5.4`가 빠졌다. 목록에 없는 모델에는 `apply_patch`가 광고되지 않고 `exec_command` 등만 광고되어 fixture provider가 거부했다. 남은 가장 오래된 항목 `gpt-5.5`(`apply_patch_tool_type: freeform`)로 바꿨다. 요청은 로컬 provider로만 가며 이름은 도구 구성을 고르는 라벨이다.
3. **sandbox 거부 (해결하지 않음).** `apply_patch`가 Codex의 Linux sandbox 안에서 실행되며 쓰기가 거부된다. 아래 진단으로 원인 범위를 좁혔다.

|진단|결과|
|---|---|
|시험 장치 밖 일회용 디렉터리, 같은 로컬 provider, `workspace-write`|파일 수정 성공. Codex 단독 기능은 정상.|
|시험 장치 안, `src/` 디렉터리 전체 쓰기 허용(Claude 프로필과 같게)|같은 거부. 임시 파일 rename 문제가 아니다. 변경은 되돌렸다.|
|시험 장치 안, `-c features.use_linux_sandbox_bwrap=true`|같은 거부. 되돌렸다.|
|시험 장치 안, `-s danger-full-access` (Codex sandbox 끔)|전체 흐름 통과: 후보 `fd9454…`, Gate red→green. **진단 전용**이며 시험 장치에 반영하지 않았다. (`codex-diagnostic-danger-full-access/`)|

결론: 시험 장치의 OS 경계는 대상 파일 쓰기를 허용한다. 거부하는 것은 시험 장치의 중첩 user/mount namespace 안에서 동작하는 Codex 0.172.0의 `workspace-write` sandbox다. 정확한 커널·sandbox 원인은 **UNKNOWN**이다. 이전 회고는 "Codex 자체 sandbox를 끄지 않는다"를 조건으로 삼았다. 그래서 sandbox를 끄는 프로필은 별도 결정 없이 채택하지 않는다.

## 범위와 한계

- 원시 로그(`*.json`, `fixture.*`, `grid.tap`)는 이 디렉터리에 로컬로만 남고 `.gitignore` 규칙에 따라 커밋되지 않는다.
- 고정 입력 `host-link-7JC7i7Lq/veyrix-harness-0.1.0.tgz`와 `room-gaps-zxZPMZnL/RG-01-public.tar`는 반입 때 제외된 원시 증거라 독립 보관본에서 복사했다. 스크립트의 SHA-256 검사를 통과했다.
- TS 소스와 `dist/`는 바뀌지 않았다. 전체 Harness suite(491)와 auto-plan/v2 소유권 통합(7), 설치물 시험은 같은 날 main에서 통과했다.
- 이 시험은 고정 응답 fixture다. 모델 성능, 실사용 효용, 일반 Codex/Claude adapter를 입증하지 않는다.
