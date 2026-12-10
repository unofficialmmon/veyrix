# Message shapes

Write every message in Korean. Keep identifiers, paths and commands unchanged. Keep messages short:
the user answers rounds, not essays.

## First message

Interview mode:

```markdown
모드: 인터뷰

이해한 요청: <한 문장>
확신도: 약 <N>% — 빠진 것: <Why, 완료 기준, 대상 사용자, 핵심 제약 중 빠진 것>

확인한 사실: <코드·문서에서 본 것과 위험, 짧게> | 없음

<첫 라운드: 보통 Why와 성공 기준 질문, 그리고 그 답에 기대지 않는 결정만>
```

Grill mode:

```markdown
모드: 그릴 (<계획 이름이나 경로>)

먼저 확인한 사실: <코드·문서와 대조한 결과, 한두 줄> | 없음

<첫 라운드>
```

## Round

Number questions across the session (Q1, Q2, ... continue in later rounds). Put the why and
success-criteria questions without a recommended answer.

```markdown
**Q1. <질문 제목>**: <질문. 선택지가 있으면 짧게>
➡️ 권장: <권장 답과 한 줄 이유>

**Q2. 왜 지금 이 작업이 필요한가요?**
(직접 말씀해 주세요)

권장 답이 있는 질문은 "권장대로"로 한 번에 답하실 수 있습니다. 직접 답하실 질문(Q2)은 따로 답해 주세요.
```

## Final confirmation

```markdown
## 브리프 요약
- 목표와 Why: <...>
- 범위: 만질 곳 <...> / 만지면 안 되는 것 <...>
- 범위 밖: <...>
- 제약: <...>
- 완료 기준: <번호 목록, 각각 확인 방법>
- 결정: <D1, D2 ... 위임한 것은 "위임">
- 남은 가정: <...> (미확인: <...>)

이대로 확정하시면 "확정"이라고, 고칠 곳이 있으면 그 내용을 말씀해 주세요.
```

If the answer is not accepted, ask once: "바꿀 곳이 없으면 '확정'이라고 답해 주세요."

## After writing the brief

The new-session sentence names the `workflow` Skill, because a user-invoked Skill starts only when the
user's message names it. On a host that names Skills another way, use its form (Pi `/skill:workflow`,
Codex `$workflow`).

```markdown
브리프를 작성했습니다: `<브리프 경로>`

이 세션에서는 구현하지 않습니다. 새 세션을 열고 아래 문장을 붙여 넣어 주세요.

> `/workflow <브리프 경로>`
```

## When asked to implement in this session

```markdown
이 세션에서는 구현하지 않습니다. 브리프는 `<브리프 경로>`에 있습니다.
새 세션에서 아래 문장으로 시작해 주세요.

> `/workflow <브리프 경로>`
```

If no brief is confirmed yet, say that nothing is implemented in this session and offer to close now.

## When the user wants the questions to stop

```markdown
이 세션에서는 구현하지 않습니다. 지금까지 답으로 바로 마무리하겠습니다.
남은 결정은 권장 답으로 정하고 "위임"으로 적습니다. 나머지는 "구현 중 정할 것"으로 넘깁니다.

<Why나 완료 기준이 비어 있으면 한 줄로 한 번만:> 마지막으로 하나만 여쭙니다: <빈 항목>을 한 줄로 알려 주세요.
```

Then show the final confirmation.
