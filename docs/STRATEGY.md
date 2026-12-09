# Veyrix 전략: 검증된 Skill 공급망 (초안)

작성: 2026-11-30. 상태: **제안**. 구현 전입니다.
범위: Veyrix를 하나의 Skill 관리 제품으로 재정의하고, 이후 veyrix-harness와 합칠 수 있게 설계합니다.

---

## 1. 결론 먼저

**Veyrix의 목표를 "Skill을 많이, 안전하게 배포"에서 "효과가 측정된 Skill만, 필요한 곳에, 적은 컨텍스트로"로 바꿉니다.**

근거는 세 가지가 모두 같은 방향을 가리킵니다.

| 근거 | 수치 | 의미 |
| --- | --- | --- |
| 이 PC의 실제 사용 (Claude Code 로그, 2026-11-30 집계) | 세션 99개에서 Skill 호출 29회. 그중 Veyrix가 배포한 프로젝트 Skill 호출은 약 8회. 같은 기간 7개 프로젝트에 116개 선택(서로 다른 55개) 배포 | 배포 ≫ 사용 |
| Veyrix P5 1차 평가 (`evals/results/2026-11-29-round1.md`) | `verification-before-completion`, `regression-proof` 모두 `NO_CLEAR_GAIN` | 좋아 보이는 Skill도 효과가 없을 수 있음 |
| [Tessl 연구](https://tessl.io/blog/a-proposed-framework-for-evaluating-skills-research-eng-blog) (방법론 일부 미공개) | 강제하지 않으면 Skill 활성화 41%(2,286개 과제), 강제하면 98% | 배포해도 절반 이상은 쓰이지 않음 |
| [SkillsBench](https://arxiv.org/abs/2602.12670) | 선별 Skill 평균 +16pp, 소프트웨어 공학 +4.5pp, 84개 중 16개 과제 악화 | 코딩 분야 효과는 작고 들쭉날쭉 |
| [Evaluating AGENTS.md](https://arxiv.org/abs/2602.11988) | 컨텍스트 파일은 성공률 개선 없이 비용 20%+ 증가 | 컨텍스트는 비용. 적을수록 좋음 |

그래서 Veyrix의 차별점은 카탈로그 크기가 아니라 **증거 루프**입니다. 상용 도구 중 Tessl만 효과 측정을 제품화했고, 그것도 자체 레지스트리 기준입니다. Veyrix는 **사용자 자신의 프로젝트와 호스트에서** 측정합니다.

---

## 2. 상용·오픈소스 벤치마킹

| 제품 | 잘하는 것 | 부족한 것 | Veyrix가 가져올 것 |
| --- | --- | --- | --- |
| [vercel-labs/skills](https://github.com/vercel-labs/skills) / [skills.sh](https://skills.sh/) | 검색, 전역/프로젝트 설치, symlink, `skills-lock.json`(커밋·해시), `check`로 갱신 감지 | 소유권 충돌 검사·효과 측정 없음. 설치 수가 품질 지표처럼 쓰임 | `outdated`/`check` UX, 검색 |
| [Tessl Registry](https://tessl.io/blog/introducing-task-evals-measure-whether-your-skills-actually-work/) | 구조 점수 + task eval(Skill 유무 비교) + 보안 스캔, 버전 관리 | 채점 방식·반복 수 미공개, 자사 레지스트리 중심 | 점수표(scorecard), 시나리오 누출(leakage) 검사, 활성화 측정 |
| [Claude Code plugin evals](https://code.claude.com/docs/en/plugin-evals) | `claude plugin eval`: 플러그인 유무 기준선 비교, 결정적·LLM 채점기, Skill 호출 채점기, 임시 HOME 격리, 비용 상한, CI 임계값 | Claude Code 전용, 모델 비용 발생 | **평가 엔진으로 직접 사용** (§4.4) |
| [OpenAI skills 카탈로그](https://codex.danielvaughan.com/2026/05/14/openai-skills-catalogue-codex-cli-official-curated-experimental-skill-installer/) | system / curated / experimental 3단계 신뢰 등급 | 저장소가 플러그인 저장소로 이관 중 | 신뢰 등급(tier) 개념 |
| [NVIDIA SkillSpector](https://docs.nvidia.com/skills/scanning-agent-skills.html) | 설치 전 스캔 68개 패턴, SARIF 출력 | 프롬프트 주입 탐지는 연구상 한계 | 보안 스캔 단계, SARIF |
| [Agent Skills 명세](https://agentskills.io/specification) | 공통 형식, `skills-ref validate` | 배포·평가는 범위 밖 | 정적 검사 기준 |

보안 근거: 마켓 두 곳에서 수집해 중복을 제거한 31,132개 Skill 중 26.1%가 취약점을 하나 이상 포함했습니다. 실행 스크립트를 포함한 Skill은 지침만 있는 Skill보다 약 2.12배 취약했습니다([arXiv 2601.10338](https://arxiv.org/abs/2601.10338)). 공급망 검토와 권한 선언(§4.7)은 계속 필수입니다.

---

## 3. 제품 정의

**Veyrix = 로컬 우선 Skill 공급망 관리자.** 다섯 단계를 한 도구에서 닫습니다.

```text
 수집(Source) → 검토(Review) → 평가(Evaluate) → 배포(Deploy) → 관측(Observe) → 정리(Retire)
   pin·라이선스   정적·보안      유무 비교 Δ       pin·소유권·링크   사용·활성화·예산   미사용·무효 제거
        ▲                                                                              │
        └──────────────────────────── 근거가 다음 선택을 바꿈 ─────────────────────────┘
```

| 단계 | 지금 있는 것 | 새로 만들 것 |
| --- | --- | --- |
| 수집 | pin, 출처 해시, 라이선스 | 다중 소스(개인·팀 카탈로그, upstream 직접 pin) |
| 검토 | `check_catalog.py`, `quality.json` 정적 신호, 충돌 규칙 | 보안 스캔, 권한(capabilities) 선언 |
| 평가 | T2 규칙과 `run_evals.py` | `veyrix eval`(Claude plugin eval 엔진), 점수표, 활성화율 |
| 배포 | 프로젝트·전역 범위, 5개 호스트, 소유권·롤백 | 키트(kit) 단위 선택, 컨텍스트 예산 |
| 관측 | 없음 | `veyrix usage`(로컬 로그 집계), `veyrix budget` |
| 정리 | 수동 삭제 | 미사용·무효 Skill 제거 제안(적용은 명시적) |

유지하는 불변식: 명시적 선택, 정확한 pin, 소유권 보호, 자동 업그레이드·자동 채택 없음, 범용 `--force` 없음.
바뀌는 점: "카탈로그에 있다"는 상태 외에 **"효과가 측정됐다"는 상태**가 선택의 1급 정보가 됩니다.

---

## 4. 설계 변경

### 4.1 Skill 패키지 모델 (카탈로그 단일화)

현재 카탈로그 정보는 `skills.json`, `additions.json`, `design-*.json` 3개, `quality.json`, `conflicts.json`, `addons/*.json` 220개에 흩어져 있습니다.

제안: Skill마다 패키지 메타데이터 한 곳에 모읍니다.

```text
packages/<id>.json      # 출처·pin·해시·라이선스·제한·권한·호환 호스트·동반 Skill·충돌·평가 결과
skills/<id>/            # 원본 바이트 (변경 없음)
kits/<kit-id>.json      # 이름 붙은 Skill 묶음
catalog/index.json      # 위에서 생성되는 읽기 전용 색인 (사람이 편집하지 않음)
```

- 스키마 3. CLI는 기존 스키마 1·2 pin도 계속 읽습니다(기존 프로젝트 보호).
- OMO 역할(fixer/designer/oracle)은 `opencode-omo` 대상에서만 쓰는 선택 필드로 내립니다.

### 4.2 프로필 + add-on → 키트(kit)

| 지금 | 제안 |
| --- | --- |
| 프로필 14개, add-on 220개, 디자인 선택자 133개, 레시피 16개 | 키트 하나의 개념 |
| 사용자가 "프로필 1개 + add-on 여러 개"를 조합 | `veyrix use kit:spring-backend kit:web-ui-review` |

키트 규칙:

- 키트 안에 충돌 쌍이 없음(현행 검사 유지).
- **크기 예산**: 키트마다 Skill 수와 메타데이터 토큰 상한.
- **증거 등급** 표시: `measured`(Δ>0 확인) / `trial`(측정 전) / `retired`.
- 단일 Skill 선택(`veyrix add <id>`)은 계속 허용.

### 4.3 신뢰 등급

| 등급 | 조건 | 기본 노출 |
| --- | --- | --- |
| `core` | 정적·보안 통과 + T2 `IMPROVED` | 키트에 포함 가능 |
| `curated` | 정적·보안 통과, T2 미실행 | 개별 선택만 |
| `experimental` | 출처 pin만 확인 | `--include-experimental`일 때만 검색 |

현재 216개 중 대부분은 `curated` 또는 `experimental`이 됩니다. **카탈로그를 지우지 않고 기본 노출만 줄입니다.**

### 4.4 증거 루프

| 명령 | 동작 | 비용 |
| --- | --- | --- |
| `veyrix eval <id>` | `evals/skills/<id>/`의 사례를 Claude plugin eval 형식(`prompt.md` + `graders/`)으로 실행. Skill 없는 기준선과 비교. Skill 호출 채점기로 활성화도 측정 | 모델 호출 (`--max-cost-usd` 필수) |
| `veyrix usage [--since 30d]` | 로컬 호스트 로그에서 Skill 호출 횟수를 프로젝트·Skill별로 집계. 외부 전송 없음. 기본 비활성, 명시적 opt-in | 없음 |
| `veyrix budget` | 프로젝트+전역+플러그인 Skill 메타데이터 토큰을 호스트별로 추정. Claude Code 목록 예산(컨텍스트의 약 1%) 초과 경고 | 없음 |
| `veyrix scorecard` | Skill별 정적 점수, Δ, 활성화율, 사용 횟수, 비용을 한 표로 | 없음 |

평가 엔진 결정: 먼저 `claude plugin eval`을 씁니다(격리·기준선·비용 상한이 이미 구현됨). 다른 호스트 평가는 veyrix-harness의 paired evaluation과 Gate로 확장합니다.

### 4.5 활성화 계층 (실험)

활성화 41% 문제는 배포만으로 풀리지 않습니다. 보존 원칙상 upstream `description`은 고칠 수 없습니다.

제안: 선택된 키트에서 **Veyrix 소유 라우팅 파일**을 렌더링합니다.

- Claude Code: `.claude/rules/veyrix-skills.md` (프로젝트), 전역은 기존 rules 파일에 추가
- 다른 호스트: 렌더링 대상이 있는 경우에만

내용은 "이런 작업에는 이 Skill"을 한 줄씩. 사용자 `AGENTS.md`에 목록을 쓰지 않는다는 원칙은 유지됩니다(자동 생성·소유 파일이라 드리프트가 없음).
**반드시 A/B로 검증합니다.** 활성화율은 오르지만 결과·비용이 나빠지면 채택하지 않습니다.

### 4.6 다중 소스

`veyrix.yml`에 `sources:`를 추가합니다. 각 소스는 전체 커밋 SHA로 pin합니다.

- 개인 카탈로그(이 저장소), 팀 카탈로그(회사 프로젝트용), upstream 저장소 직접 pin.
- 같은 ID가 두 소스에 있으면 차단합니다.
- 큰 디자인 계열(TypeUI 67개, UI Craft 29개)을 별도 소스로 분리하면 핵심 카탈로그가 가벼워집니다.

### 4.7 보안·권한

- 패키지에 `capabilities`를 선언합니다: `scripts`, `network`, `writes-outside-project`, `host-hooks`, `native-frontmatter`.
- 정적 스캔: 실행 파일, `curl | sh`, 숨은 유니코드(bidi·zero-width), 외부 URL, Claude 네이티브 frontmatter.
- SARIF 출력으로 CI에서 확인합니다. 스캔 통과는 안전 증명이 아니라고 문서에 명시합니다.

---

## 5. 지금 줄이거나 없앨 것

| 대상 | 이유 | 방법 |
| --- | --- | --- |
| 디자인 선택자·레시피·suite 3중 구조 | 개념이 겹치고 사용 근거가 적음 | 키트로 통합 |
| 기본 노출되는 216개 | 사용 근거 없음 | 신뢰 등급으로 기본 노출 축소 |
| 프로젝트당 15–35개 선택 | 메타데이터 비용, 활성화 저하 가능성 | 키트 크기 예산 + `usage` 기반 정리 제안 |
| OMO 역할 필수 필드 | `skills-only`에서는 의미 없음 | 선택 필드로 |
| 수작업 결과 문서 중심 평가 | 반복 실행이 어려움 | `veyrix eval` + `summary.json` 자동 갱신 |

---

## 6. veyrix-harness 합병 경로

> **중단 (2026-12-09):** Harness 개발을 중단하고 veyrix에서 제거했습니다. 아래 절은 기록입니다.
>
> **보류 (2026-11-30):** 합병은 보류합니다. 현재 작업은 [REDESIGN.md](REDESIGN.md)의 Veyrix 2 재설계입니다. 아래는 나중을 위한 기록입니다.

harness 문서의 경계를 따릅니다: **Harness = 작업·검증·인계의 기준 시스템, Veyrix = Skill 배포·소유권의 기준 시스템**(`veyrix-harness/PRODUCT_DIRECTION.md`).

| 단계 | 내용 | 합병 전제 |
| --- | --- | --- |
| H1 계약 고정 | Veyrix lock·scorecard·`--json` 출력을 버전 있는 스키마로 문서화. harness의 pack manifest `skillProfileRefs`가 Veyrix lock을 가리킴 | 지금 시작 가능 |
| H2 평가 연동 | harness의 paired evaluation·Gate로 Claude 외 호스트 T2 실행. 결과는 Veyrix scorecard에 기록 | H1 |
| H3 관측 연동 | harness 작업 기록에서 Skill 사용·결과를 집계해 `usage`의 두 번째 데이터원으로 | H1 |
| H4 저장소 통합 | 모노레포에 두 패키지: `veyrix`(Python CLI, 그대로)와 harness(TypeScript). 경계는 JSON 계약 | 계약이 두 릴리스 이상 안정 |
| H5 언어 통일 (선택) | 필요할 때만 Veyrix를 TypeScript로 재작성. 계약 테스트가 회귀 기준 | 유지 비용이 실제로 문제일 때 |

harness는 이미 sibling Veyrix 소스(`tools/veyrix/src`)를 소유권 상호운용 테스트에 씁니다. H1 계약은 이 결합을 명시적인 인터페이스로 바꾸는 작업입니다.

---

## 7. 로드맵

| 단계 | 산출물 | 완료 확인 |
| --- | --- | --- |
| R0 기준선 측정 | `veyrix usage` 시제품, 7개 프로젝트에서 3개 이상 선택된 13개 Skill의 활성화·Δ 측정 계획 | 집계표, 측정 대상과 예산 확정 |
| R1 증거 루프 | `veyrix eval`(plugin eval 엔진), `scorecard`, `budget` | fixture로 결과 파싱·기록 테스트, 실제 1개 Skill 실행 기록 |
| R2 패키지·키트 | 스키마 3, `packages/`, `kits/`, 신뢰 등급, 기존 pin 호환 | 스키마 1·2 pin 회귀 테스트, 키트 충돌·예산 검사 |
| R3 활성화 실험 | 라우팅 파일 렌더링 + A/B | 활성화율·Δ·비용 비교 기록, 채택/기각 판정 |
| R4 보안·소스 | `capabilities`, 스캔, `sources:` | 음성 fixture(숨은 유니코드, `curl\|sh`), 소스 간 ID 충돌 차단 |
| R5 harness 계약 | H1 문서와 계약 테스트 | 양쪽 저장소에서 같은 계약 테스트 통과 |

각 단계는 별도 PR입니다. 모델 비용이 드는 평가는 실행 전에 예산을 승인받습니다.

---

## 8. 결정 필요

1. 제품 정의를 "검증된 Skill 공급망"으로 바꿀지.
2. 스키마 3(패키지·키트)으로 구조를 바꿀지. 기존 pin은 계속 읽습니다.
3. 신뢰 등급으로 기본 노출을 줄일지. 디자인 대형 계열을 별도 소스로 분리할지.
4. `veyrix usage`(로컬 로그 집계, opt-in)를 만들지.
5. 활성화 라우팅 파일 실험(R3)을 할지.
6. 평가 엔진으로 `claude plugin eval`을 먼저 쓸지, 평가 예산 상한.
7. harness 합병 순서(H1 계약 먼저)와 언어 전략(Python 유지 후 필요 시 재작성).

## 9. 한계

- 사용량 수치는 이 PC의 Claude Code 로그만입니다. Pi 로그는 Skill 목록 노출과 실제 사용을 구분할 수 없어 제외했습니다.
- Tessl 수치는 채점 방식·반복 수가 공개되지 않았습니다. SkillsBench 수치는 버전마다 다릅니다.
- `claude plugin eval`이 일반 Skill 디렉터리를 대상으로 어떻게 인식하는지는 문서에서 확인하지 못했습니다(R1 첫 작업).
