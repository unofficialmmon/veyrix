# Output format

Write every label and sentence of the report in Korean. Keep identifiers, paths, code and labels such as `VIOLATION` or `ACTUAL_PASS` unchanged.
The quoted Korean strings and the code blocks give the exact report wording. The examples show the form only; do not
copy their content. English words in parentheses after a Korean label only explain it; do not write them.

Contents: Change review (skeleton, lines, groups, labels, example) · Boundary audit · Shared-library audit (skeleton,
row example).

## Change review

```text
이 변경이 건드리는 경계: (2~3문장)

꼭 고칠 것
1. **제목** (`저장소:경로:L10-24`)
   - 무엇인가: …
   - 경계와 근거: … (규칙, 강제하는 곳, 라벨)
   - 문제: … (사례)
   - 고칠 방법: …
   - 안 고치면: …
고치면 좋은 것
있으면 좋은 것

영향 지도:
| 바뀐 표면 | 영향받는 소비자·계약 | 근거 | 필요한 확인 | 범위 |
범위 밖 소비자: (AFFECTED_OUT_OF_SCOPE 행마다 한 줄. 호환 경로가 있는지. 지적이면 그 번호)
정해야 할 것: (열린 호환 결정과 UNVERIFIED 충돌, 각각 물을 것)

결론: 바로 내도 됨 | N번과 M번을 먼저 고칠 것
검증: (주장마다 ACTUAL_PASS | ACTUAL_FAIL | STATIC | NOT_RUN | BLOCKED)
읽은 저장소: (저장소마다 브랜치, 커밋, 커밋 안 된 변경 포함 여부) 읽기만 했고 아무것도 바꾸지 않았다.
살펴본 곳: (지적 없이 확인한 경계)
확인하지 못한 것: (판정하지 못한 것과 이유)
넘길 곳: (필요할 때만 lean-code, api-contract, security-review, regression-proof)
```

| Line | How to write it |
|---|---|
| "꼭 고칠 것" / "고치면 좋은 것" / "있으면 좋은 것" | Must fix / should fix / nice to have. Number findings continuously across groups. Leave out empty groups |
| Finding | A title and a location (`저장소:경로:L시작-끝`, meaning repository, path and line range), then five fields ("무엇인가", "경계와 근거", "문제", "고칠 방법", "안 고치면"), each in 1–2 sentences. "고칠 방법" is the smallest change that makes the code meet the rule |
| "경계와 근거" | The boundary, the authority, the checkable rule, where it is enforced ("강제: 없음" when nothing enforces it) and the label when one applies. A finding based on a rule of this Skill (for example, a shared library that knows a consumer) has no label |
| "영향 지도" | The impact map. One row per changed surface and affected consumer or contract. "범위" is "범위 안" or `AFFECTED_OUT_OF_SCOPE`. With no affected consumer: "영향 지도: 영향받는 소비자 없음" |
| "정해야 할 것" | Decisions left open: compatibility decisions and `UNVERIFIED` conflicts, each with the question to ask. These are not numbered findings |
| "결론" | "바로 내도 됨" (ready to ship) or "N번과 M번을 먼저 고칠 것" (fix N and M first) |
| "살펴본 곳" | Boundaries checked with no finding, documented exceptions with their document, and problems that already existed, one line each |
| "확인하지 못한 것" | What could not be decided and why. Name unknown consumers of a shared surface here as a residual risk |
| "넘길 곳" | Handoffs, only when needed. If a handoff Skill is missing or not allowed, say so |

### Groups

| Group | What goes in it |
|---|---|
| "꼭 고칠 것" | A `VIOLATION` of a policy that is written down or enforced by a tool. A break of a consumer, in or out of scope, with no compatibility path, including a running app version broken during a rollout or a rollback. A migration that cannot run on the existing data. A down migration that drops data written since the deploy with no plan to keep it. A shared library that knows or depends on a consumer |
| "고치면 좋은 것" | A `VIOLATION` of a pattern that is not written down but followed consistently. `POLICY_STALE`. `DEFAULT_DEVIATION`. A new shared export with no consumer. A cycle, reverse dependency, use of another module's internals or hidden shared state that no written policy covers. A shared module that only passes calls through. A new feature on a deprecated surface. A migration with no way back. On a large table, a backfill that runs in one long transaction, or a blocking DDL statement where the database has a non-blocking form |
| "있으면 좋은 것" | A shared feature with exactly one consumer (a candidate to move). A way to enforce a rule that nothing enforces yet |

Put each finding in exactly one group, the highest that fits. In a change review, an item counts only when the change
creates it or makes it worse; put one that already existed under "살펴본 곳" in one line. In a boundary audit, an item
counts when it is present. A consumer break that has a compatibility path is not a numbered finding: show it in the
impact map and, when out of scope, on the "범위 밖 소비자" line. A recorded decision worth reopening goes under
"정해야 할 것".

### Labels

