# Harness 도입 평가 — 장바구니 회귀 1건

원본 프로젝트 연결 전에 **실제 Docker 검증과 인계 보고서가 내 작업에 도움이 되는지** 확인하는 짧은 체험이다. 새 `/tmp/vh-pilot-*` 작업공간·전용 상태 디렉터리만 만든다. 원본 프로젝트, Pi 설정·로그인, 실제 모델·과금, Docker pull/build는 사용하지 않는다. **운영자가 준비된 패치를 적용**하므로 Pi 모델의 수정 품질이나 쓰기 차단을 시험하는 절차는 아니다.

## 1. 준비 (Linux x64, Node v24.15.0, Bash)

통합 설치물의 `veyrix2 harness pilot`은 이 안내를 표시한다. `pilot --kit`은 같은 설치물에 든 예제 디렉터리만 출력한다. 둘 다 task를 만들거나 Docker에 연결하지 않는다. 소스 checkout으로 이동할 필요가 없다. 임시 prefix 설치라면 이 실습용 Bash에서만 그 prefix의 `bin`을 `PATH` 앞에 둔다.

실행 전 운영자가 승인한 기존 rootless Docker의 **클라이언트 절대 경로**, **로컬 Unix 소켓 절대 경로**, **예상 daemon ID**를 각각 `VH_DOCKER_CLIENT`, `VH_DOCKER_SOCKET`, `VH_DOCKER_DAEMON_ID`로 설정한다. [지원 이미지](DOCKER_INPUTS.md)는 해당 daemon에 이미 있어야 한다. 준비나 실행이 차단되면 멈춘다. 다른 daemon을 자동 선택하거나 이미지를 내려받거나 native 실행으로 대체하지 않는다.

```bash
export VH_DOCKER_CLIENT VH_DOCKER_SOCKET VH_DOCKER_DAEMON_ID
KIT=$(veyrix2 harness pilot --kit) &&
ROOT=$(node "$KIT/prepare.mjs") && printf '실습 디렉터리: %s\n' "$ROOT"
```

**`실습 디렉터리: /tmp/vh-pilot-…`가 출력된 경우에만** 같은 터미널에서 아래를 이어간다. 매번 새 작업공간을 만들므로 준비를 반복하면 새 실습이 된다. 실행 중 다른 세션에서 이 파일들을 편집하지 않는다.

```bash
W="$ROOT/workspace"
pilot() { veyrix2 harness task "$1" --workspace "$W" --state-dir "$ROOT/state" --id cart-pilot "${@:2}"; }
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

### 실행 중 터미널을 잃었다면

다음 Gate나 패치를 바로 적용하지 않는다. 같은 `ROOT`에서 `pilot handoff`로 기록만 조회한다. `OPERATION_PENDING`이나 남은 잠금·세션이 있으면 표의 마지막 PASS는 미정산 시도의 결과가 아니다. `--current-inputs observe`도 이때는 현재 파일을 읽지 않는다.

위 기본 작업은 v1이다. `GATE_RUN_NOT_BOUND`이면 실행 ID를 추측하지 않는다. 새 실습에서 중단한 Gate의 진단까지 연결하고 싶다면 **처음 `pilot start` 할 때만** `--run-binding task-gate-run-v1`을 추가하고 표시된 v2 계약을 검토한다. 기존 작업을 변환하지 않는다. `MATCHED_GATE_RESERVATION`일 때 `WORKSPACE="$W"; STATE_DIR="$ROOT/state"`로 설정한 뒤 보고서의 `veyrix2 harness diagnose` 명령으로 기록만 조회한다. `EFFECT_UNRESOLVED`는 실행되지 않았다는 뜻이 아니다. 조회는 재실행·잠금 해제·예산 환불 승인이 아니다.

## 4. 도입 여부 판단

| 확인할 것 | 통과 기준 |
|---|---|
| 버그 수정 추적 | 같은 고정 테스트에서 수정 전 FAIL → 수정 후 PASS가 보인다. |
| 검증 범위와 근거 | 두 Gate가 모두 필요하고, 수정 전 PASS를 최신 변경에 합치면 경고가 나온다. |
| 검토하기 쉬운가 | `git diff`와 보고서로 변경 한 줄·최신 Gate별 결과·입력 차이를 빠르게 설명할 수 있다. |
| 초기 비용이 납득되는가 | 고정 테스트와 Docker 계획을 준비하는 수고가 검증 누락을 막고 인계하는 데 들던 수고보다 작다고 느낀다. |

앞의 세 가지가 재현되고 준비 비용이 납득되면 **기존 테스트가 있는 좁은 회귀 작업에만 우선 도입**한다. 예상과 다른 줄의 출력과 `$ROOT/handoff-final.json`을 알려주면 제가 원인을 분석한다. 경로를 가려야 할 경우 공유 전에 확인한다. 실제 프로젝트·계정 실험은 [USER_HANDOFF.md](USER_HANDOFF.md)에 따라 별도 범위를 정한다.

이 실습에서 모델 품질·시간 절감·청구액 절감, 안전한 자동 복구 또는 자동 완료를 평가할 수는 없다. 잠금이나 상태 파일을 직접 삭제해서 통과시키지 않는다.
