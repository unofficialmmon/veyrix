# Veyrix 2와 Harness 통합 실행 계획

작성: 2026-12-01 · 상태: **통합 설치물·사본 리허설 검증 완료 · 병합 및 CI는 아래 PR 참조** · 대상 저장소: `unofficialmmon/veyrix`

**목표:** 기존 `veyrix2` 사용자는 설치나 사용법을 바꾸지 않고 Skill 관리를 계속한다. 지원 환경에서는 같은 진입점에서 `veyrix2 harness …`로 검증을 실행한다. 두 기능은 한 저장소에 두되 **Skill 배포 권한과 작업 승인·수정 권한을 합치지 않는다.**

이 문서는 [11월 29일 실행 계획](2026-11-29-veyrix-harness-merge.md)을 대체한다. [11월 28일 설계](../specs/2026-11-28-veyrix-harness-merge-design.md)는 v1 기준의 결정 이력으로만 읽는다. 새 계획 승인 전에는 둘 중 어느 계획도 실행하지 않는다.

### 실행 기록 — 2026-12-03, PR 1 로컬 검증

실행 기준은 `origin/main` `d0c46ff2ce34e7adeda6c44cde1481bbc1b2a1e2`, worktree 브랜치는 `feat/harness-import`다. 계획 기준 이후 카탈로그·키트·프로젝트 선택과 관련 검사·문서가 바뀌었다. `cli/`와 기존 CI matrix는 기준선에서 바뀌지 않았다.

| 상태 | 실행과 관측 |
|---|---|
| `ACTUAL_PASS` | 원본 백업과 소스 해시 검증. 반입 사본에서 카탈로그 검사, Python 테스트 46개, v2 CLI 테스트 105개 통과(Windows 전용 1개 skip). |
| `ACTUAL_FAIL` (통합 전) | 원본 Harness 테스트 484 pass / 4 fail. 없어진 Python CLI를 참조한 세 하위 시험과 그 상위 시험이다. |
| `ACTUAL_PASS` (반입 후) | 커밋 후보 파일만 내보낸 사본에서 원래 두 checkout을 마운트하지 않고 typecheck/build, Harness 기본 시험 491개, auto 계획 시험 5개 통과. 이전/이후 합성 Gate의 exit와 판정·사유 코드 일치. |
| `ACTUAL_PASS` | 고정 v1 producer로 세 target의 metadata 9개를 바이트 단위로 재현. v2 기본 차단 시험은 변경 전 실패·변경 후 통과. TTY auto/work 경로에서 등록·host 실행 전에 거부함을 확인. |
| `NOT_RUN` | 원격 CI, 실제 Docker/Pi, 실프로젝트 사본 리허설, 명령 통합·설치 교체. 커밋·push·PR·병합 없음. |

원시 로그와 백업은 저장소 밖 `../veyrix-merge-baseline/`에만 둔다. 반입 대상 23개 요약 중 Markdown 링크가 가리킨 것은 14개다. 개인 경로가 있는 요약 하나를 제외한 13개를 포함했다. 비공개 산출물 링크는 보관 경로 표기로 바꿨고 원본은 보존했다.

### 후속 실행 기록 — 통합 설치물과 복귀 리허설

