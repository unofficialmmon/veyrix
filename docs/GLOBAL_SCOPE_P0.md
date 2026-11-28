# 전역 범위 P0 실측 기록

측정일: 2026-11-29. 계획: [GLOBAL_SCOPE_PLAN.md](GLOBAL_SCOPE_PLAN.md) §10 P0.
이 단계는 측정만 합니다. 저장소 동작, 실제 HOME, 기존 프로젝트를 바꾸지 않았습니다.

판정 표기: `ACTUAL` = 실제로 실행·관찰, `STATIC` = 문서·코드·디스크를 읽어 판단, `NOT_RUN` = 확인하지 않음.

## 1. 요약

| 질문 | 결과 | 판정 |
| --- | --- | --- |
| 홈 Skill 루트에 무엇이 있으면 기존 프로젝트가 막히나 | `~/.claude/skills`의 링크 하나가 Claude를 쓰지 않는 Pi 프로젝트까지 막음. 선택된 Skill과 같은 ID의 사본은 내용이 같아도 막음. ZCode·Antigravity 루트는 그 호스트를 고른 프로젝트만 검사 | ACTUAL (특성 테스트 8개) |
| 지금 실제 HOME은 안전한가 | 모든 홈 Skill 항목이 실제 디렉터리이고 링크가 없음 → 현재 8개 프로젝트는 막히지 않음 | STATIC (디스크 읽기) |
| 설치된 CLI는 최신 동작인가 | 아님. git `3c8a6a2`에서 설치(#20–#23 이전), 버전은 저장소와 같은 0.3.0 | STATIC |
| CodeGraph가 링크된 지침 파일에 쓰면 | 링크를 일반 파일로 교체, 원본은 그대로. 블록이 이미 같으면 아무것도 안 씀 | ACTUAL (실제 함수, 임시 폴더) |
| Claude Code가 `~/.agents/skills`를 읽나 | 이 세션의 Skill 목록에 `~/.agents/skills` 전용 Skill이 없음 | ACTUAL (단일 세션 관찰) |
| 다른 호스트가 `~/.agents/skills`를 읽나 | OpenCode·Codex는 읽음, Antigravity CLI는 안 읽음(모델 답변). Pi는 코드상 읽음(실행은 측정 실수로 무효). ZCode 미확인 | ACTUAL / STATIC / NOT_RUN (§6) |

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

원인(STATIC, `src/veyrix/deploy.py:71–84`): `roots_for`는 `~/.agents/skills`, `~/.claude/skills`, `~/.pi/agent/skills`, `$XDG_CONFIG_HOME/skills`를 호스트와 관계없이 넣고, ZCode·Antigravity 루트는 해당 호스트를 고를 때만 넣습니다. `check_collisions`는 그 루트 안의 모든 symlink 하위 디렉터리를 `DISCOVERY`로 막고, 선택된 ID와 같은 Skill을 `SKILL_COLLISION`으로 막습니다.

의미:

- 전역 링크 예외를 만들어도 같은 ID 중복(3행)은 남습니다. 두 문제는 따로 설계해야 합니다.
- 다른 도구가 `~/.claude/skills`에 symlink를 만들면(예: `npx skills add -g`의 기본 symlink 설치) 지금도 모든 Veyrix 프로젝트가 막힙니다.
- 1·2행은 "두 HOME" 쌍입니다. 중복 없는 프로젝트는 깨끗한 HOME과 미선택 전역 Skill이 있는 HOME에서 모두 `NOOP`입니다.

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

링크가 없으므로 현재 프로젝트 sync는 막히지 않습니다. 하지만 `~/.agents/skills`의 10개는 Veyrix 선택과 무관하게 이 위치를 읽는 호스트(공식 문서상 Pi, OpenCode, Codex)에 보일 수 있습니다.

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

의미: 링크 예외는 CLI 변경입니다. 프로젝트 pin만 올려서는 구 CLI가 고쳐지지 않습니다. P1은 버전을 올리고, 구 CLI가 전역 링크 때문에 막힐 수 있음을 출력과 문서에 밝혀야 합니다.

## 5. CodeGraph와 링크

정적 분석(`installer/targets/shared.js`): `upsertInstructionsEntry`는 파일을 읽은 뒤, 블록이 없거나 다르면 `<path>.tmp.<pid>`에 쓰고 `rename`으로 교체합니다. 대상 파일: Claude `~/.claude/CLAUDE.md`, Codex `~/.codex/AGENTS.md`, Gemini·Antigravity `~/.gemini/GEMINI.md`, OpenCode `AGENTS.md`.

실측(ACTUAL): 설치된 CodeGraph의 실제 함수를 임시 폴더의 링크에 호출했습니다.

| 원본 상태 | 반환값 | 호스트 경로 | 원본 |
| --- | --- | --- | --- |
| 블록 없음 | `updated` | **링크가 일반 파일로 바뀜** | 변경 없음 |
| 같은 블록 있음 | `unchanged` | 링크 유지 | 변경 없음 |

의미: 링크로 배포한 Codex·OpenCode 지침은 `codegraph install` 뒤 조용히 일반 파일이 될 수 있습니다. 원본은 오염되지 않습니다. Veyrix는 이것을 드리프트로 보고하고 덮어쓰지 않아야 합니다. Claude·Antigravity는 계획대로 rules 파일을 쓰면 CodeGraph 대상 파일과 겹치지 않습니다.

## 6. 호스트 발견

탐침: `~/.agents/skills`에만 있는 6개 Skill(`agent-browser`, `find-skills`, `reverse-engineer-anything`, `plannotator-compound`, `plannotator-setup-goal`, `plannotator-visual-explainer`). 이 중 하나라도 보이면 그 호스트는 `~/.agents/skills`를 읽습니다. 실제 HOME에는 아무것도 쓰지 않았습니다.

모델 호출 없이 Skill 목록을 출력하는 명령은 찾지 못했습니다(`opencode debug`: agents/config/paths, `pi`·`agy`·`codex`: 해당 명령 없음). 사용자 승인(2026-11-29) 후 빈 임시 폴더에서 각 호스트에 같은 질문을 한 번씩 보냈습니다: "이 세션에서 쓸 수 있는 agent skill 이름을 한 줄에 하나씩, 도구 없이 나열하라."

| 호스트 | 방법 | 탐침 6개 | 판정 |
| --- | --- | --- | --- |
| Claude Code 2.1.332 | 이 세션의 Skill 목록 | 없음 (`~/.claude/skills`의 `plannotator`는 있음) | `~/.agents/skills` 안 읽음 — ACTUAL (단일 세션) |
| OpenCode v2.0.23 | `opencode run "<질문>"` | 6개 모두 | 읽음 — ACTUAL (모델 답변) |
| Codex CLI 0.172.0 | `codex exec --skip-git-repo-check --sandbox read-only "<질문>"` | 6개 모두 | 읽음 — ACTUAL (모델 답변) |
| Antigravity CLI 1.1.5 | `agy -p "<질문>" --mode plan` | 없음 (내장 `agy-customizations`, `antigravity-guide`만) | `~/.agents/skills` 안 읽음 — ACTUAL (모델 답변) |
| Pi 1.4.0 | `pi -p --no-session --no-tools "<질문>"` → `NONE` | 판정 무효 | 아래 참고 |
| Pi 1.4.0 | 설치된 코드 읽기 | — | 읽음 — STATIC (코드) |
| ZCode | WSL에 CLI 없음 | — | NOT_RUN |

Pi 실행이 무효인 이유: Pi는 파일을 읽는 도구(`read` 또는 `bash`)가 켜져 있을 때만 시스템 프롬프트에 Skill 목록을 넣습니다(`dist/core/system-prompt.js:101–108`). `--no-tools`가 둘 다 꺼서 `NONE`이 나왔습니다. 측정 설계 실수입니다. 다시 실행하려면 `--tools read`로 한 번 더 호출해야 합니다(미실행).

Pi 코드 판정(`dist/core/package-manager.js:2023–2064`):

- 사용자 Skill: `~/.pi/agent/skills`와 `~/.agents/skills`(`$HOME` 기준)를 항상 수집합니다.
- 프로젝트 `.agents/skills`(작업 폴더에서 상위로)는 **신뢰된 프로젝트에서만** 수집합니다.
- 프로젝트 경로를 사용자 경로보다 먼저 수집합니다. 같은 이름은 먼저 발견된 것이 남습니다(공식 문서).

추가 관찰(판정에 쓰지 않음):

- OpenCode는 탐침 외에도 `docx`, `pdf`, `skill-creator` 등 이 HOME의 Skill 루트에 없는 Skill을 나열했습니다. 출처(플러그인 등)는 확인하지 않았습니다.
- Codex는 `~/.agents/skills`에 있는 `plannotator-annotate`, `plannotator-last`, `plannotator-review`를 나열하지 않았습니다. 세 파일에는 `disable-model-invocation`이 없습니다. 모델 답변의 누락인지 Codex의 필터인지 확인하지 않았습니다.
- 모델 답변은 약한 증거입니다. 탐침 이름과 대조한 결과만 판정에 썼습니다.

의미:

- 공용 루트를 읽는 호스트(Pi, OpenCode, Codex)에는 Veyrix가 그 호스트를 고르지 않아도 전역 Skill이 보입니다.
- Antigravity CLI와 Claude Code에는 링크가 필요합니다. Antigravity CLI의 전역 경로는 IDE(`~/.gemini/config/skills`)와 다를 수 있습니다(공식 문서는 CLI용 `~/.gemini/antigravity-cli/skills`, `~/.gemini/skills`를 언급). 어느 쪽을 쓸지는 P1에서 정합니다.

## 7. 계획에 반영한 정정

- §5.6: "모든 프로젝트 실패" → "Claude 링크 하나가 Pi 프로젝트까지 막음", 링크와 중복 문제 분리.
- §4.3·§11: CodeGraph는 원본이 아니라 링크를 교체.
- §1·§10: 설치된 CLI가 구버전이고 버전 번호로 구분되지 않음 → P1 승인 조건 2.

## 8. P0 완료 상태

| 항목 | 상태 |
| --- | --- |
| 현행 CLI 차단 동작 | ACTUAL (테스트로 고정) |
| 실제 HOME·CLI 인벤토리 | STATIC |
| CodeGraph 링크 처리 | ACTUAL |
| Claude Code 전역 경로 | ACTUAL (단일 세션) |
| OpenCode·Codex 전역 발견 | ACTUAL (모델 답변) — `~/.agents/skills` 읽음 |
| Antigravity CLI 전역 발견 | ACTUAL (모델 답변) — 안 읽음, 링크 필요. IDE는 NOT_RUN |
| Pi 전역 발견 | STATIC (코드) — 읽음. 실행 결과는 측정 실수로 무효, 재실행 미실시 |
| ZCode 전역 발견 | NOT_RUN — WSL CLI 없음 |
| 같은 ID 중복 처리 규칙 | 미결정 — P1 설계 |
