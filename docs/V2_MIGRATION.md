# Veyrix 2 · V5 이관

작성: 2026-11-30. 대상: [REDESIGN.md](REDESIGN.md) §10의 V5. 원본 프로젝트 7개는 2026-11-30에 이관했습니다(§4).

2026-12-09 기준: atelier와 dongnemoa는 개인 모드로 바꿨습니다. fms는 공유 모드지만 veyrix.json은 아직 커밋하지 않았습니다.

## 1. 이관 방식

`veyrix2 migrate`(화면에서는 `m`)는 v1 프로젝트를 Skill 파일을 바꾸지 않고 Veyrix 2로 옮깁니다.

| 단계 | 내용 |
| --- | --- |
| 확인 | `veyrix.lock.json`과 `.agents/veyrix/managed.json`의 `lock_sha256`이 맞는지 봅니다. 다르면 멈춥니다. OpenCode/OMO 설정에 Skill을 넣은 v1 프로젝트(`routes`)는 멈춥니다. Veyrix 2는 OMO 설정을 고치지 않습니다. |
| 선택 | v1 Skill 집합을 **그대로** 재현합니다. 키트는 그 Skill이 v1에서 모두 선택된 경우에만 쓰고, 나머지는 개별 Skill로 둡니다. v1 대상(`hosts`, `pi`, `opencode-omo`)은 이 PC 에이전트 중 꺼 둘 것으로 바꿉니다. |
| 인계 | v1이 기록한 파일·링크 중 **바이트와 대상이 그대로인 것만** Veyrix 2 소유로 기록합니다. 수정된 경로는 그대로 두고 이후 충돌로 보여 줍니다. |
| 모드 | v1 Skill 파일이 이미 커밋돼 있으면 공유 모드(`veyrix.json`), 아니면 개인 모드가 기본입니다. `--share`/`--personal`로 바꿀 수 있습니다. |
| 정리 | v1 상태 파일 3개(`veyrix.yml`, `veyrix.lock.json`, `.agents/veyrix/managed.json`)와 그대로인 Pi wrapper(`.pi/prompts/veyrix-*.md`)를 `~/.veyrix/backups/`에 백업한 뒤 지웁니다. v1 CLI와 Veyrix 2가 같은 파일을 소유하지 않게 하기 위해서입니다. |
| 맞춤 | 이후 일반 적용으로 보관함 버전과 맞춥니다(업무 PC에서 충돌이 있으면 멈춤). |

v1 카탈로그 출처는 `veyrix2 library import-v1`로 `sources/<id>.json`에 옮겼습니다(220개).

| 분류 | 개수 | `library update` |
| --- | --- | --- |
| upstream 그대로(`preserved`, 기본 카탈로그 `external`) | 80 | 가능. 이후 `sources/<id>.json`이 파일을 소유하고 `catalog/quality.json` 정적 항목은 빠집니다 (2026-12-08 수정) |
| Veyrix가 감싸거나 고침(`wrapped`, `external-adapted`, `external-wrapped`), 로컬 작성, 공식 문서 기반, 단일 파일만 가져온 것 | 140 | 거부 (원본을 다시 받으면 그 작업이 사라짐) |

## 2. 리허설 결과 (ACTUAL, 사본)

방법: 7개 프로젝트에서 이관에 필요한 부분(`.git`, v1 상태, `.agents`, `.claude`, `.zcode`, `.pi`, 루트 매니페스트)만 임시 폴더로 복사했습니다. 보관함도 저장소의 `skills/`, `kits/`, `catalog/` 사본을 썼습니다. PC 설정은 에이전트 6개, **업무 PC**(충돌 시 멈춤)입니다. 각 사본에서 `migrate`(미리보기) → `migrate --yes` → `sync`(미리보기)를 실행했습니다.

| 프로젝트 | v1 | Skill | 키트 + 개별 | 모드 | 인계 파일/링크 | 이관 | Skill 파일 변경 | 이후 sync |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| atelier | pi, react-vite | 16 | react-vite + 13 | 공유 | 280 / 0 (Pi만, 링크 없음) | 0 | 0 | already in place |
| dongnemoa | 4 hosts, react-native-expo | 12 | react-native-expo + 10 | 공유 | 211 / 24 | 0 | 0 | already in place |
| fms | claude-code, frontend-web | 7 | web-frontend + 5 | 공유 | 194 / 7 | 0 | 0 | already in place |
| inkmaid | 3 hosts, kotlin-android | 13 | kotlin-android + 9 | 개인 | 182 / 13 | 0 | 0 | already in place |
| microservice | 4 hosts, java-spring-maven | 35 | playwright, spring-security + 33 | 개인 | 438 / 70 | 0 | 0 | already in place |
| see-you-later | 3 hosts, kotlin-android | 15 | kotlin-android + 11 | 공유 | 158 / 15 | 0 | 0 | already in place |
| smartfarm-flutter | 2 hosts, flutter | 18 | flutter + 15 | 공유 | 230 / 18 | 0 | 0 | already in place |

