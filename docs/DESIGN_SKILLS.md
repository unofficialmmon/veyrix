# Frontend design skill suite

이 문서는 요청된 12개 디자인 프로젝트와 16개 개발 용도 조합의 Veyrix 배포 범위를 기록합니다.
기존 스킬 52개는 변경하지 않았습니다. 새 스킬 119개를 추가했습니다.
카탈로그에는 총 189개 스킬, 14개 명시적 프로필, 194개 선택형 add-on이 있습니다.
이 중 디자인 외 스택 add-on은 [Profiles](PROFILES.md)에서 설명합니다.
최초 스킬 추가에는 add-on 97개가 포함되었습니다. 15개는 용도별 조합이고, 67개는 개별 TypeUI 스타일입니다.
이후 빠진 개별 선택 add-on 50개를 추가했습니다. [개별 선택과 안전한 전환](DESIGN_SELECTION.md)을 참고합니다.
기존 프로젝트의 manifest, source pin, 전역 설정, 사용자 AGENTS 또는 애플리케이션은 변경하지 않습니다.

## 원본 및 배포 범위

| 프로젝트 | 새 스킬 | Veyrix 선택 | 범위 |
| --- | ---: | --- | --- |
| Impeccable | 1 | `impeccable` | 단일 스킬과 모든 포함 playbook/launcher/agent 리소스. 엔진·브라우저·hook 설치는 제외합니다. |
| UI/UX Pro Max | 1 | `ui-ux-pro-max` | 로컬 데이터, 검색 스크립트, 참조 및 upstream 테스트를 포함합니다. |
| Taste Skill | 0 | `design-taste-frontend`, `redesign-existing-projects`; 기존 묶음도 유지 | 기존 `design-taste-frontend`, `redesign-existing-projects`를 재사용합니다. 원본 버전을 자동 교체하지 않습니다. |
| Anthropic Frontend Design | 1 | `frontend-design` | 원본 SKILL과 Apache-2.0 LICENSE.txt를 보존합니다. |
| Make Interfaces Feel Better | 1 | `interface-polish` | `make-interfaces-feel-better`와 전체 세부 참조를 포함합니다. |
| UI Skills | 8 | `ui-skills`, `ui-skills-router` | 로컬 스킬 7개와 외부 CLI용 선택 라우터 1개입니다. 원격 registry 전체를 설치한 것은 아닙니다. |
| Vercel | 1 | `react-native`, 기존 React/Composition/Web 참조 | `vercel-react-native-skills`를 추가합니다. 기존 3개 참조는 보존합니다. |
| UI Craft | 29 | `ui-craft`, `ui-craft-themes`, `ui-craft-commands` | core 1개, 테마 3개, 명령 lens 25개입니다. CLI·MCP·hook·검토 에이전트 실행 환경은 설치하지 않습니다. |
| Superdesign | 1 | `superdesign` | 스킬 및 전체 참조입니다. 인증된 외부 CLI/서비스는 별도로 준비해야 합니다. |
| gstack Design Review | 2 | `gstack-design-review` | 실제 화면 검토와 계획 검토 스킬입니다. gstack harness 전체는 제외합니다. |
| TypeUI / Awesome Design Skills | 67 | `typeui-<style>` | 각 스타일의 SKILL.md와 DESIGN.md를 전부 보존합니다. 한 화면에 사용할 스타일을 명시적으로 선택합니다. |
| unslop-ui | 1 | `unslop-ui` | 원본 이름 `no-ai-slop`을 유지합니다. root TELLS.md도 출처를 기록하여 함께 복사합니다. |
| Emil | 1 | `emil-design-eng`, `animate`, `review-animations`, `mobile-web`, `expo-motion` | `animate-expo`를 추가합니다. 기존 Emil 4개는 변경하지 않습니다. |
| Google Stitch | 5 | `stitch-design`, `design-stitch` | taste, generate, React 변환과 generate의 manage-design-system/enhance-prompt 동반 참조를 포함합니다. |

## 16개 용도별 조합

화살표는 권장 작업 순서입니다. Veyrix가 스킬을 자동 실행하거나 순서를 강제하지 않습니다.
add-on은 필요한 스킬을 사용 가능한 상태로 배포합니다. 실제 작업에서는 필요한 본문만 읽습니다.
정렬된 `roles` 배열은 실행 순서가 아닙니다. 아래 순서는 `catalog/design-workflows.json`에 보존합니다.

