# 검토한 테스트 입력 bytes 고정

`fixed-test-inputs-v1`은 **새로 검토하는 Docker test Gate**의 opt-in이다. 필수 leaf 이름만 유지하고 assertion을 지우는 변경을 막기 위해 운영자가 검토한 테스트·선택한 helper/fixture의 SHA-256을 Gate spec에 고정한다. 기존 작업에 자동 적용하거나 실패 뒤 해시를 갱신하지 않는다.

## 설정

예를 들어 `test/add.test.mjs`의 bytes가 다음 코드와 **마지막 LF 한 개까지 정확히 같을 때만** 아래 digest를 쓸 수 있다. CRLF/공백도 다른 입력이다.

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { add } from '../src/add.mjs';
test('adds', () => assert.equal(add(2, 3), 5));
```

해당 Gate에 붙이는 fragment:

```json
{
  "testExpectations": {
    "profile": "node-required-leaves-v1",
    "requiredPaths": [["adds"]]
  },
  "testInputs": {
    "profile": "fixed-test-inputs-v1",
    "files": [
      {
        "path": "test/add.test.mjs",
        "digest": "sha256:c95b4a9f3e5c698282e3b3d11972fc1ddc87db4091cee5f2a6053890dbe892e1"
      }
    ]
  }
}
```

- `workspace-inputs-v2`, Docker backend, `claimKind: test`, 명시 `testExpectations`가 모두 필요하다. native/check Gate에는 허용하지 않는다.
- 모든 **직접 argv 테스트 파일**을 고정해야 한다. 경로는 workspace 상대이고 Gate cwd를 반영한다. 예: cwd `app`의 `test/a.test.mjs`는 `app/test/a.test.mjs`로 고정한다.
- files 1–64개, JSON 16 KiB 이하, 중복 path/동일 path의 Gate 간 서로 다른 해시/unknown field/glob/경로 alias는 거절한다. 해시는 정확한 소문자 SHA-256이다.
- helper·golden fixture도 **운영자가 명시적으로** 추가할 수 있다. 자동 import graph 탐색이나 전체 dependency closure가 아니다. 보호된 secret/custom exclusion은 그대로 우선한다.
- TTY plan에 path와 digest를 표시한다. config/plan/Gate-spec digest에 포함되며, acceptance mapping이 있으면 기존 Gate-spec binding에도 포함된다.

운영자는 신뢰할 테스트 assertion과 관련 helper를 검토한 뒤 선택한 경로의 bytes를 해시한다. 단순히 현재 bytes를 고정하는 것만으로 좋은 테스트가 되지는 않는다. 모델이 승인 기준을 제거하거나 새로운 해시로 바꿔 PASS를 만드는 경로는 제공하지 않는다. 정상적인 테스트 기준 변경은 별도의 새 설정 검토·작업 계약이 필요하다.

## 실행·수정 경계

1. 기존 snapshot/read/dependency scope로 수집한 **동일 실행 buffer**에서만 비교한다. 추가 파일 read나 source 재탐색을 하지 않는다.
2. 설정 내 모든 Gate의 고정 입력을 검사한다. 선택하지 않은 Gate의 보호 참조도 전체 materialization에서 달라지면 차단한다. 해당 bytes가 기존 읽기 범위에 없으면 `TEST_INPUTS_UNOBSERVED`, 다르면 `TEST_INPUTS_CHANGED`다. 다른 input-domain 거절이 먼저 발생할 수 있다.
3. mismatch는 Docker 준비/프로젝트 실행 전 **BLOCKED**다. 검증 시도는 이미 예약되었을 수 있으므로 무료 재시도가 아니다. 모델 입력은 여전히 `vh_verify({gateId})`뿐이다.
4. 승인 범위 안의 경로여도 Pi `write`/`edit`로 고정 입력을 바꾸려 하면 `CODING_FIXED_TEST_INPUT`으로 수정 예약 전에 거절한다. `read` 권한은 기존 scope를 따른다.
5. 비교한 buffer를 그대로 materialize한다. 수집 뒤 host 원본이 달라져도 그 실행 image가 나중 bytes를 다시 읽지 않는다. 이것은 source 현재성이나 수집 원자성의 증명이 아니다.

## 의미와 한계

- **고정한 bytes의 동일성**만 보강한다. 기존에 비어 있던 assertion, 부정확한 기대값, 악의적 TAP, 고정하지 않은 helper/import/env/random/time의 의미를 판정하지 않는다.
- source 구현은 계속 수정할 수 있다. 정상적인 red → source-only repair → green을 방해하지 않는다.
- `claimTruth: NOT_ESTABLISHED`, `completion: UNAVAILABLE`, 현재 입력 `STALE | UNKNOWN`을 유지한다. 이름·해시·PASS를 조합해 의미적 acceptance나 FRESH를 선언하지 않는다.
- 실제 일회용 Docker/tsx에서 같은 이름의 빈 assertion 교체를 차단했고, 최소 Pi에서 테스트가 write scope에 포함되어도 수정이 거절되는 것을 검사했다. 실제 계정/원본 프로젝트/일반 Pi profile 인증은 아니다.

관련 계약: [TEST_EXPECTATIONS.md](TEST_EXPECTATIONS.md), [ACCEPTANCE_MAP.md](ACCEPTANCE_MAP.md), [DOCKER_INPUTS.md](DOCKER_INPUTS.md), [PI_CODING.md](PI_CODING.md).
