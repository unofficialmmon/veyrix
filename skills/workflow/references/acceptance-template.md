# Acceptance record template

Write the record in Korean at `~/.agents/briefs/<project>/<brief file name without .md>-acceptance.md`, next
to the brief. Never edit the brief. Keep identifiers, paths, commands and labels unchanged. Fill every
section; write "없음" when it has nothing. The owner decides from this file alone, so put the evidence here,
not only in the conversation.

Labels: `ACTUAL_PASS` (ran after the last relevant change and passed), `ACTUAL_FAIL` (ran and failed),
`STATIC` (read, not run), `NOT_RUN` (not done; say why), `BLOCKED` (could not be done; say what blocks it).

Rework causes, used in the review table and the candidates: `brief 누락` (the brief lacked it),
`brief·범위 무시` (ignored the brief or its scope), `약한 확인` (a check passed but the result was wrong),
`설계 선택 오류`, `품질·slop`, `환경·도구`.

```markdown
# 인수 기록: <작업 이름>

- 브리프: `<브리프 경로>`
- 작성: <YYYY-MM-DD HH:MM> (<시간대>), 호스트·모델: <예: Claude Code, claude-opus-5-5>
- 브랜치·기준 커밋: <브랜치> @ <시작 커밋> → <마지막 커밋 또는 "커밋 안 함">
- 상태: 진행 중 | 소유자 판단 대기 | 수락 | 재작업 요청 | 중단

## 요약
<무엇이 바뀌었고, 완료 기준이 몇 개 통과했고, 남은 위험은 무엇인지 세 줄 이내>
판단에 필요한 것: <소유자가 직접 볼 곳이나 결정할 것> | 없음

## 조각 계획과 진행
| 조각 | 목표 | 완료 기준 | 시작 tree | 끝 tree | 리뷰 횟수 | 상태 |
|---|---|---|---|---|---|---|
| 1 | <...> | 1, 2 | <tree id> | <tree id> | <n>/3 | 진행 중 / 완료 / 멈춤(<이유>) |
| 전체 | 조각 전체 리뷰 (조각 2개 이상일 때) | 전부 | <tree id> | <tree id> | <n>/3 | ... |

## 완료 기준별 증거
| # | 완료 기준 | 라벨 | 증거 |
|---|---|---|---|
| 1 | <브리프 문장 요약> | ACTUAL_PASS | `<실행한 명령>` → <결과 핵심 줄> |

## 독립 리뷰
- 리뷰어: <새 에이전트, 호스트·모델> (상한: 조각마다 3회, 전체 리뷰 따로 3회). 다른 벤더 리뷰: <요청 없음 | orchestration으로 한 것>
| 조각 | 회차 | 분류 | 지적 | 처리 | 원인 |
|---|---|---|---|---|---|
| 1 | 1 | 꼭 고칠 것 | <지적> | 고침(<어떻게>) / 반박(<근거>, 다음 리뷰 판단) / 소유자에게 물음 | <재작업 원인> |
| 1 | 1 | 고치면 좋은 것 | <지적> | 고침(다음 리뷰에서 확인 / 리뷰 안 됨) / 남김(<이유>) | <재작업 원인> |

## 바꾼 파일
- `<경로>`: <한 줄>

## 브리프에서 벗어난 점
- <범위·결정·완료 기준과 다르게 한 것, 소유자가 이 세션에서 바꾼 것(기준 이동), 이유> | 없음

## 하지 않은 것
- <브리프에 있었지만 하지 않은 것, 커밋·푸시처럼 승인이 없어 멈춘 것, 중단으로 못 한 것(`NOT_RUN`)> | 없음
- git 승인 출처: <브리프의 미리 받은 승인 | 대화(인수 뒤) | 없음>

## Skill·지침을 바꿀 후보
- <일어난 일> — 원인: <재작업 원인> — 바꿀 곳: <Skill 이름, 전역 지침, 프로젝트 지침, 브리프 템플릿> — 제안: <한 줄>
- 없음

## 소유자 판단
- <수락 | 재작업 요청(이유)> — <날짜>
```

Rules for filling it:

- Create the file at the start with "진행 중", the plan rows and the first start tree; fill the rest as
  slices finish. The plan table is how a later session finds where the run stopped.
- One row per completion criterion of the brief, in its order. Quote the command and the decisive output
  line; do not paraphrase a result. A criterion checked only by reading is `STATIC`.
- Every review finding gets a row with its outcome. A finding you rejected keeps its row with the evidence.
- "브리프에서 벗어난 점" lists every change outside "만질 곳", every decision the brief did not hold and who
  made it, and every change the owner asked for during the session.
- "Skill·지침을 바꿀 후보" lists each failure that a written rule could have prevented: review findings of
  the must-fix class, stops caused by a gap in the brief, rework the owner asks for, and tool problems that
  will recur. Name where the rule would go; do not edit that place.
- When the owner answers, update "상태" and "소유자 판단". On rework, add the new rounds and rows; keep the
  old ones.
