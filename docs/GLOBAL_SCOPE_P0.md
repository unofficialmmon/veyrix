# 전역 범위 P0 실측 기록

> **참고 (2026-12-01):** 제거된 v1 CLI(`src/veyrix`, `veyrix --global`)의 설계·실측 기록입니다. 코드 위치와 명령은 그 시점 기준입니다. 현재 전역 범위는 [GLOBAL_SCOPE.md](GLOBAL_SCOPE.md)(`veyrix2 global`)를 따릅니다.

측정일: 2026-11-29. 계획: [GLOBAL_SCOPE_PLAN.md](GLOBAL_SCOPE_PLAN.md) §10 P0.
이 단계는 측정만 합니다. 저장소 동작, 실제 HOME, 기존 프로젝트를 바꾸지 않았습니다.

근거 표기: `ACTUAL` = 실제로 실행·관찰, `STATIC` = 문서·코드·디스크를 읽음, `NOT_RUN` = 확인하지 않음.

이 문서는 **관찰**과 **추론**을 나눕니다.

- 관찰: 실행 결과, 출력, 디스크와 코드에서 직접 본 내용입니다. 근거 표기를 붙입니다.
- 추론: 관찰에서 이끌어 낸 판단입니다. 어떤 관찰에 기대는지와 남은 불확실성을 함께 적습니다.

## 1. 요약

| 질문 | 관찰 | 추론 |
| --- | --- | --- |
| 홈 Skill 루트에 무엇이 있으면 기존 프로젝트가 막히나 | 특성 테스트 8개(ACTUAL): `~/.claude/skills`의 링크 → Pi 프로젝트 `DISCOVERY`. 선택된 Skill과 바이트가 같은 사본 → `SKILL_COLLISION`. ZCode·Antigravity 루트는 그 호스트를 고른 프로젝트에서만 차단 | 전역 링크를 인정해도 같은 ID 중복은 남는다. 다른 도구가 `~/.claude/skills`에 symlink를 만들어도 모든 프로젝트가 막힌다(코드 읽기로 뒷받침, 해당 도구는 실행하지 않음) |
| 지금 실제 HOME은 안전한가 | 홈 Skill 루트 항목이 모두 실제 디렉터리이고 링크 0개(STATIC) | 현재 홈 상태 때문에 8개 프로젝트의 sync가 막히지는 않는다. 각 프로젝트의 sync는 실행하지 않았다 |
| 설치된 CLI는 최신인가 | uv receipt의 git rev `3c8a6a2`, `veyrix --version` = 0.3.0, 설치본에 #23 함수 없음(STATIC) | 버전 번호로 동작을 구분할 수 없다. 링크 예외 같은 CLI 변경은 재설치 전까지 적용되지 않는다 |
| CodeGraph가 링크된 지침 파일에 쓰면 | 실제 함수 호출(ACTUAL): 블록이 없으면 `updated` + 링크가 일반 파일로 바뀜, 원본 불변. 같은 블록이 있으면 `unchanged` + 링크 유지 | 링크로 배포한 Codex·OpenCode 지침은 `codegraph install` 뒤 조용히 끊길 수 있다 |
| Claude Code가 `~/.agents/skills`를 읽나 | 이 세션의 Skill 목록에 탐침 Skill이 없고 `~/.claude/skills`의 `plannotator`는 있음(ACTUAL, 1회) | 읽지 않는다. 목록 예산에 의한 생략 가능성은 낮지만 배제하지 않는다 |
| 다른 호스트가 `~/.agents/skills`를 읽나 | §6.1 표 | §6.2 표: OpenCode·Codex·Pi는 읽음, Antigravity CLI는 안 읽음, ZCode 미확인 |

## 2. 현행 CLI 특성 테스트

`tests/test_global_scope_baseline.py`. 가짜 HOME과 일회용 Git 원격, 실제 CLI를 씁니다. `python` 프로필 프로젝트를 깨끗한 HOME에서 `init`한 뒤, HOME에 Skill을 두고 `--offline sync`를 실행합니다. 모든 경우에 프로젝트와 HOME 내용이 바뀌지 않았는지 확인합니다.

