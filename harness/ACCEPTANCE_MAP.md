# 운영자 고정 주장–테스트 연결 — `test-gate-claims-v1`

## 범위

새 task에서 운영자가 **주장 → 이미 선택한 필수 테스트 Gate**의 관계를 고정한다. 최근 검증 기록의 연결을 빠뜨리거나 과거 PASS만 골라 표시하지 않도록 돕는다. **주장 의미/참, 목표 전체 충족, formal acceptance, 완료를 판정하지 않는다.** 이 관계 자체는 `operator-asserted`다.

이름이 맞는 빈 assertion도 PASS할 수 있다. 검토한 실제 assertion과 요구사항의 관계는 별도로 판단해야 한다. Gate들이 서로 다른 시점/입력/admission에서 실행될 수 있으며 공통 실행 snapshot을 인증하지 않는다. `claimTruth: NOT_ESTABLISHED`, completion UNAVAILABLE, advisory/isolation none, current STALE|UNKNOWN을 유지한다.

## 새 작업에서 명시적 선택

먼저 운영자가 config의 해당 **test Gate**에 [testExpectations](TEST_EXPECTATIONS.md)를 준비·검토한다. 다음은 TaskInput에 추가하는 fragment다. 기존 Gate/통제/예산/읽기·쓰기 정책을 대체하지 않는다.

```json
{
  "acceptancePolicy": {
    "profile": "test-gate-claims-v1",
    "criteria": [
      {"id": "cart-zero", "claim": "수량 0 회귀 검사", "gateIds": ["unit-cart"]}
    ]
  }
}
```

CLI는 `task start/create`에만 **inline JSON**을 받는다. 파일 경로를 읽거나 source/문서에서 주장을 추출하지 않는다. 아래 Gate ID는 실제 준비한 config/선택 목록에 있어야 한다.

```sh
veyrix2 harness task start --id cart-fix --goal '수량 0 회귀 수정' \
  --gates unit-cart \
  --acceptance-json '{"profile":"test-gate-claims-v1","criteria":[{"id":"cart-zero","claim":"수량 0 회귀 검사","gateIds":["unit-cart"]}]}'
```

- criteria 1~16개, 고유 ID는 기존 task/Gate ID 형식, claim 1~512 Unicode code points다. 앞뒤 공백·control/format/비정상 surrogate는 거절하고 값을 자동 정규화하지 않는다.
- criterion마다 Gate 1~32개, 중복 금지. 모든 참조는 **task가 이미 선택한 Gate**여야 한다. 각각 test + 명시적 `node-required-leaves-v1`이어야 하며 check/exit-only/숫자 최소 수만 있는 Gate는 거절한다.
- policy 전체 JSON은 16384 UTF-8 bytes 이하, 알 수 없는 필드/profile/빈 값은 거절한다. inline JSON은 decoded duplicate key/JSONC/파일 참조도 거절한다.
- 매핑 밖의 선택 Gate도 그대로 필수 목록에 남는다. 매핑은 Gate를 자동 추가/삭제하거나 다른 기준을 면제하지 않는다. coverage가 좋다고 별도 Gate 실행을 생략하지 않는다.
- 목표/주장 등 metadata에 비밀을 넣지 않는다. 불변 private contract와 TTY/Pi에 표시된다.

## 고정과 기록

`acceptancePolicy`와 **core가 계산한** `acceptanceBinding`을 불변 contract digest에 넣는다. binding은 매핑된 Gate ID의 정렬된 합집합 및 각 Gate spec/필수 leaf policy digest다. caller/model binding 주입은 거절한다. TTY 승인 전에 주장/관계와 실제 Gate 계획을 표시한다. 이 확인도 인간 인증은 아니다.

기존 task는 자동 승격·마이그레이션·재바인딩하지 않는다. 정책이 없으면 새 view도 없다. 새 정책/선택 Gate는 새 작업과 검토가 필요하다. config/필수 leaf 변경은 기존 PLAN_DRIFT다. TaskStore는 policy/binding pairing과 task에 참조된 evidence의 Gate/leaf digest를 검사한다. 누락/손상은 BLOCKED이며 PASS 검색·orphan 채택으로 보완하지 않는다. digest는 동일 UID 공격 방어 서명이 아니다.

별도 acceptance 결과 record/상태 transition은 만들지 않는다. `task status/list/run`과 task-bound `vh_verify` 결과의 선택적 `task.acceptance`는 **이미 검증한 task evidence 참조만** 투영한다. 모델 입력은 계속 `vh_verify({gateId})`이며 주장/승인/waiver/정책 변경 필드를 받지 않는다. coding prompt에는 고정 주장과 완료 미판정 조건을 표시할 뿐 새 도구/권한을 만들지 않는다.

## view 해석

- `profile`, `policyDigest`, `mapping: operator-asserted`, `assessment: historical-latest-gate-records`, `claimTruth: NOT_ESTABLISHED`.
- criterion별 ID/주장 및 Gate별 latestStatus/evidenceId/current.freshness/testExpectationState를 표시한다. source 원문·새 test 이름 inventory·중복 관찰 path/log는 이 view에 넣지 않는다.
- `ALL_LATEST_PASS`: **각 매핑 Gate의 마지막 참조 record**가 ACTUAL_PASS이고 필수 leaf metadata가 SATISFIED다. 없거나 fail/blocked이면 `INCOMPLETE`다. 이전 PASS로 fallback하지 않는다.
- SATISFIED 이름만으로는 부족하다. numeric minimum/다른 assertion/exit/cleanup/필수 통제·입력/시간 등 기존 조건이 Gate를 차단하면 INCOMPLETE다.
- ALL_LATEST_PASS와 STALE은 함께 존재할 수 있다. historical coverage는 현재 source/admission/수집 안정성/주장 참을 의미하지 않는다. UNKNOWN도 fresh의 다른 이름이 아니다.
- operationPending/STOP_REQUESTED/STOPPED/횟수·시간 한도는 기존 task 필드를 따로 읽어야 한다. 진행 중 또는 불명 결과를 새 Gate record로 간주하지 않는다. stop해도 과거 record는 지우지 않는다.
- 읽기 전용 projection은 새 파일 권한·현재 input scan을 추가하지 않고 예약/기준/횟수/usage를 reset하지 않는다. 기존 task status의 명시적 opt-in 관찰만 유지한다.

구현/회귀 근거는 [PHASE_1B_REPORT.md](PHASE_1B_REPORT.md) §23, 남은 완료 경계는 [AUTHORITY_BOUNDARY.md](AUTHORITY_BOUNDARY.md)를 따른다. 설계 0.2의 전체 acceptance resolver/최소 Gate 정책/목표·artifact 판정/finish를 구현했다는 뜻이 아니다.
