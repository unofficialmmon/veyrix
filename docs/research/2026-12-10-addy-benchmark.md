# 공개 Skill 묶음 벤치마킹: Addy를 주 대상으로, 분야마다 기준을 따로

> 2026-12-10 작성. 자체 Skill을 만들 때 참고하는 조사 요약이다. 결정은 각 Skill의 `NOTICE`, `docs/CATALOG.md`,
> `docs/SKILL_STANDARD.md`에 있다. 근거 노트(파일·줄 단위 대조)는 저장소에 넣지 않았다.

## 결론

Addy Osmani의 `addyosmani/agent-skills`를 주 벤치마킹 대상으로 삼는다. 묶음을 설치하지 않는다. 방법과 규칙을
골라 자체 Skill로 다시 쓴다. 분야마다 더 강한 기준이 있으면 그것을 따른다.

| 분야 | 기준 | 쓰는 방식 |
|---|---|---|
| 개발 방법론(요청 정리, 계획, 인계, 리뷰) | Addy, Matt Pocock, gstack 일부 | 규칙을 골라 자체 Skill로 각색 (MIT) |
| 보안 리뷰 | Trail of Bits + OWASP 1차 자료 | 아이디어만 쓰고 새로 쓴다 (CC BY-SA 4.0). OpenAI `codex-security`는 독점 라이선스라 문장을 쓰지 않는다 |
| 버그 수정 증거 | Addy debugging, Pocock diagnosing-bugs, Trail of Bits patching-bugs | `regression-proof` 재작성 때 사용 |
| Skill 작성 | Anthropic `skill-creator` + Addy skill-anatomy (+ OpenAI plugin-eval) | `docs/SKILL_STANDARD.md` |
| 웹(React, 성능, 접근성) | Vercel `agent-skills` 원본 + `ui-craft` | 원본 그대로 키트에서 선택 |
| 과설계 방지 | 전역 지침 | Karpathy 원칙 두 줄은 다음 지침 수정 때 후보 |

## 왜 Addy인가

- 단계마다 Skill이 하나씩 있다: 정의(interview-me, spec-driven-development), 계획, 구현, 검증, 리뷰, 출시.
  사용자의 게이트 흐름(G0 브리프 → L1 조사 → G2 결정 → L3 작성 → L4 독립 리뷰 → 시범 → G5 인수)과 대응한다.
- 각 Skill이 같은 골격을 따른다: 개요, 쓸 때와 쓰지 않을 때, 절차, 흔한 핑계, 위험 신호, 확인. 확인 항목이
  체크리스트로 끝난다.
- 평가 도구가 3단(구조 검사, 호출·경로 평가, 행동 평가와 압박 사례)으로 있다.
- 자주 바뀐다: 26개 Skill, 약 9일마다 릴리스, 11-10 이후 26개 중 15개가 바뀌었다(57d90c8b 기준).

## 왜 설치하지 않는가

- ID 3개(`code-simplification`, `source-driven-development`, `test-driven-development`)가 라이브러리에 이미
  있어, 플러그인을 켜면 같은 ID를 두 경로로 배포하게 된다. 역할도 겹친다. 리뷰는 `lean-code`, 보안은 `security-review`, 테스트·디버깅은
  `regression-proof`, 인터페이스 설계 일부는 `architecture`와 부딪힌다. Addy의 description은 붙여 넣은 코드
  리뷰 요청에서 이기도록 다듬어져 있어, 모든 세션에서 자체 Skill과 경쟁한다.
- 목록 크기: 26개의 이름과 description이 10,989자다. `cli/README.md`가 적은 Claude Code 목록 예산 추정치
  (약 8,000자)를 혼자 넘는다. 넘쳤을 때의 동작은 확인하지 않았다.
- 명령이 사용자 규칙과 부딪힌다: `/build`는 작업마다 커밋하고, `/constraints`는 스캐너를 설치하고
  `CLAUDE.md`를 고친다. 사용자 규칙은 커밋, 설치, 지침 파일 수정에 승인을 요구한다.
- 호출 평가 도구의 토크나이저가 한글을 지운다. 한국어 요청의 호출 평가에는 그대로 쓸 수 없다.

## 다른 후보