| 홈 디렉터리 상태 | 프로젝트 | 결과 |
| --- | --- | --- |
| 비어 있음 | `target: pi` | `NOOP` |
| `~/.agents/skills/humanizer` (미선택, 실제 디렉터리) | `target: pi` | `NOOP` |
| `~/.agents/skills/python-code-style` (선택된 Skill과 바이트 동일 사본) | `target: pi` | `SKILL_COLLISION` |
| `~/.claude/skills/humanizer` → `~/.agents/skills/humanizer` 링크 | `target: pi` (Claude 미선택) | `DISCOVERY` |
| `~/.zcode/skills/humanizer` 링크 | `target: pi` | `NOOP` |
| `~/.zcode/skills/humanizer` 링크 | `skills-only`, `--host zcode` | `DISCOVERY` |
| `~/.gemini/config/skills/python-code-style` 사본 | `target: pi` | `NOOP` |
| `~/.gemini/config/skills/python-code-style` 사본 | `skills-only`, `--host antigravity` | `SKILL_COLLISION` |

관찰(STATIC, 코드 읽기, `src/veyrix/deploy.py:71–84`): `roots_for`는 `~/.agents/skills`, `~/.claude/skills`, `~/.pi/agent/skills`, `$XDG_CONFIG_HOME/skills`를 호스트와 관계없이 넣고, ZCode·Antigravity 루트는 해당 호스트를 고를 때만 넣습니다. `check_collisions`는 그 루트 안의 모든 symlink 하위 디렉터리를 `DISCOVERY`로 막고, 선택된 ID와 같은 Skill을 `SKILL_COLLISION`으로 막습니다.

관찰(ACTUAL): 1·2행은 "두 HOME" 쌍입니다. 중복 없는 프로젝트는 깨끗한 HOME과 미선택 전역 Skill이 있는 HOME에서 모두 `NOOP`이었습니다.

추론:

- 전역 링크 예외를 만들어도 같은 ID 중복(3행)은 남습니다. 두 문제는 따로 설계해야 합니다.
- 다른 도구가 `~/.claude/skills`에 symlink를 만들면(예: `npx skills add -g`의 기본 symlink 설치) 지금도 모든 Veyrix 프로젝트가 막힐 것입니다. 4행의 테스트와 코드에 근거하며, 그 도구 자체는 실행하지 않았습니다.

P1이 이 동작을 바꾸면 해당 테스트의 기대값을 의도적으로 고칩니다.

## 3. 실제 HOME 상태 (읽기만 함)

| 위치 | 내용 |
| --- | --- |
| `~/.agents/skills` | 실제 디렉터리 10개: `agent-browser`, `find-skills`, `plannotator` 외 6개, `reverse-engineer-anything`. `~/.agents/.skill-lock.json`(version 3)이 출처를 기록 → 다른 Skill 설치 도구가 관리 |
| `~/.claude/skills` | 실제 디렉터리 `plannotator` 4개 + `synced`(SKILL.md 없음). 3개는 `disable-model-invocation: true` |
| `~/.config/opencode/skills` | 비어 있음 |
| `~/.codex/skills` | `.system`만 있음 |
| `~/.pi/agent/skills`, `~/.zcode/skills`, `~/.gemini/config/skills`, `~/.gemini/antigravity/skills`, `~/.claude/rules` | 없음 |
| 호스트 경로 재지정 환경 변수 | 이 셸에는 `CLAUDE_CONFIG_DIR`, `OPENCODE_CONFIG_DIR`, `XDG_CONFIG_HOME`, `PI_CODING_AGENT_DIR`, `CODEX_HOME` 모두 없음. GUI 앱의 환경은 확인하지 않음 |
| OpenCode 실제 경로 | `opencode debug paths`: config `~/.config/opencode` (ACTUAL) |

추론: 링크가 없으므로 현재 홈 상태 때문에 프로젝트 sync가 막히지는 않습니다(프로젝트별 sync는 실행하지 않음). `~/.agents/skills`의 10개는 Veyrix 선택과 무관하게 이 위치를 읽는 호스트에 보입니다(§6.2).

## 4. 설치된 CLI

