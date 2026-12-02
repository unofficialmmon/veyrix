# Harness 도입 평가 — 장바구니 회귀 1건

원본 프로젝트 연결 전에 **실제 Docker 검증과 인계 보고서가 내 작업에 도움이 되는지** 확인하는 짧은 체험이다. 새 `/tmp/vh-pilot-*` 작업공간·전용 상태 디렉터리만 만든다. 원본 프로젝트, Pi 설정·로그인, 실제 모델·과금, Docker pull/build는 사용하지 않는다. **운영자가 준비된 패치를 적용**하므로 Pi 모델의 수정 품질이나 쓰기 차단을 시험하는 절차는 아니다.

## 1. 준비 (Linux x64, Node v24.15.0, Bash)

아래는 이 머신에서 검증한 **기존 rootless Docker endpoint**다. 다른 환경에서는 승인된 Unix 소켓·클라이언트·daemon ID와 이미 있는 지원 이미지가 필요하다. 준비나 실행이 차단되면 멈추고 에러를 전달한다. 통제를 제거하거나 다른 Docker/네이티브 실행으로 대체하지 않는다.

빌드된 Harness 디렉터리(또는 런타임 의존성이 설치된 패키지 루트)에서 실행한다. 기존 checkout에 `node_modules`가 있다면 새 설치는 필요 없다. npm `.tgz` 자체에는 의존성이 포함되지 않는다.

```bash
cd /home/lunardev/development/tools/veyrix-harness
VH="$PWD/dist/src/cli.js"
KIT="$PWD/examples/pilot"
export VH_DOCKER_CLIENT=/home/lunardev/bin/docker
export VH_DOCKER_SOCKET=/run/user/1000/docker.sock
export VH_DOCKER_DAEMON_ID=0efdea95-2506-4231-bb39-af9ede79d0ac

ROOT=$(node "$KIT/prepare.mjs") && printf '실습 디렉터리: %s\n' "$ROOT"
```

**`실습 디렉터리: /tmp/vh-pilot-…`가 출력된 경우에만** 같은 터미널에서 아래를 이어간다. 매번 새 작업공간을 만들므로 준비를 반복하면 새 실습이 된다. 실행 중 다른 세션에서 이 파일들을 편집하지 않는다.

```bash
W="$ROOT/workspace"
pilot() { node "$VH" task "$1" --workspace "$W" --state-dir "$ROOT/state" --id cart-pilot "${@:2}"; }
```

## 2. 승인하고 수정 전 상태 확인

```bash
pilot start --goal '수량 0은 기존 항목을 제거하고 양수 동작은 유지한다' \
  --scope src --gates remove-zero,positive-quantity --max-attempts 6 \
  --trust-profile local-operator-v1 --max-verification-ms 120000 --attempt-window-ms 30000 \
  --acceptance-json '{"profile":"test-gate-claims-v1","criteria":[{"id":"zero-removes","claim":"수량 0은 기존 항목을 제거한다","gateIds":["remove-zero"]},{"id":"positive-stable","claim":"양수 수량 추가와 변경은 유지한다","gateIds":["positive-quantity"]}]}'
```

표시된 경로가 `/tmp/vh-pilot-…/workspace`이고, 필수 Gate 두 개와 고정 테스트 경로, 승인한 Docker endpoint가 맞으면 `y` + Enter. `--scope src`는 이 **수동** 실습의 수정 선언이며 OS 쓰기 제한이 아니다. 승인은 테스트를 실행하지 않는다.

다음은 **한 줄씩** 실행한다. 첫 줄의 실패는 의도된 결과라 `set -e` 스크립트로 일괄 실행하지 않는다.

```bash
pilot run --gate remove-zero        # ACTUAL_FAIL / TEST_FAILURE (기존 항목이 안 없어짐)
pilot run --gate positive-quantity  # ACTUAL_PASS (양수 추가·변경은 정상)
```

`BLOCKED`는 의도한 실패가 아니다. 예상과 다르면 패치를 적용하기 전에 에러를 전달한다.

## 3. 소스 한 줄만 바꾸고, 두 PASS를 구별

```bash
# repair.patch에는 src/cart.mjs 한 줄 수정만 들어 있다. 먼저 열어 확인해도 된다.
git -C "$W" apply --check -- "$KIT/repair.patch" && git -C "$W" apply -- "$KIT/repair.patch"
git -C "$W" diff --stat             # src/cart.mjs만 표시
pilot run --gate remove-zero         # ACTUAL_PASS
pilot handoff --current-inputs observe
```

**이때 두 Gate의 최신 결과가 모두 PASS여도 `INCOMPLETE / GATES_USED_DIFFERENT_INPUTS`가 정상**이다. `positive-quantity`는 패치 전 입력으로 실행됐기 때문이다. 나머지 Gate도 수정된 입력으로 다시 실행한다.

```bash
pilot run --gate positive-quantity   # ACTUAL_PASS
pilot handoff --current-inputs observe
pilot handoff --current-inputs observe --json > "$ROOT/handoff-final.json"
```

최종 기대값: **`REVIEW_INPUTS_AVAILABLE`**, `MATCHED_RECORDED_INPUTS`, `MATCHED_OBSERVATIONS`, `completion: UNAVAILABLE`. 보고서 종료 코드 0은 **조회 성공**일 뿐이고 `INCOMPLETE`도 0일 수 있다. 입력 일치는 관측값 비교이며 전체 입력의 원자적 스냅샷이나 외부 편집 부재를 보증하지 않는다.

## 4. 도입 여부 판단

| 확인할 것 | 통과 기준 |
|---|---|
| 버그 수정 추적 | 같은 고정 테스트에서 수정 전 FAIL → 수정 후 PASS가 보인다. |
| 검증 범위와 근거 | 두 Gate가 모두 필요하고, 수정 전 PASS를 최신 변경에 합치면 경고가 나온다. |
| 검토하기 쉬운가 | `git diff`와 보고서로 변경 한 줄·최신 Gate별 결과·입력 차이를 빠르게 설명할 수 있다. |
| 초기 비용이 납득되는가 | 고정 테스트와 Docker 계획을 준비하는 수고가 검증 누락을 막고 인계하는 데 들던 수고보다 작다고 느낀다. |

앞의 세 가지가 재현되고 준비 비용이 납득되면 **기존 테스트가 있는 좁은 회귀 작업에만 우선 도입**한다. 예상과 다른 줄의 출력과 `$ROOT/handoff-final.json`을 알려주면 제가 원인을 분석한다. 경로를 가려야 할 경우 공유 전에 확인한다. 실제 프로젝트·계정 실험은 [USER_HANDOFF.md](USER_HANDOFF.md)에 따라 별도 범위를 정한다.

이 실습에서 모델 품질·시간 절감·청구액 절감, 안전한 자동 복구 또는 자동 완료를 평가할 수는 없다. 잠금이나 상태 파일을 직접 삭제해서 통과시키지 않는다.
