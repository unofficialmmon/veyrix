# Veyrix 2 재설계 (UX 우선, 초안 2)

작성: 2026-11-30. 상태: **구현됨** (V1–V7, 2026-12-01). 아래 본문은 설계 당시 기록입니다. 화면·명령 이름의
`veyrix`는 실제로 `veyrix2`이고(§11 #8), 실제 명령과 동작은 [cli/README.md](../cli/README.md)가 기준입니다.
배경 근거(벤치마킹, 사용량, 연구): [STRATEGY.md](STRATEGY.md). harness는 2026-12-02에 `harness/`로 합쳤고
(#59–#62), 2026-12-09에 개발을 중단하고 저장소에서 제거했습니다.

확정된 결정:

- v2는 **TypeScript로 새로 작성**합니다. v1(Python)은 이관이 끝날 때까지 유지보수만 합니다.
- 조작은 **키보드 화면 중심**입니다(방향키·Space·Enter). 명령어는 스크립트·자동화용으로 함께 제공합니다.
- 지원 에이전트 6개: **Claude Code, Codex, Pi, OpenCode, ZCode, Antigravity**. 화면에서 켜고 끕니다.
- 덮어쓰기는 **PC별 보호 수준**으로 정합니다. 개인 PC는 덮어쓰기 허용, 업무 PC는 보호.

---

## 1. 제품 한 줄

**"내 Skill 보관함을 한 번 만들어 두면, 어느 PC·어느 프로젝트에서든 `veyrix` 실행 한 번으로 알맞은 Skill이 준비된다."**

| 지금 (v1) | 바꿀 모습 (v2) |
| --- | --- |
| `veyrix init --target … --profile … --addon …`을 직접 입력 | `veyrix` 실행 → 화면에서 고르고 Enter |
| 프로필·add-on·target·host·제한 수락을 알아야 함 | 보이는 개념은 4개: 보관함, 키트, 프로젝트, 이 PC |
| 선택 결과를 프로젝트에 커밋하는 구조 | 기본은 커밋하지 않음. 필요할 때만 공유 모드 |
| Windows는 symlink 권한이 없으면 사실상 사용 불가 | Windows, macOS, Linux, WSL 모두 같은 화면·같은 흐름 |
| 덮어쓰기는 어떤 경우에도 불가 | 개인 PC는 백업 후 덮어쓰기, 업무 PC는 보호 |

참고: 7개 프로젝트 중 5개가 Skill 파일을 Git에 커밋하고 있습니다(`atelier` 281개, `smartfarm-flutter` 231개 등). 이관할 때 유지할지 고르게 합니다.

---

## 2. 용어 (사용자에게 보이는 것만)

| 용어 | 쉬운 설명 | 비유 |
| --- | --- | --- |
| **보관함** | 내가 고른 Skill 원본을 모아 두는 내 Git 저장소. 키트, 프로젝트별 선택, 전역 지침도 여기 저장 | 앱스토어에서 "내 라이브러리" |
| **키트** | 함께 쓰는 Skill 묶음 + "이런 프로젝트에 맞음" 조건 | 플레이리스트 |
| **프로젝트 설정** | 이 프로젝트에 어떤 키트·Skill을 켰는지 | 앱별 설정 |
| **이 PC** | 이 컴퓨터에 설치된 에이전트, 경로, 보호 수준. PC마다 다르므로 동기화하지 않음 | 기기별 설정 |
| **공유 모드** | 프로젝트 설정과 Skill 사본을 프로젝트 저장소에 커밋해 팀원도 쓰게 하는 모드 | 공유 폴더 |

---

## 3. 화면 설계

구현: [Ink](https://github.com/vadimdemedes/ink)(React 기반 터미널 UI)로 화면을 만듭니다. 대화형 화면은 TTY에서만 열고, 파이프·CI에서는 같은 기능을 명령어와 `--json`으로 제공합니다.

### 3.1 첫 실행: 이 PC 설정 (한 번만)

```text
 Veyrix 설정 (1/3) — 이 PC에서 쓸 에이전트
 ──────────────────────────────────────────────
  ↑↓ 이동  Space 선택  Enter 다음

  [x] Claude Code   감지됨  ~/.claude
  [x] Codex         감지됨  ~/.codex
  [x] Pi            감지됨  ~/.pi/agent
  [ ] OpenCode      감지됨  ~/.config/opencode
  [ ] ZCode         없음
  [x] Antigravity   감지됨  ~/.gemini
```

```text
 Veyrix 설정 (2/3) — 이 PC의 보호 수준
 ──────────────────────────────────────────────
  > 개인 PC   Veyrix가 관리하는 파일이 바뀌어 있거나 같은 이름이 있으면
              백업한 뒤 덮어씁니다. 언제든 되돌릴 수 있습니다.
    업무 PC   바뀐 파일·남이 만든 파일이 있으면 멈추고 이유를 보여 줍니다.
```

```text
 Veyrix 설정 (3/3) — 보관함
 ──────────────────────────────────────────────
  > 기존 보관함 가져오기   github.com/me/skill-library
    새 보관함 만들기       기본 카탈로그(216개 Skill)로 시작
```

### 3.2 홈 화면: 프로젝트 폴더에서 `veyrix`

```text
 order-api                         Spring Boot 3 · Maven      개인 PC
 ──────────────────────────────────────────────────────────────────
  켜진 Skill 5개   Claude Code · Codex · Pi           업데이트 1개

  추천
   [ ] jpa             pom.xml: spring-boot-starter-data-jpa

  켜진 키트
   spring-backend      spring-boot · java-style · maven-build · plain-code

  ↑↓ 이동  Space 켜기/끄기  Enter 적용  s Skill 찾기  a 에이전트  u 업데이트  q 나가기
```

- **추천**은 근거(어느 파일의 어떤 내용 때문인지)와 함께 나옵니다. 켜는 것은 사용자가 Space로 고릅니다.
- 상단에 이 PC의 보호 수준을 항상 표시합니다.

### 3.3 Skill 찾기 (`s`)

```text
 Skill 찾기: test█
 ──────────────────────────────────────────────
  > vitest              단위 테스트(Vitest)          측정 전
    react-testing       React 컴포넌트 테스트        측정 전
    playwright-cli      브라우저 테스트               측정 전
    regression-proof    회귀 증거                    효과 없음(평가 1차)
```

### 3.4 에이전트 선택 (`a`)

이 프로젝트에서만 특정 에이전트를 끄거나 켭니다. 기본값은 "이 PC 설정"을 따릅니다.

### 3.5 적용 확인

```text
 적용할 변경
 ──────────────────────────────────────────────
  + jpa-patterns        .agents/skills/jpa-patterns (Claude Code 링크 포함)
  ~ spring-boot         업데이트 (a1b2c3 → d4e5f6)
  ! java-style          직접 수정된 흔적 있음 → 백업 후 덮어씀 (개인 PC)

  Enter 적용   d 자세히   Esc 취소
```

업무 PC에서는 `!` 항목이 "멈춤: 직접 수정됨. 백업 후 덮어쓰기는 개인 PC 모드에서만 가능"으로 바뀌고 적용 버튼이 비활성화됩니다.

---

## 4. 보호 수준 (덮어쓰기 정책)

| 상황 | 개인 PC | 업무 PC |
| --- | --- | --- |
| Veyrix가 관리하는 Skill을 사용자가 직접 수정함 | 백업 후 덮어씀 | 멈춤, 이유 표시 |
| 같은 이름의 Skill을 다른 도구·사람이 만들어 둠 | 확인 화면에서 항목별로 선택 후 백업·덮어씀 | 멈춤 |
| 사용자 지침 파일(`CLAUDE.md`, 기존 `AGENTS.md`) | **항상 건드리지 않음** | 항상 건드리지 않음 |
| 설정·MCP·인증 파일 | **항상 건드리지 않음** | 항상 건드리지 않음 |

- 모든 덮어쓰기는 `~/.veyrix/backups/`에 백업하고 `veyrix undo`(화면에서는 "되돌리기")로 복구합니다.
- 명령어용 `--overwrite`는 개인 PC 모드에서만 동작합니다. 업무 PC에서는 거부합니다.
- 프로젝트별 예외: 업무 PC라도 내 개인 프로젝트는 "이 프로젝트는 개인용"으로 바꿀 수 있습니다(반대도 가능).
- v1의 "범용 `--force` 없음" 원칙을 이 정책으로 대체합니다. 덮어쓰기는 **보이고, 기록되고, 되돌릴 수 있을 때만** 합니다.

---

## 5. 기능 묶음 설명

로드맵의 각 단계가 무엇인지 쉬운 말로 정리합니다.

### 5.1 핵심 기능 (V1) — "Skill을 프로젝트에 깔고, 지우고, 다시 맞추는 엔진"

- 보관함에서 Skill을 꺼내 프로젝트의 `.agents/skills/`에 배포합니다.
- 켜 둔 에이전트에 맞게 연결합니다: Claude Code(`.claude/skills`)는 링크, 나머지는 `.agents/skills`를 직접 읽음. ZCode도 0.17부터 `.agents/skills`를 직접 읽어 링크하지 않습니다(2026-12-01 확인; 링크하면 같은 Skill이 두 번 보임).
- 어떤 파일을 Veyrix가 만들었는지 기록해, 지울 때 그것만 지웁니다.
- Git에 안 잡히게 `.git/info/exclude`에 Veyrix 블록을 추가합니다. 이 파일은 저장소에 커밋되지 않습니다.
- OS별 링크 방식: macOS·Linux·WSL은 symlink, Windows는 디렉터리 junction(관리자 권한 불필요), 안 되면 복사.
- 보호 수준(§4)과 백업·되돌리기.

화면 없이도 동작하는 바닥 계층입니다. 홈 화면과 명령어 모두 이 엔진을 부릅니다.

### 5.2 추천과 홈 화면 (V2) — "이 프로젝트에 뭘 켜야 할지 보여 주는 첫 화면"

- **홈 화면**: 프로젝트 폴더에서 `veyrix`를 치면 나오는 §3.2 화면. 지금 켜진 것, 추천, 업데이트, 문제를 한 화면에.
- **추천**: `pom.xml`, `package.json`, `build.gradle`, `pubspec.yaml` 같은 파일을 읽고 맞는 키트를 제안합니다. 근거를 같이 보여 주고, 켜는 것은 사용자가 합니다. 코드는 실행하지 않습니다.
- 의존성이 바뀌면(예: JPA 추가) 다음 실행 때 "새 추천"으로 알려 줍니다.

### 5.3 보관함 (V3) — "내 Skill 원본 창고 + 다른 PC로 옮기는 수단"

- 내 Git 저장소 하나(비공개 권장)에 Skill 원본과 출처 기록, 키트, 프로젝트별 선택, 전역 지침을 둡니다.
- Windows PC와 Mac에서 같은 보관함을 쓰면, 같은 프로젝트를 clone했을 때 같은 Skill이 바로 준비됩니다. 프로젝트는 Git remote URL(예: `github.com/me/order-api`)로 알아봅니다.
- GitHub에서 찾은 Skill을 등록할 때 라이선스, 권한(스크립트·네트워크), 보안 스캔, 품질 신호를 보여 주고 확인 후 저장합니다.
- 현재 v1 카탈로그(216개)는 새 보관함의 기본 내용으로 옮깁니다.

### 5.4 공유 모드 (V4) — "팀 프로젝트용, 커밋해서 같이 쓰기"

- 기본 모드: Skill은 내 PC에만 있고 Git에는 안 올라갑니다. 개인 작업에 맞습니다.
- 공유 모드: 프로젝트 설정 파일과 Skill 사본을 프로젝트 저장소에 커밋합니다. 팀원은 Veyrix 없이도 커밋된 Skill을 그대로 씁니다.
- 홈 화면에서 프로젝트마다 켜고 끕니다. 지금 Skill을 커밋하고 있는 5개 프로젝트는 이관할 때 공유 모드로 둘지 고릅니다.

### 5.5 사용량·평가 연동 (V6) — "깔아 둔 Skill이 실제로 쓰이는지, 도움이 되는지"

- **사용량**: 에이전트 로그(이 PC 안에서만 읽음, 외부 전송 없음, 사용자가 켤 때만)에서 Skill이 몇 번 호출됐는지 셉니다. 홈 화면에 "최근 30일 0회" 같은 표시를 하고, 오래 안 쓴 Skill은 끄기를 제안합니다.
  - 이 PC 실측: Claude Code 세션 99개에서 Skill 호출 29회, 그중 Veyrix 배포 Skill은 약 8회였습니다. 배포한 것 대부분이 쓰이지 않습니다.
- **평가**: Skill이 있을 때와 없을 때 같은 작업을 시켜 결과를 비교합니다. Claude Code의 `claude plugin eval`을 평가 엔진으로 씁니다. 모델 비용이 들기 때문에 예산을 정하고 실행합니다.
- 결과는 Skill 찾기 화면의 "측정 전 / 효과 있음 / 효과 없음" 표시로 나타납니다.

---

## 6. 저장 위치

```text
~/.veyrix/                         Windows: %USERPROFILE%\.veyrix\
├── repo/                          보관함 = veyrix 저장소 clone (관리형). 저장소 루트에:
│   ├── skills/<id>/               Skill 원본
│   ├── sources/<id>.json          출처(저장소·커밋·경로·라이선스·해시)
│   ├── kits/<kit>.json            키트 정의와 추천 조건
│   ├── projects/<key>.json        프로젝트별 선택
│   └── catalog/, instructions/    v1 카탈로그·전역 지침 (v1 CLI가 계속 사용)
├── machine.json                   이 PC 전용 (에이전트, 보관함, 링크 방식, 보호 수준, 사용량 표시)
└── backups/                       덮어쓰기·이관 백업 (되돌리기용)

(2026-11-30 구현 기준. 초안의 `library/` 하위 폴더, YAML 파일, `store/`는 쓰지 않습니다.)

<project>/
├── .agents/skills/<id>/           배포된 Skill (기본: 커밋 안 함)
├── .claude/skills/<id>            Claude Code 링크
├── .veyrix/state.json             이 PC의 소유권 기록 (커밋 안 함)
└── .git/info/exclude              Veyrix 블록 (저장소에 커밋되지 않는 Git 기능)
```

에이전트별 Skill 위치:

| 에이전트 | 프로젝트 | 사용자(전역) | Veyrix 동작 |
| --- | --- | --- | --- |
| Claude Code | `.claude/skills/<id>` | `~/.claude/skills/<id>` | 링크 |
| ZCode | `.agents/skills` (0.17+) | `~/.agents/skills` (0.17+) | 원본만 (이전 버전용 링크는 정리) |
| Codex | `.agents/skills` | `~/.agents/skills` | 원본만 |
| Pi | `.agents/skills` | `~/.agents/skills` | 원본만 |
| OpenCode | `.agents/skills`(호환) | `~/.agents/skills`(호환) | 원본만 |
| Antigravity | `.agents/skills` | `~/.gemini/config/skills/<id>` | 프로젝트는 원본만, 전역은 링크 |

Windows 경로와 junction 인식은 V0에서 실측합니다.

---

## 7. 명령어 (자동화용)

> 설계 당시 목록입니다. 구현되지 않은 명령(`add/remove`, `update`, `library search/remove`, `doctor`,
> `--overwrite`)이 있습니다. 실제 명령은 `veyrix2 --help`와 [cli/README.md](../cli/README.md)를 보세요.

화면에서 하는 모든 일은 명령어로도 할 수 있습니다.

| 명령 | 용도 |
| --- | --- |
| `veyrix` | 홈 화면 (TTY가 아니면 상태와 다음 명령 출력) |
| `veyrix setup` | 이 PC 설정 화면 |
| `veyrix add/remove <skill|kit>` | 켜기·끄기 |
| `veyrix sync` | 현재 설정대로 다시 맞춤 |
| `veyrix update` | 업데이트 확인·적용 |
| `veyrix library add/list/search/remove` | 보관함 관리 |
| `veyrix share` / `veyrix unshare` | 공유 모드 |
| `veyrix undo` | 마지막 변경 되돌리기 |
| `veyrix status` / `veyrix doctor` | 사용량, 진단 |
| `veyrix migrate` | v1 프로젝트 이관 |

공통: `-y`(확인 생략), `--json`, `--overwrite`(개인 PC 모드에서만).

---

## 8. v1에서 유지할 것과 버릴 것

| 유지 | 이유 |
| --- | --- |
| 출처 pin, 파일 해시, 라이선스 기록 | 공급망 신뢰 |
| 소유권 기록, 쓰기 전 점검, 롤백 | 사용자 파일 보호 (보호 수준에 따라 동작) |
| 충돌 규칙, 정적 품질 신호, 평가 규칙 | 품질 판단 |
| 호스트별 발견 경로 지식, 전역 지침 렌더링 | 검증된 자산 |

| 버림·통합 | 대체 |
| --- | --- |
| profile / add-on / design selector / recipe | 키트 |
| `target` + `hosts` | 이 PC 설정의 에이전트 선택 |
| OMO 역할 필수 | 제거 (OpenCode/OMO 연동은 선택 어댑터) |
| 범용 덮어쓰기 금지 | PC별 보호 수준 + 백업 + 되돌리기 |
| Windows symlink 전용 | junction/복사 |
| 도구와 카탈로그가 한 저장소 | 도구(veyrix)와 보관함 분리 |

---

## 9. v1 → v2 이관

| 대상 | 방법 |
| --- | --- |
| v1 카탈로그(216개 + 출처) | 새 보관함의 기본 내용으로 이전 |
| 프로젝트(`veyrix.yml`, lock, receipt) | `veyrix migrate`: v1이 기록한 파일만 인계, 선택은 보관함 `projects/`로 |
| 이미 커밋된 Skill (5개 프로젝트) | 공유 모드 유지 / 비커밋 전환(사용자 확인 시에만 `git rm --cached`) |
| 전역 상태(`~/.agents/veyrix`, 렌더링 지침) | 보관함 `instructions/`로 |

---

## 10. 로드맵

| 단계 | 산출물 | 완료 확인 |
| --- | --- | --- |
| V0 검증 | 화면 시안(§3) 리뷰. Windows·macOS에서 6개 에이전트의 Skill 경로와 junction 인식 실측. TS 기술 스택 확정(Ink, Node 버전, 배포 방식) | 사용자 승인, OS별 실측 기록 |
| V1 핵심 엔진 | 배포·제거·sync, 링크 모드, 소유권, exclude 블록, 보호 수준, 백업·되돌리기 | Linux·macOS·Windows CI에서 임시 Git 저장소 fixture 테스트(음성 케이스 포함) |
| V2 추천·홈 화면 | 이 PC 설정 화면, 홈 화면, Skill 찾기, 추천 근거 | 화면 스냅샷 테스트, 비TTY 출력 테스트, fixture별 추천 결과 |
| | **진행 상황 (2026-11-30)**: 구현함. 키트 27개(`kits/`, v1 프로필·add-on 기반 + 감지 규칙), 프로젝트 선택은 `projects/<key>.json`에 저장. 보관함 로컬 커밋·push는 V3로 넘김. | Linux·Windows 테스트, 실제 PTY 실행 확인 |
| V3 보관함 | 보관함 형식, 등록(라이선스·권한·스캔), 업데이트, 다른 PC 동기화 | 두 HOME fixture에서 같은 프로젝트 설정 재현, 음성 fixture(숨은 유니코드, `curl \| sh`) |
| | **진행 상황 (2026-11-30)**: 구현함. 설정 화면에서 clone(관리형) 또는 직접 관리 폴더 선택, 선택 변경 시 해당 파일만 로컬 커밋, `y`/`sync`로 fetch·fast-forward·push, `library add/update/outdated/list`, `sources/<id>.json` 출처 기록, 정적 스캔과 `--allow`. 등록 화면은 2026-12-01에 추가(찾기 화면의 `Tab`, 막는 항목은 하나씩 허용). | 로컬 bare 원격 테스트, Linux·Windows, 실제 GitHub 미리보기 |
| V4 공유 모드 | 공유·해제 | Veyrix 없는 clone에서 커밋된 Skill 확인 |
| | **진행 상황 (2026-11-30)**: 구현함. 공유 파일은 v1 `veyrix.yml`과 겹치지 않게 `veyrix.json`. 사본만 커밋 대상, 링크·`.veyrix/`는 PC별. 팀원 PC는 보관함과 바이트가 같은 사본만 소유로 인정. Veyrix는 프로젝트에 커밋하지 않음(`--untrack`만 인덱스 변경). | 두 번째 PC(별도 HOME) 시나리오, 업무 PC 충돌, Linux·Windows |
| V5 이관 | `migrate`, 카탈로그 이전 | 7개 프로젝트 사본에서 전후 비교 |
| | **진행 상황 (2026-11-30)**: 구현함. 7개 사본 리허설 모두 Skill 파일 변경 0, 이후 적용 0. SSH 별칭 키 문제 발견·수정. 카탈로그 출처 220개를 `sources/`로(갱신 가능 80). 원본 7개도 이관 완료(프로젝트 저장소 커밋은 사용자 몫). [V2_MIGRATION.md](V2_MIGRATION.md) | 사본 리허설, Linux·Windows |
| V6 사용량·평가 | 사용량 집계, `claude plugin eval` 연동, 화면 표시 | 로그 fixture 파싱 테스트, 실제 평가 1건 기록 |
| | **진행 상황 (2026-11-30)**: 사용량(`usage`, opt-in 화면 표시, 안 쓰는 Skill 안내)과 `scorecard` 구현. Claude Code 기록만 셀 수 있음. 평가 자동 실행(`claude plugin eval`)은 비용과 사례 변환이 필요해 보류, 기록된 판정은 화면·scorecard에 반영. **2026-12-01 추가:** `veyrix2 eval`로 평가 실행 구현(`claude plugin eval`, 비용 상한, `--force`). [evals/README.md](../evals/README.md) | 기록 fixture 테스트, 실제 로컬 기록 읽기 확인, Linux·Windows |
| V7 전역 범위 | `veyrix2 global`: 전역 Skill·지침, v1 전역 상태 이관, 전역 화면(`g`) | 가짜 HOME fixture, 다른 도구 파일 보존, 실제 HOME 사본 리허설 |
| | **진행 상황 (2026-12-01)**: 구현함. 선택은 보관함 `global.json`, 소유권 기록은 `~/.veyrix/state.json`. 지침 렌더링은 v1과 같고 헤더만 `veyrix2`. 홈 폴더에서는 개인 PC도 충돌 시 멈춤. Antigravity 전역 Skill은 아직 미지원. | Linux·Windows 테스트, 이 PC 사본 리허설 |

CI: 저장소가 공개로 바뀌어 표준 러너를 쓸 수 있게 됩니다. 마지막 실패 5건은 공개 전환 전 결제 차단(`job was not started`)이었습니다. v2는 Linux·macOS·Windows 3개 OS 매트릭스로 CI를 돌립니다.

---

## 11. 확정된 결정 (2026-11-30)

| # | 결정 |
| --- | --- |
| 1 | 보관함은 **별도 저장소가 아니라 veyrix 저장소 안의 `library/`**. 저장소는 최종적으로 비공개. 도구 코드, Skill, 키트, 프로젝트별 선택을 한 저장소에 둔다. §6의 `~/.veyrix/library/`는 `~/.veyrix/repo/`(veyrix 저장소 clone)의 `library/`로 읽는다. **구현 (2026-11-30):** `library/` 하위 폴더 없이 저장소 루트의 `skills/`, `kits/`, `projects/`, `sources/`, `global.json`을 씁니다(§6). |
| 2 | 기본은 프로젝트에 커밋하지 않음(`.git/info/exclude`). 팀 프로젝트만 공유 모드. |
| 3 | 추천은 근거를 보여 주고 미리 체크만 한다. 적용은 사용자가 확인 화면에서 Enter. 불변식은 "추론은 제안까지만, 선택은 명시적". |
| 4 | Windows는 디렉터리 junction 우선, 실패하면 복사. |
| 5 | 프로젝트는 정규화한 Git remote URL로 식별. remote가 없으면 첫 실행 때 이름을 묻는다. **2026-12-01 변경:** 묻지 않고 `local/<폴더 이름>`을 키로 쓴다(구현된 동작). 다른 PC에서는 같은 폴더 이름으로만 찾는다. 나중에 remote가 생기면 프로젝트 화면이 `local/` 선택을 불러오고, 사용자가 확인하면 새 키로 옮긴다. **2026-12-09 변경:** linked worktree(`git worktree add`)에서는 원래 저장소(main worktree)의 폴더 이름을 쓴다. 파일은 계속 현재 워크트리에 쓴다. |
| 6 | 프로젝트 선택을 바꾸면 보관함에 즉시 로컬 커밋하고, push는 다음 동기화(`veyrix sync`, 홈 화면 동기화) 때 한다. |
| 7 | 보호 수준은 첫 실행 때 묻는다. |
| 8 | v1(Python)은 이관이 끝날 때까지만 유지한다. 전환 기간 v2 실행 파일 이름은 `veyrix2`, 전환 시 `veyrix`로 바꾼다. **현황 (2026-12-09):** v1은 2026-12-01에 삭제(#55)됐지만 이름 변경은 하지 않았습니다. 실행 파일은 계속 `veyrix2`입니다(미결). |

화면 시안: [`docs/v2-mockup.html`](v2-mockup.html) (브라우저에서 열어 키보드로 조작). V0 실측: [V2_V0.md](V2_V0.md).