| 용도 | add-on | 권장 순서 | 명시적으로 수락할 제한 |
| --- | --- | --- | --- |
| 랜딩페이지·마케팅 | `design-landing` | `design-taste-frontend` → `emil-design-eng` → `impeccable` | `impeccable` |
| 포트폴리오·브랜드 | `design-portfolio` | `frontend-design` 또는 `design-taste-frontend` → `emil-design-eng` → `impeccable` | `impeccable` |
| 기업 홈페이지·콘텐츠 | `design-content` | `frontend-design` → `impeccable` → `web-design-guidelines` | `impeccable` |
| SaaS·일반 웹앱 | `design-saas` | `ui-ux-pro-max` → `impeccable` → `web-design-guidelines` | `impeccable` |
| 관리자·ERP·CRM | `design-admin` | `ui-ux-pro-max` → `impeccable` → `web-design-guidelines` | `impeccable` |
| 통계·분석 대시보드 | `design-dashboard` | `ui-ux-pro-max` → `impeccable` → `web-design-guidelines` | `impeccable` |
| 쇼핑몰·결제 | `design-commerce` | `ui-ux-pro-max` → `impeccable` → `web-design-guidelines` | `impeccable` |
| 회원가입·예약·입력 폼 | `design-forms` | `impeccable` → `ui-ux-pro-max` → `web-design-guidelines` | `impeccable` |
| 모바일 웹·PWA | `design-mobile-web` | `ui-ux-pro-max` → `mobile-native` → `web-design-guidelines` | 없음 |
| React Native·Expo | `design-react-native` | `ui-ux-pro-max` → `animate-expo` → `vercel-react-native-skills` | `vercel-react-native-skills` |
| 기존 웹사이트 리디자인 | `design-redesign` | `impeccable` → `redesign-existing-projects` (선택) → `web-design-guidelines` | `impeccable` |
| 디자인 시스템·컴포넌트 | `design-system` | `ui-ux-pro-max` → `vercel-composition-patterns` → `impeccable` | `impeccable` |
| 애니메이션 집중 개선 | `design-motion` | `animate` → `review-animations` → `web-design-guidelines` | 없음 |
| Google Stitch 활용 | `design-stitch` | `taste-design` → `stitch-generate-design` → `stitch-react-components` → `impeccable` | `impeccable`, `stitch-enhance-prompt`, `stitch-generate-design`, `stitch-manage-design-system`, `stitch-react-components` |
| 기존 React/Next.js 품질 개선 | `design-react-quality` | `vercel-react-best-practices` → `impeccable audit` → `web-design-guidelines` | `impeccable` |
| Penpot 편집형 모바일 시안 | `design-penpot` | `penpot-foundations` → `penpot-anti-slop` (옵트인) → `penpot-build-screen` → `penpot-anti-slop` (검토) | `penpot-foundations`, `penpot-build-screen`, `penpot-anti-slop` |

`design-saas`, `design-admin`, `design-dashboard`, `design-commerce`, `design-forms`는
같은 스킬 3개(`impeccable`, `ui-ux-pro-max`, `web-design-guidelines`)를 배포합니다.
다섯 add-on의 차이는 위 표의 권장 순서와 용도 이름뿐입니다. 하나만 선택합니다.
둘 이상을 선택해도 배포 결과는 같습니다. 기존 선택을 유지하기 위해 구성을 바꾸지 않습니다.
`design-landing`과 `design-portfolio`는 방향 스킬을 둘 이상 담습니다. 방향 스킬 하나만 원하면
`design-landing-core` 또는 `design-portfolio-core`를 고릅니다. 역할별 선택 기준과 충돌 경고는
[목적이 겹치는 스킬 고르기](SKILL_OVERLAP.md)를 참고합니다.

