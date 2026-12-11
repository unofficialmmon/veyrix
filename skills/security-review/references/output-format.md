# Output format

Write the report in Korean. Keep identifiers, paths, commands and labels unchanged. The quoted Korean strings and the
code block give the exact report wording; the example shows the form only, so do not copy its content. English words
in parentheses after a Korean label only explain it; do not write them.

```text
바뀐 신뢰 경계: (이 변경이 건드리는 경계와 누가 닿을 수 있는지, 2~3문장)

확인된 문제
1. **제목** (`경로:L10-24`) — 심각도 높음|중간|낮음, 확신도 확인됨
   - 일어나는 조건: (누가, 어떤 입력으로)
   - 경로: (입력 → 경계 → 검증·권한 → 민감한 동작, 단계마다 `경로:줄`)
   - 영향: …
   - 근거: (읽은 코드, 실행한 것과 결과, 라벨)
   - 고칠 방향: (한두 줄)
근거가 더 필요한 우려
2. **제목** (`경로:L30`) — 심각도 …, 확신도 가능성
   - 빠진 근거: (무엇을 알면 정해지는지)
   - (나머지 줄은 확인된 문제와 같다)

확인했고 문제없는 통제: (통제마다 한 줄: 무엇을, 어디서, 왜 충분한지)
확인하지 못한 것: (판정하지 못한 경계와 이유, 읽지 못한 권고는 "확인 안 됨")
검증: (주장마다 ACTUAL_PASS | ACTUAL_FAIL | STATIC | NOT_RUN | BLOCKED)
읽은 범위: (기준 리비전과 대상, 커밋 안 된 변경 포함 여부) 읽기만 했고 아무것도 바꾸지 않았다.
넘길 곳: (필요할 때만 lean-code, architecture, regression-proof)
```

| Line | How to write it |
|---|---|
| "확인된 문제" / "근거가 더 필요한 우려" | Confirmed problems and concerns that need more evidence. Number findings continuously across both groups, highest severity first. Leave out an empty group |
| Finding heading | A title, a location, then severity (높음, 중간, 낮음) and confidence (확인됨, 가능성). A concern always has 가능성 |
| "일어나는 조건" | Who can trigger it and with what input, in one sentence ("서명이 없는 요청을 보내는 누구나") |
| "경로" | The trace from input to sensitive operation, one step per location |
| "근거" | Code read, harmless local runs and their decisive output line, documents that set a deployment fact. Never a secret value |
| "고칠 방향" | The smallest change that closes the path, in one or two lines. Not a patch |
| "빠진 근거" | Concerns only: the fact that would confirm or dismiss it, and where to find it |
| "확인했고 문제없는 통제" | Controls on the traced paths that you read and found sufficient. Leave out generic advice |
| "확인하지 못한 것" | Boundaries you did not trace, facts outside the repository, unread advisories. An unfinished review says so here |
| "읽은 범위" | The base revision and what was read. When the Skill was applied to your own change during implementation, drop "읽기만 했고 아무것도 바꾸지 않았다." and name the change instead |
| "넘길 곳" | Handoffs, only when needed: code quality to `lean-code`, module boundaries to `architecture`, a missing test for security logic to `regression-proof`. If a handoff Skill is missing or not allowed, say so |

With no findings, write "확인된 문제 없음." after the first line, then the checked controls, what you did not check,
the labels and the scope. This is not a statement that the change is secure.

When the caller prescribes its own report format, such as a review packet with "꼭 고칠 것" and "고치면 좋은 것", use
that format. Put every finding of 높음 or 중간 under its must-fix group, whatever its confidence, and findings of 낮음
under its lower group. Mark a concern as such and keep its "빠진 근거", so the implementer either fixes it or answers it
with that fact. Keep each finding's location, severity, confidence, condition, path, impact, evidence and fix
direction. Add the checked controls and what you did not check where that format allows.

When the change touches no trust boundary, write only "이 변경은 신뢰 경계를 건드리지 않는다." and nothing else from
this format.

## Finding example (form only)

```text
1. **다른 사용자의 주문을 조회할 수 있음** (`orders/api.py:L41-48`) — 심각도 높음, 확신도 확인됨
   - 일어나는 조건: 로그인한 사용자 누구나 다른 주문 번호로 요청한다.
   - 경로: `GET /orders/<id>` (`orders/api.py:L41`) → `require_login`만 확인 (`L43`) →
     `SELECT … WHERE id = ?` (`L45`), 소유자 조건 없음 → 응답에 주소·연락처 (`L47`)
   - 영향: 모든 고객의 주소와 연락처가 번호를 바꾸는 것만으로 노출된다.
   - 근거: 코드 읽음 (`STATIC`). 다른 라우트(`L20`)는 `user_id`를 조건에 넣는다.
   - 고칠 방향: 조회 조건에 `user_id = 현재 사용자`를 넣고, 없으면 404를 돌려준다.
```