| Label | Used on | Meaning |
|---|---|---|
| `VIOLATION` | Finding | The code breaks the project's own policy: written, enforced by a tool, or followed consistently. Recommend fixing the code |
| `DEFAULT_DEVIATION` | Finding | The project has no convention, and a dependency between layers runs against the owner's default layering (a reverse dependency or a cycle). A skipped layer is not this label; `lean-code` reports it. Never call it a violation |
| `POLICY_STALE` | Finding | The policy no longer matches an accepted decision. Recommend superseding the policy and marking the old record superseded |
| `UNVERIFIED` | Open decision, audit row | The evidence does not decide it. Give the reason and the check or question that would decide it |
| `AFFECTED_OUT_OF_SCOPE` | Impact row | A consumer outside the repositories and modules the change modifies, including consumers the user named for checking, that the change affects |
| `KEEP`, `MOVE_TO_CONSUMER`, `test-only-export`, `dead-code` | Audit row, shared item | The shared item by its use. Rules in `references/shared-library-audit.md` |
| `ADOPT_SHARED`, `KEEP_LOCAL` | Audit row, local re-implementation | Whether the consumer should use the shared item or keep its own version |

When the review does not apply, write only "이 변경은 모듈·저장소 경계, 공개 계약, 공통 모듈, 공유 DB 스키마를 건드리지 않는다. 이
리뷰는 해당하지 않는다." With no findings, write "문제없음. 내도 됨." after the first line, then "영향 지도",
"범위 밖 소비자" (only when a consumer outside the scope is affected and has a compatibility path), "정해야 할 것"
(only when something is open), "검증", "읽은 저장소", "살펴본 곳", "확인하지 못한 것" and "넘길 곳" (only when needed,
such as an HTTP contract change for `api-contract`).

### Finding example (form only)

```text
1. **주문 모듈이 결제 모듈 내부 클래스를 바로 부름** (`shop-api:orders/src/CheckoutService.kt:L42-48`)
   - 무엇인가: 주문을 확정하면서 결제를 요청하는 코드다.
   - 경계와 근거: `orders` → `billing` 경계. `docs/adr/0007-module-boundaries.md`가 다른 모듈의 `internal`
     패키지 사용을 막는다. 규칙: `orders`는 `billing.internal`에 의존하지 않는다. 강제: 없음. `VIOLATION`.
   - 문제: `billing.internal.CardGateway`를 직접 만든다. 결제 모듈이 이 클래스를 바꾸면 주문 확정이 깨진다.
   - 고칠 방법: 결제 모듈의 공개 API `BillingFacade.charge()`를 부른다. 바뀌는 곳은 이 한 줄이다.
   - 안 고치면: 결제 모듈 안쪽을 고칠 때마다 주문 모듈도 함께 고치고 함께 배포해야 한다.
```

## Boundary audit

Same as the change review format, except for the following.

- The first line is "이 코드의 경계:" (the boundaries of this code): modules, repositories and the directions between
  them, in 2–3 sentences. There is no impact map and no "범위 밖 소비자" line.
- The conclusion is "건강함" (healthy) or "먼저 고칠 것: N번, M번" (fix first: N, M).
- With no findings: "건강함. 고칠 것 없음."

## Shared-library audit

```text
감사 대상: (공통 라이브러리와 소비 저장소. 소비자마다 고정 버전이나 소스 리비전)
모르는 소비자: (근거는 있지만 사용자가 이름을 대지 않은 소비자와 그 근거. 없으면 "없음")

| 표면 | 종류 | 라이브러리 내부·테스트 사용 | 소비자별 사용 (고정 버전·리비전) | 소비자 쪽 재구현 | 분류 | 권고 | 바뀌는 소비자 | 근거 | 남은 질문 |
|---|---|---|---|---|---|---|---|---|---|
KEEP 행 N개는 표에서 뺐다. (공개 표면이 클 때만)

분류별 개수: (분류마다 개수. 재구현의 ADOPT_SHARED, KEEP_LOCAL 개수는 따로)
먼저 할 권고: (번호를 붙여 몇 개만)
UNVERIFIED 행: (행마다 정할 확인)
결합 비용: (소비자 이름, 소비자 전용 분기, 소비자 도메인 타입이 있는 KEEP 행)
경계 지적: (사용 문제가 아닌 경계 문제. 변경 리뷰의 세 묶음으로)
검증: …
읽은 저장소: …
확인하지 못한 것: …
넘길 곳: …
```

### Table row example (form only)

```text
| `retryWithBackoff` | 코드 export | 내부 0곳, 테스트 1곳 | orders (v4.2): 3곳, billing (v4.1): 0곳, shop (v4.2): 0곳 | billing `src/http/retry.ts:L8-40`, 같은 의미, `ADOPT_SHARED` | `KEEP` | billing이 공통 함수를 쓰고 자기 구현을 지운다. 새 의존성은 없다 | billing | orders: 소스 참조 3곳 (관찰). billing: 입력·출력·오류 비교, v4.1에도 있음 (관찰) | 없음 |
```