묶음은 선택된 모든 스킬을 배포합니다. "또는"과 "선택"은 작업 시 사용 기준이지 설치 제외 기능이 아닙니다.
Taste를 배포하지 않으려면 [개별 add-on](DESIGN_SELECTION.md)으로 묶음을 대체합니다.
포트폴리오 조합에서는 Frontend Design과 Taste 중 하나를 아트 디렉션의 주 기준으로 선택합니다.
리디자인 조합의 Taste 스킬은 승인된 리디자인에서만 사용합니다. 단순 polish에 전체 재설계를 적용하지 않습니다.
Stitch 조합은 generate-design이 참조하는 두 동반 스킬을 명시적으로 포함합니다.
런타임이 없는 검증 단계는 blocked 또는 NOT_RUN으로 보고합니다. 비슷한 도구의 결과를 원래 도구 실행 결과로 바꾸어 부르지 않습니다.

## 사용 예시

먼저 `veyrix addons`와 이 문서의 제한을 확인합니다. 아래 SHA는 검토한 **전체 Veyrix commit SHA**로 교체합니다.
스킬별 upstream SHA를 `--ref`에 넣지 않습니다. 기존 프로젝트는 현재 source pin을 유지하므로 새 add-on을 쓰기 전에 검토한 Veyrix pin으로 명시적으로 업데이트해야 합니다.

### 새 Pi 랜딩페이지 프로젝트

```sh
veyrix init --target pi --profile frontend-web \
  --addon design-landing --accept-limitations impeccable \
  --ref <FULL_REVIEWED_VEYRIX_SHA> --dry-run
```

검토 후 같은 명령에서 `--dry-run`만 제거합니다. Veyrix는 Impeccable engine 설치를 수행하지 않습니다.

### 기존 React/Vite 기반 관리자 화면

```sh
veyrix init --target pi --profile react-vite \
  --addon design-admin --accept-limitations impeccable \
  --ref <FULL_REVIEWED_VEYRIX_SHA> --dry-run
```

`init`은 새 Veyrix 관리 프로젝트 예시입니다. 이미 관리 중이면 manifest의 add-on을 수정하고 `sync --dry-run`으로 확인합니다.

### React Native / Expo

```sh
veyrix init --target pi --profile react-native-expo \
  --addon design-react-native --accept-limitations vercel-react-native-skills \
  --ref <FULL_REVIEWED_VEYRIX_SHA> --dry-run
```

새 `react-native-expo` 기본 프로필은 UI/UX와 Expo 모션 스킬만 선택합니다.
조건부 Vercel 스킬은 위 add-on과 명시적 수락으로 추가합니다. Expo나 네이티브 의존성을 설치하는 명령이 아닙니다.

### TypeUI 스타일 하나 선택

```sh
veyrix init --target pi --profile frontend-web --addon typeui-editorial \
  --ref <FULL_REVIEWED_VEYRIX_SHA> --dry-run
```

`frontend-web`은 프레임워크를 추정하지 않는 새 디자인 프로필입니다. 기존 스택 프로필을 그대로 사용해도 됩니다.
기존 OpenCode/OMO 대상은 `--target opencode-omo`를 명시합니다. Pi를 선택하면 OMO 파일은 생성하거나 편집하지 않습니다.

## 이름 충돌과 원본 보존

새 스킬 15개는 upstream entrypoint를 그대로 배포합니다. 104개는 명확히 표시된 Veyrix namespace/host adapter를 사용합니다.
adapter의 `SKILL.md`는 Veyrix 작성 파일입니다. upstream의 원래 `SKILL.md`는 동일한 바이트의 `UPSTREAM_SKILL.md`로 보존합니다.
나머지 upstream 리소스 경로와 바이트는 유지합니다. 원본 이름과 Git blob, 원본 폴더 Git tree, 전체 commit, 보충 파일 출처는 `catalog/additions.json`의 `intake`에 기록합니다.
원래 경로·mode·blob 목록으로 Git tree를 재구성하여 기록된 upstream tree SHA와 비교합니다. 리소스를 삭제하고 배포 해시만 다시 계산해서 원본인 것처럼 통과시킬 수 없습니다.

| 원본 이름 | Veyrix 이름/처리 |
| --- | --- |
| TypeUI `impeccable` | `typeui-impeccable`. pbakaus Impeccable과 별개입니다. |
| TypeUI `shadcn` | `typeui-shadcn`. 기존 shadcn-ui 스킬과 별개입니다. |
| UI Craft `animate` 및 generic 명령 | `ui-craft-animate` 등. 기존 Emil `animate`를 덮어쓰지 않습니다. |
| gstack `design-review`, `plan-design-review` | `gstack-design-review`, `gstack-plan-design-review`. 다른 검토 도구와 구분합니다. |
| Stitch `stitch::generate-design`, `stitch::react-components` | `stitch-generate-design`, `stitch-react-components`. 원본 identity는 보존 파일에 남깁니다. |
| UI/UX Pro Max `CLAUDE_PLUGIN_ROOT` 경로 | 배포된 스킬의 절대 경로에서 `scripts/search.py`를 찾습니다. 원본 명령은 수정하지 않고 adapter가 host 경로를 안내합니다. |

