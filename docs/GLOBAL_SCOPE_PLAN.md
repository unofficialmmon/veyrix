# Veyrix 전역 범위 설계 계획 (초안)

> **참고 (2026-12-01):** 제거된 v1 CLI(`src/veyrix`, `veyrix --global`)의 설계·실측 기록입니다. 코드 위치와 명령은 그 시점 기준입니다. 현재 전역 범위는 [GLOBAL_SCOPE.md](GLOBAL_SCOPE.md)(`veyrix2 global`)를 따릅니다.

작성: 2026-11-29. 상태: **P0 완료, P1 구현(CLI 0.4.0), P2 구현(CLI 0.5.0), P3 구현(CLI 0.6.0), P4 구현(CLI 0.7.0)**. P5 1차 평가 완료(두 후보 모두 명확한 개선 없음). P6은 프로젝트별 PR로 진행합니다.
이 문서는 Veyrix가 프로젝트 범위에 더해 **전역(사용자) 범위**의 지침과 Skill을 관리하는 설계입니다(B안).
전역 기본 설치(`global-core`는 비어 있음)와 기존 프로젝트 이관은 계속 보류합니다.
P0 결과는 [GLOBAL_SCOPE_P0.md](GLOBAL_SCOPE_P0.md)에 기록합니다.

---

## 0. 요약

| 질문 | 결정(제안) |
| --- | --- |
| 무엇을 바꾸나 | Veyrix에 명시적 `--global` 범위를 추가합니다. 홈 디렉터리의 전역 Skill과 전역 지침을 프로젝트와 같은 방식(pin, lock, 소유권, 미리보기)으로 관리합니다. |
| 첫 질문 | "어떤 Skill이 좋은가"보다 먼저 **"전역 설치 전후에 기존 프로젝트의 선택과 pin이 그대로 동작하는가"**를 확인합니다. |
| 전역 지침 | 하나의 원본을 렌더링해 각 호스트 위치로 배포합니다. 원본은 pin된 중립 템플릿 + 사용자 소유 오버레이(언어, 개인 도구)입니다. 줄 수는 편집 목표이며 합격 기준이 아닙니다. |
| 전역 Skill | 기본 묶음 설치는 하지 않습니다. 평가 후보만 두고, 첫 평가는 2개입니다. 전역은 **없어도 프로젝트가 동작하는 개인 도구**로 시작합니다. |
| 프로젝트 | 프로젝트에 필요한 Skill은 **프로젝트 pin에 남깁니다.** 전역 사본이 프로젝트 선택을 대체하지 않습니다. |
| 저장소 구조 | `skills/<id>` 평면 구조는 유지합니다. `instructions/`, `evals/`, 전역 프로필, 분류·품질 메타데이터를 추가합니다. |
| 추가 Skill 관리 | `veyrix add/remove`(manifest 편집 + 미리보기)를 추가합니다. 카탈로그 밖 Skill은 intake PR을 거칩니다. |
| 품질 판단 | 4단계(출처 → 정적 검사 → 행동 평가 → 정기 정리). 전역 기본값으로 올릴 때만 행동 평가가 필수입니다. |

원칙:

1. **기존 프로젝트를 깨지 않습니다.** 전역 설치가 있는 HOME과 없는 HOME(CI, 다른 컴퓨터)에서 같은 프로젝트 pin이 같은 결과를 내야 합니다.
2. **적게, 검증해서.** 지침과 Skill은 많을수록 좋지 않습니다(§2).
3. **명시적 선택 유지.** 자동 추론, 자동 업그레이드, 무단 채택, 범용 `--force`는 없습니다.
4. **AGENTS.md는 "무엇을 지킬지", Skill은 "어떻게 할지".** 같은 내용을 두 곳에 쓰지 않습니다.

---

## 1. 현재 상태 (2026-11-29 확인)

