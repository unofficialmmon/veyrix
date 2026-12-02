# Pi live 사용량 metadata — `pi-live-usage-v1`

## 선택과 의미

**새 local 작업만** 선택하는 추가 metadata 관찰이다. Pi가 모델·로그인·대화·세션을 계속 소유한다. Harness는 기존 Pi CLI1.4.0의 live `turn_end` 이벤트에서 main assistant의 숫자/stop reason만 투영한다. 별도 모델 client·RPC supervisor·계정 조회·과금 API·사용량 추정기를 만들지 않는다.

```sh
# 검토한 v2 설정이 있는 대상 프로젝트에서 새 DRAFT만 만든다.
node /path/to/veyrix-harness/dist/src/cli.js task create \
  --id fix-with-usage --goal '고정 Gate를 통한 회귀 수정' \
  --trust-profile local-operator-v1 \
  --usage-profile pi-live-usage-v1 --max-usage-samples 32 --json
```

실제 수정이 필요하면 새 계약에 기존 `--coding-scope`도 명시한다. 기존 approve/code 절차를 별도로 따른다. CLI의 관찰 개수 기본32/범위1~64는 **task 누적 metadata 저장 한도**다. 기본 관찰 전용 정책에서는 모델 요청/token/비용 예산이 아니며, 한도 도달로 모델을 abort하거나 Gate·수정을 제한하지 않는다. 아래의 별도 `stopPolicy`를 새 계약에 선택한 경우만 관측 경계의 영구 중단을 추가한다. `run/code/approve`에서 이 정책을 추가하거나 기존 task를 자동 승격할 수 없다. API는 `usagePolicy: {profile:'pi-live-usage-v1',maxSamples:32}`다. local policy가 없으면 거절한다.

이 정책을 승인해도 전체 task 사용량/과금/완료를 보증하지 않는다. 기존 verification window·Gate 횟수·수정 횟수는 별개이며 재승인/새 Pi 세션으로 어느 누계나 최초 baseline을 초기화하지 않는다. 사용량 수집·저장 시간은 기존 verification window 밖이다.

## 수집하지 않는 것

- user/assistant 본문, thinking, tool arguments/results/diff, diagnostics, response ID, model/provider 이름, 원본 event 전체를 복사·저장하지 않는다.
- session 파일/대화 history, `getEntries/getBranch/getMessages`, 인증·설정 저장소를 읽거나 model registry를 조회하지 않는다. native session UUID와 `turn_end` entry ID로 만든 source key 해시만 저장한다.
- 기존 user agent/세션을 가져오거나 과거 message를 backfill하지 않는다. 기존 task에는 callback이 없어 event metadata도 수집하지 않는다.
- RPC의 `get_session_stats`는 전체 session 이력을 합산하지만 extension context에 같은 API가 없어 제품에서 호출하지 않는다. 테스트가 자기 synthetic RPC fixture의 metadata 합계를 비교한 것은 제품의 transcript 접근이나 실제 사용자 계정 조회가 아니다.

Pi가 이벤트를 전달할 때 message object를 이미 소유하지만 Harness는 허용된 numeric/terminal fields만 읽는다. live 이벤트에는 본문이 함께 있을 수 있으므로 프로필 밖의 임의 확장/host 전체를 비밀 격리했다고 주장하지 않는다.

## 값의 엄격한 의미

`task status --id ... --json`의 새 `usage` 필드를 본다. 과거 total 의미인 `local.hostModelUsage`는 여전히 UNKNOWN이다.

