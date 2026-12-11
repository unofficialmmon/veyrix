# Output format

Write the report in Korean. Keep identifiers, paths, commands, test names and labels unchanged. Quote the
decisive output line of each run; do not paraphrase a result. Put the block in your final message, after the
summary of the change. When several claims were tested, repeat the block per claim.

```markdown
테스트 증거: <STRONG | PARTIAL | NONE> (<버그 수정 | 새 동작>)
- 주장: <사용자가 본 증상 또는 추가한 동작, 한 줄>
- 시나리오: <테스트 ID 또는 재현 명령>
- 고치기 전 | 동작 없이: `<명령>` → <결정적 출력 줄> (<ACTUAL_FAIL, 기대한 실패 | ACTUAL_PASS, 고치기 전에도 통과: 이 결함을 잡지 못함 | NOT_RUN: 이유 | BLOCKED: 이유>)
- 실패 이유: <결함과 맞음: 어떤 단언이 실패했는지 | 맞지 않음: 무엇 때문에 실패했는지>
- 고친 뒤 | 동작 있음: `<명령>` → <결정적 출력 줄> (<ACTUAL_PASS | ACTUAL_FAIL>)
- 이웃 확인: `<명령>` → <결과> (<라벨>)
- 비교한 상태: <작업 트리 | 사본 경로와 기준 리비전, 사본과 원본의 diff>
- STRONG이 아닌 이유: <빠진 것 | 해당 없음>
- 한계: <다른 환경, 얕은 seam, 수동 절차, 반복 횟수 등 | 없음>
- 프로젝트 문서와 다르게 한 것: <문서 이름, 무엇을 다르게 했는지, 이유>
```

Rules:

- The red line uses "고치기 전" for a bug fix and "동작 없이" for new behavior; the green line likewise.
- A run that did not happen keeps its line with `NOT_RUN` and the reason. Do not drop the line.
- Add the "프로젝트 문서와 다르게 한 것" line only when you departed from a project document; leave it out otherwise.
- For a read-only review, replace the runs you did not make with what the existing evidence shows (`STATIC` when
  you only read it) and add one line: `제안: <빠진 테스트나 실행, 한 줄씩>`.
- If the post-fix run failed, write `테스트 증거: 검증 안 됨 (고친 뒤 실패)` instead of a strength and keep the
  other lines.
- Do not add this block for work that does not change behavior.
