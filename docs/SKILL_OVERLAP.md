# 목적이 겹치는 스킬 고르기

이 문서는 목적이 겹치는 스킬을 함께 고를 때의 기준을 기록합니다.
겹침은 삭제가 아니라 충돌 규칙과 선택 기준으로 다룹니다.
삭제는 가치가 낮은 묶음 전체에만 적용합니다. 기준과 기존 manifest 처리 방법은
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

## 충돌 규칙과 CLI 경고

`catalog/conflicts.json`은 서로 반대되는 지시를 주는 조합을 기록합니다.

| 규칙 ID | 한쪽 | 다른 쪽 | 이유 |
| --- | --- | --- | --- |
| `impeccable-vs-ui-craft` | `impeccable` | `ui-craft` | 두 스킬 모두 디자인 명령 체계 전체를 제공합니다. UI Craft 렌즈 16개가 Impeccable 명령과 이름이 같습니다. |
| `no-ai-slop-vs-inter-defaults` | `no-ai-slop` | `ui-craft`, Inter를 지정한 TypeUI 12개 | `no-ai-slop`은 Inter·Geist를 금지합니다. 다른 쪽은 Inter를 권하거나 지정합니다. |
| `design-md-generators` | `create-design-md` | `taste-design` | 같은 DESIGN.md를 서로 다른 구조로 작성합니다. |
| `superpowers-plan-execution-modes` | `executing-plans` | `subagent-driven-development` | 같은 계획에 현재 세션 실행과 태스크별 위임을 섞지 않습니다. 둘을 선택해도 배포는 막지 않습니다. |
| `code-simplifier-pair` | `code-simplification` | `code-simplifier` | Addy의 절차는 Anthropic 에이전트를 바탕으로 합니다. 한 편집에는 하나만 씁니다. |
| `completion-verification-criteria` | `engineering-quality` | `verification-before-completion` | 둘 다 완료 판정 기준을 정합니다. 프로젝트마다 하나를 고릅니다. |
| `plain-code-vs-ponytail` | `plain-code` | `ponytail` | 둘 다 새 코드 작성 방식을 지시합니다. 하나를 주 구현 지침으로 정합니다. |

양쪽에서 하나 이상씩 선택되면 `init`, `sync`, `update`, `audit`가 경고합니다.
경고는 출력의 `notes`와 `conflicts` 필드에 나옵니다. `info`도 `conflicts`를 보여줍니다.

- 경고는 배포를 막지 않습니다. 종료 코드와 audit 결과도 바뀌지 않습니다.
- 경고는 lock에 기록하지 않습니다. 따라서 기존 프로젝트의 일반 `sync`는 계속 `NOOP`입니다.
- 규칙은 고정된 source pin의 파일에서 읽습니다. 이 파일이 없는 예전 pin에서는 경고가 없습니다.
- Veyrix는 스택이나 의도를 추정하지 않습니다. 기록된 조합만 확인합니다.
- `tools/check_catalog.py`는 어떤 프로필이나 add-on 하나도 충돌 조합을 포함하지 않는지 검사합니다.

Superpowers의 검토·완료 확인·테스트 지침이 프로젝트 규칙과 겹칠 때의 선택 기준은 [도입 문서](SUPERPOWERS_SKILLS.md#겹칠-때-선택하는-기준)를 참고합니다.

## 방향 스킬이 둘인 기존 묶음

| 기존 add-on | 방향 스킬 | 대안 add-on | 대안 구성 |
| --- | --- | --- | --- |
| `design-landing` | `design-taste-frontend`, `impeccable` | `design-landing-core` | `design-taste-frontend` + `emil-design-eng` |
| `design-portfolio` | `frontend-design`, `design-taste-frontend`, `impeccable` | `design-portfolio-core` | `frontend-design` + `emil-design-eng` |

대안 add-on은 조건부 스킬이 없으므로 `accept_limitations`가 필요 없습니다.
기존 묶음은 호환을 위해 그대로 둡니다. 바꾸려면 manifest에서 기존 묶음을 빼고 대안을 넣습니다.
add-on 하나를 추가해도 다른 add-on이 고른 스킬은 빠지지 않습니다.

## 글쓰기

글쓰기 add-on도 역할마다 하나를 고릅니다. 충돌 규칙은 추가하지 않았습니다.
서로 반대되는 지시는 확인하지 못했고, 지시가 겹칠 뿐입니다.

| 역할 | 스킬 | 메모 |
| --- | --- | --- |
| 일반 산문 다듬기 | `humanizer`, `writing-clearly-and-concisely` | 둘 다 Wikipedia의 AI 글 패턴을 근거로 씁니다. 하나만 고릅니다. |
| 마케팅 문구 | `copywriting`, `copy-editing` | 새 문구 작성과 기존 문구 편집으로 나뉩니다. 함께 써도 됩니다. |
| 쉬운 영어 문서 | `simple-english` | 영어 문서용입니다. 채팅 답변 형식에도 영향을 줍니다. |

`copywriting`과 `copy-editing`도 AI 티 제거 규칙을 담습니다. 마케팅 문구에는 이 둘을 쓰고,
일반 산문 다듬기 스킬을 같은 문서에 겹쳐 쓰지 않습니다.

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
| `plain-code` | 구현 전 구조 선택 | `java-spring-maven` 기본 선택(파일럿) |
| `ponytail` | 세션 전체(말투 포함) | 사용자가 세션 모드로 켬 |
| `code-simplification`, `code-simplifier` | 동작하는 코드 정리 | add-on |

`plain-code`와 `ponytail`을 함께 고르면 구현 지침이 겹칩니다. 둘 중 하나를 주 지침으로 정합니다.
CLI는 이 조합과 두 simplifier 조합을 `notes`/`conflicts`로 경고합니다.

리뷰 계열(`engineering-quality`의 change-review, `requesting-code-review`, `receiving-code-review`,
`ponytail-review`, `security-review`)과 `test-driven-development`/`regression-proof`는 쓰는 시점과
질문이 달라 충돌 규칙을 두지 않습니다. 프로젝트의 기존 리뷰·테스트 절차를 우선합니다.

MyBatis 3개, Redis 2개, MariaDB 2개는 층이 달라서 함께 씁니다.
`vitest`, `react-testing`, `playwright-cli`는 단위·컴포넌트·브라우저로 경계가 나뉩니다.
Penpot 스킬 3개의 같은 `shared/` 파일은 스킬마다 완전한 사본을 두려는 의도된 중복입니다.