- `state`: 양수 token 또는 cost estimate 관찰이 하나라도 있으면 PARTIAL_HOST_REPORTED, 그렇지 않으면 UNKNOWN. 어느 쪽도 전체 coverage 인증이 아니다.
- `knownTokenSubtotal`: 확인한 **host-normalized** nonzero numeric 값만 합친다. input/output/cacheRead/cacheWrite와 그 합계다. `reasoning`은 이미 output에 포함되고 `cacheWrite1h`는 cacheWrite의 부분집합이라 다시 더하지 않는다.
- missing/0-only/음수/문자열/NaN/과대/불일치 total은 `tokens:null`이며 알려진 무료 사용으로 바꾸지 않는다. 일부 정상 관찰이 있으면 그 부분합과 `unknownTokenSamples`를 함께 표시한다. 관찰 자체가 없으면 부분합도 null/UNKNOWN이지 task 사용량0이 아니다.
- `positiveCostEstimateSubtotal`: 유효한 **양수 Pi host cost estimate**만 더한다. Pi의 model cost table은 USD/per-million-token 의미지만 사용자 가격 설정·계약·통화·할인·실제 청구를 검증하지 않는다. 0/누락/불일치 estimate는 null/UNKNOWN이다. 구독/무료/0으로 설정한 custom provider를 실제 비용0으로 인증하지 않는다.
- `samples/maxSamples/captureLimitReached`: 참조가 commit된 관찰 개수/고정 한도다. native session+entry source key의 동일 event는 idempotent이며, 같은 key의 값 변경은 USAGE_SOURCE_CHANGED로 거절한다. 한도는 task 전체에 누적된다.
- 항상 `coverage: partial-live-main-assistant-metadata`, `fullTaskUsage: UNKNOWN`, `actualBilling: UNKNOWN`이다. 기본은 `enforcement: none`이며, 별도 stopPolicy만 `observed-turn-boundary`다. 어느 쪽도 요청별 사전 token/실제 청구액 hard cap이 아니다.

과거/다른 host·미관찰 요청·중단/부모 사망·metadata 오류/관찰 한도 이후, retry의 일부 실패·compaction/branch summary·tool의 별도 모델 작업 등은 누락될 수 있다. 이 관찰만으로 누락의 총 개수·실제 provider 요청/과금·전체 session/작업을 닫지 않는다. 포착한 값도 host/가격 정보의 보고이지 독립된 provider 영수증이 아니다. 반영되지 않은 orphan을 더해 합계를 복구하지 않는다.

## 저장과 협력적 경계

```text
tasks/<workspace-id>/<task-id>/host-usage/<uuid>.json
```

immutable/checksummed record는 task/contract/admission/host digest/source key/origin/숫자·stop reason/관측 시각을 담는다. task state의 `usage.samples` reference를 나중에 commit한다. 파일은 private이며 경로·해시도 공개 공유하지 않는다. 기존 selected-file profile에 module을 포함하지만 loaded-memory/모든 의존성 attestation이나 강한 인간 인증은 아니다.

동일 task operation lock으로 순서를 정하고 실제 current local lease/profile/host를 재검사한다. 실행·수정이 이미 pending이면 수집을 시도해 잠금을 회수하지 않는다. 새 source/workspace mutation authority나 core writer lease를 만들지 않는다. 모델은 observation ID/policy/count/usage를 tool 인자로 제출할 수 없다. 기본 네 coding 도구와 Gate-ID-only API는 바뀌지 않는다.

이미 관찰한 과거 metadata는 알려진 stop 후에도 정산될 수 있다. 새 capture는 stop 시 거절하며, session replacement/close 뒤 stale callback은 거절한다. publication/reference/cleanup이 불명이면 task barrier와 기록을 보존하고 TASK_NEEDS_RECONCILIATION으로 차단한다. source 효과와 달리 usage record는 metadata지만 이를 자동 참조 채택/재시도/삭제/환불하는 경로는 없다. cap/중복은 reference나 budget을 변경하지 않는다.

`/vh`는 현재 capture 상태/오류만 표시한다. 기록이 덜 수집되었어도 전체 task 사용량 UNKNOWN을 0/완료로 바꾸지 않는다. `completion: UNAVAILABLE`, `freshness: UNKNOWN`, current STALE|UNKNOWN, assurance advisory, isolation none은 그대로다.