- 7개 모두 이관 종료 코드 0, Skill·링크 경로 변경 0, v1 상태 파일 남음 0, 이후 적용할 변경 0이었습니다.
- microservice는 `spring-maven` 키트를 쓰지 않았습니다. v1 고정 시점(`9402904`)에는 `plain-code`가 없었기 때문입니다. 같은 구성을 유지하는 것이 원칙입니다.

## 3. 리허설에서 고친 문제

| 문제 | 영향 | 수정 |
| --- | --- | --- |
| SSH 별칭으로 clone한 프로젝트의 키가 `mmon/unofficialmmon/atelier`처럼 별칭을 포함 | 다른 PC(별칭이 다르거나 HTTPS clone)에서 저장된 선택을 못 찾음 | `ssh -G <별칭>`으로 실제 host를 찾아 키를 만듦. 실패하면 별칭 유지. Windows OpenSSH도 지원 |
| v1이 `SKILL.md` 한 파일만 가져온 Skill(예: `humanizer`)이 갱신 가능으로 기록됨 | 갱신하면 저장소 루트 전체를 받아 관계없는 파일이 추가됨 | 단일 파일 Skill은 갱신 불가로 기록 |
| 커밋이 같은데 v1 카탈로그가 덧붙인 라이선스 파일 때문에 "변경 1개"로 표시 | 혼란스러운 미리보기 | 커밋이 같으면 "최신"으로 표시하고 차이는 참고로만 안내 |
| YAML 여러 줄 description(`description: |`)을 "1자"로 읽음 | 검색 설명·품질 신호가 틀림 | block scalar 읽기 추가 |

## 4. 원본 이관 (ACTUAL, 2026-11-30)

이 PC(WSL, 개인 PC, 에이전트 6개, 보관함 `~/.veyrix/repo` 관리형)에서 원본 7개를 이관했습니다. 프로젝트마다 이관 전후의 `git status`와 Skill·링크 파일 해시를 비교했고, 예상 밖 변경이 있으면 멈추도록 했습니다.

| 프로젝트 | 모드 | 예상 밖 변경 | Skill·링크 파일 변경 | 이후 상태 | 남은 커밋 대상 |
| --- | --- | --- | --- | --- | --- |
| see-you-later | 공유 | 0 | 0 | nothing to do | v1 파일 6개 삭제, `veyrix.json` |
| atelier | 공유 | 0 | 0 | nothing to do | v1 파일 6개 삭제, `veyrix.json` |
| dongnemoa | 공유 | 0 | 0 | nothing to do | `veyrix.json` (v1 상태 파일은 원래 미추적) |
| fms | 공유 | 0 | 0 | nothing to do | v1 파일 3개 삭제, `veyrix.json` |
| inkmaid | 개인 | 0 | 0 | nothing to do | 없음 (v1 파일 미추적) |
| microservice | 개인 | 0 | 0 | nothing to do | 없음 (v1 파일 미추적) |
| smartfarm-flutter | 공유 | 0 | 0 | nothing to do | v1 파일 3개 삭제, `veyrix.json` |

- 프로젝트 저장소에는 커밋하지 않았습니다. 모든 프로젝트에 진행 중인 변경이 있고 일부는 main이 아닌 브랜치에 있었습니다.
- **결정 (2026-12-01): 기존 프로젝트 저장소에는 반영하지 않습니다.** 이관 결과(v1 파일 삭제, `veyrix.json`, `.veyrix/`)는 각 작업 트리에 커밋 없이 남아 있습니다. 공유 모드 5개 프로젝트에는 이관 커밋을 담은 로컬 브랜치 `chore/veyrix2-migrate`가 있습니다(push하지 않음). smartfarm의 브랜치는 v1 설정 커밋이 있는 `docs/benchmarking-method` 위에 있습니다.
- v1 파일은 `~/.veyrix/backups/<project>/migrate-*`에 백업했습니다.
- 7개 프로젝트의 선택은 보관함 `projects/`에 커밋되어 원격에 push되었습니다(`e4dea73`).

