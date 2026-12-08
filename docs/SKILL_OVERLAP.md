# 목적이 겹치는 스킬 고르기

> **참고 (2026-12-01):** 제거된 v1 CLI 기준으로 쓴 기록입니다. v1의 프로필과 add-on은 키트(`kits/`)와 개별 Skill로 바뀌었고 `veyrix2`에서 고릅니다. 아래 카탈로그 내용은 그대로 유효합니다.

이 문서는 목적이 겹치는 스킬을 함께 고를 때의 기준을 기록합니다.
겹침은 삭제가 아니라 충돌 규칙과 선택 기준으로 다룹니다.
삭제는 가치가 낮은 묶음 전체에만 적용합니다. 기준은
[카탈로그 삭제 정책](CATALOG.md#removed-skills-2026-11-28)을 따릅니다.

## 원칙: 역할마다 하나

프론트엔드 스킬은 목적이 많이 겹칩니다. 겹침 자체는 문제가 아닙니다.
문제는 같은 역할의 스킬 두 개가 서로 다른 규칙을 주는 경우입니다.
아래 표의 역할마다 주 스킬을 하나만 고릅니다.

| 역할 | 같은 역할의 스킬 | 메모 |
| --- | --- | --- |
| 방향·기준 | `frontend-design`, `design-taste-frontend`, `impeccable`, `ui-craft`, `ui-ux-pro-max` | 시각 방향과 금지 규칙을 정합니다. 둘 이상이면 규칙이 경쟁합니다. |
| 점검 | `web-design-guidelines`, `improve-ui`, `gstack-design-review`, `fixing-accessibility` | `improve-ui`는 제품 소스를 바꾸지 않는 계획 작성용입니다. |
| 다듬기 | `emil-design-eng`, `make-interfaces-feel-better`, `baseline-ui`, `no-ai-slop` | 컴포넌트 세부와 AI 티 제거입니다. |
| 리디자인 | `redesign-existing-projects`, `ui-craft-redesign`, `impeccable` | 기존 화면 개선입니다. |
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
| `impeccable-vs-ui-craft` | `impeccable` | `ui-craft` | 두 스킬 모두 디자인 명령 체계 전체를 제공합니다. UI Craft 렌즈 16개가 Impeccable 명령과 이름이 같습니다. |
| `no-ai-slop-vs-inter-defaults` | `no-ai-slop` | `ui-craft`, Inter를 지정한 TypeUI 12개 | `no-ai-slop`은 Inter·Geist를 금지합니다. 다른 쪽은 Inter를 권하거나 지정합니다. |
| `design-md-generators` | `create-design-md` | `taste-design` | 같은 DESIGN.md를 서로 다른 구조로 작성합니다. |
| `superpowers-plan-execution-modes` | `executing-plans` | `subagent-driven-development` | 같은 계획에 현재 세션 실행과 태스크별 위임을 섞지 않습니다. 둘을 선택해도 배포는 막지 않습니다. |
| `code-simplifier-pair` | `code-simplification` | `code-simplifier` | Addy의 절차는 Anthropic 에이전트를 바탕으로 합니다. 한 편집에는 하나만 씁니다. |
| `completion-verification-criteria` | `engineering-quality` | `verification-before-completion` | 둘 다 완료 판정 기준을 정합니다. 프로젝트마다 하나를 고릅니다. |

아래 두 조합은 `catalog/conflicts.json`에 기록하지 않습니다. `mermaid-diagrams`와 `slide-design`은 `veyrix2 library add`로 등록한 Skill이라 큐레이션 카탈로그 규칙의 대상이 아닙니다. 고를 때 직접 확인합니다.

- `documd-visuals`와 `mermaid-diagrams`: 같은 Markdown 도표에 서로 다른 문법을 요구합니다. 최종 뷰어에 맞춰 하나를 고릅니다.
- `slide-design`과 `baoyu-slide-deck`: 전자는 발표자가 있는 슬라이드, 후자는 발표자 없이 읽는 이미지 덱에 맞춥니다.

[문서·발표 Skill 선택표](DOCUMENT_SKILLS.md)에는 파일 형식별 선택 기준과 보류 사유가 있습니다.

v1 CLI는 양쪽에서 하나 이상씩 선택되면 경고했습니다(배포는 막지 않음). `veyrix2`는 이 파일을 읽지 않으므로
고를 때 이 표를 직접 확인합니다. `tools/check_catalog.py`는 규칙의 형식, 알려진 ID, 정렬, 양쪽이 겹치지 않음을 검사합니다.

Superpowers의 검토·완료 확인·테스트 지침이 프로젝트 규칙과 겹칠 때의 선택 기준은 [도입 문서](SUPERPOWERS_SKILLS.md#겹칠-때-선택하는-기준)를 참고합니다.

## 방향 스킬이 둘인 기존 묶음

| 기존 add-on | 방향 스킬 | 대안 add-on | 대안 구성 |
| --- | --- | --- | --- |
| `design-landing` | `design-taste-frontend`, `impeccable` | `design-landing-core` | `design-taste-frontend` + `emil-design-eng` |
| `design-portfolio` | `frontend-design`, `design-taste-frontend`, `impeccable` | `design-portfolio-core` | `frontend-design` + `emil-design-eng` |

v1의 묶음 add-on은 v2 키트로 옮기지 않았습니다. `veyrix2`에서는 대안 구성의 Skill을 개별로 고릅니다.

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

## 코드 주석

- **핵심 — 작성·정리:** `writing-code-comments`로 주석을 남길 이유가 있는지 판단합니다. 필요한 주석은 `comment-strategist`로 계약·제약을 어디까지 설명할지 정합니다. 기존 주석을 일괄 정리하는 요청이면 `awesome-code-cleanup`을 사용하되 코드 동작은 바꾸지 않습니다.
- **핵심 — 문장:** 한국어 번역투는 `humanizer-ko`, 프로젝트 용어·문체 통일은 `style-guide`, 명확성과 간결성은 `writing-clearly-and-concisely`를 고릅니다. 윤문으로 조건·수치·식별자의 의미를 바꾸지 않습니다.
- **최종 검증:** `comment-analyzer`로 변경된 주석을 실제 구현과 대조합니다. 틀리거나 근거가 없는 설명은 위치와 수정 제안만 보고합니다.

역할 구분은 선택 기준입니다. 일곱 스킬을 자동으로 활성화하거나 순서대로 실행하지 않습니다.

## TypeUI 스타일 계열

TypeUI add-on 67개는 각각 스타일 하나의 짧은 DESIGN.md(약 1.5KB)를 담습니다.
같은 틀에 색과 폰트 값만 다르므로 스타일끼리 문장 유사도가 높습니다.
프로젝트당 하나만 고릅니다. 아래 계열은 Veyrix의 탐색용 분류이며 upstream 분류가 아닙니다.

| 계열 | `typeui-` 뒤의 이름 |
| --- | --- |
| 미니멀·뉴트럴 | `bento`, `clean`, `codex`, `contemporary`, `flat`, `geometric`, `minimal`, `modern`, `refined`, `shadcn`, `sleek`, `spacious`, `square` |
| 비즈니스·데이터 | `agentic`, `ant`, `corporate`, `enterprise`, `levels`, `material`, `professional`, `roku`, `stitch` |
| 에디토리얼·인쇄 | `basic`, `cafe`, `claude`, `editorial`, `impeccable`, `paper`, `riso`, `terracotta` |
| 프리미엄·임팩트 | `artistic`, `bold`, `dramatic`, `immersive`, `perspective`, `power`, `premium`, `storytelling` |
| 컬러풀·플레이풀 | `colorful`, `creative`, `doodle`, `expressive`, `fiction`, `friendly`, `gradient`, `lingo`, `pulse`, `sketch`, `vibrant` |
| 질감·입체 | `claymorphism`, `glassmorphism`, `neumorphism`, `skeumorphism` |
| 브루탈리즘 | `brutalism`, `neobrutalism` |
| 레트로·게임 | `dithered`, `fantasy`, `pacman`, `retro`, `sega`, `tetris`, `vintage` |
| 사이버·다크테크 | `cosmic`, `futuristic`, `matrix`, `mono`, `neon` |

일부 이름은 제품이나 브랜드에서 영감을 받은 upstream 이름입니다. 해당 회사와의 관계를 뜻하지 않습니다.
`typeui-impeccable`은 `impeccable` 스킬이 아니라 스타일 프리셋입니다.
기존 계열과 값만 다른 스타일은 더 추가하지 않습니다. 새 스타일은 새 계열이거나 명시적으로 요청된 경우에만 검토합니다.

## 백엔드·모바일 우선순위

이 영역의 겹침은 작고 대부분 보완 관계입니다. 겹치는 부분만 우선순위를 정합니다.

| 상황 | 함께 선택 | 겹칠 때 우선 |
| --- | --- | --- |
| Kotlin + JPA | `jpa`(`jpa-patterns`) + `kotlin-backend-jpa-entity-mapping` | 엔티티 클래스 형태, `equals`/`hashCode`, ID 모델링은 `kotlin-backend-jpa-entity-mapping` |
| Kotlin + Spring 프록시 | `kotlin-spring-proxy-compatibility` | JPA 엔티티 open/no-arg 요구는 위 JPA 스킬과 같은 방향입니다. |
| Android Compose 성능 | `kotlin-kmp` 프로필 + `jetpack-compose-performance` | Android 대상 성능 판단은 `jetpack-compose-performance` |
| Android 화면 이동 | `navigation-3` | Navigation 3을 채택한 프로젝트에서 `compose-multiplatform-patterns`의 일반 navigation 설명보다 우선 |

단순함 관련 스킬은 쓰는 시점이 다릅니다.

| 스킬 | 쓰는 시점 | 켜는 방법 |
| --- | --- | --- |
| `ponytail` | 세션 전체(말투 포함) | `spring-maven` 키트, 또는 개별 선택 |
| `code-simplification`, `code-simplifier` | 동작하는 코드 정리 | 개별 선택 |

2026-12-08에 로컬 파일럿 `plain-code`를 카탈로그에서 지우고 `spring-maven` 키트의 구현 지침을
`ponytail`로 바꿨습니다. 파일럿 평가는 실행하지 않았습니다. 실제 프로젝트에서 과설계가 반복되어 사용자가
결정했습니다. `ponytail`의 "기존 구조를 유지한다"는 문장은 전역 기준의 Simplicity 규칙("기존 복잡도를
따라 하지 않는다")이 우선합니다. 두 정리 스킬 조합은 `catalog/conflicts.json`에 규칙으로 기록되어 있습니다.

리뷰 계열(`engineering-quality`의 change-review, `requesting-code-review`, `receiving-code-review`,
`ponytail-review`, `security-review`)과 `test-driven-development`/`regression-proof`는 쓰는 시점과
질문이 달라 충돌 규칙을 두지 않습니다. 프로젝트의 기존 리뷰·테스트 절차를 우선합니다.

MyBatis 3개, Redis 2개, MariaDB 2개는 층이 달라서 함께 씁니다.
`vitest`, `react-testing`, `playwright-cli`는 단위·컴포넌트·브라우저로 경계가 나뉩니다.
Penpot 스킬 3개의 같은 `shared/` 파일은 스킬마다 완전한 사본을 두려는 의도된 중복입니다.