| 묶음 | 판정 | 이유 |
|---|---|---|
| Matt Pocock `mattpocock/skills` | 부분 각색 | `grilling`(결정 트리, 권장 답이 붙은 질문 묶음), `handoff`(시각과 상태 경고가 있는 인계 문서)가 강하다. 이슈 트래커 게시 같은 흐름은 맞지 않는다 |
| obra `superpowers` | 참고 | `brainstorming`의 "묻기 전에 먼저 본다"를 가져왔다. Claude Code 플러그인 중심이고 강제 흐름이 사용자 지침과 겹친다 |
| gstack | 참고 | 일부 항목만 방법론 참고 |
| ECC | 쓰지 않음 | 범위가 넓고 사용자 방향(작은 변경, 명시 승인)과 다르다 |
| Karpathy 원칙 묶음 | 전역 지침 후보 | "바꾼 줄은 모두 요청으로 거슬러 올라가야 한다", "불가능한 경우의 오류 처리는 넣지 않는다" |
| Trail of Bits | 보안 기준 | 라이선스 때문에 아이디어만 |
| Vercel `agent-skills` | 원본 그대로 | 웹 키트에서 고른다 |
| OpenAI `openai/skills`, `openai/plugins` | Skill 작성·평가 참고 | `agents/openai.yaml` 정책 필드와 plugin-eval |
| Anthropic `anthropics/skills` | Skill 작성 기준 | `skill-creator`의 평가 루프와 description 개선 |

## 자체 Skill 구성(5층)

| 층 | 내용 |
|---|---|
| 0 | 전역 지침 |
| 1 | 흐름 Skill: `intake`(요청을 브리프로), `workflow`(예정). 사용자가 이름으로 부른다 |
| 2 | 전역 규율 Skill: `lean-code`, `architecture`, `regression-proof`(테스트 증거 전체로 넓힐 예정), `security-review`(재작성 예정), `veyrix-fit` |
| 3 | 자체 프로젝트 Skill: 스택·역할별 |
| 4 | 외부 원본: 키트로 그대로 |

## 게이트 흐름 기록 요약

사용자는 Skill 세 개(`lean-code`, `architecture`, `intake`)를 같은 게이트 흐름으로 만들며 재작업 원인을 기록했다.

- 사람 결정이 바뀐 경우(기준 이동)는 Skill마다 1–4건이었다. 대부분 에이전트 권장이 사용자 기준과 어긋난
  곳이었다. 예: `intake`는 호스트 조사에서 "숨긴 Skill은 모델이 부를 수 없다"가 나와, 전역 규칙이 Skill을
  부르는 대신 사용자에게 안내만 하도록 바뀌었다.
- 독립 리뷰(L4)는 매번 작성 단계가 놓친 결정 위반을 찾았다. `architecture`에서는 "새로 쓴다"는 결정을 어기고
  옛 문장을 거의 그대로 둔 곳 4개와 결정끼리의 모순 1개를 찾았다.
- 보고 언어(한국어) 누락과 사실 과장이 반복된 품질 문제였다.
- 이 기록이 `workflow` Skill의 근거가 된다: 브리프에 결정과 범위를 고정하고, 독립 리뷰를 거르지 않고,
  실패를 바꿀 후보로 남긴다.

## 출처

| 저장소 | 커밋 | 라이선스 |
|---|---|---|
| [addyosmani/agent-skills](https://github.com/addyosmani/agent-skills) | 57d90c8b28 | MIT |
| [mattpocock/skills](https://github.com/mattpocock/skills) | 1fffdf0c54 | MIT |
| [obra/superpowers](https://github.com/obra/superpowers) | 22f0b463e7 | MIT |
| [garrytan/gstack](https://github.com/garrytan/gstack) | f87d5e6dca | MIT |
| [affaan-m/ECC](https://github.com/affaan-m/ECC) | 4adeee6732 | MIT |
| [multica-ai/andrej-karpathy-skills](https://github.com/multica-ai/andrej-karpathy-skills) | 2c60614193 | MIT (Skill frontmatter) |
| [trailofbits/skills](https://github.com/trailofbits/skills) | 149d7b21f4 | CC BY-SA 4.0 |
| [vercel-labs/agent-skills](https://github.com/vercel-labs/agent-skills) | 5a37a6329f | Skill마다 frontmatter에 표시 |
| [openai/skills](https://github.com/openai/skills), [openai/plugins](https://github.com/openai/plugins) | 49f948faa9, 535d6314a6 | Skill마다 다름 |
| [anthropics/skills](https://github.com/anthropics/skills) | c82f95bc9d | Skill마다 다름 (`LICENSE.txt`) |