이관 중 발견해 고친 문제(#41): 새로 clone한 보관함에 Git 이름·이메일이 없어 선택 커밋이 실패했는데 이관이 이를 숨겼습니다. 이제 `GIT_IDENTITY`로 설정 방법을 안내하고, `sync`가 커밋되지 않은 선택을 먼저 커밋합니다. 또 보관함이 도구 저장소이기도 해서 main이 자주 움직이므로, 아직 push하지 않은 로컬 커밋이 선택 파일뿐이면 `sync`가 원격 위로 다시 얹은 뒤 push합니다.

## 5. 회고 이후 변경 (2026-12-01)

다시 검증하면서 찾은 문제와, 그 과정에서 바꾼 선택입니다.

| PR | 내용 |
| --- | --- |
| #43 | 필수 동반 Skill(`required_skills`) 자동 포함, 롤백 실패를 성공으로 안내하던 문제, 화면에서 v1 이관 오류 표시, `AGENTS.md`에 v2 규칙 |
| #44 | 이미 추적 중인 선택 파일을 수정하면 sync가 실패(`runGit`의 trim이 첫 status 경로의 첫 글자를 자름). `git status --porcelain -z`로 읽음 |
| #45 | #43 이후 status·홈 화면이 동반 Skill을 모른 채 비교해 "아직 적용 안 됨"으로 보이던 문제 |
| #46 | v2 전역 범위(`veyrix2 global`), 아래 §6 |

선택 변경(사용자 승인, `veyrix2 undo`로 되돌릴 수 있음):

| 프로젝트 | 변경 | 근거 |
| --- | --- | --- |
| atelier | Claude Code 켬 | Claude Code 10세션에서 선택된 Skill 호출 0회. v1 설정이 Pi 전용이었고 이관이 그대로 옮겼음 |
| microservice | Skill 35개 → 3개(+ 동반 `ui-craft`) | 90일 동안 32개 호출 0회, 목록 텍스트 11,949자로 추정 예산(~8,000자) 초과 |

로딩 확인: 7개 프로젝트의 모든 에이전트 경로에서 `SKILL.md`·`name`·`description` 정적 검사 통과(STATIC). Claude Code 기록에 microservice(3개 Skill)와 see-you-later(`no-ai-slop`, `security-review`)의 실제 호출이 있음(ACTUAL). 다른 에이전트는 호출 기록을 남기지 않아 NOT_RUN.

## 6. 전역 상태 이관 (ACTUAL, 2026-12-01)

이 PC의 v1 전역 상태는 Skill 0개, Claude Code 지침 1개(`~/.agents/AGENTS.md`, `~/.claude/rules/veyrix-global.md`)였습니다. 먼저 이 상태를 복사한 가짜 HOME과 bare 원격 보관함에서 리허설한 뒤 실제로 이관했습니다.

| 단계 | 결과 |
| --- | --- |
| `veyrix2 global migrate --yes` | v1이 쓴 파일 2개 인계, v1 상태 파일 3개 백업 후 정리(`~/.veyrix/backups/global/migrate-*`), 보관함 `global.json` 커밋 |
| `veyrix2 global sync --yes` | 사본 2개 다시 렌더링. v1 결과와 다른 곳은 헤더 한 줄(`veyrix2` 안내)뿐, 두 사본은 동일 |
| 다시 `veyrix2 global sync` | Nothing to change |
| HOME 전후 비교 | 위 2개 파일과 정리한 v1 상태 파일 3개 외 변경 없음. 다른 도구의 Skill(`~/.agents/skills`, `~/.claude/skills`) 그대로 |
| 리허설의 `global undo` | v1 렌더링으로 바이트 단위 복원 확인 |

## 7. 남은 일

- 화면·명령어 출력 언어 통일(#49), Skill 등록 화면(#48), 평가 자동 실행(`veyrix2 eval`, #50·#52)은 끝났습니다. 평가 결과는 [evals/results/2026-12-01-round2.md](../evals/results/2026-12-01-round2.md).
- 실제 로딩(2026-12-01, canary Skill): Claude Code, Codex, Pi(신뢰한 프로젝트에서만), OpenCode, ZCode 0.17.1, Antigravity CLI 모두 ACTUAL. ZCode는 `.agents/skills`를 직접 읽으므로 v2는 `.zcode/skills` 링크를 더 만들지 않고, 이전에 만든 소유 링크는 다음 적용 때 지웁니다.
- **v1 CLI(`veyrix`)를 제거했습니다 (2026-12-01).** 사용자가 결정했습니다(다른 PC에서 v1을 쓰지 않음). `src/veyrix/`, `pyproject.toml`, v1 래퍼(`commands/`, `pi-prompts/`), `profiles/`, `addons/`, v1 전용 테스트와 문서를 지웠습니다. `veyrix2 migrate`와 `veyrix2 global migrate`는 v1 상태 파일을 계속 읽으므로 남은 v1 프로젝트도 이관할 수 있습니다. 이관할 수 없는 경우(OMO 경로, 손상된 v1 lock 등)의 안내는 v1 CLI 대신 백업·Git 기록에서 복원하거나 v1 파일을 지우고 `veyrix2`로 새로 고르라고 바뀌었습니다.
- `veyrix2 library add`로 등록한 Skill은 `catalog/*.json`이 아니라 `sources/<id>.json`으로 검사합니다(`tools/check_catalog.py`의 `check_registered`, 파일 sha256 일치). 정적 품질 표(`catalog/quality.json`)는 큐레이션한 카탈로그만 다루고, 등록한 Skill의 평가 판정은 `evals/results/summary.json`에서 읽습니다. 이전에는 등록하면 카탈로그 검사가 실패했습니다.

남은 일은 없습니다.
