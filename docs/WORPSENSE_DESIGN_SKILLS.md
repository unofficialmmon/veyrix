# Worpsense 디자인 Skill 도입

[Worpsense 글](https://worpsense.com/클로드-디자인-결과물이-어색한-이유-퀄리티-높이는-42/)의 42개 항목을 대조했습니다. 글은 작업 분류를 소개하며 개별 원본을 연결하지 않습니다. 아래 대응은 upstream 저장소의 파일과 설명을 확인한 결과입니다. [같은 명칭을 다룬 별도 목록](https://kaandogan.com.tr/kaynak-42-tasarim-skill)은 이름을 찾는 단서로만 사용했습니다.

32개는 새 개별 add-on, 4개는 기존 add-on, 6개는 미배포입니다. 기존 프로필과 add-on의 선택을 변경하지 않습니다. 표의 ID는 Skill ID와 add-on ID가 같습니다. **조건부** 항목은 카탈로그의 사용 제한을 읽고 명시적으로 수락해야 합니다.

| # | 글의 명칭 | Veyrix ID 또는 미배포 이유 |
| ---: | --- | --- |
| 1 | `frontend-design` | `frontend-design` (기존) |
| 2 | `impeccable` | `impeccable` (기존, 조건부) |
| 3 | `taste-skill` | `design-taste-frontend` (기존 Taste upstream 대응) |
| 4 | `animate` | `animate` (기존) |
| 5 | `design-motion` | `design-motion-principles` (조건부) |
| 6 | `theme-factory` | `theme-factory` |
| 7 | `figma-implement` | 미배포. [Figma의 Skills](https://github.com/figma/mcp-server-guide)는 Figma Developer Terms를 적용합니다. 검토한 [OpenAI 배포본](https://github.com/openai/skills/tree/49f948faa9258a0c61caceaf225e179651397431/skills/.curated/figma-implement-design)도 동일한 약관을 명시하며, 재배포 허가는 확인하지 못했습니다. |
| 8 | `playwright-mcp` | 미배포. [Playwright MCP](https://github.com/microsoft/playwright-mcp)는 MCP 서버입니다. 기존 `playwright-cli`는 별도 Skill입니다. |
| 9 | `brandkit` | `brandkit` (이름과 기능이 일치하는 AppSales Labs 구현. 글이 어느 구현을 가리키는지는 확인 불가.) |
| 10 | `designer-skills` | `component-spec` (글의 개발자용 명세 범위에 맞는 [Designer Skills 컬렉션](https://github.com/Owl-Listener/designer-skills)의 개별 Skill. 컬렉션 전체는 미배포.) |
| 11 | `nano-banana` | `nano-banana` (Devon Jones 구현, 조건부) |
| 12 | `banana-claude` | `banana` (AgriciDaniel의 standalone Skill, 조건부) |
| 13 | `canvas-design` | `canvas-design` (정적 PNG/PDF 제작) |
| 14 | `algorithmic-art` | `algorithmic-art` (조건부) |
| 15 | `remotion-superpowers` | `remotion-production` (Dojo Coding Labs 패키지의 미디어 제작 가이드, 조건부. 나머지 Skills와 MCP는 미배포.) |
| 16 | `claude-remotion` | `remotion-motion-graphics` (haidrrrry 구현, 조건부) |
| 17 | `blender-motion` | `blender-motion` (조건부) |
| 18 | `ae-motion` | `aftereffects-motion` (조건부) |
| 19 | `hi-fi-mockups` | 미배포. [Claude Design](https://www.anthropic.com/news/claude-design-anthropic-labs) 기능에 해당하며, 동일한 독립 Skill 원본은 확인하지 못했습니다. |
| 20 | `brandkit-sync` | 미배포. Claude Design의 디자인 시스템 적용과 비슷한 기능입니다. 별도 Skill 원본은 확인하지 못했습니다. |
| 21 | `slide-decks` | 미배포. Claude Design의 슬라이드 기능과 배포형 `pptx` Skill은 별개입니다. |
| 22 | `figma-mcp` | 미배포. [Figma MCP](https://developers.figma.com/docs/figma-mcp-server/)는 외부 서버입니다. |
| 23 | `token-budgets` | `context-window-design` |
| 24 | `turn-repair` | `conversation-patterns` |
| 25 | `generative-ui` | `generative-ui` |
| 26 | `progressive-reveal` | `progressive-disclosure` |
| 27 | `frustration-checks` | `frustration-detection` |
| 28 | `feedback-loops` | `feedback-loops` |
| 29 | `system-structure` | `system-prompt-structure` |
| 30 | `persona-architecture` | `persona-architecture` |
| 31 | `tone-calibration` | `tone-calibration` |
| 32 | `emotional-design` | `emotional-design` |
| 33 | `template-design` | `template-design` |
| 34 | `few-shot-patterns` | `few-shot-patterns` |
| 35 | `chain-of-thought` | `chain-of-thought-design` (조건부. 작업 단계와 검토 가능한 근거 요약에 한정.) |
| 36 | `constraint-spec` | `constraint-specification` |
| 37 | `guardrails` | `guardrail-design` |
| 38 | `trust-calibration` | `trust-calibration` |
| 39 | `transparency-patterns` | `transparency-patterns` |
| 40 | `quality-rubrics` | `output-quality-rubrics` |
| 41 | `task-decomposition` | `task-decomposition` |
| 42 | `handoff-protocols` | `handoff-protocols` |

## 원본과 제한

`catalog/additions.json`에 저장소, 전체 커밋 SHA, 원본 경로, Git tree, 파일별 blob과 mode, 라이선스 보충 파일의 출처를 기록합니다. 모든 리소스는 배포 시 비실행 파일입니다.

- #23–42는 [Owl-Listener/ai-design-skills](https://github.com/Owl-Listener/ai-design-skills/tree/f41b650435b62dec6d5b1dc3598ac4679f8b7ae7)의 `skills/` 원본입니다. 프로젝트 설계 가이드이며, 플러그인 등록이나 런타임 안전 보장이 아닙니다.
- `blender-motion`과 `aftereffects-motion`의 upstream frontmatter는 YAML로 파싱되지 않습니다. 원본 전체를 `UPSTREAM_SKILL.md`로 유지하고, Veyrix가 작성한 별도 `SKILL.md`만 탐색 진입점으로 사용합니다. 다른 원본 파일은 경로와 바이트가 그대로입니다.
- Anthropic의 세 Skill은 Apache 2.0입니다. `canvas-design`에는 SIL OFL 1.1 폰트와 고지가 모두 포함됩니다. 나머지 원본은 MIT입니다. 카탈로그는 외부 서비스, 브랜드, 브라우저 또는 렌더러에 대한 사용권을 부여하지 않습니다.
- Gemini, Blender, After Effects, Remotion, 외부 MCP, 패키지, 자격 증명은 설치하지 않습니다. 일부 템플릿을 열면 외부 글꼴 또는 JavaScript를 요청할 수 있습니다. 조건부 수락은 설치, 유료 호출, 데이터 전송 또는 도구 실행에 대한 승인이 아닙니다.

## 선택 예시

새 프로젝트에서 이 목록을 포함하는 Veyrix 전체 커밋 SHA를 사용합니다. 기존 프로젝트에서는 필요할 때만 `veyrix update --ref`로 pin을 변경하고, `veyrix.yml`의 `addons`와 필요한 `accept_limitations`를 명시합니다.

```sh
veyrix init --target pi --profile frontend-web \
  --addon theme-factory --addon nano-banana --accept-limitations nano-banana \
  --ref <FULL_REVIEWED_VEYRIX_SHA> --dry-run
```

카탈로그 검사는 원본 inventory와 배포 파일을 확인합니다. 로컬 Git fixture 테스트는 CLI 배포와 소유권을 확인합니다. 실제 호스트 Skill 로딩, 외부 도구 실행, 모델 출력과 디자인 품질은 **NOT_RUN**입니다.
