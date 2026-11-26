# 디자인 스킬을 개별 선택하기

## 묶음은 선택 사항입니다

`emil-design-eng`는 Taste에 의존하지 않습니다. 이전에는 이 스킬을 선택하는
add-on이 `frontend-craft`, `design-landing`, `design-portfolio` 묶음뿐이었습니다.
이제 `--addon emil-design-eng`로 해당 스킬만 추가할 수 있습니다.
`animate`, `review-animations`, Taste 두 스킬, Vercel 참조도 독립적으로 선택합니다.

이 변경은 빠진 최소 선택 add-on 50개를 추가했습니다. 기존 123개 add-on,
14개 프로필, 171개 스킬의 내용과 기존 15개 조합은 변경하지 않았습니다.
당시 전체 add-on 수는 173개였습니다. 현재 수는 [README](../README.md#catalog-and-quality)를
기준으로 합니다. 기존 프로젝트의 선택을 자동으로 옮기지 않습니다.

`catalog/design-selectors.json`은 디자인 스킬 133개의 최소 add-on을 기록합니다.
103개는 스킬 하나만 선택합니다. 나머지 30개는 문서화된 필수 동반 스킬만 함께
선택합니다. UI Craft lens/테마는 공유 참조를 가진 `ui-craft`가 필요합니다.
`stitch-generate-design`은 `stitch-manage-design-system`과
`stitch-enhance-prompt`를 필요로 합니다. 이 의존성을 제거해 불완전한 스킬로
표시하지 않습니다. CLI가 의존성을 추정하거나 자동 설치하는 것은 아닙니다.

기존 add-on의 이름과 의미는 유지합니다. 예를 들어 `gstack-design-review`는
여전히 화면 검토와 계획 검토를 묶습니다. 화면 검토만 선택할 때는
`gstack-design-review-only`, 계획 검토만 선택할 때는 `gstack-plan-design-review`를
사용합니다. `mobile-web`, `expo-motion`, `interface-polish`, `react-native` 등
이미 하나의 스킬을 선택하던 별칭도 계속 사용합니다.

**개별 add-on은 기본 프로필에 더해집니다.** 기존 프로필이나 다른 묶음이 Taste를
선택하면 개별 add-on을 추가해도 Taste가 제외되지 않습니다. 원치 않는 묶음을
manifest에서 교체해야 합니다. 배포된 폴더만 삭제하면 다음 sync에서 다시
복원될 수 있습니다. 개별 선택은 런타임에서 스킬을 강제로 로드한다는 뜻도 아닙니다.

## 새 프로젝트: Taste 없이 Emil과 모션만 추가

기존 프로젝트가 아닌 새 Veyrix 관리 프로젝트에서 사용합니다.
아래 프로필은 실제 스택에 맞춰 명시적으로 선택합니다.

```sh
veyrix init --target pi --profile react-vite \
  --addon emil-design-eng --addon animate --addon review-animations \
  --ref <FULL_REVIEWED_VEYRIX_SHA> --dry-run
```

변경 목록을 확인한 후 같은 명령에서 `--dry-run`만 제거합니다.
Emil 하나만 원하면 `--addon animate`와 `--addon review-animations`를 제외합니다.
`react-vite` 기본 스킬은 계속 선택됩니다. 기존 OpenCode/OMO 프로젝트에는
`--target opencode-omo`를 사용하며, 이 작업 때문에 host target을 바꾸지 않습니다.

## 기존 프로젝트: 원치 않는 Taste를 복원하지 않고 전환

먼저 검토한 전체 **Veyrix** commit SHA로 새 카탈로그를 조회합니다.
원본 Emil/Taste 저장소의 SHA를 사용하지 않습니다.

```sh
veyrix addons --ref <FULL_REVIEWED_VEYRIX_SHA>
```

그다음 사용자 소유 `veyrix.yml`에서 원치 않는 묶음을 개별 add-on으로 교체합니다.
아래는 변경할 `addons` 항목만 보여주는 예시입니다. 관련 없는 기존 add-on,
`profile`, `target`, `repository`와 다른 manifest 항목은 유지합니다.

```yaml
addons:
  - emil-design-eng
  - animate
  - review-animations
```

Taste를 제외하려면 `frontend-craft`, `design-landing`, `design-portfolio` 등
Taste를 포함하는 모든 선택을 확인해야 합니다. `design-redesign`은 별도의
Taste `redesign-existing-projects`를 포함합니다. 계속 필요한 개별 참조는
`--addon web-design-guidelines` 등의 선택으로 남깁니다.
`accept_limitations`에서는 더 이상 선택하지 않는 스킬만 제거합니다.
계속 선택하는 조건부 스킬의 수락은 유지합니다.

**이전 pin에 개별 add-on이 없다면, manifest를 먼저 수정하고 새 pin으로 update합니다.**
기존 묶음을 둔 채 update를 적용하면 원치 않는 Taste가 다시 선택될 수 있습니다.
이 순서는 격리된 Git fixture에서 두 target 모두 검증합니다.

```sh
# 새 pin과 편집한 manifest를 함께 미리 봅니다. 프로젝트에는 쓰지 않습니다.
veyrix update --ref <FULL_REVIEWED_VEYRIX_SHA>
# 선택된 스킬/삭제/추가를 확인한 후 적용합니다.
veyrix update --ref <FULL_REVIEWED_VEYRIX_SHA> --apply
veyrix --offline sync
veyrix audit
```

새 선택을 지원하는 pin으로 이미 업데이트한 프로젝트는 manifest 편집 후
`veyrix sync --dry-run`, `veyrix sync`를 사용합니다. 일반 sync는 더 최신 pin을
찾지 않습니다. 오래된 pin에서 새 add-on 이름을 사용하면 차단될 수 있습니다.

`veyrix.lock.json`, `.agents/veyrix/managed.json` 또는 배포된 스킬 본문을
수동 수정하지 않습니다. 기존 관리 파일이 수정되어 차단되면 해당 변경을
검토·보존하고 소유권을 정리해야 합니다. 강제 덮어쓰기나 동일한 미소유 파일의
자동 인수로 우회하지 않습니다. 이 PR은 실제 사용자 프로젝트를 전환하지 않습니다.

## 개별 선택 목록

아래 항목은 기본 프로필 외에 해당 add-on이 선택하는 스킬입니다.
필수 동반 스킬은 마지막 열에 명시합니다. 조건부 스킬은 기존 카탈로그의
제한을 읽고 선택된 해당 ID를 `accept_limitations`에 명시해야 합니다.
스킬 수락은 외부 도구 설치, 클라우드 요청, 과금, 브라우저 접근을 승인하지 않습니다.

| 사용할 스킬 | add-on | 필수 동반 스킬 |
| --- | --- | --- |
| `animate` | `animate` | 없음 |
| `animate-expo` | `expo-motion` | 없음 |
| `baseline-ui` | `baseline-ui` | 없음 |
| `component-canvas` | `component-canvas` | 없음 |
| `create-design-md` | `create-design-md` | 없음 |
| `diagram-design` | `diagram-design` | 없음 |
| `design-taste-frontend` | `design-taste-frontend` | 없음 |
| `emil-design-eng` | `emil-design-eng` | 없음 |
| `fixing-accessibility` | `fixing-accessibility` | 없음 |
| `fixing-metadata` | `fixing-metadata` | 없음 |
| `fixing-motion-performance` | `fixing-motion-performance` | 없음 |
| `frontend-design` | `frontend-design` | 없음 |
| `gstack-design-review` | `gstack-design-review-only` | 없음 |
| `gstack-plan-design-review` | `gstack-plan-design-review` | 없음 |
| `impeccable` | `impeccable` | 없음 |
| `improve-ui` | `improve-ui` | 없음 |
| `make-interfaces-feel-better` | `interface-polish` | 없음 |
| `mobile-native` | `mobile-web` | 없음 |
| `no-ai-slop` | `unslop-ui` | 없음 |
| `redesign-existing-projects` | `redesign-existing-projects` | 없음 |
| `review-animations` | `review-animations` | 없음 |
| `stitch-enhance-prompt` | `stitch-enhance-prompt` | 없음 |
| `stitch-generate-design` | `stitch-generate-design` | `stitch-manage-design-system`, `stitch-enhance-prompt` |
| `stitch-manage-design-system` | `stitch-manage-design-system` | 없음 |
| `stitch-react-components` | `stitch-react-components` | 없음 |
| `superdesign` | `superdesign` | 없음 |
| `taste-design` | `taste-design` | 없음 |
| `ui-craft` | `ui-craft` | 없음 |
| `ui-craft-adapt` | `ui-craft-adapt` | `ui-craft` |
| `ui-craft-animate` | `ui-craft-animate` | `ui-craft` |
| `ui-craft-audit` | `ui-craft-audit` | `ui-craft` |
| `ui-craft-bolder` | `ui-craft-bolder` | `ui-craft` |
| `ui-craft-brief` | `ui-craft-brief` | `ui-craft` |
| `ui-craft-clarify` | `ui-craft-clarify` | `ui-craft` |
| `ui-craft-colorize` | `ui-craft-colorize` | `ui-craft` |
| `ui-craft-craft` | `ui-craft-craft` | `ui-craft` |
| `ui-craft-critique` | `ui-craft-critique` | `ui-craft` |
| `ui-craft-delight` | `ui-craft-delight` | `ui-craft` |
| `ui-craft-dense-dashboard` | `ui-craft-dense-dashboard` | `ui-craft` |
| `ui-craft-distill` | `ui-craft-distill` | `ui-craft` |
| `ui-craft-editorial` | `ui-craft-editorial` | `ui-craft` |
| `ui-craft-extract` | `ui-craft-extract` | `ui-craft` |
| `ui-craft-finalize` | `ui-craft-finalize` | `ui-craft` |
| `ui-craft-harden` | `ui-craft-harden` | `ui-craft` |
| `ui-craft-heuristic` | `ui-craft-heuristic` | `ui-craft` |
| `ui-craft-minimal` | `ui-craft-minimal` | `ui-craft` |
| `ui-craft-polish` | `ui-craft-polish` | `ui-craft` |
| `ui-craft-quieter` | `ui-craft-quieter` | `ui-craft` |
| `ui-craft-redesign` | `ui-craft-redesign` | `ui-craft` |
| `ui-craft-remember` | `ui-craft-remember` | `ui-craft` |
| `ui-craft-sddesign` | `ui-craft-sddesign` | `ui-craft` |
| `ui-craft-shape` | `ui-craft-shape` | `ui-craft` |
| `ui-craft-start` | `ui-craft-start` | `ui-craft` |
| `ui-craft-tokens` | `ui-craft-tokens` | `ui-craft` |
| `ui-craft-typeset` | `ui-craft-typeset` | `ui-craft` |
| `ui-craft-unhappy` | `ui-craft-unhappy` | `ui-craft` |
| `ui-skills-root` | `ui-skills-router` | 없음 |
| `ui-ux-pro-max` | `ui-ux-pro-max` | 없음 |
| `vercel-composition-patterns` | `vercel-composition-patterns` | 없음 |
| `vercel-react-best-practices` | `vercel-react-best-practices` | 없음 |
| `vercel-react-native-skills` | `react-native` | 없음 |
| `web-design-guidelines` | `web-design-guidelines` | 없음 |

TypeUI 67개는 기존 `typeui-<style>` add-on을 그대로 사용합니다. 각각 같은 이름의
스킬 하나만 선택하며 다른 스타일을 끌어오지 않습니다. 전체 이름은
[디자인 스킬 목록](DESIGN_SKILLS.md)과 `catalog/design-selectors.json`에 있습니다.

## 유지되는 경계와 검증

카탈로그 검사는 모든 디자인 스킬에 최소 선택지가 있는지 검사합니다. 개별
add-on에 관련 없는 스킬을 넣거나 필수 동반 스킬을 빼면 실패합니다.
기존 묶음 자체는 변경하지 않으며, 스킬 원본/라이선스/출처/조건부 상태/CLI runtime은
그대로 유지합니다. 15개 기존 조합의 권장 순서도 바꾸지 않습니다.

`tests/test_design_selection.py`는 실제 로컬 Git source를 사용하여 Emil 단독 배포,
기존 모션에 Emil 추가, 오래된 source pin의 묶음에서 개별 선택으로 전환,
삭제된 Taste의 비복원, offline NOOP/audit, 사용자 파일 보존, 조건부 수락과
수정된 관리 파일 차단을 확인합니다. Pi/OpenCode의 실제 스킬 로딩과 브라우저·모델
출력 품질은 이 테스트의 검증 범위가 아니며 `host_runtime: NOT_RUN`을 유지합니다.

## 2026-11-13 Penpot/competitive-analysis selectors

추가된 4개 개인별 add-on: `penpot-foundations`, `penpot-build-screen`, `penpot-anti-slop`, `discover-competitive-analysis`. `penpot-build-screen`은 의존하는 `penpot-foundations`를 함께 선택하며 나머지는 최소 단독 선택입니다. 신규 복합 add-on `design-penpot`은 Penpot의 세 스킬을 선택하되 MCP/플러그인 설치나 anti-slop 실행을 자동화하지 않습니다. 현재 소스 pin과 기존 선택은 사용자가 명시적으로 변경할 때만 갱신됩니다. [한계와 출처](FREE_DESIGN_RESEARCH_SKILLS.md).
