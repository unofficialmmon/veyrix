# Output format

Write every label and sentence of the report in Korean. Keep identifiers, paths, code and status labels such as `ACTUAL_PASS` unchanged.
The quoted Korean strings and the code blocks in this file give the exact report wording. The examples show the
form; do not copy their content. English words in parentheses after a Korean label only explain it; do not write
them in the report.

## Review

The label order is the same as in the skeleton in SKILL.md.

| Label | How to write it |
|---|---|
| "검토한 대상" | What you reviewed: the branch or ref and its short commit, and "미커밋 변경 포함" or "미커밋 변경 제외". Record it before running checks |
| "이 변경이 하는 일" | What the change does, in 2–3 sentences |
| "가정한 부하" | The assumed load. Only when you judged load. The value found in the README or deployment settings; if there is none, the value you assumed |
| "꼭 고칠 것" / "고치면 좋은 것" / "있으면 좋은 것" | Must fix / should fix / nice to have. Number findings continuously across groups. Leave out empty groups |
| Finding | A title and a location (`파일:L시작-끝`, meaning file and line range; give the range you checked), then the four fields ("무엇인가", "문제", "고칠 방법", "안 고치면"), each in 1–2 sentences |
| "참고" | Only differences that follow a convention. After the numbered findings, before the conclusion. One line per difference. Do not ask for a fix. Put other notes under "살펴본 곳" or "확인하지 못한 것" |
| "결론" | The conclusion: "바로 내도 됨" (ready to ship) or "N번과 M번을 먼저 고칠 것" (fix N and M first) |
| "줄일 수 있는 줄" | Lines that can be removed. Only when there are bloat findings. Example: `-24줄` |
| "범위 판정" | The scope verdict: one of `PASS`, `PARTIAL`, `FAIL`, `UNVERIFIED` |
| "검증" | Verification: for each claim, `ACTUAL_PASS`, `ACTUAL_FAIL`, `STATIC`, `NOT_RUN` or `BLOCKED` |
| "살펴본 곳" | Important areas you actually checked and found no problems in |
| "확인하지 못한 것" | One line, when something important was not checked |
| "넘길 곳" | Handoffs, only when needed: `security-review`, `regression-proof`, `architecture` |

### Finding example

```text
2. **자정 직후 주문이 전날로 정산됨** (`billing/CloseDayJob.java:L40-52`)
   - 무엇인가: 자정에 그날 주문을 모아 정산하는 작업이다.
   - 문제: "오늘"을 서버 시계(UTC)로 계산한다. 한국 시간 00:30 주문이 전날로 정산된다.
   - 고칠 방법: 날짜를 한 번만 매장 시간대로 계산한다.
     `LocalDate.now(ZoneId.of("Asia/Seoul"))`. 한 줄이고 다른 곳은 바뀌지 않는다.
   - 안 고치면: 늦은 주문의 날짜가 틀리고, 정산 담당자가 손으로 고친다.
```

### "참고" example

```text
참고:
- 이 저장소는 서비스마다 인터페이스 + Impl을 쓴다. 새 `CouponService`도 그 관례를 따랐다.
```

### When there are no findings

```text
검토한 대상: …
이 변경이 하는 일: …
문제없음. 내도 됨.
참고: (관례를 따른 차이가 있을 때만)
살펴본 곳: (한 줄)
범위 판정: PASS | PARTIAL | FAIL | UNVERIFIED
검증: …
```

## Audit

Same as the review format, except for the following.

- The first line is "이 저장소가 하는 일:" (what this repository does) and the assumed load. The second line is
  "검토한 대상:" as in the review format.
- Report at most 20 findings. Write the small findings left out as "작은 지적 N개는 뺐다".
- The conclusion is "건강함" (healthy) or "먼저 고칠 것: N번, M번" (fix first: N, M).
- "줄일 수 있는 것: -N줄, 의존성 -M개" (removable lines and dependencies).
- Do not write a scope verdict. Use evidence labels in "검증".
- Under "확인하지 못한 것", write the parts you did not read or could not run.
- With no findings: "건강함. 고칠 것 없음."

## Simplify, comment fixes, applying findings

```text
바꾼 것:
1. `OrderService.feeFor()`: 중첩 삼항을 `switch`로 바꿈. 동작 동일.
2. …
바꾸지 않은 것: (이유와 함께. 예: 동작이 바뀔 수 있는 후보)
줄 수 변화: +3 / -11
이름·구조 변경: (공개 이름과 시그니처 변경은 승인받은 것만)
검증: 기존 테스트 수정 없이 통과 ACTUAL_PASS, lint NOT_RUN …
```

If only a comment check was requested, write a list of findings in the review format instead of "바꾼 것".
