# Veyrix Harness — 근거와 벤치마크

> 조사일: 2026-11-14. 0.2 보완: 설치 frontend 구분과 optional pi-subagents 중복을 추가했다. 최초 웹 조사는 당시 rolling 문서이며 현재 런타임 인증이 아니다. 판정 추적: [DESIGN_DECISIONS.md](DESIGN_DECISIONS.md).
> 이 문서는 사실·근거·채택 판단을 소유한다. 새 제품의 규범적 계약은 [SPECIFICATION.md](SPECIFICATION.md)에 있다.

## 1. 조사 방법과 증거 수준

- **SOURCE**: 실제 소스/테스트를 읽어 구조와 분기를 확인했다. 실행 통과라는 뜻은 아니다.
- **DOC**: 공식 문서가 기능을 명시한다. 비공개 호스트 내부 구현을 확인했다는 뜻은 아니다.
- **PROPOSAL**: Veyrix Harness에 대한 설계 판단이다.
- **NOT_RUN**: 이번 조사에서 호스트 실행·빌드·통합 테스트를 수행하지 않았다.
- `ACTUAL_PASS/ACTUAL_FAIL/STATIC/NOT_RUN/BLOCKED`는 이후 제품에서도 검증 주장에 사용한다. SOURCE/DOC는 조사 출처의 종류로, 이 결과 상태와 혼용하지 않는다.

처음 읽은 로컬 Veyrix는 `7cb0956a81ced6587e5fecac101d42f430c6ab4d`였다. 사용자의 추가 지시에 따라 깨끗한 `main`에서 `git pull --ff-only`를 수행했다. **최종 분석은 `9402904a6b5f4b50be712c0cd63d093c22f22f02` / CLI 0.3.0 기준**이다. 이전 버전의 “Claude 어댑터 없음” 판단은 폐기했다.

현재 작업 경로와 `../veyrix` 모두 CodeGraph 인덱스가 없어, 이를 확인한 후 파일 읽기와 검색으로 분석했다. 새 인덱스를 만들지 않았다. 외부 저장소는 설치하거나 실행하지 않았다. 검색 엔진의 요약은 발견에만 사용하고 주요 판단은 공식 페이지/소스 본문으로 확인했다.

### 1.1 공개 소스 조사 기준점