| 도구 | 버전 | 비고 |
| --- | --- | --- |
| `veyrix` | 0.3.0 | `uv tool`, git `3c8a6a2`(#20–#23 이전). 빈 디렉터리 정리(#23) 미포함. 저장소도 0.3.0이라 버전으로 구분 불가 |
| Claude Code | 2.1.332 | |
| Pi | 1.4.0 | |
| OpenCode | v2.0.23 | |
| Codex CLI | 0.172.0 | |
| Antigravity CLI (`agy`) | 1.1.5 | |
| CodeGraph | 1.6.2 | |
| ZCode | WSL에 CLI 없음 | |

추론: 링크 예외는 CLI 변경입니다. 프로젝트 pin만 올려서는 구 CLI가 고쳐지지 않습니다. P1은 버전을 올리고, 구 CLI가 전역 링크 때문에 막힐 수 있음을 출력과 문서에 밝혀야 합니다.

## 5. CodeGraph와 링크

관찰(STATIC, 코드 읽기, `installer/targets/shared.js`): `upsertInstructionsEntry`는 파일을 읽은 뒤, 블록이 없거나 다르면 `<path>.tmp.<pid>`에 쓰고 `rename`으로 교체합니다. 대상 파일: Claude `~/.claude/CLAUDE.md`, Codex `~/.codex/AGENTS.md`, Gemini·Antigravity `~/.gemini/GEMINI.md`, OpenCode `AGENTS.md`.

관찰(ACTUAL): 설치된 CodeGraph의 실제 함수를 임시 폴더의 링크에 호출했습니다.

| 원본 상태 | 반환값 | 호스트 경로 | 원본 |
| --- | --- | --- | --- |
| 블록 없음 | `updated` | **링크가 일반 파일로 바뀜** | 변경 없음 |
| 같은 블록 있음 | `unchanged` | 링크 유지 | 변경 없음 |

추론: 링크로 배포한 Codex·OpenCode 지침은 `codegraph install` 뒤 조용히 일반 파일이 될 수 있습니다(실제 홈에서 `codegraph install`은 실행하지 않음). 원본은 오염되지 않습니다. Veyrix는 이것을 드리프트로 보고하고 덮어쓰지 않아야 합니다. Claude·Antigravity는 계획대로 rules 파일을 쓰면 CodeGraph 대상 파일과 겹치지 않습니다.

## 6. 호스트 발견

방법: `~/.agents/skills`에만 있는 6개 Skill을 탐침으로 썼습니다(`agent-browser`, `find-skills`, `reverse-engineer-anything`, `plannotator-compound`, `plannotator-setup-goal`, `plannotator-visual-explainer`). 실제 HOME에는 아무것도 쓰지 않았습니다. 모델 호출 없이 Skill 목록을 출력하는 명령은 찾지 못했습니다(`opencode debug`: agents/config/paths, `pi`·`agy`·`codex`: 해당 명령 없음). 사용자 승인(2026-11-29) 후 빈 임시 폴더에서 각 호스트에 같은 질문을 한 번씩 보냈습니다: "이 세션에서 쓸 수 있는 agent skill 이름을 한 줄에 하나씩, 도구 없이 나열하라."

### 6.1 관찰

| 호스트 | 방법 | 답변·출력에 나온 것 | 근거 |
| --- | --- | --- | --- |
| Claude Code 2.1.332 | 이 세션의 Skill 목록 | 탐침 0개. `~/.claude/skills`의 `plannotator`는 있음 | ACTUAL (1회) |
| OpenCode v2.0.23 | `opencode run "<질문>"` | 탐침 6개 모두 | ACTUAL (모델 답변) |
| Codex CLI 0.172.0 | `codex exec --skip-git-repo-check --sandbox read-only "<질문>"` | 탐침 6개 모두 | ACTUAL (모델 답변) |
| Antigravity CLI 1.1.5 | `agy -p "<질문>" --mode plan` | 탐침 0개. `agy-customizations`, `antigravity-guide` 2개만 | ACTUAL (모델 답변) |
| Pi 1.4.0 | `pi -p --no-session --no-tools "<질문>"` | `NONE` | ACTUAL (모델 답변) |
| Pi 1.4.0 | 설치된 코드 읽기 | 아래 코드 관찰 | STATIC |
| ZCode | WSL에 CLI 없음 | — | NOT_RUN |

Pi 코드 관찰(STATIC):

- `dist/core/system-prompt.js:101–108`: Skill 목록은 `read` 또는 `bash` 도구가 선택된 경우에만 시스템 프롬프트에 들어갑니다. `--no-tools`는 둘 다 끕니다.
- `dist/core/package-manager.js:2023–2064`: 사용자 Skill로 `~/.pi/agent/skills`와 `$HOME/.agents/skills`를 수집합니다. 프로젝트 `.agents/skills`(작업 폴더에서 상위로)는 `isProjectTrusted()`가 참일 때만 수집합니다. 프로젝트 경로를 사용자 경로보다 먼저 수집합니다.

그 밖의 관찰(판정에 쓰지 않음):

- OpenCode는 탐침 외에도 `docx`, `pdf`, `skill-creator` 등 이 HOME의 Skill 루트에 없는 Skill을 나열했습니다.
- Codex는 `~/.agents/skills`에 있는 `plannotator-annotate`, `plannotator-last`, `plannotator-review`를 나열하지 않았습니다. 세 파일에는 `disable-model-invocation`이 없습니다.

### 6.2 추론

| 호스트 | 추론 | 기대는 관찰 | 남은 불확실성 |
| --- | --- | --- | --- |
| Claude Code | `~/.agents/skills`를 읽지 않는다 | 세션 목록에 탐침 없음 + 공식 문서(개인 경로 `~/.claude/skills`) | 단일 세션. 목록 예산에 의한 생략 가능성 낮음 |
| OpenCode | 읽는다 | 탐침 6개를 모두 나열 + 공식 문서 | 모델 답변. 이름을 지어냈을 가능성은 탐침 6개 일치로 낮음 |
| Codex | 읽는다 | 탐침 6개를 모두 나열 + 공식 문서 | 같음. plannotator 3개 누락 이유는 모름 |
| Antigravity CLI | 읽지 않는다 | 탐침 0개, 내장 2개만 | 모델 답변의 누락일 수 있음. IDE는 확인하지 않음 |
| Pi | 읽는다 | 코드상 `$HOME/.agents/skills` 수집 | 실제 세션 확인 없음. `NONE` 답변은 `--no-tools`로 목록이 빠진 결과로 보며, 측정 설계 실수로 판정에서 제외. `--tools read` 재실행은 하지 않음 |
| ZCode | 판단 없음 | — | 앱에서 확인 필요 |

그 밖의 관찰에 대한 해석은 하지 않습니다. OpenCode의 추가 Skill 출처와 Codex의 누락 원인은 확인하지 않았습니다.

### 6.3 설계에 주는 의미 (추론)

- 공용 루트를 읽는 호스트(Pi, OpenCode, Codex)에는 Veyrix가 그 호스트를 고르지 않아도 전역 Skill이 보일 것입니다.
- Claude Code와 Antigravity CLI에는 링크가 필요할 것입니다. Antigravity CLI의 전역 경로는 IDE(`~/.gemini/config/skills`)와 다를 수 있습니다(공식 문서는 CLI용 `~/.gemini/antigravity-cli/skills`, `~/.gemini/skills`를 언급). 대상 경로는 P1에서 정합니다.
- Pi는 프로젝트 `.agents/skills`를 신뢰된 프로젝트에서만 읽으므로, 프로젝트 Skill이 Pi에 보이는지는 신뢰 설정에도 달려 있습니다.

## 7. 계획에 반영한 정정

- §5.6: "모든 프로젝트 실패" → "Claude 링크 하나가 Pi 프로젝트까지 막음", 링크와 중복 문제 분리.
- §4.3·§11: CodeGraph는 원본이 아니라 링크를 교체.
- §1·§10: 설치된 CLI가 구버전이고 버전 번호로 구분되지 않음 → P1 승인 조건 2.

## 8. P0 완료 상태

| 항목 | 관찰 근거 | 추론 |
| --- | --- | --- |
| 현행 CLI 차단 동작 | ACTUAL (특성 테스트 8개) | 링크 문제와 중복 문제는 별개 |
| 실제 HOME·CLI 인벤토리 | STATIC (디스크·receipt 읽기) | 현재 홈은 프로젝트를 막지 않음. 설치된 CLI는 구버전 |
| CodeGraph 링크 처리 | ACTUAL (실제 함수, 임시 폴더) | 링크 배포 지침은 끊길 수 있음 |
| Claude Code 전역 경로 | ACTUAL (세션 목록, 1회) | `~/.agents/skills` 안 읽음 |
| OpenCode·Codex 전역 발견 | ACTUAL (모델 답변, 탐침 6개 일치) | `~/.agents/skills` 읽음 |
| Antigravity CLI 전역 발견 | ACTUAL (모델 답변, 탐침 0개) | 안 읽음, 링크 필요. IDE는 NOT_RUN |
| Pi 전역 발견 | STATIC (코드). 실행 답변 `NONE`은 측정 설계 실수로 제외 | 읽음. 실제 세션 확인은 없음 |
| ZCode 전역 발견 | NOT_RUN (WSL CLI 없음) | 판단 없음 |
| 같은 ID 중복 처리 규칙 | — | 미결정, P1 설계 |