UI Craft 명령의 공유 `references/` 경로는 함께 선택한 `ui-craft/references/`를 사용합니다.
기존에 별도 설치된 같은 ID의 스킬은 Veyrix가 자동 인수하지 않습니다. 전역/추가 스킬 root도 실제 host inventory로 확인해야 합니다.

## 외부 실행 환경과 제한

조건부 상태를 수락하는 것은 도구 설치·외부 전송·비용 발생·원격 실행 허가가 아닙니다.
Veyrix는 스킬 파일만 배포합니다. 실제 도구 실행은 프로젝트 권한과 별도의 검토를 따라야 합니다.

- Impeccable: launcher는 첫 실행에 사용자 홈으로 엔진을 다운로드할 수 있습니다. engine/live/detector/hooks는 설치하거나 실행하지 않았습니다. 미설치 시 upstream이 명시한 guidance-only fallback만 사용합니다.
- Superdesign, Stitch, UI Skills router, gstack: 외부 CLI·계정·서비스·MCP·브라우저 또는 harness가 필요합니다. 로그인, 업로드, registry 설치, onboarding, telemetry, 자동 commit/ship은 이 추가 작업의 범위가 아닙니다.
- UI Craft finalize/sddesign: 실제 CLI/MCP/검토 에이전트 기반 gate 실행 증거는 없습니다. 선택한 파일을 읽을 수 있다는 사실을 gate 통과로 보고하지 않습니다.
- Vercel React Native: upstream SKILL은 MIT를 선언하지만 검토한 tree에는 독립 LICENSE 파일이 없습니다. `LICENSE.source.txt`는 기존 Veyrix의 **선언 근거**이며 upstream 라이선스 원문이 아닙니다. 재배포 요건은 별도로 확인해야 합니다.
- 모든 스킬: 파일 복사, 정적 해시 및 CLI 테스트는 디자인 결과·접근성·실기기 성능의 증거가 아닙니다. 실행권한 bit를 포함한 host 실행 환경도 별도로 확인합니다. 사용자 디자인 시스템과 접근성 조건이 스타일 취향보다 우선합니다.

## 고정된 새 upstream 출처

| 저장소 | 검토한 전체 commit SHA | 스킬 수 |
| --- | --- | --- |
| anthropics/skills | `dbd4588f9e1033efb41dad4bef2f7947c8993d44` | 1 |
| bergside/awesome-design-skills | `f631a09b4fcc0166f2e2c1a8c81906ef680c57e8` | 67 |
| claudiusararu/unslop-ui-skill | `f954aaf0d21c47d66bfc318b1aab904cf650c109` | 1 |
| educlopez/ui-craft | `eb88d0a9ad63d7fc8bb3d61720b7010c2cb212c8` | 29 |
| emilkowalski/skills | `2d228630ba1446365f614a108cb8252f1feda202` | 1 |
| garrytan/gstack | `d258bcffb0cb7bda5f133f3e957f932d816d282f` | 2 |
| google-labs-code/stitch-skills | `0337446dadde6f8c94210444e2aa9d546126480f` | 5 |
| ibelick/ui-skills | `747a47fdb6b405e5cbf268f7c410123930455157` | 8 |
| jakubkrehel/make-interfaces-feel-better | `35545ea1512ad59fa463e6b1f95ca9c052981fe6` | 1 |
| nextlevelbuilder/ui-ux-pro-max-skill | `56ea9cf174ed86786187daa9de0e6247cb0747e4` | 1 |
| pbakaus/impeccable | `08d5b470495d242ca0470f4aeae1956c3a074f83` | 1 |
| superdesigndev/superdesign-skill | `f9f05cd988c247dce6c072eaf9ac6b162f2ffc4b` | 1 |
| vercel-labs/agent-skills | `063bee94c3f4df8453406c830b0a7df0f2860278` | 1 |