## 새 opt-in: `observed-usage-stop-v1`

새 usagePolicy에만 다음 중첩 정책을 붙인다. 기존 관찰 전용 task는 자동 변경되지 않는다.

```json
{
  "usagePolicy": {
    "profile": "pi-live-usage-v1",
    "maxSamples": 32,
    "stopPolicy": {
      "profile": "observed-usage-stop-v1",
      "maxKnownTokens": 20000
    }
  }
}
```

CLI: 기존 `--usage-profile pi-live-usage-v1`에 **`--usage-stop-profile observed-usage-stop-v1 --stop-known-tokens N`**을 추가한다. token 한도는 정수1–10^12. 선택한 `--stop-positive-cost-estimate N`은 양수≤10^6의 Pi 비용 추정 단위이며 실제 계정 잔액/청구액이 아니다. maxSamples 한도는 그대로1–64다. runtime flag로 바꾸거나 누계를 초기화하지 않는다.

중단 조건은 committed task 전체 samples의 알려진 token 부분합이 한도 이상, 선택한 비용 추정 부분합이 한도 이상, token metadata 불명, 비용 한도를 선택했는데 비용 metadata 불명, 또는 sample cap 도달이다. 조건 미도달은 전체 사용량이 한도 미만이라는 증명이 아니다. 기본 비용0/custom subscription은 UNKNOWN이므로 비용 한도를 선택하면 첫 불명 관찰에서 중단될 수 있다.

sample 불변 record→state reference 출판 뒤 영구 `stop.json`을 저장한다. 중간 저장 불명은 task barrier를 보존한다. 다음 admission/Gate/coding에서도 committed samples로 조건을 다시 검사해 record commit과 stop 출판 사이의 빈틈으로 계속하지 않는다. 기존 Gate·수정·verification 예약은 환급/초기화하지 않는다. metadata 오류로 안전하게 계속할 수 없으면 전용 Pi는 native abort와 stop을 요청하며 실패를 표시한다.

전용 Pi에서는 조건 도달 시 `ctx.abort()`를 요청하고 이후 input을 소비하며 provider 요청 전에도 조건을 검사한다. **`/new`는 확장 runtime 자체를 바꿀 수 있으므로 새 runtime이 admission 전에 고정 task 정책을 다시 읽는다.** 정책이 아직 확인되지 않은 task 요청은 보내지 않는다. provider hook에서 예외를 던지는 것만으로 요청이 차단된다고 가정하지 않는다. payload/headers/대화 원문을 읽거나 바꾸지 않는다. 현재 응답과 그 도구 효과는 관찰 전에 이미 발생했을 수 있다.

실제 CLI1.4.0 loopback transport에서 알려진 token/불명 token/불명 비용/sample cap의 중단, 후속 자동 응답 차단, 추가 prompt·새 session 뒤 provider 요청 수 불변을 확인했다. 임의 provider의 모든 transport·retry·compaction hook coverage나 pause/부모 사망 시 전체 과금 방지는 인증하지 않았다. **이는 협력적 관측 경계의 중단이지 hard billing/token/총 시간 cap이 아니다.** 실제 지출의 절대 상한은 제공자 측 제한이 검증되어야 한다.

`usage.stopControl`은 고정 policy, `CONTINUE | STOP_REQUIRED`, reason, `hardBillingCap:false`를 표시한다. CONTINUE는 신규 실행 승인도 아니고 다른 stop/barrier를 무시하지 않는다. 영구 중단된 task는 재승인/새 session으로 재개할 수 없다.

검사·한계·실패 이력: [PHASE_1B_REPORT.md](PHASE_1B_REPORT.md) §21, §25. 사용 순서: [PI_CODING.md](PI_CODING.md), 로컬 신뢰/시간 경계: [LOCAL_OPERATOR.md](LOCAL_OPERATOR.md).
