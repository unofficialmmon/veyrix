# 고정 필수 test leaf — `node-required-leaves-v1`

## 해결하는 공백

`minimumTests: 1`만으로는 **의도한 회귀 테스트가 제거되고 다른 한 개가 통과한 경우**를 구분하지 못한다. 새 설정의 선택적 `Gate.testExpectations`는 운영자가 정한 **계층별 표시 이름**이 실제 passing eligible leaf로 각각 한 번 관찰됐는지 추가 검사한다.

이것은 assertion 품질/테스트 의미·source integrity·전체 acceptance·완료 인증이 아니다. 신뢰한 테스트가 같은 이름으로 빈 assertion을 만들거나 stdout을 위조하는 것까지 검증하지 않는다. 기존 trustedProjectCode/requiredControls, parser/exit/cleanup/최소 수/관찰·예산 조건은 전부 유지한다. `completion: UNAVAILABLE`, freshness UNKNOWN, current STALE|UNKNOWN, advisory/isolation none도 바뀌지 않는다.

## 운영자가 새 계획에 고정하기

다음은 **기존 검토한 test Gate에 추가하는 fragment**다. 기존 config/trust/필수 통제·Gates를 지우거나 자동 교체하는 예시가 아니다.

```json
{
  "testExpectations": {
    "profile": "node-required-leaves-v1",
    "requiredPaths": [
      ["cart", "zero removes item"],
      ["cart", "positive keeps item"]
    ]
  }
}
```

예를 들어 Node의 `describe('cart', ...)` 안에서 두 `it(...)`가 실제로 통과해야 한다. 최상위 test이면 `['test name']` 하나의 segment를 사용한다. 이름은 **완전한 TAP의 Subtest/result에 나타난 전체 계층**과 exact 비교한다. 파일 경로를 자동으로 붙이거나 이름을 source에서 탐색/추측하지 않는다. 필드가 없는 기존 Gate와 과거 evidence에는 자동으로 기준/결과를 추가하지 않는다.

- test claim / node-test-tap-v1 / 기존 고정 argv만 지원한다. check/exit-code Gate에는 허용하지 않는다. model 입력은 여전히 `vh_verify({gateId})`이며 이 필드를 전달할 수 없다.
- 최소1/최대32 paths, 각 depth1~8, segment1~200자, 전체 JSON8192bytes 이하다. path 중복/알 수 없는 필드/profile/빈 값은 거절한다.
- 이번 좁은 profile은 **앞뒤 whitespace 없는 printable ASCII 이름**만 지원한다. control/Unicode/`#`/backslash는 거절한다. escaped TAP 이름·정규화/fuzzy match는 미지원이다. `*` 같은 문자는 glob/regex가 아니라 단순 literal이다.
- 값과 순서는 config/plan/Gate spec digest에 결합된다. 승인된 task에 나중에 추가·삭제/변경하면 기존 PLAN_DRIFT이며 재승인으로 덮어쓰지 않는다. 바뀐 요구는 새 검토·새 task가 필요하다. 제약 없는 실행을 위해 기준을 지우라는 안내도 하지 않는다.

## 정확한 충족 조건

완전하고 footer가 교차검산된 고정 TAP만 평가한다. 각 required path는:

1. suite/부모 test/file wrapper가 아닌 eligible **test leaf**여야 한다.
2. 이름의 전체 계층이 정확히 일치해야 한다. 파일 wrapper ancestor가 실제 tree에 있으면 이름 계층에도 포함된다. flat name/부분 문자열/다른 부모·대소문자는 대체하지 않는다.
3. 자신과 모든 ancestor가 passing이어야 한다. SKIP/TODO/취소/실패는 통과로 대체하지 않는다.
4. 정확히 한 번 나타나야 한다. 같은 전체 path가 여러 파일/위치에서 반복되면 모두 pass여도 **AMBIGUOUS**다. 파일 identity를 추측해서 선택하지 않는다.

빈 wrapper/부모/suite, 다른 passing test의 수로 해당 requirement를 채우지 않는다. 필요하면 운영자가 명확한 suite/test identity와 Gate 분리를 검토해야 하며 Harness가 테스트를 이름만 바꿔 통과시키지 않는다.

평가가 SATISFIED여도 다른 테스트가 실패하거나 종료/정리/parser/기본 minimum 조건이 나쁘면 Gate는 PASS가 아니다. 반대로 최소 passing 수를 충족해도 필수 leaf가 없으면 BLOCKED / REQUIRED_TESTS_UNSATISFIED다. assertion/실행 실패는 기존 ACTUAL_FAIL/TEST_FAILURE 우선순위를 유지한다. 숫자 최소 수는 별도 floor이며 조용히 올리거나 내리지 않는다.

## 결과와 private 기록

새 `testExpectations` metadata는 runner evidence와 report/Task history·Gate view에 다음만 저장한다.

- profile / 원 정책의 `policyDigest` / expected와 matched 개수
- state: NOT_OBSERVED / SATISFIED / UNSATISFIED
- unmet: 승인 배열의 **0-based index** 및 MISSING / NON_PASSING / AMBIGUOUS

실제 관찰한 test 이름 전체나 새 원문 inventory를 저장하지 않는다. 이름은 승인 config와 계획 표시를 참조한다. 기존 scrubbed bounded runner log에는 TAP에 출력된 이름이 들어갈 수 있으므로 evidence는 private 자료다. digest는 같은 UID 위변조에 대한 인증이 아니다.

NOT_OBSERVED는 실행 전 거절, timeout/취소, incomplete/unsupported TAP 등으로 유효한 전체 inventory를 평가하지 않았다는 뜻이다. 누락을 관찰한 MISSING이나 0 test 통과와 다르다. complete empty TAP이면 기존 numeric minimum에 먼저 걸리며 profile도 UNSATISFIED일 수 있다.

Store reader는 새 metadata의 구조/상태/개수/indices/claim/실행 결과를 검사한다. UNSATISFIED/NOT_OBSERVED인 record를 ACTUAL_PASS로 올리지 않는다. SATISFIED는 이 **이름 inventory 부분집합**에 대한 관찰일 뿐 현재 freshness/작업 완료가 아니다. 과거 결과와 현재 view를 바꾸거나 task counter/최초 baseline을 reset하지 않는다.

실제 native/Docker/tsx/Pi fixture 결과와 실패 이력은 [PHASE_1B_REPORT.md](PHASE_1B_REPORT.md) §22를 따른다. 전체 보장 경계는 [AUTHORITY_BOUNDARY.md](AUTHORITY_BOUNDARY.md), 입력/실행은 [DOCKER_INPUTS.md](DOCKER_INPUTS.md)를 참조한다.