독립 반입 [#59](https://github.com/unofficialmmon/veyrix/pull/59) → 소유권 [#60](https://github.com/unofficialmmon/veyrix/pull/60) → CLI·설치물 [#61](https://github.com/unofficialmmon/veyrix/pull/61) 순서다. 문서·리허설은 마지막 PR로 분리한다. 병합 후 최종 `main`에서 통합 tarball을 다시 검사하며, 사용자 설치 교체나 Release는 포함하지 않는다.

- `ACTUAL_PASS` — PR 1 [#59](https://github.com/unofficialmmon/veyrix/pull/59), head `adde2bd`: 원격 7개 job 성공. 최초 macOS job은 runner 미배정으로 취소됐고, 설정 변경 없이 해당 job만 재실행해 성공했다. 후속 로컬 변경의 원격 CI 결과가 아니다.
- `ACTUAL_PASS` — 로컬 Harness 기본 491/491, auto 계획 5/5, v2 소유권 통합 2/2, CLI 105 pass / Windows 전용 1 skip, 카탈로그 검사·Python 46개 통과. Linux의 다른 Node `24.14.1`에서는 CLI 버전·상태가 정상이고 Harness만 2로 종료했다.
- `ACTUAL_PASS` — Linux / Node 24.15.0. 현행 v2 producer의 개인 링크 및 공유 사본에서 일반 소스 수정과 metadata drift 차단을 확인했다. v1 전용 시험도 유지했다.
- `ACTUAL_PASS` — 두 패키지를 각각 빌드해 tarball을 만들었다. 소스 트리 밖 임시 prefix의 bin은 `veyrix2` 하나였다. 설치한 bin으로 무인자 TTY 설정 화면·비TTY 상태·버전·Harness 도움말·TTY 확인 전 SIGINT 취소(기록 없음)·FD 3 전달·Gate의 0/1/2 및 같은 evidence의 report를 확인했다. 설치물 자체에 대한 coding은 차단됐다. 임시 설치물에서 Harness를 분리해도 v2 상태·버전은 정상이고, 업무 모드의 충돌 미리보기는 기존대로 exit 3이며 파일은 불변이었다. Pi profile digest 계산은 실제 실행했고, 실제 Pi 실행은 하지 않았다.
- `ACTUAL_PASS` — 네트워크와 실제 HOME을 마운트하지 않은 namespace에서 이전/새 tarball을 별도 prefix에 설치했다. 실제 프로젝트에서는 고정 control 파일과 관리 소유 목록에 포함된 파일·상대 링크만 복사했다. 원본 Git 설정·index·hook·원격·애플리케이션 소스는 가져오지 않았다. 별도 Git index·로컬 bare 원격·보관함을 만들었다. 같은 사본에서 두 bin의 status 및 미리보기 종료 코드·JSON 전체가 같았다. 선택된 파일 바이트·mode·링크, 사본의 index/exclude, 격리 HOME/보관함/원격은 그대로였다.

| 익명 분류 | 수 | 검사한 범위 |
|---|---:|---|
| v2 개인 상태 | 5 | status / apply 미리보기 / Harness 상태 reader. 1개는 기존 Harness config도 함께 복사. |
| v2 공유 상태 | 1 | 같은 검사. 사본의 index에 공유 파일을 넣었다. 실제 프로젝트 Gate를 돌리거나 index를 고치지 않았다. |
| v1 기록만 | 1 | status / migrate **미리보기**만 비교. 이관하지 않았다. |
| 지정 경로 없음 | 2 | `NOT_RUN`. 성공 건수에 포함하지 않는다. |

- `ACTUAL_PASS` — 합성 Gate에서 이전 빌드·설치된 bin·기준선 결과 일치. UUID, 시각·실행 시간과 시간 문자열에 따른 TAP 길이만 비교에서 제외했다. 구버전/신버전에서 같은 evidence와 이전 미승인 task를 변환 없이 조회했다. 재승인·재개는 하지 않았다.
- `NOT_RUN` — 실제 Docker/Pi, 프로젝트 전체 실행, 사용자 설치 교체, 배포. 사본 리허설은 실제 프로젝트 수정 권한이나 9곳의 실행 성공을 증명하지 않는다.

## 1. 계획 당시 무엇이 달라졌는가 (`STATIC`)

- 기준은 로컬 `origin/main` `20bed2abce1da9568a12e2ec8e3760e14102749f`이다. 확인 당시 checkout은 `docs/instruction-layers` `90ef4c3`이고 기준과의 차이는 문서 한 파일이다. 최신 원격이라는 뜻은 아니다. Harness 원본 폴더에는 `.git`이 없다.
- v1 Python CLI는 `a47b6d7`에서 제거됐다. 현행 CLI는 `cli/`의 TypeScript 패키지 `veyrix-cli`(`2.0.0-alpha.0`, bin `veyrix2`)다. `cli/src/migrate.ts`, `cli/src/global.ts`의 v1 이관 기능은 현행 기능이다. 루트 `tools/check_catalog.py`, `tests/`, `tools/run_evals.py`도 삭제 대상이 아니다.
- `cli/src/state.ts`의 프로젝트 상태는 `.veyrix/state.json`(`schema: 1`, `tool: "veyrix2"`)이다. 공유 선택은 `veyrix.json`이다. 같은 이름의 홈 상태는 프로젝트 상태가 아니다. `harness`의 현재 [관리 계약](../../../MANAGED_WORKSPACE.md)은 **v1 lock과 receipt**를 읽는다. v1의 `schema: 1`은 v2의 `schema: 1`과 다른 계약이다.
- 기존 CI의 `test`는 Python 3.11/3.13 카탈로그 검사다. `cli-v2`는 Linux/macOS/Windows의 Node 24, Linux의 Node 22를 검사한다. Harness는 별도 lockfile·컴파일러를 쓰며 Gate/Pi 실행에는 Linux와 정확한 Node `24.15.0` 조건이 있다.
- 예전 9개 경로의 **파일 존재만** 확인했다. 6곳에는 v2 상태가 있고(그중 1곳에는 harness config도 있다), 1곳에는 v1 세 파일이 남아 있고, 2곳은 지정 경로에 없다. 이 관찰로 모드·상태 유효성·실행 성공을 단언하지 않는다. 시작 때 다시 분류한다.

## 2. 승인받을 설계와 제외 범위

| 결정 | 제안과 이유 |
|---|---|
| 저장소 배치 | Veyrix의 `cli/`, `catalog/`, `skills/`, `kits/`, `sources/`, `projects/`, `instructions/`, `evals/`는 제자리에 둔다. Harness는 `harness/`에 넣고 그 안의 `src/`, `test/`, `pi/`, `tools/`, `examples/`, 문서 구조를 보존한다. 양쪽의 `dist/src/cli.js`가 충돌하지 않고 내부 상대 경로도 대부분 유지된다. |
| CLI와 설치 | Harness의 공식 CLI는 `veyrix2 harness <명령> [인자]` 하나다. 통합 설치물은 `vh` 별칭을 제공하지 않는다. 기존 `veyrix2`의 무인자 TUI·비대화형 상태 출력은 그대로 둔다. 두 개발 패키지는 독립 빌드하고 **통합 설치물 한 개**를 임시 prefix에서 증명한다. 새 root workspace나 공통 TS 버전은 필요하지 않다. `docs/REDESIGN.md` §11의 향후 이름 `veyrix` 전환은 취소가 아니라 **별도 결정**이다. |
| v2 관리 프로젝트의 coding | 먼저 자동 계획과 수정 진입을 차단한다(PR 1). 다음에 Linux 프로젝트의 **명시적 읽기 전용 상태 계약**만 허용한다(PR 2). 단순히 폴더가 있거나 `apply`에 성공했다는 이유로 coding을 허용하지 않는다. 이 범위를 승인하지 않으면 차단 상태로 두고, 지원한다고 발표하지 않는다. |
| 유지할 경계 | Harness의 `.veyrix-harness/config.json`, 기존 task/evidence의 바이트·해석·종료 코드, v2의 프로젝트/전역 소유권·확인·undo 정책을 보존한다. 상태 파일 공유, 자동 migrate/sync, Skill 활성화, agent 설정 변경, 실제 모델 eval, 실사용자 설치 교체는 범위 밖이다. |

**옛 작업 정리:** 0~3은 두 제품의 기준선·격리 반입·독립 CI로 다시 쓴다. 4~13의 Python 재이식·카탈로그 포팅·26개 차분 비교는 하지 않는다. 14~16은 v2 상태 상호운용과 명령 분배·사본 리허설로 대체한다. 17~18은 현재 패키지 기준의 설치물·문서 검증만 유지한다. 19(Python 삭제)와 20(기존 설치 제거)은 실행하지 않는다.

## 3. 작업 순서

| 단계 | 산출물 | 넘어가는 조건 |
|---|---|---|
| 0 · 기준선, PR 없음 | 두 소스 식별자, 테스트별 결과, 사본 후보 목록 | 재현 가능한 시작점과 기존 실패 원인을 구별함 |
| PR 1 · 독립 반입과 기본 차단 | `harness/`, Linux CI, v1 고정 fixture, v2 관리 표식 보호 | 옛 경로 없이 검사 가능. 명시 허가 없는 v2 coding/자동 시작 없음 |
| PR 2 · v2 소유권 상호운용 | 새 opt-in과 v2 CLI가 만든 fixture | 허용된 일반 소스만 수정. 상태 변경·미지원 형식은 차단. v1 기록 호환 |
| PR 3 · CLI와 통합 설치물 | `veyrix2 harness …`, `veyrix2` bin만 제공하는 로컬 tarball | 기존 v2 동작 유지. 새 하위 명령과 통합 전 Harness의 동작 일치 |
| PR 4 · 리허설·문서 | 사본 결과 요약, 설치·제한·복귀 안내 | 예상과 실제를 대조. 미검증 환경과 승인 대기 항목을 명시 |

### 단계 0 — 기준선과 격리

- [x] **0.1 시작점 고정.** 원래 checkout의 브랜치를 바꾸지 않는다. 승인 후 최신 `origin/main`의 전체 SHA와 변경 내역을 확인하고, 사용되지 않는 `../veyrix-merge`에 별도 worktree를 만든다. 기준 SHA 이후 CLI·상태·CI가 바뀌었으면 해당 계획부터 고친다. Harness 원본은 이름을 바꾸지 않는다. 승인된 저장소 밖 비공개 위치에 백업·SHA-256과 반입할 파일 목록/해시를 기록한다. 생성물과 원시 증거는 소스 목록에서 분리한다.
- [x] **0.2 두 제품을 따로 검사.** 아래 명령을 일회용 작업 사본에서, 각각의 lockfile과 지정 런타임으로 실행한다. 출력·exit·실패한 테스트 이름·skip 사유를 보관한다. PR 3에서 비교할 합성 Gate의 PASS/FAIL/BLOCKED 결과는 통합 전 Harness 빌드(`node dist/src/cli.js`)로 기록한다. 실행하지 못한 Docker/Pi/PTY 검사는 단위 테스트 결과에 합산하지 않는다.

  | 작업 디렉터리 | 기준 명령 |
  |---|---|
  | Veyrix 루트 | `python3 tools/check_catalog.py` 및 `python3 -m unittest discover -s tests -v` (CI와 같은 PyYAML) |
  | `cli/` | `npm ci --ignore-scripts --no-audit --no-fund`, `npm run typecheck`, `npm test` |
  | Harness 사본 | Node `24.15.0`: `npm ci --ignore-scripts --no-audit --no-fund`, `npm run typecheck`, `npm run build`, `npm test` |

  알려진 전제 불일치: `test/managed-ownership.test.ts:192`가 sibling의 `src/veyrix/cli.py`를 요구하지만 이 파일은 없다. **실행 전에는 테스트 실패라고 기록하지 않는다.** 관측 실패를 그대로 남기고 1.2의 교체 테스트와 대응시킨다. 다른 실패를 이 항목으로 덮지 않는다.
- [x] **0.3 리허설 격리.** 기존 9개 경로는 `v1 / v2 / 혼합·불명 / 경로 없음`으로만 재분류한다. 이후 명령은 사본에서만 실행한다. 일회용 `HOME`, `XDG_*`, `VEYRIX_HOME`, `VEYRIX_USER_HOME`, harness `--state-dir`, 별도 보관함과 로컬 bare 원격을 준비한다. 사용자 Git/SSH 인증·hook·원격 push 경로를 상속하지 않는다. `.git` 파일이 원본 worktree를 가리키거나 symlink가 사본 밖을 가리키면 사용하지 않는다. 독립 Git fixture로 재구성할 수 없으면 그 사례는 `BLOCKED`다.

### PR 1 — 반입하되 아직 v2 관리 프로젝트에 쓰지 않는다

- [x] **1.1 반입 경계.** Harness를 `harness/` 아래에서 독립 실행할 수 있게 복사한다. `node_modules/`, `dist/`, 개인 설정, 원시 `evidence/`는 커밋하지 않는다. Markdown·studies는 상대 배치를 보존한다. 문서가 참조하는 `RESULTS.md`만 별도 허용 목록으로 가져온다(검토 시점 루트 Markdown 41개, `evidence/*/RESULTS.md` 23개). 비밀값·개인 경로가 있는 원문은 반입하지 않고 링크에 비공개 보관 사유를 남긴다. 링크 검사와 실제 staged 파일 목록으로 검증한다. 원본 개수 맞추기가 목표는 아니다.
- [x] **1.2 v1 회귀 유지.** [기존 v1 producer 시험](../../../test/veyrix-fixture.py)의 Pi·OMO·shared-host 세 경우를 보존한다. 문서화된 producer SHA `9402904a6b5f4b50be712c0cd63d093c22f22f02`를 임시 위치에서만 사용해 합성 프로젝트의 출력을 캡처한다. 고정 입력·출력 해시와 재생성 방법을 남긴다. CI는 그 fixture로 **실제 reader의 수락·거부**를 검사한다. 이를 현행 CLI가 v1을 생성했다는 증거로 부르지 않는다. Python 제품 코드를 되살리거나 테스트를 skip하지 않는다.
- [x] **1.3 v2 기본 차단.** `harness/src/coding-policy.ts`, `src/managed-ownership.ts`(Harness 내부), `tools/auto-plan.mjs`와 실제 호출 경로를 확인한다. `.veyrix/` 또는 `veyrix.json` 표식은 관리 가능성이 있는 것으로 취급한다. 상태 누락·읽기 불가·혼합 상태도 미관리로 돌리지 않는다. v1 opt-in이 v2 표식을 무시해서도 안 된다. `.veyrix/`, `veyrix.json`, 기존 Skill·host·Git 경로는 모델 읽기/수정 대상이 아니다. auto의 기존 config·등록된 작업·추론 분기를 모두 검사한다. 차단을 이유로 다른 host를 자동 실행하지 않는다. 기존 기록 조회와 순수 v1 opt-in에는 새 권한을 부여하지 않는다.
- [x] **1.4 완료 검사.** v1-only, v2-only, shared manifest만 있음, 혼합, 일반 프로젝트를 구분한다. 보호 대상에서는 수정·자동 등록·host 실행이 없고 일반 프로젝트의 기존 흐름은 유지돼야 한다. auto 시험은 기본 `npm test` glob에 없는 `node --test test/auto-plan.test.mjs`도 명시적으로 실행한다. `working-directory: harness`인 Linux/Node `24.15.0` job을 추가하되 `test`·`cli-v2` matrix를 축소하지 않는다. 원본 절대 경로가 **존재하지 않는** 깨끗한 checkout에서 typecheck/build/test와 해당 회귀를 실행한다. 기존 실패를 조용히 허용 목록에 넣지 않는다.

### PR 2 — v2 상태로부터 허용할 읽기와 수정을 좁게 정의한다

- [x] **2.1 계약.** 제안 이름은 `--coding-ownership veyrix2-project-state-v1`이다. 새 Pi coding task에서만 선택한다. 기본은 계속 차단한다. `veyrix-receipt-v1` 및 그 과거 contract는 재해석하지 않는다. 고정 control 읽기는 프로젝트의 `.veyrix/state.json` 한 파일뿐이다. 기존 제외 규칙 우선, 크기·깊이·항목 수 한도, 일반 파일·소유자·링크 검사와 중복 키 거부를 유지한다. 계약에는 profile·상태 바이트의 digest·필요한 개수만 저장한다. 본문·Skill 내용·홈 상태를 읽거나 기록하지 않는다.
- [x] **2.2 지원 표.** `cli/src/state.ts`, `plan.ts`, `apply.ts`가 실제로 만드는 `tool`, schema, mode, linkMode, agents, skills, files, links, exclude, 선택적 `shared`를 기준으로 지원 부분집합을 고정한다. Linux project의 personal/work 및 개인/공유 선택에서 `.agents/skills/`와 해당 Claude 상대 링크 또는 관리 사본만 허용한다. ZCode는 현재 `.agents/skills`를 직접 읽는다. HOME/global·junction·알 수 없는 필드나 소유 경로·v1/v2 혼합·state 없는 공유 프로젝트는 차단한다. `veyrix.json` 내용이나 `.git/info/exclude`를 추가로 읽는 권한은 없다. 배포기가 파일을 소유한다는 선언은 harness의 수정 권한이 아니다.
- [x] **2.3 수명주기.** 생성 때 고정한 digest를 승인·세션 진입·Gate 예약·guarded write 직전에 대조한다. 상태 소실이나 변경은 새 계약 없이 수용하지 않는다. 효과 이후 차이가 나면 기존 불명 효과·복구 장벽과 불변 evidence를 유지한다. DRAFT/list/stop이 control 본문을 읽게 하지 않는다. v2 배포기와 원자적인 공동 잠금이 있다고 가정하지 않는다. 동시 `apply/sync/undo/migrate`를 지원한다고 문서화하지 않는다.
- [x] **2.4 완료 검사.** 격리한 현행 `cli`로 `apply`한 실제 출력과 공유 프로젝트 출력을 Harness에 입력한다. opt-in 없이 차단, opt-in 후 허가한 일반 소스 하나만 변경, 관리 파일 바이트·모드·링크와 Git index/exclude 불변을 확인한다. 상태 drift, 혼합 상태, 잘못된 metadata 및 읽기 제외는 거부한다. 기존 v1 fixture와 과거 task/evidence 읽기도 통과해야 한다. 공유 프로젝트의 tracked 파일·링크 때문에 Gate 입력 범위를 증명하지 못하면 **그 Gate는 `BLOCKED`가 정답**이다. 통과를 위해 ignore/index/readPaths를 바꾸지 않는다.

### PR 3 — 두 개발 패키지를 유지하면서 한 진입점으로 배포한다

- [x] **3.1 명령 분배.** `cli/src/cli.ts`의 기존 옵션 파싱 **전**, 첫 토큰이 정확히 `harness`인 호출만 위임한다. 나머지 인자는 재파싱하지 않는다. Harness는 해당 분기에서만 설치물 내부의 고정된 ESM 엔트리를 읽고 `main(argv)`를 호출한다. PATH의 `vh`, CWD의 코드, shell, 자동 설치로 대체하지 않는다. Harness 설정이나 v2 PC 설정이 없는 경우에도 서로의 명령이 상대 설정을 요구하지 않게 한다. 내부 빌드 경로 `dist/src/cli.js`는 공개 bin 이름과 무관하므로 유지한다. `--help`, TTY, stdin/추가 FD, 신호·취소와 `0/1/2` 의미를 유지한다. v2의 무인자 TUI, 비TTY 상태 출력, 기존 오류·충돌 exit(예: `apply` 충돌 `3`)는 v2에 맡긴다.
- [x] **3.2 패키징.** 양쪽을 자기 lockfile로 빌드한다. 권장 배치는 v2의 `dist/src` 옆 `dist/harness/`에 Harness의 `dist/src`, `dist/pi`, 필요한 `tools/`, `examples/`, 운영 문서를 상대 경로 그대로 staging하는 것이다. `cli`의 `files`와 production 의존성에 필요한 항목만 명시한다(예: Harness의 `ajv`). 컴파일러·개발 의존성을 통합하거나 install hook으로 빌드하지 않는다. 통합 패키지의 `bin`에는 `veyrix2`만 선언한다. 임시 staging에서 `npm pack` 목록과 tarball의 `package.json`을 검토한다. 양쪽의 기존 소스 빌드 방식도 남긴다. CLI 단독 빌드에 Harness가 없을 때는 `harness` 분기만 설치 안내로 종료한다. 새 패키지에서도 자기 설치물 수정 차단 범위가 `dist/harness`에만 좁혀지지 않는지 확인한다.
- [x] **3.3 완료 검사.** 임시 prefix에 tarball을 `--ignore-scripts`로 설치한다. 소스 트리 밖에서 실제 설치된 bin으로 `veyrix2 --version`, 비TTY 무인자/`status --json`, TTY 무인자 화면, `veyrix2 harness --help`를 확인한다. 새 prefix에 `vh` 실행 파일이나 shim이 생기지 않았는지 확인한다(사용자의 기존 PATH와 별개). Linux 고정 런타임에서 0.2와 같은 합성 Gate 입력으로 `veyrix2 harness`를 실행해 통합 전 Harness의 exit·판정·구조화 출력과 대조한다. 생성 ID·시각 등 실행마다 달라지는 값은 비교에서 구분한다. `inspect`의 설정 위치, `review-suggestion`의 추가 FD, Pi extension·도구의 상대 경로도 검사한다. 기존 CI matrix에서는 v2가 Harness를 불러오지 않고 동작해야 한다. 미지원 OS/Node에서 제한되는 것은 Harness 실행 경로뿐이다. 실제 Pi/Docker 실행 없이 파일 존재만 확인했다면 `STATIC`으로 남긴다.

### PR 4 — 사본 리허설과 사용자 문서

- [x] **4.1 대조.** 같은 시작 상태에서 기존 v2와 통합 설치물을 각각 실행한다. `status --json` 및 `apply` 미리보기의 exit·선택·작업 목록, 파일 바이트·모드·링크, Git index/exclude, 홈/보관함 변경을 대조한다. 경로가 달라지는 필드만 사전에 명시해 정규화한다. v2 상태와 harness config가 **함께 있는 사본**을 우선한다. v1 잔존 사본은 v1 reader 또는 기존 `migrate` **미리보기** 검증용이지 v2 coding 성공 사례가 아니다. `sync`는 `--yes`가 없어도 관리 보관함에서 fetch/push할 수 있다(`cli/src/libcli.ts:109`, `cli/src/libsync.ts:72`). 기본 대조에서 제외하며 꼭 필요할 때만 일회용 로컬 원격에서 실행한다. 원본 변경·유료 eval은 하지 않는다.
- [x] **4.2 결과와 문서.** `README.md`, `cli/README.md`, `harness/README.md`, `harness/MANAGED_WORKSPACE.md`, `harness/PRODUCT_DIRECTION.md`와 승인된 저장소 유지보수 지침에 명령 표·지원 환경·소유권 표·제한을 반영한다. 현행 예제와 실행 스크립트의 `vh …` 호출을 `veyrix2 harness …`로 바꾸고, 저장소 밖 스크립트 사용자에게도 이 치환을 안내한다. 과거 실행 기록은 고치지 않는다. `veyrix2 eval`의 Skill 행동 평가와 `veyrix2 harness verify`의 작업 Gate를 구별한다. `skills/`, `instructions/`, 실제 보관함 선택은 고치지 않는다. PR에는 익명화한 분류·기대/관측·변경 유무만 싣는다. 경로가 없는 곳은 `NOT_RUN`, 격리 불가나 미지원은 사유와 함께 `BLOCKED`로 남긴다. **9/9 성공을 만들어내지 않는다.**
- [x] **4.3 복귀 연습.** 임시 prefix 두 개로 기존 v2 설치물과 통합 설치물을 번갈아 선택한다. 기존 `veyrix2` 설치물과 0.2의 독립 Harness 빌드로 돌아가 통합 전 기록을 변환 없이 읽을 수 있는지 확인한다. 사용자 PC에 남아 있는 구버전 실행 파일은 삭제하지 않는다. 새 opt-in으로 만든 task는 구버전 reader의 지원 대상으로 소급하지 않는다. pending 작업은 보존하고 자동 재개·삭제하지 않는다. 버전·tag·Release·실제 prefix 교체는 여기서 실행하지 않는다.

## 4. 실행 권한과 중단 조건

- 권장 실행 방식은 한 작업 흐름에서 위 순서를 따르는 것이다. 최초 착수 때 기준 SHA·작업 위치·PR 2 지원 범위를 확인한다. 이 계획의 작성은 실행·위임 승인이 아니다.
- 로컬 구현·검증은 중간 질문 없이 계속한다. 커밋·push·PR 생성·병합의 승인 및 CI 상태는 각각 구분해 기록한다. 실제 배포·설치 교체는 **임시 prefix 검증과 롤백 확인 이후 별도 승인**을 받는다. 다른 세션 checkout, 원본 Harness, 실제 프로젝트, `~/.veyrix`, 사용자 PATH는 변경하지 않는다.
- 원본 접근이 필요한 테스트, 설명되지 않은 기준선 차이, v2 플랫폼 회귀, 사용자 보관함/원격으로 나가는 쓰기, 관리 경로 변경, 구버전 기록 재해석이 하나라도 나오면 다음 단계로 넘어가지 않는다. 원인과 가장 작은 재검사 범위를 보고한다.
- 각 PR 결과는 `ACTUAL_PASS` / `ACTUAL_FAIL` / `STATIC` / `NOT_RUN` / `BLOCKED`로 구분한다. 체크한 항목의 근거와 한계는 실행 기록에 남긴다. 미체크 항목은 아직 통과한 것이 아니다.
