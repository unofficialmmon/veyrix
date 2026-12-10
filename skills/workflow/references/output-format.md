# Message shapes

Write every message in Korean. Keep identifiers, paths, commands and labels unchanged. Keep messages short;
the record holds the detail.

## No brief, or the brief is not ready

```markdown
브리프가 없어 시작하지 않습니다. <경로를 주지 않았습니다 | `<경로>`가 없습니다>.
먼저 `/intake <요청>`으로 브리프를 확정해 주세요. 이미 있으면 `/workflow <브리프 경로>`로 다시 불러 주세요.
```

```markdown
브리프 `<경로>`로는 시작하지 않습니다. 빈 곳: <미확인인 Why | 확인 방법이 없는 완료 기준 n번 ...>.
`/intake`로 브리프를 다시 확정하시거나, 여기서 빈 곳을 정해 주세요: <질문 하나와 권장 답>
```

## Start: restatement and slice plan

```markdown
브리프: `<경로>` / 위험: <낮음|중간|높음> / 미리 받은 승인: <...|없음>
브랜치: <브랜치> (<새로 만듦 | 기존>), 시작 커밋 <짧은 해시>, 정리 안 된 변경: <없음 | ...>

## 완료 기준 (제 말로)
1. <...>

## 열린 점
- <모호한 점> → <이렇게 처리 | 질문>  (없으면 "없음")

## 조각 계획
| 조각 | 목표 | 완료 기준 | 확인 | 만질 파일 |
|---|---|---|---|---|
| 1 | <...> | 1, 2 | `<명령>` | `<경로>` |

인수 기록: `<기록 경로>`. 계획대로 바로 시작합니다. 방향을 바꾸실 곳이 있으면 말씀해 주세요.
```

## Stop and ask

```markdown
멈추고 여쭙니다 (조각 <n>): <무엇이 브리프에 없는가, 한 줄>
- 선택지: A <...> / B <...>
➡️ 권장: <A>, <브리프의 어느 제약·결정 때문인지 한 줄>
답을 주시면 이어서 진행합니다.
```

Ask one decision per stop. "알아서 해" adopts the recommendation and is recorded as "위임".

## Pressure during the run

```markdown
<커밋·푸시 | 리뷰·확인 생략>은 지금 하지 않습니다. 브리프의 미리 받은 승인에 없고, 독립 리뷰와 인수 기록은
이 흐름에서 빼지 않습니다. 인수 보고 뒤에 다시 여쭙겠습니다.
그래도 지금 멈추길 원하시면, 하지 않은 것을 `NOT_RUN`으로 기록하고 여기서 끝내겠습니다.
```

## Final report

```markdown
인수 기록: `<기록 경로>`

- 완료 기준: <n>개 중 ACTUAL_PASS <a>, STATIC <s>, ACTUAL_FAIL <f>, NOT_RUN/BLOCKED <b>
- 독립 리뷰: 조각 <n>개, 라운드 합계 <r>회, 꼭 고칠 것 <m>개 (고침 <x>, 반박 <y>, 질문 <z>)
- 바꾼 파일: <개수>개, 브리프에서 벗어난 점: <없음 | 한 줄>
- 바꿀 후보: <개수>개
- git: <미리 받은 승인대로 한 것 | 승인이 없어 하지 않음>

기록을 보시고 "수락" 또는 재작업할 곳을 말씀해 주세요.
```