| 식별자 | 저장소 | 확인한 HEAD SHA |
| --- | --- | --- |
| V | [unofficialmmon/veyrix](https://github.com/unofficialmmon/veyrix/tree/9402904a6b5f4b50be712c0cd63d093c22f22f02) | `9402904a6b5f4b50be712c0cd63d093c22f22f02` |
| H | [NousResearch/hermes-agent](https://github.com/NousResearch/hermes-agent/tree/1408145c11104aa3c27b7ca5ff8f543695ae1bbc) | `1408145c11104aa3c27b7ca5ff8f543695ae1bbc` |
| P | [earendil-works/pi](https://github.com/earendil-works/pi/tree/827383a15262905f82e418483825a49dbb1adbf5) | `827383a15262905f82e418483825a49dbb1adbf5` |
| C | [openai/codex](https://github.com/openai/codex/tree/641e2e362ca781b8fe350c396441d49e34dab35e) | `641e2e362ca781b8fe350c396441d49e34dab35e` |
| O | [OpenHands/software-agent-sdk](https://github.com/OpenHands/software-agent-sdk/tree/91e8b5b6801b077f149c94ef38c2da85228cdf35) | `91e8b5b6801b077f149c94ef38c2da85228cdf35` |
| L | [langchain-ai/langgraph](https://github.com/langchain-ai/langgraph/tree/3183e90eca59850a607d8a4c1b24fa8c5c8a2b69) | `3183e90eca59850a607d8a4c1b24fa8c5c8a2b69` |
| S | [github/spec-kit](https://github.com/github/spec-kit/tree/2ee2b1e8005905db05f5717300a469b3068b908f) | `2ee2b1e8005905db05f5717300a469b3068b908f` |
| U | [obra/superpowers](https://github.com/obra/superpowers/tree/22f0b463e7a5e579904dd6211a520321035526f7) | `22f0b463e7a5e579904dd6211a520321035526f7` |
| G | [garrytan/gstack](https://github.com/garrytan/gstack/tree/654ad4b6fe2a6f2d900a786a7bacaca8fbb5b19e) | `654ad4b6fe2a6f2d900a786a7bacaca8fbb5b19e` |
| W | [github/gh-aw](https://github.com/github/gh-aw/tree/b6e5d5d6d898a11af4fd9d62b2299df2b4ca3c0d) | `b6e5d5d6d898a11af4fd9d62b2299df2b4ca3c0d` |
| A | [agentclientprotocol/agent-client-protocol](https://github.com/agentclientprotocol/agent-client-protocol/tree/f49d27a9eab068cd9a48901237f256da34fe0183) | `f49d27a9eab068cd9a48901237f256da34fe0183` |
| Z | [zai-org/zcode-plugins](https://github.com/zai-org/zcode-plugins/tree/6e3951d0e659033d37d1fb54afdd5361346d1a72) | `6e3951d0e659033d37d1fb54afdd5361346d1a72` |
| CC | [anthropics/claude-code](https://github.com/anthropics/claude-code/tree/96a90e82994d30844f31d9e5b4c10d820a001082) | `96a90e82994d30844f31d9e5b4c10d820a001082` |

HEAD는 조사 기준점이지 안정 릴리스 권고가 아니다. 아래 소스 링크는 가능한 경우 해당 커밋으로 고정했다. Claude Code 저장소에는 문서·배포 안내 등이 있으나 전체 호스트 실행 루프를 공개 구현으로 검증한 것은 아니다. ZCode는 공식 플러그인 소스/개발 문서, Antigravity는 공식 제품 문서를 조사했다. Antigravity 내부 런타임 소스는 이번 범위에서 확보하지 않았다.

## 2. 기존 Veyrix — 문서와 실제 구현

### 2.1 실행 구조

**SOURCE, V1** — [cli.py](https://github.com/unofficialmmon/veyrix/blob/9402904a6b5f4b50be712c0cd63d093c22f22f02/src/veyrix/cli.py), `parser/run/browse/main`.

```text
argparse
  ├─ hosts → 어댑터 정의만 출력, 프로젝트/네트워크 불필요
  ├─ profiles/profile show/addons → 선택한 pin의 정의 조회
  └─ init/sync/update/audit/info/doctor
       → manifest 파싱
       → Cache.resolve → Snapshot
       → resolve(spec)
       → plan(소유권·충돌·기존 바이트 검사)
       → preview 또는 apply
```

Python 3.11+, `PyYAML==6.0.3`, Git을 사용하는 CLI다. 모델 호출·에이전트 스케줄러·런타임 정책 엔진은 없다. JSON 결과를 출력하며 기본 exit code는 성공/preview 0, audit/doctor drift 1, blocked/error 2다.

`info`는 선택과 제한을 보여주지만 배포 파일의 완전한 audit를 대체하지 않는다. `doctor`는 cache-only audit 경로이고, `audit`는 프로젝트를 쓰지 않지만 필요하면 소스 캐시를 채울 수 있다. Harness가 무네트워크 진단을 원하면 `--offline`과 `doctor`를 사용해야 한다.

### 2.2 Catalog / Profile / Add-on / schema

**SOURCE, V2** — [resolve.py](https://github.com/unofficialmmon/veyrix/blob/9402904a6b5f4b50be712c0cd63d093c22f22f02/src/veyrix/resolve.py), `load_catalog/manifest/profile/resolve`; `catalog/skills.json`, `catalog/additions.json`, `profiles/*.json`, `addons/*.json`.

- 현재 175개 스킬, 14개 명시적 프로파일, 178개 add-on을 문서/카탈로그 구조에서 확인했다. 개수가 실행 활성화를 의미하지 않는다.
- manifest schema 1: `schema, repository, profile, addons, accept_limitations, target?, hosts?`만 허용한다. `hosts`는 `target: skills-only`에만 허용한다.
- 프로파일과 add-on은 `schema: 1, roles: {...}` 데이터다. 역할 키는 `fixer/designer/oracle/librarian`이다. 각 역할의 스킬 ID 합집합을 배포한다.
- 역할 이름은 Pi/Claude의 실제 에이전트가 아니다. OMO를 선택한 경우만 소유한 `skills_add` 기여로 연결한다.
- conditional 스킬은 명시적으로 `accept_limitations`에 포함해야 한다.
- **0.3.0은 `required_skills`를 실제 `resolve()`에서 검사한다.** 빠진 companion을 자동 설치하지 않고 막는다. 이 검사나 companion resolver를 Harness에 다시 만들 필요가 없다.
- `load_catalog`는 선택되지 않은 additions의 inventory/blob identity도 확인한다. “선택한 스킬만 검사한다”는 설명은 부정확하다.
- 별도 범용 JSON Schema 파일이 CLI의 권위가 아니다. Python의 엄격한 파서와 함수별 검증이 실제 manifest/lock 계약이다.

### 2.3 Git pin / Lock / 파일 소유권

**SOURCE, V3** — [source.py](https://github.com/unofficialmmon/veyrix/blob/9402904a6b5f4b50be712c0cd63d093c22f22f02/src/veyrix/source.py), [deploy.py](https://github.com/unofficialmmon/veyrix/blob/9402904a6b5f4b50be712c0cd63d093c22f22f02/src/veyrix/deploy.py), [common.py](https://github.com/unofficialmmon/veyrix/blob/9402904a6b5f4b50be712c0cd63d093c22f22f02/src/veyrix/common.py), [links.py](https://github.com/unofficialmmon/veyrix/blob/9402904a6b5f4b50be712c0cd63d093c22f22f02/src/veyrix/links.py).

| 항목 | 실제 동작 |
| --- | --- |
| Git 소스 | URL별 private bare cache. working checkout/pull 기반 설치가 아니다. source 스크립트를 실행하지 않는다. |
| 고정 | apply는 full 40자리 SHA. named ref는 preview 가능. 일반 sync는 lock의 commit을 유지한다. |
| 업데이트 | `update --ref <SHA> --apply`가 명시적 소스 업그레이드 경로다. CLI 패키지 업그레이드와 별개다. |
| 읽기 | 0.3.0은 `cat-file --batch-check/--batch`, 최대 128 object 묶음, 8 MiB batch 예산, 32 MiB LRU를 사용한다. 파일당 4 MiB 제한과 Git blob 재해시 검사를 유지한다. |
| 배포 | 선택 스킬의 전체 트리를 `.agents/skills/<id>`에 복사한다. 전체 선택 크기는 32 MiB 제한이다. |
| lock | commit, manifest, catalog digest, definition hashes, skills/routes, 파일 hashes, limitations를 담는다. |
| receipt | `.agents/veyrix/managed.json`; lock digest와 소유한 파일/OMO 기여/링크를 기록한다. |
| schema | legacy preset lock/receipt는 1, `skills-only`는 2와 별도 `links` map. |
| 충돌 | 동일 바이트라도 unowned 파일을 인수하지 않는다. managed 수정, 알 수 없는 추가 파일, 중복 ID를 차단한다. |
| 링크 | 부모 symlink/reparse를 거부하고, 소유한 leaf link만 생성·삭제한다. 권한 부족에 copy fallback하지 않는다. |
| apply | 계획 당시 bytes 재검사, 프로젝트 mutex, 임시 파일→replace, receipt 마지막 기록. |
| 복구 | cache의 private backup과 recovery record. 잡힌 오류에서 자기 변경만 best-effort rollback. power loss 원자성은 보장하지 않는다. |

스킬 SHA는 동일성 증거이지 안전성·출판자 신뢰·모델 품질 증거가 아니다. 파일 검사만으로 악의적인 동시 writer의 TOCTOU를 해결하지 못한다.

### 2.4 실제 호스트 배포 어댑터

**SOURCE, V4** — [hosts.py](https://github.com/unofficialmmon/veyrix/blob/9402904a6b5f4b50be712c0cd63d093c22f22f02/src/veyrix/hosts.py), `LINK_ROOTS/HOSTS/skill_links/describe_hosts`; [CLAUDE_CODE.md](https://github.com/unofficialmmon/veyrix/blob/9402904a6b5f4b50be712c0cd63d093c22f22f02/docs/CLAUDE_CODE.md).

| 호스트 ID | 현재 Veyrix 구현 | 하지 않는 일 |
| --- | --- | --- |
| `pi` | canonical skills + `.pi/prompts/veyrix-{setup,sync,audit}.md` | 확장·서브에이전트·MCP·모델 설정 설치 |
| `claude-code` | `.claude/skills/<id> → ../../.agents/skills/<id>` 소유권 링크 | plugin/hooks/settings/CLAUDE.md 생성 |
| `zcode` | `.zcode/skills/<id>`에 같은 방식의 링크; description/body 크기 검사 | ZCode 런타임 설치·실행 승인 |
| `antigravity` | canonical `.agents/skills` 직접 사용 | `.agent/skills` 중복 복사/링크 |
| `opencode-omo` | 기존 command wrapper와 소유한 OMO `skills_add` 기여 | 전체 OMO 설정 소유·호스트 권한 변경 |
| `codex` | **전용 host ID 없음** | `--host codex`를 제안하면 오류다. Codex native `.agents/skills`는 `skills-only`로 배포한 트리를 사용할 수 있다. |

Claude 어댑터 추가만으로 프로젝트의 catalog pin을 올릴 필요는 없다. 어댑터 코드는 CLI에 있다. `CLAUDE_CONFIG_DIR`, legacy `.claude/commands`, 디렉터리 기반 스킬 identity 충돌도 검사한다. Claude의 native frontmatter, hooks, 동적 명령은 원문 그대로 보존하므로 배포 승인과 실행 승인은 반드시 구분한다.

`connections()`는 항상 `STATIC_DISK_ONLY`, `host_runtime: NOT_RUN`을 반환한다. `veyrix hosts`는 `ADAPTER_DEFINITION_ONLY`다. 이것을 런타임 지원 probe로 사용하면 안 된다.

### 2.5 탐색·품질·테스트의 범위

**SOURCE, V5** — `deploy.roots_for/check_collisions`, [tests/test_veyrix.py](https://github.com/unofficialmmon/veyrix/blob/9402904a6b5f4b50be712c0cd63d093c22f22f02/tests/test_veyrix.py), [tests/test_hosts.py](https://github.com/unofficialmmon/veyrix/blob/9402904a6b5f4b50be712c0cd63d093c22f22f02/tests/test_hosts.py), [tests/test_claude_review.py](https://github.com/unofficialmmon/veyrix/blob/9402904a6b5f4b50be712c0cd63d093c22f22f02/tests/test_claude_review.py), [tests/test_snapshot_batch.py](https://github.com/unofficialmmon/veyrix/blob/9402904a6b5f4b50be712c0cd63d093c22f22f02/tests/test_snapshot_batch.py).

- 프로젝트/사용자의 `.agents`, `.pi`, `.claude`, OpenCode 루트, 선택한 ZCode/Antigravity 루트와 추가 명시 루트를 검사한다.
- plugin/account-synced/remote catalog/모든 nested workspace의 실제 우선순위를 완전히 열거하지 않는다.
- 실제 임시 Git repository와 CLI 결과, before/after bytes, offline NOOP, update preview/apply, rollback, 링크 변경을 검증하는 테스트 코드가 있다.
- 최신 Claude 테스트는 다섯 호스트의 32개 조합, custom root, legacy command 충돌, 빠진 companion, 배포 중 native frontmatter 비실행 등을 다룬다.
- batch 테스트는 300 blobs에 7개 프로토콜 호출, binary framing, LRU, 변조 응답을 확인한다. end-to-end 속도 배율 증거가 아니다.

**SOURCE/DOC, V6** — [tools/check_catalog.py](https://github.com/unofficialmmon/veyrix/blob/9402904a6b5f4b50be712c0cd63d093c22f22f02/tools/check_catalog.py), `docs/QUALITY.md`, `docs/CATALOG.md`, `docs/REVIEW_2026_11.md`.

기존 `engineering-quality`, `regression-proof`, `security-review`는 명시적 add-on이며 검증 지침을 제공한다. 실제 애플리케이션 테스트를 강제 실행하는 Quality Gate는 아니다. `check_catalog.py`는 출처·전체 inventory·Git tree 재구성·license supplement·profile/add-on 연결을 검증하지만 스킬이 생성한 코드의 정확성이나 UI 품질은 증명하지 않는다.

`docs/REVIEW_2026_11.md`의 187-test CI 통과는 그 문서가 인용한 당시 커밋의 기록이다. 이번 조사에서 전체 테스트를 재실행했다는 의미가 아니다.

### 2.6 재사용 결정

- **적극 도입**: CLI JSON 경계, exact pin, 소유권/충돌 원칙, 기존 audit, 품질 스킬, 전체 자원 보존, 실제 fixture 방식.
- **선택 도입**: 사용자가 선택한 add-on과 design recipe의 참조. 새 동작 엔진으로 해석하지 않는다.
- **제외**: Python 내부 모듈을 TS에서 import/포팅, 새 Git cache/lock, 두 번째 skill installer, 자동 stack/profile inference, 기존 Veyrix에 실행 루프 추가.
- **구조적 한계**: `register-skill`, 다중 catalog source overlay, stable versioned RPC는 현재 없다. skill promotion은 카탈로그 기여 절차로 연결해야 한다. 부족한 API를 있다고 가정하지 않는다.

## 3. Hermes Agent — 진화 기능의 핵심 근거

### 3.1 실제 구조와 동적 스킬

**DOC/SOURCE, H1** — [skills 문서](https://github.com/NousResearch/hermes-agent/blob/1408145c11104aa3c27b7ca5ff8f543695ae1bbc/website/docs/user-guide/features/skills.md), [skill_manager_tool.py](https://github.com/NousResearch/hermes-agent/blob/1408145c11104aa3c27b7ca5ff8f543695ae1bbc/tools/skill_manager_tool.py).

Hermes는 자체 AIAgent 실행기, 도구 registry, 세션/메모리/스킬 시스템을 갖는다. 스킬은 모델 가중치 학습이 아니라 **파일 기반 절차 기억**이다. 이름/description을 먼저 보여주고 필요할 때 본문·자원을 읽는다. 주 저장소는 `~/.hermes/skills`; external/project roots와 `skills.create_dir`도 지원한다. 플랫폼 및 toolset 조건으로 노출을 달리할 수 있다.

`skill_manage`는 create/patch/delete/write_file/remove_file과 operations batch를 지원한다. 입력 검증, 경로 검사, mutation lock, 원자적 파일 쓰기/실패 시 복구, lint finding, ledger 기록이 분리되어 있다. 이 동작은 사용자 스킬 저장소를 실제 변경한다. Veyrix 관리 트리에 직접 연결할 수 있는 안전한 공통 writer가 아니다.

### 3.2 감지와 모델 호출의 실제 분리

**SOURCE, H2** — [review_signals.py](https://github.com/NousResearch/hermes-agent/blob/1408145c11104aa3c27b7ca5ff8f543695ae1bbc/agent/review_signals.py), [background_review.py](https://github.com/NousResearch/hermes-agent/blob/1408145c11104aa3c27b7ca5ff8f543695ae1bbc/agent/background_review.py), [review_engine.py](https://github.com/NousResearch/hermes-agent/blob/1408145c11104aa3c27b7ca5ff8f543695ae1bbc/agent/review_engine.py).

- `skill_review_due`: tool-calling iteration counter가 `skills.creation_nudge_interval` 이상이고 `skill_manage`가 사용 가능할 때 due가 된다.
- 메모리 cadence는 user turn counter다. 매 tool call마다 별도 평가 모델을 부르는 것과 다르다.
- due 시 background review가 AIAgent fork에서 대화를 검토한다. 기본 경로는 부모 model/provider/runtime을 재사용한다. 다른 aux model을 지정하면 compact digest 경로가 있다.
- 설정·환경에 따라 suppression과 예산 제한이 있다. `load_background_review_settings()`는 읽기 실패 시 enabled를 유지하는 fail-open 분기를 갖는다.
- review prompt는 반복 가능한 절차, 근거 있는 사실, 사건 기록 대신 lesson, 기존 스킬 수정, 미해결 실패의 신뢰 가능한 절차화 금지를 지시한다.
- 동시에 “대부분 세션에서 적어도 하나의 업데이트”를 장려하는 적극적 prompt가 있다. 이는 검증된 품질 기준이나 결정적 학습 알고리즘이 아니다.

**결론**: 트리거와 생성 분리, 근거 연결, 중복 축약은 채택한다. 기본 background model fork와 “항상 무언가 학습” 압력은 제외한다. 동일 구독/모델 재사용도 호출 비용을 없애지 않는다.

### 3.3 승인·소유권·감사

**SOURCE, H3** — [write_approval.py](https://github.com/NousResearch/hermes-agent/blob/1408145c11104aa3c27b7ca5ff8f543695ae1bbc/tools/write_approval.py), [skill_manager_guards.py](https://github.com/NousResearch/hermes-agent/blob/1408145c11104aa3c27b7ca5ff8f543695ae1bbc/tools/skill_manager_guards.py), [skill_ledger.py](https://github.com/NousResearch/hermes-agent/blob/1408145c11104aa3c27b7ca5ff8f543695ae1bbc/tools/skill_ledger.py).

- `skills.write_approval` 기본은 false. true면 foreground/background skill write를 pending으로 stage하고 `/skills pending/diff/approve/reject`로 처리한다.
- `skill_manager_tool._run_write_gate`에는 approval module import 실패 시 fail-open 경로가 있다. 그대로 복제하면 Harness의 fail-closed 요구를 충족하지 못한다.
- background read-before-write, locked skill guard, autonomous delete ownership guard가 있다. pin은 deletion 방지와 content lock이 다르다.
- 소스의 보호는 행위/출처별로 나뉜다. external/project 스킬의 curator 보호를 모든 도구·모든 foreground 쓰기의 불변 보장으로 확대 해석하지 않는다.
- ledger는 before/after blob과 actor/evidence를 기록한다. 일부 기록은 best-effort이며 ledger 실패가 mutation을 막지 않도록 되어 있다.
- content scanner와 approval은 별개다. 정적 위험 패턴 스캔 통과는 재현성·정확성 증거가 아니다.

**Harness 변경점**: 후보 경로 외 쓰기 금지, 필수 검증/승인/기록 실패 시 승격 거부, candidate hash에 승인을 결합한다. 설정으로 Veyrix 관리 경로를 허용하는 escape hatch를 만들지 않는다.

### 3.4 유지·통합·폐기

**DOC/SOURCE, H4** — [curator 문서](https://github.com/NousResearch/hermes-agent/blob/1408145c11104aa3c27b7ca5ff8f543695ae1bbc/website/docs/user-guide/features/curator.md), [skill_usage.py](https://github.com/NousResearch/hermes-agent/blob/1408145c11104aa3c27b7ca5ff8f543695ae1bbc/tools/skill_usage.py).

문서는 idle/interval 기반 curator, 기본 7일 interval·2시간 idle, 사용하지 않은 스킬의 stale/archive 전이, 별도 opt-in consolidation을 설명한다. consolidation은 off by default이고 문서상 한 sweep에 50–100 API calls가 들 수 있다. 비용 수치는 문서 설명이지 이번 측정값이 아니다. usage 소스는 created/used/patched 기록, curator-managed ownership, archive/restore, 외부 소유권 제외를 제공한다.

| 판단 | 요소 |
| --- | --- |
| 적극 도입 | deterministic candidate trigger, lessons-not-logs, 기존 스킬 먼저 확인, package 단위 provenance, diff+승인, before/after 기록 |
| 필요할 때 | 사용자 선택 초안 생성, 명시적 isolated replay, 충분한 표본의 효과 평가, 통합/폐기 **제안** |
| 제외 | 활성 스킬 in-place 자동 수정, 기본 background LLM review, 자동 도메인 간 전파, 사용량만으로 자동 삭제, 자체 Hermes 실행기 도입 |

## 4. Pi Coding Agent / Pi Durable

### 4.1 Pi Coding Agent

**SOURCE/DOC, P1** — [extensions 문서](https://github.com/earendil-works/pi/blob/827383a15262905f82e418483825a49dbb1adbf5/packages/coding-agent/docs/extensions.md), [extension runner](https://github.com/earendil-works/pi/blob/827383a15262905f82e418483825a49dbb1adbf5/packages/coding-agent/src/core/extensions/runner.ts), [skills 문서](https://github.com/earendil-works/pi/blob/827383a15262905f82e418483825a49dbb1adbf5/packages/coding-agent/docs/skills.md).

**0.2 정정 — STATIC 설치 식별:** 최초 읽은 1.5.2는 Pi Web의 중첩 사본이었다. 현재 PATH의 `pi`는 `@earendil-works/pi-coding-agent@1.4.0`; `pi-web`은 `@agegr/pi-web@0.16.0`이며 그 아래 Pi는 1.5.2다. package.json과 executable realpath를 다시 읽어 확인했다. upstream은 `earendil-works/pi`다. 이 둘의 load 경로/UI/확장 구성/이벤트를 동일하게 인증하지 않는다. 오래된 `badlogic/pi-mono`/`@mariozechner` 예시도 유일한 권위로 쓰지 않는다.

- TS extension이 lifecycle event, custom tool/command, UI, session custom entry를 제공한다.
- `tool_call`에서 차단/입력 수정, `tool_result`에서 결과 가공이 가능하다.
- 로컬 1.5.2 문서는 blocked/invalid/aborted 호출까지 관찰하려면 `tool_execution_end`를 쓰라고 명시한다. `tool_result`만으로 완전한 실행 장부를 만들 수 없다.
- `user_bash`는 모델 tool call과 별도 경로다. extension의 직접 Node I/O/`pi.exec`를 모델 hook이 모두 감싼다고 가정하지 않는다.
- 로컬 문서는 `tool_call`/`user_bash` handler 오류의 차단 동작을 명시한다. 실제 빌드의 timeout/다중 확장 조합은 smoke test가 필요하다.
- `setActiveTools()`는 도구 노출을 조절한다. codemode/deferred 노출은 active 목록 밖에서도 호출될 수 있어 **권한 엔진이 아니다**. nested tool 호출 이벤트/parent ID는 해당 버전에서 별도 검증한다.
- `.agents/skills`는 CWD에서 repository root까지 탐색하며, 본문은 필요할 때 읽는다. 확장은 같은 OS 사용자 권한으로 실행한다.
- 호스트 세션·대화 압축·모델 접속을 재사용한다. 별도 Pi SDK 세션을 만들면 두 번째 모델 루프가 되므로 MVP에서는 피한다.

**도입**: extension hook, native UI, session reference, progressive disclosure. **선택**: RPC/SDK와 기존 격리 확장. **제외**: 자체 TUI, provider abstraction, 기본 subagent manager, 모든 도구 재등록.

### 4.1.1 Pi CLI/Web와 실제 설정의 별도 검증

현재 사용자 settings의 packages에는 pi-subagents@0.78.0, pi-web-access@0.40.0, @plannotator/pi-extension@0.28.19, @narumitw/pi-usage, @buyong/pi-codex-image-gen, pi-claude-bridge, @vndv/pi-codegraph@latest가 선언되어 있다. **선언 목록이지 실제 활성·handler 순서 인증이 아니다.** secret 설정은 수집/노출하지 않았다.

CLI 1.4.0 설치 소스 `dist/core/tools/path-utils.js`는 @ 제거·~ 확장·Unicode space 정규화와 exact read 실패 시 AM/PM/NFD/curly quote fallback을 갖는다. SPEC의 config-relative path와 native tool input은 별도다. 내부 함수를 포팅하기보다 MVP exact subset을 인증하고 모호한 input은 거부한다.

CLI 최소 profile(-ne와 명시 extension) 및 사용자 profile, Web의 지원되는 최소/사용자 profile을 P1A에서 각각 시험한다. settings digest만으로 final-input-binding을 인증하지 않는다. 같은 패키지 버전이라도 실제 frontend와 resolved extension inventory가 다르면 인증을 재사용하지 않는다. 후속 handler mutation은 사후 input 비교로 탐지할 수 있어도 예방을 증명하지 않는다.

### 4.1.2 Optional pi-subagents acceptance gates — 중복 조사

**STATIC 설치 문서:** pi-subagents@0.78.0의 `docs/tool-reference.md` Acceptance gates(L396 이후)를 확인했다. host-run verification command, evidence 수준, tracked workspace state와 environment에 따른 memoization, worktree 실행, staged index 보존 검사를 제공한다. typed JSON gate는 변경 가능한 report를 이유로 memoize하지 않는다고 문서화한다. 이번에 child나 gate를 실행하지 않았다.

겹치는 것은 검증 command·evidence 수집이다. 다른 것은 Harness의 **메인 task intent/scope, untracked/explicit ignored 입력을 포함한 freshness, control coverage, 최종 completion predicate**다. tracked cache나 child acceptance를 그 증거 없이 Harness FRESH로 승격하지 않는다.

MVP는 subagent/delegate를 deny하고 optional extension의 scheduler/acceptance engine을 복제하거나 의존하지 않는다. 이미 해당 workflow만 필요한 사용자는 그 기능을 쓸 수 있다. 후속 imported 결과 통합은 producer/workspace/domain/method를 확인한 뒤 하며 두 verifier를 자동 중복 실행하지 않는다.

### 4.2 Pi Durable

**DOC/SOURCE, P2** — [durable README](https://github.com/earendil-works/pi/blob/827383a15262905f82e418483825a49dbb1adbf5/packages/durable/README.md), [harness/tool.ts](https://github.com/earendil-works/pi/blob/827383a15262905f82e418483825a49dbb1adbf5/packages/durable/src/harness/tool.ts).

이는 `disler/durable-pi` 같은 제3자 playground와 구분되는 upstream `@earendil-works/pi-durable` 패키지다. README는 **Experimental, API changes without notice**를 명시한다.

- conversation/model turn/tool intent와 상태를 storage에 기록하는 독립 durable agent harness다.
- memory/JSONL/SQLite 계열 storage와 task graph, child task, hooks, compaction, usage를 제공한다.
- `tool.ts`의 durable intent에 최종 arguments와 `replay: safe|unsafe`를 저장한다. 기본 replay는 unsafe다. crash 시 safe만 재실행하고 unsafe는 interrupted 결과로 정리하는 규칙이 있다.
- 승인 뒤 다른 hook이 인자를 바꾸면 승인하지 않은 실행이 될 수 있다는 문서 경고가 있다.

**도입**: intent-before-effect, 불확실한 side effect는 자동 replay하지 않기. **선택**: 나중에 독립 durable worker가 실제 필요할 때 별도 backend. **제외**: MVP dependency와 scheduler/storage 전체. Pi Coding Agent session resume와 Pi Durable이 같은 기능이라고 설명하지 않는다.

## 5. Claude Code 확장 시스템

**DOC, CC1** — [Plugins](https://code.claude.com/docs/en/plugins), [Hooks](https://code.claude.com/docs/en/hooks), [Skills](https://code.claude.com/docs/en/skills).

- plugin은 `.claude-plugin/plugin.json`과 skills/agents/hooks/MCP 등을 묶는다. 현재 문서는 in-process JS hooks인 mods도 설명한다. 초기 연동은 더 작은 command hook만 선택한다.
- skills는 description을 노출하고 본문을 필요할 때 읽는다. native `allowed-tools`, `context: fork`, 동적 셸 삽입 등은 실행 의미가 있으므로 단순 문서로 취급하면 안 된다.
- PreToolUse의 `permissionDecision: deny`, PermissionRequest, PostToolUse/Failure, Stop, 세션 이벤트가 있다.
- sync/async hook과 실패 동작은 다르다. exit 2는 blockable event의 차단 경로다. 일반 실패를 무조건 fail-closed라고 가정하지 않는다. 최신 문서의 failure-blocking 옵션은 목표 버전에서 별도 확인한다.
- multiple hooks/agents의 범위, native permission/sandbox, 세션 resume/compaction은 호스트가 소유한다.
- Stop hook의 “계속 검증하라” 응답은 추가 모델 턴을 만들 수 있다. Harness는 무제한 Stop 반복 대신 unresolved gate를 기록한다.

**도입**: 소형 plugin/command hook과 native 승인 UI. **선택**: 기존 subagent 또는 SDK를 사용자가 요청한 작업에만. **제외**: Agent SDK를 새 공통 실행기로 채택, 대화 복제, 자동 권한 allow, managed 스킬 복사. Veyrix 0.3.0의 Claude 링크를 그대로 재사용한다.

## 6. OpenAI Codex CLI / SDK / App Server

**DOC/SOURCE, C1** — [Skills](https://developers.openai.com/codex/skills), [Hooks](https://developers.openai.com/codex/hooks), [App Server 소스 문서](https://github.com/openai/codex/blob/641e2e362ca781b8fe350c396441d49e34dab35e/codex-rs/app-server/README.md), [SDK thread.ts](https://github.com/openai/codex/blob/641e2e362ca781b8fe350c396441d49e34dab35e/sdk/typescript/src/thread.ts), [approvals.rs](https://github.com/openai/codex/blob/641e2e362ca781b8fe350c396441d49e34dab35e/codex-rs/core/src/tools/approvals.rs).

- CLI는 자체 모델·도구·권한·sandbox·thread 실행기를 갖는다. TS SDK의 `Thread.run/runStreamed`는 `CodexExec` 기반 실행/이벤트 래퍼다. 모든 tool의 최종 승인 중재자로 볼 수 없다.
- App Server는 thread/turn/item 이벤트와 요청·승인 채널을 제공한다. humanCommand checkpoint는 해당 소스에서 experimental이며 capable client/새 인간 응답을 요구한다. 일반 Hook만으로 이를 만족시키지 못한다.
- **현재 공식 문서에 PreToolUse/PermissionRequest/PostToolUse와 lifecycle hooks가 있다.** 과거 notify-only 정보로 “차단 Hook 없음”이라고 단정하면 틀린다.
- PreToolUse deny/exit 2와 특정 tool coverage를 문서화한다. 지원하지 않는 필드가 hook failure 후 tool continuation으로 이어지는 경로도 명시되어 있다. Claude hook JSON을 그대로 복제하지 않는다.
- `.agents/skills` native discovery와 명시/암묵 skill invocation을 재사용한다. plugin packaging도 현재 문서에 있다.

**도입**: 지원 버전에서 command hook + CLI evidence, native sandbox/approval. **선택**: 구조화된 UI 승인/이벤트 소비가 필요할 때 App Server client. **제외**: Rust 코어 포크, SDK로 모든 호스트 실행, 같은 task의 CLI/SDK 이중 세션. Hook이 미지원인 구버전은 report-only 또는 Harness verifier 경로만 사용한다.

## 7. ZCode Plugin / Hook / Skill / MCP

**DOC/SOURCE, Z1** — [Hooks](https://zcode.z.ai/en/docs/hooks), [Skills](https://zcode.z.ai/en/docs/skill), [Plugin 개발 소스 문서](https://github.com/zai-org/zcode-plugins/blob/6e3951d0e659033d37d1fb54afdd5361346d1a72/docs/PLUGIN_DEVELOPMENT.md).

- plugin은 skills/commands/agents/hooks/MCP 등을 묶는다. 실제 공식 marketplace에는 hook 기반 guardrail plugin과 MCP 도구가 존재한다. 전체 호스트 실행기 소스까지 확인한 것은 아니다.
- hook stdin은 one-line JSON; snake_case alias와 ZCode 필드가 있다. process executor는 argv 직접 실행, command executor는 셸을 사용한다.
- PreToolUse는 allow/ask/deny 및 schema 재검증을 거친 input replacement를 지원한다. post hook은 model-visible context를 추가하며 결과를 대체하지 않는다.
- **현 문서에서 project-level hooks는 실행하지 않는다.** `<workspace>/.zcode/config.json`, `zcode.json`의 hooks를 무시한다. user config 또는 사용자가 설치·활성화한 plugin이 필요하다. 다른 호스트 settings는 표시만 하고 자동 실행하지 않는다.
- hook 설정은 세션 시작 snapshot이다. 새 세션 검증이 필요하다.
- exit 2는 block shortcut. 다른 오류는 recoverable이고 async hook stdout은 차단하지 못한다.
- transcript 경로는 hook 동안만 존재하는 임시 파일이므로 장기 handoff 저장소로 삼을 수 없다. Stop continuation은 연속 3회 상한이다.
- `.zcode/skills` 탐색, 명시 invocation, MCP/확장 runtime은 호스트 소유다.

**도입**: 활성 plugin의 sync process hook과 세션별 capability probe. **선택**: MCP verifier 노출. **제외**: 프로젝트 설정만 써서 강제가 활성화됐다고 주장, global config 무단 설치, ephemeral transcript 복제/의존. Veyrix 링크와 별도 plugin runtime의 소유자를 나눈다.

## 8. Google Antigravity

**DOC, AG1** — [Skills](https://antigravity.google/docs/skills), [Hooks](https://antigravity.google/docs/hooks), [Build plugins](https://antigravity.google/docs/build-plugins), [Permissions](https://antigravity.google/docs/permissions).

- 현재 공식 제품 문서는 plugin에 skills/MCP/custom agents/rules/hooks를 묶는 구조를 설명한다. root `plugin.json` 또는 `.antigravity-plugin/plugin.json`을 사용한다.
- `.agents/skills` native discovery, 조건부 본문 로딩, 브라우저/아티팩트/멀티에이전트 작업은 호스트 기능이다.
- PreToolUse/PostToolUse/PreInvocation/PostInvocation/SessionStart/Stop이 문서화되어 있다. hook payload는 camelCase이며 conversationId/workspacePaths/transcriptPath/artifactDirectoryPath를 제공한다.
- PreToolUse `deny`, `ask`, `force_ask`, `auto_approve` 등의 의미가 서로 다르다. Harness는 auto_approve/permissionOverrides로 native 권한을 넓히지 않는다.
- **plugin 문서는 non-zero hook exit를 오류로 기록하고 무시하는 fail-open 동작을 명시한다.** deny는 exit 0 + 유효 JSON이어야 한다. 따라서 Hook 존재만으로 필수 보안 통제를 인증할 수 없다.
- permissions 문서는 Deny/Ask/Allow, terminal sandbox, 네트워크/파일 경계를 설명한다. Default/Auto와 Turbo의 보장은 다르다. 실제 OS·App/CLI/IDE 버전·preset 검증이 필수다.
- PostToolUse 문서의 payload만으로 모든 command의 종료 코드/완전한 stdout을 얻을 수 있다고 보장하지 않는다. 실제 검증 증거는 외부 verifier runner가 보완한다.

**도입**: native skills, artifact 참조, 검증된 sync gate. **선택**: plugin/MCP와 호스트 sandbox. **제외**: IDE extension API가 모든 agent tool을 가로챈다는 가정, 자체 browser, 자동 preset 변경. 구버전에는 현 문서 기능을 소급 적용하지 않는다.

## 9. OpenHands Software Agent SDK

**SOURCE/DOC, O1** — [README](https://github.com/OpenHands/software-agent-sdk/tree/91e8b5b6801b077f149c94ef38c2da85228cdf35), [confirmation_policy.py](https://github.com/OpenHands/software-agent-sdk/blob/91e8b5b6801b077f149c94ef38c2da85228cdf35/openhands-sdk/openhands/sdk/security/confirmation_policy.py), [event_store.py](https://github.com/OpenHands/software-agent-sdk/blob/91e8b5b6801b077f149c94ef38c2da85228cdf35/openhands-sdk/openhands/sdk/conversation/event_store.py).

Agent/Conversation/Tool/LLM/Workspace를 구성하고 local 또는 Agent Server의 ephemeral workspace를 사용하는 SDK다. Python뿐 아니라 TS/REST 표면도 제공한다. 위험 분석과 `AlwaysConfirm/NeverConfirm/ConfirmRisky` 같은 승인 정책을 나눈다. `ConfirmRisky`는 unknown의 처리도 명시한다. EventLog는 persistent events와 locking을 갖고 NFS flock 한계를 주석으로 경고한다. context/skills와 conversation persistence, 위임도 이 실행기 안의 책임이다.

**도입**: risk 판단과 approval 분리, unknown 보수 처리, event ID/실행 결과 분리, 로컬 lock 한계 명시. **선택**: 후속 isolated evaluation workspace를 이미 운영 중일 때 연동. **제외**: SDK를 공통 코어로 채택, Agent Server/container orchestration 기본 설치, LLM security analyzer 상시 호출. 실행기는 이미 Pi 등 호스트에 있다.

## 10. LangGraph

**DOC/SOURCE, L1** — [README](https://github.com/langchain-ai/langgraph/tree/3183e90eca59850a607d8a4c1b24fa8c5c8a2b69), [types.py](https://github.com/langchain-ai/langgraph/blob/3183e90eca59850a607d8a4c1b24fa8c5c8a2b69/libs/langgraph/langgraph/types.py), [Persistence](https://docs.langchain.com/oss/python/langgraph/persistence).

stateful graph/scheduler, checkpoint, interrupt/resume, retry, state/store를 제공하는 오케스트레이션 프레임워크다. `Command`, interrupt, retry/checkpoint 관련 타입을 소스에서 확인했다. tool/skill 선택이나 보안은 애플리케이션이 정의한다. checkpoint가 외부 API 호출의 exactly-once를 자동 보장하지 않는다.

**도입**: 명시적 상태 전이, interrupt와 승인 대기 구분, side effect 재개 주의. **선택**: 실제 복잡한 DAG/장기 실행 요구가 측정된 뒤 독립 backend로. **제외**: 선형 3~5단계 recipe에 LangGraph/DB/LangSmith를 기본 도입. 상태 JSON과 작은 reducer면 충분하다.

## 11. GitHub Spec Kit

**SOURCE/DOC, S1** — [README](https://github.com/github/spec-kit/tree/2ee2b1e8005905db05f5717300a469b3068b908f), [spec-template.md](https://github.com/github/spec-kit/blob/2ee2b1e8005905db05f5717300a469b3068b908f/templates/spec-template.md), [GateStep](https://github.com/github/spec-kit/blob/2ee2b1e8005905db05f5717300a469b3068b908f/src/specify_cli/workflows/step/gate/__init__.py).

현 버전은 단순 specify/plan/tasks 템플릿뿐 아니라 integration, extension, preset, workflow, bundle 등으로 확장되어 있다. template은 우선순위와 독립 검증 가능한 user story/acceptance를 담는다. GateStep은 사람이 고르는 단계이고 비TTY에서 PAUSED로 전환한다. 문서가 입력한 표준은 OS 권한 강제가 아니며 workflow shell step은 실제 실행 권한을 필요로 한다.

**도입**: 목표·범위·수용 조건, 모호함 해소, 사람이 없는 승인 경로의 pause. **선택**: 큰 신규 기능의 Planning recipe에서 기존 Spec Kit 산출물 참조. **제외**: 모든 수정에 거대한 문서 세트 생성, 두 번째 extension/catalog/preset 관리기와 workflow engine. 스킬 배포는 Veyrix에 이미 있다.

## 12. Superpowers

**SOURCE/DOC, U1** — [README](https://github.com/obra/superpowers/tree/22f0b463e7a5e579904dd6211a520321035526f7), [verification-before-completion/SKILL.md](https://github.com/obra/superpowers/blob/22f0b463e7a5e579904dd6211a520321035526f7/skills/verification-before-completion/SKILL.md).

composable skills와 초기 지침으로 brainstorming/design/plan/TDD/debug/review/subagent 작업을 유도하는 개발 방법론이다. 여러 호스트용 설치 경로가 있지만 의미상 지침을 정책 엔진으로 볼 수 없다. verification skill은 fresh command/output과 success claim 연결을 요구한다. 세션·실행·도구 통제는 호스트에 남는다.

**도입**: evidence-before-claim, 원인 재현과 회귀 확인, 작은 작업 단위. **선택**: 명시적으로 승인한 큰 작업의 planning/TDD/subagent 방식. **제외**: 시작마다 방법론 강제, 모든 작업의 다중 리뷰, 문자 그대로 전체 suite 반복 실행. Veyrix의 기존 quality 스킬을 활용하고 중복 본문은 늘리지 않는다.

## 13. gstack

**SOURCE/DOC, G1** — [README](https://github.com/garrytan/gstack/tree/654ad4b6fe2a6f2d900a786a7bacaca8fbb5b19e), [qa/SKILL.md](https://github.com/garrytan/gstack/blob/654ad4b6fe2a6f2d900a786a7bacaca8fbb5b19e/qa/SKILL.md), [browse/src/server.ts](https://github.com/garrytan/gstack/blob/654ad4b6fe2a6f2d900a786a7bacaca8fbb5b19e/browse/src/server.ts).

역할별 slash skill과 실제 browser/runtime 도구를 결합한다. 읽은 `qa/SKILL.md`는 template에서 생성된 산출물이며 shared preamble·세션 시작 스크립트와 runtime dependency를 참조한다. QA는 단순 inspect뿐 아니라 fix도 포함하므로 사용자 요청이 감사일 때 그대로 권한을 가져오면 안 된다.

`browse/src/server.ts`는 Bun HTTP→Playwright의 persistent Chromium daemon, 상태/로그, session, content security 등 실제 실행 구조를 보여준다. “모두 Markdown”이라는 소개만으로 런타임이 없다고 이해하면 틀린다. 스킬 파일을 배포해도 browser binary/계정/동작이 생기지 않는다.

**도입**: 재현 절차·스크린샷·실제 행동 결과, planning/design/QA 역할 경계. **선택**: 이미 승인·설치된 gstack browser 또는 다른 browser tool을 사용. **제외**: daemon·setup·브라우저 재개발, 자동 fix/ship/telemetry, 전체 role suite 강제. Veyrix에 있는 일부 gstack 스냅샷은 최신 전체 gstack 런타임과 동일하지 않다.

## 14. GitHub Agentic Workflows

**SOURCE/DOC, W1** — [README](https://github.com/github/gh-aw/tree/b6e5d5d6d898a11af4fd9d62b2299df2b4ca3c0d), [compiler_safe_outputs.go](https://github.com/github/gh-aw/blob/b6e5d5d6d898a11af4fd9d62b2299df2b4ca3c0d/pkg/workflow/compiler_safe_outputs.go), [compiler_safe_outputs_job.go](https://github.com/github/gh-aw/blob/b6e5d5d6d898a11af4fd9d62b2299df2b4ca3c0d/pkg/workflow/compiler_safe_outputs_job.go).

Markdown+frontmatter를 `.lock.yml` Actions workflow로 compile한다. 기본 agent job은 read-only/sandboxed, 설정된 GitHub mutation은 validated safe-output job과 scoped 권한으로 분리한다. engine 선택과 실행 스케줄은 Actions가 담당한다. 일반 build/test/deploy는 conventional Actions를 쓰라는 공식 구분이 적절하다. 안전성은 실제 permissions/network/generated workflow 설정에 달린다.

**도입**: 제안과 apply 권한의 분리, 구조화한 변경 요청을 재검증하고 제한된 실행기로 넘기는 패턴. **선택**: Phase 5에서 CI 자동화가 필요할 때 기존 gh-aw 연동. **제외**: 로컬 작업을 Actions 서비스에 강제 이전, 자체 workflow compiler/safe-output executor 복제, CI 모델 호출을 무료로 가정.

## 15. Agent Client Protocol (ACP)

**SOURCE/DOC, A1** — [README](https://github.com/agentclientprotocol/agent-client-protocol/tree/f49d27a9eab068cd9a48901237f256da34fe0183), [tool-calls.mdx](https://github.com/agentclientprotocol/agent-client-protocol/blob/f49d27a9eab068cd9a48901237f256da34fe0183/docs/protocol/v1/tool-calls.mdx), 저장소의 `schema/v1`, `schema/v2`.

editor/client↔coding agent 통신 규격이다. protocol version 협상, capabilities, session/update, tool call progress, permission request, file/terminal client capabilities 등을 제공한다. 저장소는 현재 stable wire protocol을 1로 명시하고 schema crate version과 wire version을 구분한다.

tool-call 문서는 **Agent가 도구를 실행한다**고 명시한다. client가 notification을 받거나 permission request에 응답할 수 있어도 모든 도구 실행 전에 필수로 중재한다는 뜻은 아니다. tool name/kind는 설명 metadata이지 권한 선언이 아니다. ACP 자체에는 스킬 품질 gate나 Veyrix 소유권/학습 engine이 없다.

**도입**: capability negotiation, opaque session reference, request/result identity. **선택**: ACP host client가 실제 필요해질 때 adapter transport. **제외**: MCP 대체나 통합 보안 프로토콜로 간주, 초기 코어를 ACP server/client로 구현. 작업 handoff는 먼저 계약+evidence export로 해결한다.

## 16. 호스트 능력 비교 — 기능을 따로 판정한다

모든 runtime 셀은 이번 조사에서 **NOT_RUN**이다. “문서상 가능”은 지원 인증이 아니다.

| 호스트 | 스킬 탐색 | 전/후 관찰 | 실행 전 차단 | 승인 UI/상태 | 필수 보안 강제의 한계 |
| --- | --- | --- | --- | --- | --- |
| Pi CLI 1.4.0 / Web nested 1.5.2 자료 | `.agents/skills` native | tool_call/result/end, user_bash 등 | block return; 문서상 handler error 차단 | ctx.ui, session manager/custom entry | arbitrary extension I/O, nested/외부 tool 경로, OS 접근은 별도. setActiveTools는 deny가 아님 |
| Claude Code rolling | `.claude/skills`, Veyrix owned links | Pre/Post/Failure/session | deny/exit 2 등 | native permission + session/transcript | Hook 오류·async·권한 모드·subagent coverage 검증 필요 |
| Codex rolling | `.agents/skills` native | Hook/SDK events/App Server 각기 다름 | 지원 tool path의 Hook deny; native sandbox | 승인 RPC 또는 native UI | SDK streaming은 전면 중재가 아님. unsupported fields/coverage 구분 |
| ZCode rolling | `.zcode/skills`, Veyrix links | plugin/user sync hooks | deny/exit 2 | PermissionRequest; 임시 transcript | 프로젝트 hooks 미실행, recoverable error/async는 강제 수단 아님 |
| Antigravity rolling | `.agents/skills` native | plugin events + artifact refs | exit 0 JSON deny | force_ask 등, native permissions | non-zero fail-open. App/CLI/IDE와 sandbox preset/버전 차이 |

공통 규칙: **스킬 발견 ≠ 본문 로드 ≠ 실제 사용 ≠ 이벤트 관찰 ≠ 호출 차단 ≠ OS/네트워크 격리**. 0.2의 `minimumToolAssurance`는 중재되는 host-call 경로에만 적용하고, task의 필수 `requiredControls`는 runner까지 확인한다. 어느 필수 조건이든 충족하지 못하면 실행하지 않는다.

### 16.1 Node 24 최초 binding의 근거

[Node v24.15.0 Test reporters](https://nodejs.org/download/release/v24.15.0/docs/api/test.html#test-reporters)는 v23부터 non-TTY 기본 reporter도 spec임을 명시한다. 최초 REVIEW의 공식 문서 확인에 따라 예제 argv에 `--test-reporter=tap`을 고정했다. reporter 출력의 버전 간 안정성은 보장되지 않으므로 pinned parser fixture가 필요하다. 이것은 문서 근거이며 Node 테스트를 실행한 결과가 아니다. exit-code check와 runtime test claim도 구분한다.

## 17. 최종 채택 포트폴리오

| 즉시 채택하는 패턴 | 보류하는 패턴 | 제외하는 중복 |
| --- | --- | --- |
| 명시적 계약, capability negotiation | 다중 호스트 handoff | 자체 agent/model/session loop |
| freshness가 있는 실행 증거 | isolated skill replay | Veyrix installer/catalog 복제 |
| 제안/승인/실행 분리 | durable worker/checkpoint backend | 범용 tool gateway/permission bypass |
| 필요한 스킬만 본문 로딩 | ACP/App Server transport | 모든 작업의 planning/review/LLM classifier |
| deterministic candidate signal | 축적된 사용 근거 기반 진화 평가 | 기본 self-improvement daemon/vector DB |

선정의 핵심은 기능 수가 아니라 **기존 실행기를 바꾸지 않고도 검증 거짓 양성과 소유권 훼손을 줄일 수 있는가**다. 실제 비용·품질 이득은 [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md)의 비교 실험 전까지 미검증이다.
