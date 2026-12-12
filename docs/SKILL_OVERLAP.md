# 목적이 겹치는 스킬 고르기

> **참고 (2026-12-01):** 제거된 v1 CLI 기준으로 쓴 기록입니다. v1의 프로필과 add-on은 키트(`kits/`)와 개별 Skill로 바뀌었고 `veyrix2`에서 고릅니다. 아래 카탈로그 내용은 그대로 유효합니다.

이 문서는 목적이 겹치는 스킬을 함께 고를 때의 기준을 기록합니다.
프로젝트가 선택한 스킬과 로컬 적응 스킬의 자료로 유지하는 스킬의 겹침은 충돌 규칙과 선택 기준으로 다룹니다.
아무 프로젝트도 고르지 않았고 유지하는 다른 스킬이 같은 역할을 맡으면 삭제할 수 있습니다(2026-12-10 소유자 결정).
기준은 [카탈로그 삭제 정책](CATALOG.md#removal-policy)을 따릅니다.

## 원칙: 역할마다 하나

프론트엔드 스킬은 목적이 많이 겹칩니다. 겹침 자체는 문제가 아닙니다.
문제는 같은 역할의 스킬 두 개가 서로 다른 규칙을 주는 경우입니다.
아래 표의 역할마다 주 스킬을 하나만 고릅니다.

| 역할 | 같은 역할의 스킬 | 메모 |
| --- | --- | --- |
| 방향·기준 | `ui-craft` | 시각 방향과 금지 규칙을 정합니다. 웹 화면의 UI 팩은 `ui-craft` 하나입니다. 같은 역할의 `frontend-design`, `design-taste-frontend`, `impeccable`, `ui-ux-pro-max`는 2026-12-10에 삭제했습니다. |
| 점검 | `web-design-guidelines`, `improve-ui`, `gstack-design-review`, `fixing-accessibility` | `improve-ui`는 제품 소스를 바꾸지 않는 계획 작성용입니다. |
| 다듬기 | `emil-design-eng`, `make-interfaces-feel-better`, `baseline-ui`, `no-ai-slop` | 컴포넌트 세부와 AI 티 제거입니다. |
| 리디자인 | `redesign-existing-projects`, `ui-craft-redesign` | 기존 화면 개선입니다. |
| 모션 | `animate`, `review-animations`, `find-animation-opportunities` | 이 셋은 구현·검토·발견으로 역할이 나뉘어 함께 써도 됩니다. |
| DESIGN.md 작성 | `create-design-md`, `taste-design` | 같은 파일을 다른 구조로 씁니다. 하나만 고릅니다. |

역할이 다른 스킬은 함께 골라도 됩니다. 예: 방향 1개 + 점검 1개 + 다듬기 1개.

모션의 이름만 찾을 때는 개별 선택형 `animation-vocabulary`를 씁니다. 예: “팝오버가 열릴 때 목표 크기를 살짝 넘었다가 돌아오는 효과” → `Pop in`. 구현·감사나 다른 모션 Skill의 필수 의존성이 아닙니다.

**`improve-animations`는 개별 선택형입니다.** 처음에는 `find-animation-opportunities`의 발견·제안까지만 도입하고 계획 작성은 별도 검토 대상으로 남겼습니다. [검토한 MIT 원본](https://github.com/emilkowalski/skills/tree/f2a50de0df80919bea4a498af1c7d2b38bce5ebf/skills/improve-animations)은 개별 diff 리뷰와 달리 저장소 전체의 모션 토큰·접근성·일관성을 점검하고 `plans/` 또는 `animation-plans/`에 우선순위별 계획을 씁니다. `execute <plan>`은 예외적으로 별도 worktree의 서브에이전트에 수정을 위임하는 모드입니다. 감사 요청은 실행이나 위임 승인이 아닙니다.

이 고정본의 [`PLAN-TEMPLATE.md`](https://github.com/emilkowalski/skills/blob/f2a50de0df80919bea4a498af1c7d2b38bce5ebf/skills/improve-animations/PLAN-TEMPLATE.md#L19-L35) 19·22·29·35행에는 중첩된 Markdown 코드 펜스 바로 앞에 `U+200B`가 있습니다. 파일 시작의 BOM이 아닙니다. 이 커밋을 고정해 등록할 때만 `--allow hidden-unicode`를 사용했습니다. 예외는 출처 기록에 남으며 저장소 전체 예외가 아닙니다. 다른 커밋으로 갱신할 때는 이전 허용 코드를 재사용하지 말고 새 파일을 다시 검토합니다.

## 충돌 규칙

`catalog/conflicts.json`은 서로 반대되는 지시를 주는 조합을 기록합니다.

| 규칙 ID | 한쪽 | 다른 쪽 | 이유 |
| --- | --- | --- | --- |
| `no-ai-slop-vs-inter-defaults` | `no-ai-slop` | `ui-craft` | `no-ai-slop`은 Inter·Geist를 금지합니다. `ui-craft`는 브랜드 폰트가 없을 때 Inter·Geist·DM Sans를 권합니다. |
| `design-md-generators` | `create-design-md` | `taste-design` | 같은 DESIGN.md를 서로 다른 구조로 작성합니다. |
| `superpowers-plan-execution-modes` | `executing-plans` | `subagent-driven-development` | 같은 계획에 현재 세션 실행과 태스크별 위임을 섞지 않습니다. 둘을 선택해도 배포는 막지 않습니다. |
| `code-simplifier-pair` | `code-simplification` | `code-simplifier` | Addy의 절차는 Anthropic 에이전트를 바탕으로 합니다. 한 편집에는 하나만 씁니다. |
| `completion-verification-criteria` | `engineering-quality` | `verification-before-completion` | 둘 다 완료 판정 기준을 정합니다. 프로젝트마다 하나를 고릅니다. |

[문서·발표 Skill 선택표](DOCUMENT_SKILLS.md)에는 파일 형식별 선택 기준과 보류 사유가 있습니다.

v1 CLI는 양쪽에서 하나 이상씩 선택되면 경고했습니다(배포는 막지 않음). `veyrix2`는 이 파일을 읽지 않으므로
고를 때 이 표를 직접 확인합니다. `tools/check_catalog.py`는 규칙의 형식, 알려진 ID, 정렬, 양쪽이 겹치지 않음을 검사합니다.

Superpowers의 검토·완료 확인·테스트 지침이 프로젝트 규칙과 겹칠 때의 선택 기준은 [도입 문서](SUPERPOWERS_SKILLS.md#겹칠-때-선택하는-기준)를 참고합니다.

## 방향 스킬이 둘인 기존 묶음

| 기존 add-on | 방향 스킬 | 대안 add-on | 대안 구성 |
| --- | --- | --- | --- |
| `design-landing` | `design-taste-frontend`, `impeccable` | `design-landing-core` | `design-taste-frontend` + `emil-design-eng` |
| `design-portfolio` | `frontend-design`, `design-taste-frontend`, `impeccable` | `design-portfolio-core` | `frontend-design` + `emil-design-eng` |

v1의 묶음 add-on은 v2 키트로 옮기지 않았습니다. 표의 `design-taste-frontend`, `frontend-design`, `impeccable`은
2026-12-10에 삭제했습니다. `veyrix2`에서는 방향 스킬로 `ui-craft` 하나를 고르고, 필요하면 `emil-design-eng`를 더합니다.

## 글쓰기

글쓰기 add-on도 역할마다 하나를 고릅니다. 충돌 규칙은 추가하지 않았습니다.
서로 반대되는 지시는 확인하지 못했고, 지시가 겹칠 뿐입니다.

| 역할 | 스킬 | 메모 |
| --- | --- | --- |
| 일반 산문 다듬기 | `humanizer`, `writing-clearly-and-concisely` | 둘 다 Wikipedia의 AI 글 패턴을 근거로 씁니다. 하나만 고릅니다. |
| 한국어 산문 윤문 | `humanizer-ko` | 번역투·이중 피동·종결어미를 다듬을 때 고릅니다. 같은 초안에 `humanizer`와 연달아 적용하지 않습니다. 기술 용어와 ‘검토 중’ 같은 확신 수준은 보존합니다. |
| 한국어 문서 표기 일관성 | `style-guide` | 같은 대상을 가리키는 용어·종결어미·날짜 표기가 섞였는지 봅니다. 예를 들어 ‘사용자/유저’ 혼용은 검토하되, 권한이 다른 ‘관리자/운영자’는 합치지 않습니다. |
| 완성된 보고서의 문맥 | `non-autoregressive-writing-pass` | 제목과 문단 첫 문장, 앞 문단의 끝과 다음 문단의 시작을 대조합니다. ‘오류 원인’ 아래에 관측값만 있다면 제목을 고치고, 확인되지 않은 원인을 지어내지 않습니다. |
| 마케팅 문구 | `copywriting`, `copy-editing` | 새 문구 작성과 기존 문구 편집으로 나뉩니다. 함께 써도 됩니다. |
| 한국어 출판 전 교정 | `grammar-checker` | 조사·맞춤법·띄어쓰기를 봅니다. 여러 표기가 모두 맞는데 하나로 통일할 일이면 `style-guide`를 고릅니다. |
| 반복 발행하는 글의 문체 | `brand-voice` | 제공받은 샘플에서 다음 글에 재사용할 프로필을 만듭니다. 한 편 윤문은 `humanizer`로 충분합니다. `brandkit`의 `VOICE.md`를 이미 쓴다면 승인 없이 별도 프로필을 저장하지 않습니다. |
| 쉬운 영어 문서 | `simple-english` | 영어 문서용입니다. 채팅 답변 형식에도 영향을 줍니다. |

`copywriting`과 `copy-editing`도 AI 티 제거 규칙을 담습니다. 마케팅 문구에는 이 둘을 쓰고,
일반 산문 다듬기 스킬을 같은 문서에 겹쳐 쓰지 않습니다.

한국어 윤문을 비교하려면 두 Skill에 같은 원문을 **따로** 줍니다. 예: “FTS API의 수집 주기는 현재 30초로 설정되어져 있습니다. 운영팀은 15초로의 변경을 검토 중입니다.” `FTS API`·담당 팀·두 수치·검토 상태·합쇼체를 그대로 두고 어색한 피동만 자연스럽게 고치는지 봅니다. 이미 자연스러운 문장까지 많이 바꿨다고 가점을 주지 않습니다.

### 자체 Skill `natural-writing`, `tech-docs` (2026-12-12)

두 자체 Skill은 위 외부 원본의 아이디어로 새로 쓴 선택 Skill입니다. 외부 원본은 그대로 카탈로그에 남고, 이미 고른
프로젝트의 선택도 바꾸지 않았습니다. 새로 고를 때는 아래처럼 나눕니다.

| 역할 | 스킬 | 메모 |
| --- | --- | --- |
| 한국어·영어 문장의 AI 티 걷어내기 | `natural-writing` | 문서·주석·커밋/PR 설명·보고에 씁니다. 사실·수치·식별자·확신 수준·귀속·종결어미를 지키고, 근거가 없어 보이는 저자의 주장도 지우지 않고 보고에 적습니다. 이미 자연스러운 글은 거의 바꾸지 않습니다. `humanizer`, `humanizer-ko`, `writing-clearly-and-concisely`와 같은 역할이라 함께 고르지 않습니다. |
| 기술 문서의 구성과 순서 | `tech-docs` | README, 설계 문서, 보고, 사용자 도움말, 커밋 메시지, PR 설명의 독자·들어갈 것·순서·뺄 것을 정합니다. 프로젝트 양식이 먼저이고, 문장 다듬기는 `natural-writing`에 넘깁니다. brief 작업의 인수 기록은 `workflow` 양식을 따릅니다. |

- 맞춤법·띄어쓰기는 `grammar-checker`, 문서 묶음 전체의 용어·표기 통일은 `style-guide`, 마케팅 문구는 `copywriting`,
  `copy-editing`이 맡습니다. `natural-writing`은 이 일을 하지 않습니다.
- 주석을 남길지·지울지·코드와 맞는지는 `lean-code`가 정하고, 바꿔도 되는 주석의 문장은 `natural-writing`이 있으면
  그쪽에 넘깁니다(`lean-code` 한 문장, 2026-12-12). 아래 "코드 주석" 절의 문장 줄에서 외부 원본 대신 고를 수 있습니다.
- 완성된 보고서의 제목·문단 연결 점검은 여전히 `non-autoregressive-writing-pass`의 역할입니다. `tech-docs`는 무엇을
  어떤 순서로 넣을지를 정합니다.
- 기술 문서 구성의 외부 원본 셋은 `tech-docs`와 직접 겹칩니다. 여러 종류의 문서(README·설계·보고·도움말·커밋·PR)를
  한 프로젝트에서 다루면 `tech-docs` 하나를 고릅니다. 튜토리얼·방법·참조·설명으로 문서 묶음을 나누는 일만 필요하면
  `documentation`, 제품 사용자 도움말만 쓰면 `writing-user-docs`, README만 다루면 `crafting-effective-readmes`를
  대신 골라도 됩니다. 같은 문서에 `tech-docs`와 함께 고르지 않습니다.

## 코드 주석

2026-12-10부터 주석 작성·정리·검증은 로컬 각색 Skill `lean-code`(주석 모드)가 맡습니다. 아래 첫째·셋째 줄의
`writing-code-comments`, `comment-strategist`, `awesome-code-cleanup`, `comment-analyzer`는 `lean-code`의 재료로
남은 원본입니다. `lean-code`를 고른 프로젝트에서는 함께 고르지 않습니다. 주석을 줄이는 원본 규칙은 사용자 기본값
(설명 주석 유지, 공개 메서드마다 Javadoc/JSDoc)과 반대입니다.

- **핵심 — 작성·정리:** `writing-code-comments`로 주석을 남길 이유가 있는지 판단합니다. 필요한 주석은 `comment-strategist`로 계약·제약을 어디까지 설명할지 정합니다. 기존 주석을 일괄 정리하는 요청이면 `awesome-code-cleanup`을 사용하되 코드 동작은 바꾸지 않습니다.
- **핵심 — 문장:** 한국어 번역투는 `humanizer-ko`, 프로젝트 용어·문체 통일은 `style-guide`, 명확성과 간결성은 `writing-clearly-and-concisely`를 고릅니다. 윤문으로 조건·수치·식별자의 의미를 바꾸지 않습니다.
- **최종 검증:** `comment-analyzer`로 변경된 주석을 실제 구현과 대조합니다. 틀리거나 근거가 없는 설명은 위치와 수정 제안만 보고합니다.

역할 구분은 선택 기준입니다. 일곱 스킬을 자동으로 활성화하거나 순서대로 실행하지 않습니다.

## 백엔드·모바일 우선순위

이 영역의 겹침은 작고 대부분 보완 관계입니다. 겹치는 부분만 우선순위를 정합니다.

| 상황 | 함께 선택 | 겹칠 때 우선 |
| --- | --- | --- |
| Android Compose 성능 | `kotlin-kmp` 프로필 + `jetpack-compose-performance` | Android 대상 성능 판단은 `jetpack-compose-performance` |
| Android 화면 이동 | `navigation-3` | Navigation 3을 채택한 프로젝트에서 `compose-multiplatform-patterns`의 일반 navigation 설명보다 우선 |

단순함 관련 스킬은 쓰는 시점이 다릅니다.

| 스킬 | 쓰는 시점 | 켜는 방법 |
| --- | --- | --- |
| `ponytail` | 세션 전체(말투 포함) | 개별 선택 (2026-12-10 `spring-maven` 키트에서 빠짐, 참고용 원본) |
| `code-simplification`, `code-simplifier` | 동작하는 코드 정리 | 개별 선택 |
| `lean-code` | 리뷰, 감사, 요청받은 단순화, 주석 점검 | 전역 선택 (`global.json`) |

2026-12-08에 로컬 파일럿 `plain-code`를 카탈로그에서 지우고 `spring-maven` 키트의 구현 지침을
`ponytail`로 바꿨습니다. 파일럿 평가는 실행하지 않았습니다. 실제 프로젝트에서 과설계가 반복되어 사용자가
결정했습니다. 2026-12-10에 전역 기준의 Simplicity 규칙도 "기존 코드의 구조와 관례를 따른다"로 바뀌어,
`ponytail`의 "기존 구조를 유지한다"와 같은 방향이 되었습니다. 두 정리 스킬 조합은 `catalog/conflicts.json`에
규칙으로 기록되어 있습니다.

`lean-code`(2026-12-10)는 `ponytail`, `ponytail-review`, `ponytail-audit`을 바탕으로 `code-simplification`,
`awesome-code-cleanup`, 주석 Skill 일부와 `engineering-quality`의 change-review(2026-12-10 삭제)를 합친 로컬 각색 Skill입니다.
리뷰·감사·단순화에서 이 원본들과 역할이 같으므로 한 프로젝트에 함께 고르지 않습니다. `ponytail`의 작성 시점
규칙은 `lean-code`에 넣지 않았습니다. 그 규칙은 전역 기준으로 옮길 후보입니다. `lean-code`는 등록 Skill이라
`catalog/conflicts.json`에 넣을 수 없어 여기에 적습니다.

리뷰 계열(`lean-code`, `requesting-code-review`, `receiving-code-review`,
`ponytail-review`, `security-review`)과 `test-driven-development`/`regression-proof`는 쓰는 시점과
질문이 달라 충돌 규칙을 두지 않습니다. 프로젝트의 기존 리뷰·테스트 절차를 우선합니다. 코드 리뷰는
`lean-code`로 모았습니다. 2026-12-10에 `engineering-quality`의 change-review 참조를 지웠습니다.
`engineering-quality`에는 영향 분석, 구조 일관성, 완료 검증이 남습니다. 신뢰 경계는 `security-review`, 버그 수정 증명은 `regression-proof`가 계속 맡습니다.

`regression-proof`(2026-12-11 다시 씀)는 행동을 바꾸는 변경의 테스트 증거를 만들고 판정하는 로컬 각색 Skill입니다.
버그 수정은 고치기 전 실패·실패 이유·고친 뒤 통과를, 새 동작은 동작 없이 실패하는 테스트를 보고 강도를 매깁니다.
`test-driven-development`는 테스트를 먼저 쓰는 작업 순서를 정하고, `regression-proof`는 순서를 강제하지 않고 남은 증거가
결함이나 동작을 잡는지를 봅니다. 테스트보다 먼저 쓴 코드가 있으면 부딪힙니다. `test-driven-development`는 그 코드를 지우고
다시 시작하라고 하고, `regression-proof`는 기존 작업을 지우거나 되돌리지 않고 사본에서 동작을 빼 실패를 보입니다. 카탈로그의
TDD 항목도 기존 작업을 지우지 말라고 적어 두었으므로 사본 쪽을 따릅니다. `systematic-debugging`은 근본 원인을 찾는 절차 전체이고,
`regression-proof`에는 "고치기 전에 재현"과 "원인이 증상을 설명하는가"만 있습니다. `verification-before-completion`과 전역
기준의 "Verification and reporting"은 완료 주장 전반에 증거를 요구합니다. `regression-proof`는 그중 행동 변경의 테스트 증거를
판정하고, 실행 라벨은 전역 기준의 것을 씁니다. 다만 `verification-before-completion`의 회귀 테스트 절차("Revert fix → Run
(MUST FAIL) → Restore")는 작업 트리에서 수정을 잠시 되돌리고, `regression-proof`는 그것을 금지하고 `.git`을 뺀 사본을 씁니다.
두 Skill이 함께 올라오면 사본 쪽을 따릅니다. 두 충돌을 `catalog/conflicts.json` 규칙으로 넣는 일은 이번 범위 밖이라 후보로
남깁니다. 코드 리뷰는 `lean-code`가 맡고, 리뷰에서 버그 수정의 증거가 문제가 되면
`regression-proof`로 넘깁니다. `lean-code`, `architecture`, `workflow`의 넘김 문구는 아직 "버그 수정"으로 좁습니다(넓힐 후보).

`security-review`(2026-12-11 다시 씀)는 변경이 건드린 신뢰 경계를 입력부터 민감한 동작까지 따라가, 지금 도달할 수 있는
문제만 보고하는 읽기 전용 로컬 작성 Skill입니다. `lean-code`는 한 저장소 안의 코드 리뷰를 맡고 인젝션, 로그의 비밀값, 입력 검증
누락 같은 기본 보안 점검도 직접 합니다. 변경이 신뢰 경계를 건드리면 결론의 "넘길 곳"에 `security-review`를 적습니다. 호출
시험에서 Claude Code 실행은 `security-review`를 부르는 순간 끊었으므로, `lean-code`를 먼저 부른 "파일 업로드 기능 추가했어.
이 브랜치 리뷰 부탁해"에서만 두 Skill을 함께 쓰는 것이 보였습니다(나머지 보안 질의 5개는 알 수 없음). 끝까지 돈 Pi는 보안
질의 6개 모두에서 `lean-code`도 읽었습니다. `architecture`는 모듈과 저장소
경계의 의존 방향과 소유를 보고, 신뢰 경계는 넘깁니다. `regression-proof`는 테스트 증거를 만들고 판정하며, `security-review`는
테스트의 강도를 매기지 않습니다. `spring-security`는 Spring의 필터 체인, 권한, 세션 같은 설정 방법을 알려 주고, description에
"reviews a concrete security boundary"도 있어 Spring 프로젝트의 보안 리뷰에서는 함께 올라올 수 있습니다. 이때 공격자가 그
경로에 닿는가는 `security-review`가 판단합니다. `spring-security`의 "허용·거부·미인증 요청을 테스트한다"는 구현할 때의 일이고,
리뷰 중에는 기존 테스트와 저장소 밖 임시 사본에서의 무해한 재현만 한다는 `security-review`의 읽기 전용 규칙을 따릅니다. Claude Code에는 같은 이름의 내장
`/security-review` 명령이 있습니다. 시범에서 이 Skill은 프로젝트 사본이었고, Skill이 있는 실행의 호출 21회는 이 Skill을 띄웠습니다.
Skill이 없는 실행은 13회 중 6회가 내장 명령을 불렀고, 픽스처에 원격이 없어 모두 `origin/HEAD` 오류로 실패했습니다. 실제
배포처럼 사용자 수준 사본만 있을 때 어느 쪽이 불리는지는 돌려 보지 않았습니다. ID는 브리프에서 정했으므로 이름 충돌은 그대로
둡니다. 리뷰 계열끼리 충돌 규칙을 두지 않는다는 위 원칙을 그대로 따릅니다.

`architecture`(2026-12-10)는 모듈·저장소 경계를 보는 로컬 작성 Skill입니다(L4 독립 리뷰). 의존 방향, 여러 저장소가 쓰는
공통 모듈, 범위 밖 소비자 영향, 아키텍처 정책과 코드의 어긋남을 맡습니다. 같은 날 전역 세트에서 `engineering-quality`를
대신했습니다. `engineering-quality`의 영향 분석·구조 일관성과 역할이 같으므로 한 프로젝트에 함께 고르지 않습니다.
레이어 지적은 나눕니다: 모듈·레이어 사이 의존 방향은 `architecture`, 파일 단위 기본값(응답 DTO와 mapper 등)은
`lean-code`가 봅니다. `codebase-design`, `improve-codebase-architecture`는 설계 단계 Skill이라 묻는 것이 다릅니다.

`intake` Skill(2026-12-10)은 구현 전에 요청을 사용자가 확인한 브리프로 바꾸는 로컬 각색 Skill입니다. 사용자가 이름으로 부를 때만
씁니다. 계획이 없으면 인터뷰, 계획이 있으면 그릴로 묻고, 브리프를 `~/.agents/briefs/`에 쓰고 멈춥니다. `grilling`(계획
압박 질문)과 `brainstorming`(구현 전 설계 대화)은 같은 시점의 원본이라 `intake`와 한 프로젝트에 함께 고르지 않습니다. `ui-craft-brief`와
`ui-craft-clarify`는 UI 디자인 브리프와 디자인 질문을 맡아 묻는 것이 다릅니다. `ui-craft-brief`의 원래 이름이 `brief`라서
이 Skill의 ID는 `intake`입니다.

`workflow` Skill(2026-12-10)은 `intake`가 만든 확정 브리프를 받아 인수 보고까지 가는 로컬 각색 Skill입니다. 사용자가 이름으로 부를 때만
씁니다. 조각 계획, 조각마다 새 에이전트의 독립 리뷰, 위험에 맞춘 확인, 브리프 옆 한국어 인수 기록을 맡습니다. superpowers의
`writing-plans`, `executing-plans`, `subagent-driven-development`, `requesting-code-review`, `receiving-code-review`,
`verification-before-completion`, `finishing-a-development-branch`, `dispatching-parallel-agents`는 같은 단계(계획·실행·리뷰·완료·마무리)를
맡는 카탈로그 Skill이라 `workflow`와 한 프로젝트에 함께 고르지 않습니다. 특히 superpowers 쪽은 작업마다 커밋하고, 구현을 서브에이전트에 맡기며, 리뷰를 5회까지 돌리고,
마무리에서 병합 선택지를 실행합니다. `workflow`는 한 세션이 직접 쓰고, 새 에이전트는 읽기 조사와 리뷰에만 쓰며, 리뷰는 조각마다 3회까지이고,
git 쓰기는 브리프의 "미리 받은 승인"에 있거나 인수 보고 뒤 소유자가 명시적으로 요청할 때만 합니다. Orca `orchestration`은 Orca 워커, 다른 에이전트(예: Claude에서 Codex),
작업 DAG·결정 게이트를 맡습니다. `workflow`의 독립 리뷰는 같은 호스트의 새 에이전트가 기본이고, 다른 벤더 리뷰는 사용자가 요청할 때
`orchestration`으로 합니다. 리뷰 안의 코드 판단은 `lean-code`, 모듈 경계는 `architecture`가 맡으며, 브리프의 "쓸 Skill"에 이름이 있을 때 부릅니다.

2026-12-12 보강으로 위에서 넓힐 후보로 적은 넘김 문구를 넓혔습니다. `lean-code`, `architecture`, `workflow`는 이제 버그 수정이나
새 동작의 테스트 증거를 `regression-proof`로 넘깁니다. `lean-code`의 의존성 점검은 새 의존성이 필요한지와 라이선스, 업그레이드의
변경 기록, lockfile 변화까지 보고, 알려진 취약점과 공급망 신뢰는 `security-review`로 넘깁니다. `architecture`는 공유 표면의
단계적 제거·교체와 DB 스키마 변경을 맡습니다. 스키마 변경은 배포·롤백 중 함께 도는 옛 앱 버전과 새 앱 버전 사이의 경계로 봅니다.

`api-contract`(2026-12-12 다시 씀)는 HTTP 와이어 계약을 맡습니다. 형태, 하위 호환, 문서에 없지만 클라이언트가 보는 동작, 오류 형식,
재시도돼도 한 번만 일어나는 상태 변경을 봅니다. 원래 멱등인 연산은 키가 필요 없고, 멱등이 아니고 키도 받지 않는 연산은 계약에 재시도가 안전하지
않다고 적으면 됩니다. 오류 형식은 저장소나 그 영역이 이미 쓰는 형식을 따릅니다. 관찰 가능한 동작은 `architecture`도 영향 지도의 표면으로 봅니다. 나눔은 이렇습니다:
HTTP 계약이 무엇을 약속하고 무엇이 깨지는지는 `api-contract`, 같은 저장소의 다른 모듈이나 다른 저장소의 누가 그것에 기대는지(공유 라이브러리, 소비자 저장소)는
`architecture`가 판단합니다. 인증·인가와 신뢰할 수 없는 입력 검증은 `security-review`, 생성기가 소유한 파일은 `generated-code`,
일반 코드 품질은 `lean-code`, 테스트가 변경을 증명하는지는 `regression-proof`가 맡습니다. 넘길 Skill이 없거나 허용되지 않으면
"넘길 곳"에 그렇게 적고, 하지 않은 리뷰를 했다고 쓰지 않습니다. 끝까지 돈 Codex·Pi 호출 시험에서
브랜치의 API 호환을 묻는 요청 둘은 `api-contract`와 함께 `lean-code`를, Pi는 한 번 `architecture`도 읽었습니다. 역할이 다르므로 충돌 규칙은 두지 않습니다.

MyBatis 3개, Redis 2개, MariaDB 2개는 층이 달라서 함께 씁니다.
`vitest`, `react-testing`, `playwright-cli`는 단위·컴포넌트·브라우저로 경계가 나뉩니다.