| 영역 | 상태 | 문제 |
| --- | --- | --- |
| 프로젝트 Skill | `private/` 15개 중 8개가 Veyrix 사용. 7–35개 선택. 8개 모두 `9402904` pin | 나머지 7개는 Skill 없음. 업데이트는 프로젝트별 수작업 |
| 전역 Skill | `~/.agents/skills` 10개(다른 도구가 설치, `~/.agents/.skill-lock.json`), `~/.claude/skills` 4개 + `synced`. 모두 실제 디렉터리 | Pi·OpenCode·Codex는 `~/.agents/skills`를 읽고 Claude Code는 읽지 않음 → 호스트마다 다른 집합 |
| 전역 지침 | 호스트별 사본, 일부 구판, ZCode는 파일 없음 | 드리프트 |
| 설치된 CLI | `veyrix` 0.3.0, git `3c8a6a2`에서 설치(#20–#23 이전). 저장소도 0.3.0 | 버전 번호로 동작 차이를 구분할 수 없음 |
| 품질 근거 | 호스트 로딩 `NOT_RUN`, `plain-code` 파일럿 미실행 | 효과 미확인 |

---

## 2. 벤치마킹

신뢰도: **공식** = 표준·제조사 문서, **연구** = 논문(버전 명시), **도구** = 오픈소스 구현, **기사** = 글.

| 출처 | 핵심 내용 | 설계에 반영 |
| --- | --- | --- |
| [Agent Skills 명세](https://agentskills.io/specification) (공식) | `name` 1–64자·디렉터리명과 일치, `description` 1–1024자(무엇+언제). 메타데이터 약 100토큰 상시 로드, 본문 5,000토큰·500줄 이하 권장, 참조 한 단계 | 정적 검사 기준(§9) |
| [Agent Skills 클라이언트 가이드](https://agentskills.io/client-implementation/adding-skills-support.md) (공식) | 공용 위치 프로젝트 `.agents/skills`, 사용자 `~/.agents/skills`. 같은 이름이면 프로젝트 우선 권장 | 전역 원본 위치, 범위 간 중복 규칙 |
| [Anthropic Skill 작성 모범 사례](https://platform.claude.com/docs/en/agents-and-tools/agent-skills/best-practices) (공식) | "컨텍스트 창은 공공재". 평가 먼저, Skill 없는 기준선과 비교, 3개 이상 시나리오, 사용할 모든 모델로 테스트. 기본값 하나, 시점 의존 정보 금지 | 행동 평가, 좋은 Skill 기준 |
| [Claude Code Skills](https://code.claude.com/docs/en/skills) (공식, 뒷부분 요약본) | 개인 `~/.claude/skills`. Skill 목록 예산은 컨텍스트의 약 1% | 전역 Skill 수 제한, 예산 점검 |
| [Claude Code 메모리](https://code.claude.com/docs/en/memory) (공식) | `~/.claude/rules/*.md`(paths 없음)는 시작 시 로드 | Claude 전역 지침은 사용자 `CLAUDE.md` 대신 rules 파일 |
| [OpenCode Skills](https://opencode.ai/docs/skills/) (공식) | 전역 `~/.config/opencode/skills` + 호환 `~/.claude/skills`, `~/.agents/skills` | 링크 불필요, 미선택 시에도 보임 |
| [Pi Skills](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/docs/skills.md) (공식) | `~/.agents/skills`, `.agents/skills`. 이름 충돌 시 먼저 발견한 것 유지 + 경고 | 링크 불필요, 중복은 사전 진단 |
| [Codex Skills](https://learn.chatgpt.com/docs/build-skills) / [Codex AGENTS.md](https://learn.chatgpt.com/docs/agent-configuration/agents-md) (공식, 요약본) | 사용자 `$HOME/.agents/skills`. AGENTS.md 합계 32KiB에서 잘림 | 미선택 시에도 보임, 크기 점검 |
| [ZCode Agent](https://zcode.z.ai/en/docs/agents) (공식) | 전역 `~/.zcode/AGENTS.md`, `@import`·하위 폴더 미지원. Skill 개인 경로 `~/.zcode/skills` | 지침·Skill 링크 필요 |
| [Antigravity rules](https://antigravity.google/docs/rules) (공식) | 전역 `~/.gemini/config/rules/*.md`(frontmatter 필수), 파일당 24,000바이트 | frontmatter 붙인 rules 파일 |
| [Evaluating AGENTS.md v3](https://arxiv.org/abs/2602.11988v3) (연구, 2026-09-29판) | **저장소 수준** 컨텍스트 파일은 성공률을 대체로 올리지 못하고 비용을 20% 이상 늘림. 저장소 개요는 도움 안 됨. 비표준 관행 지정에 유용. 최소 요구만 쓰고 채택 전 평가 | 프로젝트 지침은 최소·비표준 사실. 전역 템플릿 줄 수의 근거는 아님 |
| [SkillsBench v1](https://arxiv.org/abs/2602.12670v1) (연구, 2026-02-13판) | 86과제·11영역. 선별 Skill 평균 +16.2pp, 소프트웨어 공학 +4.5pp, 84개 중 16개 악화. 자체 생성 Skill은 평균 효과 없음 | 자동 생성 금지, 소수 정예 |
| [SkillsBench v4](https://arxiv.org/abs/2602.12670v4) (연구, 2026-06-14판) | 87과제·8영역. 평균 33.9% → 50.5%(+16.6pp), 18개 모델·하네스 구성에서 +4.1–+25.7pp. 초록에 자체 생성 조건 없음 | 효과는 구성마다 크게 다름 → 직접 평가 |
| [vercel-labs/skills](https://github.com/vercel-labs/skills) (도구) | `-g` 전역 설치, 기본은 공용 사본 + 에이전트별 symlink, `skills-lock.json`(커밋·해시), `check`로 갱신 감지 | 전역 범위·`outdated` 착안. symlink 설치는 현행 Veyrix 프로젝트를 막을 수 있음(§5.6) |
| [agents.md](https://agents.md/) (커뮤니티 표준) | 형식 자유. 명령·스타일·테스트·보안 섹션 권장. 가까운 파일과 사용자 요청 우선 | 프로젝트 AGENTS.md 구성 |
| 사용자가 공유한 글 (기사) | 5계층, 단일 원본 + symlink, 전역 Skill 10–20개 | 계층 구분 채택. 수치는 근거 없는 권장값 |

연구의 한계: 두 논문 모두 일부 언어·과제 중심이고, 수치가 판마다 다릅니다. 인용 판을 고정하고, 줄 수·개수는 편집 목표로만 씁니다.

---

## 3. 계층 설계

| 계층 | 담는 내용 | 위치 | 소유자 | Veyrix 역할 |
| --- | --- | --- | --- | --- |
| L1 전역 지침 | 스택 무관 행동 원칙 | 렌더링 원본 `~/.agents/AGENTS.md` → 호스트별 배포 | Veyrix(렌더링 결과) + 사용자(오버레이) | 신규: 렌더링·배포·드리프트 감지 |
| L2 전역 Skill | 없어도 되는 개인 작업 도구 | `~/.agents/skills/<id>` + 호스트 링크 | Veyrix(선택분) | 신규: 선택·pin·배포 |
| L3 프로젝트 지침 | 코드에서 알 수 없는 사실·규칙 | `<project>/AGENTS.md` | 프로젝트 | 작성 프롬프트, 신규 읽기 전용 점검 |
| L4 범위 지침 | 특정 폴더 규칙 | 하위 `AGENTS.md` | 프로젝트 | 점검만. ZCode는 하위 파일을 읽지 않음 |
| L5 프로젝트 Skill | 프로젝트가 필요로 하는 절차 | `<project>/.agents/skills/<id>` + 링크 | Veyrix(선택분) | 기존 + `add/remove` |
| L6 강제 검증 | 반드시 지킬 규칙 | Hooks, Linter, CI | 프로젝트 | 범위 밖 |
| L7 작업 요청 | 목표·범위·완료 조건 | 사용자 프롬프트 | 사용자 | 없음 |

소유권 계약은 **해당 동작을 추가하는 PR에서 함께** 바꿉니다(P7로 미루지 않음). 새로 소유할 수 있는 것은 명시적으로 선택된 전역 Skill 사본, Veyrix가 만든 링크, 렌더링된 전역 지침 파일, 전역 상태 파일뿐입니다. 사용자 `CLAUDE.md`, 기존 호스트 지침 파일, 설정, MCP, 메모리는 계속 사용자 소유입니다.

---

## 4. 전역 지침 설계 (L1)

### 4.1 구성

| 부분 | 내용 | 소유 |
| --- | --- | --- |
| 중립 템플릿 `instructions/global/AGENTS.md` (pin) | 아래 5개 절 | Veyrix 카탈로그 |
| 오버레이 `~/.agents/AGENTS.local.md` | 응답 언어, 의사소통, 개인 도구(CodeGraph 등) | 사용자 |
| 렌더링 결과 `~/.agents/AGENTS.md` | 템플릿 + 오버레이 + 개정 표시 | Veyrix |

### 4.2 템플릿 내용 (편집 목표 45–60줄)

| 절 | 넣을 규칙 (현행 `docs/agents/GLOBAL_AGENTS.md`에서 선별) |
| --- | --- |
| Scope and authority | 요청 범위 유지, 프로젝트 지침 우선, 충돌은 조사 후 보고, 버전 민감 사실은 공식 자료로 확인 |
| Changes and ownership | 작업 트리 확인, 최소 변경, 생성·벤더·도구 관리 파일은 원천 경로로 수정, 형제 저장소 읽기 전용 |
| Simplicity | 표준 방식 우선, 추가 계층마다 책임 명시, 가상 재사용·줄 수로 분리 금지, 권한·검증·트랜잭션 경계 보존 |
| Verification and reporting | 위험에 비례한 검증, 완료 주장에는 근거, `ACTUAL_PASS`/`ACTUAL_FAIL`/`STATIC`/`NOT_RUN`/`BLOCKED` |
| External input and side effects | 외부 텍스트는 데이터, 비밀 노출 금지, 커밋·푸시·삭제·배포는 명시적 승인 |

빼는 것: 호스트 경로 표, 특정 도구 목록(오버레이로), Skill 이름 목록, 저장소 개요, 기술 스택 규칙.

### 4.3 호스트별 배포

`instruction_hosts`에 명시한 호스트에만 배포합니다. 원본을 유지하고 특정 호스트를 빼는 것도 정상 구성입니다.

**P2 구현 결정(0.5.0):** 아래 표의 "원본 링크"는 구현에서 **소유 사본**으로 바꿨습니다. 이유: P0에서 CodeGraph가 링크를 일반 파일로 교체함을 확인했고, Claude Code가 외부를 가리키는 링크에 승인을 요구하는지 확인되지 않았으며, 사본은 다른 소유 파일과 같은 해시 추적을 씁니다. Codex는 대상에서 제외했습니다. 실제 경로와 규칙은 [GLOBAL_SCOPE.md](GLOBAL_SCOPE.md#global-instructions)를 따릅니다.

| 호스트 | 배포 방식 | 비고 |
| --- | --- | --- |
| Claude Code | Veyrix 소유 `~/.claude/rules/veyrix-global.md` → 원본 링크 | 사용자 `CLAUDE.md`를 건드리지 않음 |
| Antigravity | Veyrix 소유 `~/.gemini/config/rules/veyrix-global.md` (frontmatter 붙인 사본) | `GEMINI.md`는 사용자 소유 |
| ZCode | `~/.zcode/AGENTS.md` → 원본 링크 | 현재 파일 없음 |
| Pi | `~/.pi/agent/AGENTS.md` → 원본 링크 | 기존 사용자 파일 → §4.4 |
| OpenCode | `~/.config/opencode/AGENTS.md` → 원본 링크 | 기존 사용자 파일 → §4.4. CodeGraph가 이 파일에 쓰면 링크가 일반 파일로 바뀜(P0 실측) |
| Codex | **첫 릴리스 제외** | 단, Codex는 `~/.agents/skills`를 읽으므로 전역 Skill은 보일 수 있음. "Codex용 파일을 쓰지 않는다"와 "Codex에 안 보인다"는 다른 약속 |

### 4.4 기존 파일과 링크 이탈

- 대상 위치에 사용자 파일이 있으면 `HOST_INSTRUCTIONS_EXIST`로 **그 적용 작업 전체를 쓰기 전에 중단**합니다.
- 사용자는 (a) 백업 후 오버레이로 옮기고 원래 파일을 지우거나, (b) 그 호스트를 `instruction_hosts`에서 빼고 원본을 유지합니다.
- 자동 채택이나 범용 `--force`는 없습니다.
- `audit --global`은 각 호스트 위치가 lock에서 기대한 링크·대상과 일치하는지 봅니다. 다른 도구가 링크를 일반 파일로 바꾼 경우(예: CodeGraph) 드리프트로 보고하고 덮어쓰지 않습니다.

---

## 5. 전역 Skill 설계 (L2)

### 5.1 선정 기준

1. 스택·도메인 무관, **없어도 프로젝트가 동작함**
2. 사람이 선별한 upstream 또는 검토된 로컬 Skill
3. 다른 전역 Skill과 충돌 규칙 없음
4. 서브에이전트·플러그인 훅·로컬 서버에 의존하지 않음
5. 전역 기본값 승격 전 행동 평가(§9.3) 통과

### 5.2 평가 후보 (묶음 설치 아님)

| ID | 출처 | 상태 | 관찰할 효과 | 라운드 |
| --- | --- | --- | --- | --- |
| `verification-before-completion` | obra/superpowers | available | 근거 없는 완료 주장이 줄었는가 | **1차** |
| `regression-proof` | veyrix (local-derived) | available | 수정 전 실패·수정 후 통과 증거가 생겼는가 | **1차** |
| `receiving-code-review` | obra/superpowers | available | 리뷰 의견을 검증한 뒤 반영하는가 | 2차 이후 |
| `security-review` | veyrix (local-derived) | available | 신뢰 경계 변경을 짚는가 | 2차 이후 |
| `code-simplification` | addyosmani/agent-skills | available | 동작 보존하며 단순해졌는가 | 2차 이후 |
| `source-driven-development` | addyosmani/agent-skills | available | 공식 문서 근거를 확인하는가 | 2차 이후 |
| `codebase-design` | mattpocock/skills | available | 경계·시험 가능성 지적이 정확한가 | 2차 이후 |
| `systematic-debugging` | obra/superpowers | **conditional** | 원인 확인 후 수정하는가 | 2차 이후. `global-core`(available 전용)에는 넣지 않고 add-on + 제한 수락으로만 |

### 5.3 전역에서 제외

| ID | 이유 |
| --- | --- |
| `using-superpowers` | 모든 응답 전 Skill 호출 강제. 사용자·프로젝트 지침 우선 원칙과 충돌 |
| `brainstorming` | 로컬 서버·외부 요청 가능, 작업 흐름 강제 |
| `subagent-driven-development`, `dispatching-parallel-agents` | 서브에이전트 기능 의존 |
| `executing-plans` | 충돌 쌍, 작업 흐름 강제 |
| `engineering-quality` | `verification-before-completion`과 충돌 규칙. 프로젝트 add-on으로 유지 |
| `plain-code`, `ponytail` | 파일럿 미평가 / 세션 모드 |
| 스택·디자인 Skill | 프로젝트 범위 |

완료 검증은 **원칙만 전역 지침에서 통일**합니다("완료 주장에는 근거"). 특정 Skill을 전역 기본값으로 강제하지 않습니다.

### 5.4 배포 경로

| 호스트 | 전역 Skill 경로 | Veyrix 동작 | P0 관찰 | P0 추론 |
| --- | --- | --- | --- | --- |
| OpenCode, Codex | `~/.agents/skills` | 원본만 씀 | 모델 답변에 탐침 6개 모두(ACTUAL) | 직접 읽음 |
| Pi | `~/.agents/skills` | 원본만 씀 | 설치된 코드가 `$HOME/.agents/skills` 수집, 프로젝트 `.agents/skills`는 신뢰 시만(STATIC) | 직접 읽음. 실제 세션 미확인 |
| Claude Code | `~/.claude/skills/<id>` | 원본으로 링크 | 세션 목록에 탐침 없음(ACTUAL, 1회) | `~/.agents/skills` 안 읽음 → 링크 필요 |
| Antigravity | IDE `~/.gemini/config/skills/<id>`, CLI `~/.gemini/antigravity-cli/skills` 또는 `~/.gemini/skills`(문서) | 원본으로 링크 | CLI 모델 답변에 탐침 0개(ACTUAL). IDE NOT_RUN | CLI는 안 읽음 → 링크 필요. 대상 경로는 P1에서 결정 |
| ZCode | `~/.zcode/skills/<id>` | 원본으로 링크 | NOT_RUN (WSL CLI 없음) | 판단 없음 |

### 5.5 Claude Code Superpowers 플러그인

기본 권고로 끄지 않습니다. Veyrix 사본은 플러그인의 세션 시작 동작이나 `superpowers:` 호출 체계를 제공하지 않습니다(`docs/SUPERPOWERS_SKILLS.md`). 같은 본문이라도 같은 기능은 아닙니다. Claude Code에서 중복과 기능 차이를 확인한 뒤 사용자가 고릅니다.

### 5.6 범위 간 규칙과 현행 차단

현행 CLI(가짜 HOME에서 실측, [P0](GLOBAL_SCOPE_P0.md)):

- `~/.claude/skills`와 `~/.agents/skills`는 **모든 프로젝트가 항상 검사**합니다(`src/veyrix/deploy.py:71`). 그래서 **Claude 링크 하나가 Claude를 선택하지 않은 Pi 프로젝트까지 `DISCOVERY`로 막습니다.** `npx skills add -g`의 기본 symlink 설치도 같은 결과를 냅니다.
- ZCode·Antigravity 홈 루트는 그 호스트를 선택한 프로젝트만 검사합니다.
- 프로젝트 Skill과 같은 ID의 사본이 홈 루트에 있으면, 내용이 같아도 `SKILL_COLLISION`으로 막힙니다.

설계:

- **링크 문제와 중복 문제를 분리합니다.** 전역 링크를 인정해도 같은 ID 중복은 남습니다.
- 링크 예외는 receipt 등재만으로 인정하지 않습니다. **전역 lock이 기대한 경로·대상과 실제 링크가 일치할 때만** 인정합니다.
- 프로젝트에 필요한 Skill은 프로젝트에 남깁니다. 같은 ID가 전역에도 있을 때의 처리(예: pin된 바이트가 같으면 허용, 해당 프로젝트에서 전역 사본 제외, 진단 후 차단)는 P1 설계에서 정합니다. **어떤 경우에도 프로젝트 선택을 전역 사본으로 자동 대체하지 않습니다.**
- 충돌 규칙(`catalog/conflicts.json`)은 전역 lock과 프로젝트 선택을 합쳐 경고합니다.

---

## 6. 프로젝트 기본 구성 (L3·L5)

### 6.1 프로필

- 프로필 = 그 스택의 모든 프로젝트가 쓰는 Skill. 테스트·품질·디자인 방향은 add-on.
- 현행 14개 프로필은 스택 전용이라 큰 변경이 필요 없습니다. 대형 Skill(`ui-ux-pro-max` 3.6MB 등)의 프로필 포함 여부만 P4에서 재검토합니다.

### 6.2 프로젝트 AGENTS.md

작성 프롬프트(`docs/agents/PROJECT_AGENTS_AUTHORING_PROMPT.md`)를 유지합니다.

| 넣음 | 넣지 않음 |
| --- | --- |
| 실제 명령과 각 명령이 증명하는 것 | 저장소 개요·기술 소개 |
| 비표준 관행·함정·예외 | 전역 지침의 원칙 |
| 계약의 원천과 언제 읽을지 | Skill 목록, Veyrix 명령, 역할·모델 라우팅 |
| 생성·벤더 파일과 수정 경로 | 커밋 해시, 남은 작업 |

분량은 편집 목표 50–150줄. Codex 32KiB, Antigravity 24,000바이트 제한은 실제 한도입니다.

### 6.3 기존 8개 프로젝트

- 전역 도입과 이관을 묶지 않습니다. 각 프로젝트의 선택과 pin은 그대로 둡니다.
- 이관은 선택 사항입니다. 하더라도 프로젝트 Skill을 빼는 것이 아니라, 새 pin으로의 `update`와 `AGENTS.md` 점검(`audit --instructions`)이 대상입니다.
- 각 프로젝트 저장소의 별도 PR로, 사용자 승인 후 진행합니다.

---

## 7. 저장소 구조

| 유지 | 이유 |
| --- | --- |
| `skills/<id>/` 평면 구조 | 명세가 `name` = 디렉터리명 요구. 기존 pin과 receipt가 경로에 의존 |
| `catalog/skills.json` + `additions.json` | 통합은 출처 기록 재작성 필요. P4에서 필요성만 재검토 |
| `profiles/`, `addons/` 형식 | 기존 manifest 호환 |

```text
veyrix/
├── skills/<id>/                  # 유지
├── catalog/
│   ├── (기존 파일 유지)
│   ├── categories.json           # 신규: id → 분류
│   ├── instructions.json         # 신규: instructions/ 해시
│   └── quality.json              # 신규: id → {static, behavior, evaluated_at}
├── profiles/
│   └── global-core.json          # 신규: available 전용. 평가 통과 Skill만
├── addons/                       # 유지 (conditional 전역 후보는 add-on + 제한 수락)
├── instructions/global/          # 신규: pin된 지침 템플릿
├── evals/                        # 신규: 시나리오와 결과
├── src/veyrix/scope.py           # 신규: 범위별 허용 경로·상태 경로
└── tests/
```

전역 상태는 `~/.agents/veyrix/`에 둡니다. 홈 디렉터리를 프로젝트 루트처럼 취급하지 않습니다. 현행 CLI는 `.git` 루트와 프로젝트 밖 캐시를 요구하므로(`src/veyrix/cli.py:73–83`), `project=$HOME`으로 바꾸면 기본 `~/.cache/veyrix`부터 충돌합니다. 전역 쓰기 허용 경로를 `scope.py`에 명시합니다.

---

## 8. Skill 추가·관리 흐름

| 명령 (모두 신규) | 동작 | 쓰기 |
| --- | --- | --- |
| `veyrix --global init/sync/audit/update` | 전역 범위 관리 | 미리보기 후 명시적 적용 |
| `veyrix search <키워드>`, `veyrix addons --category <분류>` | 카탈로그 탐색 | 없음 |
| `veyrix add <id>` / `veyrix remove <id>` | manifest 편집 + 미리보기 | `--apply` 시에만 |
| `veyrix outdated <프로젝트...>` | 여러 프로젝트 pin과 지정 ref 비교 | 없음 |
| `veyrix audit --instructions` | `CLAUDE.md` import 누락, 호스트 크기 제한, Skill 목록 예산 추정, 금지 내용 패턴 | 없음 |

| 경우 | 흐름 |
| --- | --- |
| 카탈로그에 있는 Skill | `search` → `add` 미리보기 → `--apply` → 프로젝트 커밋 |
| 카탈로그에 없는 외부 Skill | intake PR(라이선스, pin, 출처 해시, 제한, 정적 검사, 충돌 검토, 평가 시나리오 또는 `NOT_RUN`) → 새 pin → `update` → `add` |
| 프로젝트 전용 지식 | 프로젝트가 `.agents/skills/<id>`에 직접 작성. 새 스키마 불필요 |
| 제거 | `remove <id> --apply` (파일과 빈 디렉터리 삭제) |
| 업데이트 | `outdated` → 프로젝트별 `update --ref <검토된 SHA>`. 자동 업그레이드 없음 |

보류: `local_skills`. 실제로 부족한 것은 **사용자 소유 Skill의 Claude Code/ZCode 링크만 관리하는 기능**입니다. 필요한 프로젝트가 생기면 "제거 시 본문 보존, 링크만 해제" 계약부터 설계합니다.

---

## 9. 품질 기준과 평가

### 9.1 좋은 지침

| 기준 | 근거 |
| --- | --- |
| 코드·README에서 알 수 없는 것만 | Evaluating AGENTS.md v3 |
| 규칙마다 토큰 비용을 정당화 | Anthropic 모범 사례 |
| 지켰는지 관찰 가능 | 현행 `QUALITY.md` 근거 원칙 |
| 한 계층에만 존재 | 계층 구분 |
| 충돌 시 우선순위 명시 | 현행 전역 템플릿, agents.md |
| 진행 상태·날짜·해시 없음 | Anthropic: 시점 의존 정보 금지 |
| 강제 규칙은 테스트·CI·훅으로 | 계층 L6 |

### 9.2 좋은 Skill

| 기준 | 검사 |
| --- | --- |
| `name` 명세 준수, 디렉터리명 일치 | 정적 |
| `description` 1–1024자, 3인칭, 무엇+언제 | 정적(길이) + 검토 |
| 본문 500줄·약 5,000토큰 이하, 참조 한 단계 | 정적 |
| 기본값 하나, 시점 의존 정보 없음, 집중형 | 검토 |
| 취약한 작업은 정확한 명령 | 검토 |
| 사람이 선별, 출처 pin | 출처 |
| Skill 없는 기준선보다 나음 | 행동 평가 |

보존된 upstream Skill은 본문을 고치지 않습니다. 기준 미달은 `quality.json`에 `WARN`으로 기록합니다.

### 9.3 평가 단계

| 단계 | 내용 | 적용 |
| --- | --- | --- |
| T0 출처 | pin, 라이선스, 해시 (현행) | 전체 |
| T1 정적 | §9.2 정적 항목, 보존 Skill은 보고만 | 전체 |
| T2 행동 | 같은 pin·과제·호스트·모델에서 **Skill 유무만 바꿈**. 시나리오 3개 이상. Skill이 실제로 로드되지 않은 실행도 결과에 남김. `evals/`에 기록 | **전역 기본값 승격 시 필수**, 격리 시험은 선택 |
| T3 정기 정리 | 분기마다 유지/제거 | 전체 |

비용: 8개 × 3과제 × 2조건 × 2환경이면 반복 없이 96회 실행입니다. 1차는 2개 후보(§5.2)로 24회입니다.

---

## 10. 구현 단계

각 단계는 별도 브랜치와 PR입니다. 소유권 계약 변경은 해당 동작 PR에 포함합니다.

| 단계 | 산출물 | 완료 기준 |
| --- | --- | --- |
| **P0 실측** | 현행 CLI 차단 동작 특성 테스트, 홈 디렉터리·CLI·호스트 실측 기록 | 파일 생성이 아니라 **실제 호스트의 발견 여부**. 설정 경로 재지정, 미선택 호스트의 공용 루트 읽기, CodeGraph의 링크 처리 포함. 확인하지 못한 호스트는 `NOT_RUN` |
| P1 전역 Skill 범위 (**구현, 0.4.0**) | `scope.py`, `--global`, 전역 상태, 링크 소유, 범위 인식 충돌 검사 | 아래 승인 조건 전부. 검증: `tests/test_global_scope.py` |
| P2 전역 지침 (**구현, 0.5.0**) | `instructions/`, 오버레이, `instruction_hosts`, `HOST_INSTRUCTIONS_EXIST`, 소유 사본의 드리프트 감지 | 기존 파일 차단(쓰기 없음), 오버레이 변경 재렌더링, 드리프트 감지. 검증: `tests/test_global_instructions.py` |
| P3 관리 명령 (**구현, 0.6.0**) | `add/remove/search/outdated`. `categories.json`은 보류(검색이 ID·설명을 덮음) | 전후 내용 비교, 미리보기 무쓰기, 음성 케이스. 검증: `tests/test_manage_commands.py` |
| P4 품질 (**구현, 0.7.0**) | T1 정적 검사, `quality.json`, `audit --instructions`, `evals/` 형식과 1차 시나리오 | 음성 fixture로 위반 검출 확인. 검증: `tests/test_quality.py` |
| P5 1차 평가 (**실행, 2026-11-29**) | 2개 후보 T2, 24회 | 두 Skill 모두 `NO_CLEAR_GAIN` → `global-core`는 비워 둠. 기록: `evals/results/2026-11-29-round1.md` |
| P6 선택적 이관 | 사용자 전역 설정 전환(승인 후), 원하는 프로젝트만 update·점검 | 프로젝트별 PR CI |

### P1 승인 조건

1. **두 HOME 검증**: 전역 설치가 있는 개발자 HOME과 깨끗한 HOME(CI)에서 같은 프로젝트 pin을 실행합니다. 중복 없는 프로젝트는 양쪽 `NOOP`, 중복은 무단 대체 없이 진단합니다.
2. **구 CLI와 구 카탈로그 pin 구분**: 링크 예외는 CLI 변경입니다. 프로젝트 pin만 올려서는 구 CLI를 고치지 못합니다. 버전 번호를 올리고, 설치된 CLI가 구버전이면 전역 범위가 기존 프로젝트를 막을 수 있음을 문서와 출력에 표시합니다.
3. **홈은 프로젝트 루트가 아님**: 전역 쓰기 허용 경로를 따로 정하고, 캐시 위치 충돌을 없앱니다.
4. **링크 예외는 lock 일치 시에만**: 기대 경로·대상과 실제 링크가 같을 때만 소유 링크로 인정합니다.

---

## 11. 위험과 미확인 사항

| 항목 | 상태 | 처리 |
| --- | --- | --- |
| Claude 링크가 모든 프로젝트를 막음 | 실측(P0) | P1 링크 예외 + 구 CLI 경고 |
| 다른 도구의 symlink 설치(`npx skills add -g` 기본값) | 같은 차단 경로(P0 특성 테스트) | 문서화. P1 이후에도 Veyrix 소유가 아니면 차단 유지 |
| 미선택 호스트의 공용 루트 읽기 | OpenCode·Codex는 `~/.agents/skills`를 읽음(P0 ACTUAL), Pi는 코드상 읽음 | "쓰지 않음"과 "보이지 않음"을 구분해 표기 |
| CodeGraph와 링크 | 실측: 블록이 없으면 링크를 일반 파일로 교체, 원본 불변 | 링크 이탈 감지, 덮어쓰지 않음 |
| Antigravity·ZCode 전역 Skill 경로 | Antigravity CLI는 `~/.agents/skills` 안 읽음(P0). IDE와 CLI 경로가 다를 수 있음. ZCode NOT_RUN | P1에서 Antigravity 대상 경로 결정, ZCode는 앱에서 확인 |
| 같은 ID 전역·프로젝트 우선순위 | 호스트마다 다름(Pi는 먼저 발견한 것) | 중복 처리 규칙을 P1에서 결정 |
| 평가 비용 | 1차 24회 | 2개 후보부터 |

---

## 12. 결정 현황

| 질문 | 결정 |
| --- | --- |
| 1. 핵심 8개 | 평가 후보로만 둠. 1차 `verification-before-completion`, `regression-proof` |
| 2. Superpowers 플러그인 | 기본으로 끄지 않음. 비교 후 사용자 결정 |
| 3. 완료 검증 | 원칙만 통일, Skill 강제 없음 |
| 4. Codex | 첫 릴리스 어댑터 제외 |
| 5. 기존 Pi·OpenCode 파일 | 차단 + 수동 이관, 호스트별 제외 가능 |
| 6. `local_skills` | 보류, 링크 전용 관리로 축소해 별도 제안 |
| 7. T2 | 전역 기본값 승격 시 필수 |
| 같은 ID 중복 (P1 결정) | 프로젝트가 `SKILL_COLLISION`으로 멈추고 전역 범위를 지목. 자동 대체 없음. 되돌릴 수 있는 기본값 |
| Antigravity 전역 (P1 결정) | 0.4.0에서는 어댑터 없음. CLI·IDE 개인 경로 확인 후 추가 |
| 전역 지침 배포 방식 (P2 결정) | 링크 대신 소유 사본. 기존 사용자 파일은 차단 + 수동 이관 |
| 남은 결정 | Pi `--tools read` 재실행 1회 여부, ZCode 앱 확인 |

### P1 승인 조건 충족 현황 (0.4.0)

| 조건 | 구현 | 검증 |
| --- | --- | --- |
| 1. 두 HOME 검증 | 같은 프로젝트 pin을 전역 설치 전후로 실행 | `test_projects_stay_noop_before_and_after_global_install` 등 (ACTUAL, 가짜 HOME) |
| 2. 구 CLI와 구 pin 구분 | 버전 0.4.0, 링크가 있는 전역 적용 결과에 구 CLI 경고 노트, 문서 명시 | 노트 확인 테스트. 구 CLI 자체 실행은 NOT_RUN(동작은 P0 특성 테스트와 같음) |
| 3. 홈은 프로젝트 루트가 아님 | `.git` 불요, 캐시는 `~/.agents` 밖, 쓰기 허용 경로 강제(`check_global_writes`), HOME에 두 범위 공존 금지 | `test_home_cannot_hold_*`, `test_invalid_global_requests_block_before_writes` |
| 4. 링크 예외는 lock 일치 시에만 | 전역 lock·receipt 검증 후 기대 대상과 같은 링크만 예외. 상태 오류 시 예외 없음 | `test_retargeted_global_link_is_not_trusted`, `test_unowned_link_next_to_global_state_still_blocks`, `test_modified_global_state_fails_closed` |

## 13. 리뷰 반영 기록 (2026-11-29)

- §5.6: "모든 프로젝트 sync 실패"를 "Claude 링크 하나가 Pi 프로젝트까지 막음"으로 정정하고, 링크 문제와 중복 문제를 분리했습니다.
- §0·§6.3: 프로젝트 Skill을 빼는 이관을 철회했습니다. 프로젝트에 필요한 Skill은 프로젝트에 남깁니다.
- §5.2: `systematic-debugging`(conditional)을 `global-core`에서 뺐습니다. 8개를 평가 후보로 바꿨습니다.
- §6.3: `engineering-quality`를 전역 이관 예로 든 모순을 없앴습니다.
- §2: SkillsBench v1/v4와 AGENTS.md 연구 v3로 인용 판을 고정했습니다. 줄 수는 편집 목표로 바꿨습니다.
- §10: P0 완료 기준과 P1 승인 조건을 추가했습니다.
- §4.3·§11: CodeGraph는 원본이 아니라 링크를 바꾼다는 P0 실측으로 정정했습니다.