재사용한 Taste·Emil·Vercel 스킬의 이전 출처와 바이트는 기존 `catalog/skills.json`을 유지합니다.
원본 라이선스·NOTICE 및 외부 TELLS.md 보충 파일도 개별 blob과 실제 출처를 기록합니다.
새 upstream repository 전체, 브라우저 실행 파일, 모델 제공자, 전역 설정 또는 application dependency를 통째로 설치한 것은 아닙니다.

## 67개 TypeUI 선택지

`typeui-agentic`
`typeui-ant`
`typeui-artistic`
`typeui-basic`
`typeui-bento`
`typeui-bold`
`typeui-brutalism`
`typeui-cafe`
`typeui-claude`
`typeui-claymorphism`
`typeui-clean`
`typeui-codex`
`typeui-colorful`
`typeui-contemporary`
`typeui-corporate`
`typeui-cosmic`
`typeui-creative`
`typeui-dithered`
`typeui-doodle`
`typeui-dramatic`
`typeui-editorial`
`typeui-enterprise`
`typeui-expressive`
`typeui-fantasy`
`typeui-fiction`
`typeui-flat`
`typeui-friendly`
`typeui-futuristic`
`typeui-geometric`
`typeui-glassmorphism`
`typeui-gradient`
`typeui-immersive`
`typeui-impeccable`
`typeui-levels`
`typeui-lingo`
`typeui-material`
`typeui-matrix`
`typeui-minimal`
`typeui-modern`
`typeui-mono`
`typeui-neobrutalism`
`typeui-neon`
`typeui-neumorphism`
`typeui-pacman`
`typeui-paper`
`typeui-perspective`
`typeui-power`
`typeui-premium`
`typeui-professional`
`typeui-pulse`
`typeui-refined`
`typeui-retro`
`typeui-riso`
`typeui-roku`
`typeui-sega`
`typeui-shadcn`
`typeui-sketch`
`typeui-skeumorphism`
`typeui-sleek`
`typeui-spacious`
`typeui-square`
`typeui-stitch`
`typeui-storytelling`
`typeui-terracotta`
`typeui-tetris`
`typeui-vibrant`
`typeui-vintage`

## 검증 경계

```sh
python3 tools/check_catalog.py
PYTHONPATH=src python3 -m unittest discover -s tests -v
```

검사는 완전한 파일 inventory, source blob/tree identity, 라이선스/보충 출처, 충돌 방지용 이름, 명시적 동반 선택, 16개 조합의 selection/acceptance 일치를 확인합니다.
통합 테스트는 폐기 가능한 로컬 Git 저장소에서 16개 조합을 Pi와 legacy 양쪽 대상으로 배포하고, 파일 바이트·offline NOOP·audit·사용자 파일 보존·조건부 차단을 확인합니다.
원본 스크립트와 upstream 테스트는 실행하지 않습니다. 실제 Pi/OpenCode 로딩, 브라우저 QA, cloud generation, 디자인 결과, 모바일 실기기 테스트는 **NOT_RUN**입니다.

## Non-executable distribution

All new Skill resources are distributed as mode `100644`. Original Git modes
remain recorded in `intake.upstream_files` for source-tree reconstruction. The
resource bytes are unchanged. This matches Veyrix's existing source-type boundary;
no CLI runtime or executable-source exception was introduced. Script execution,
including interpreter invocation, remains a separate reviewed project action.

## 2026-11-13 curated incremental intake

원래 119개 디자인 스킬 출처는 그대로 유지했습니다. 신규 추가한 4개는 Penpot AI Kit의 `penpot-foundations`, `penpot-build-screen`, `penpot-anti-slop` (CC BY 4.0), product-on-purpose/pm-skills의 `discover-competitive-analysis` (Apache 2.0)입니다. 공개 저장소 원본 트리와 각 파일 blob을 기록하고, Penpot의 원본 `shared/` 참조 파일을 별도의 출처 증빙과 함께 각 Skill에 보충했습니다. Penpot MCP, 로그인, 브라우저 플러그인과 화면 품질 검증 실행은 Veyrix의 배포 범위에 포함되지 않습니다. [상세 설명](FREE_DESIGN_RESEARCH_SKILLS.md).
