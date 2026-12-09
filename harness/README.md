# Veyrix Harness

**제품 목표: Universal AI Agent Engineering Platform.** 계약·통제·실행·검증·인계를 하나의 제품에서 관리한다. **현재 사용할 수 있는 범위**는 로컬 작업/검증 CLI, 전용 Pi coding, 그리고 여러 CLI에서 같은 작업의 기록된 상태 조회다. [제품 방향·목표 아키텍처·수용 기준](PRODUCT_DIRECTION.md) · [현황·비교 조사·기능별 판단](PLATFORM_REVIEW.md).

설계 **0.2**의 첫 Phase 1B 구현이다. 승인된 고정 Gate를 실행하고 **관측 결과를 보고**한다. 새 opt-in Pi coding 모드는 제한된 파일 수정과 같은 작업의 검증을 연결한다. 새로운 에이전트 실행기, 샌드박스, 작업 완료 판정기가 아니다. Harness가 Veyrix/전역 Pi 설정을 자동 수정하거나 인증을 복사하지 않는다. 선택한 전용 agent의 정상 설정·인증·세션 기록은 기존 Pi가 관리한다.

- 결과: `ACTUAL_PASS`, `ACTUAL_FAIL`, `BLOCKED`. timeout은 `ACTUAL_FAIL / TIMEOUT`으로 별도 식별한다.
- 기존 실행/report 응답은 `freshness: UNKNOWN`이다. opt-in 작업의 현재 입력 비교는 `STALE` 또는 `UNKNOWN`이며 **FRESH를 부여하지 않는다**. 모든 경우 `completion: UNAVAILABLE`, `assurance: advisory`, `isolation: none`이다.
- **STRICT Modify, VERIFIED, 설계 0.2의 전체 TaskContract/Admission/ContractApproval은 구현하지 않았다.** bootstrap `verifier-task-*`와 새 opt-in `local-operator-v1` 검증 세션을 제공한다. 후자는 사용자가 선택한 개인 로컬 operator-CLI 신뢰 전제의 승인/세션/예산 기록이지 인간 인증이나 v0.2 전체 권한 계약이 아니다. 기존 `run`/`--approve`/작업을 자동 승격하지 않는다.
- 현재 설정은 독립된 `verifier-config` 부분 계약이다. v0.2 전체 `project-config`/Task wire API와 호환된다고 주장하지 않는다. 이 비공개 0.1.0 인터페이스는 후속 구현에서 바뀔 수 있다.

**반복 사용 이력:** `veyrix2 harness task history --id ID`는 자동으로 남은 Gate 요청·응답·판정을 정산된 순서로 보여 준다. `task feedback`은 특정 증거에 운영자 의견만 별도로 기록한다. [사용법과 기록 범위](USER_HANDOFF.md#반복-사용-gate-요청--응답--검토-의견).

**중단된 Gate 조사:** 새 작업에만 `--run-binding task-gate-run-v1`을 명시하면 계약 v2를 만든다. 예약과 run owner의 관측이 일치할 때 `task handoff`가 해당 `diagnose --id`를 제공한다. 기존 v1은 그대로이며 복구·재실행 권한이 아니다. [조사 절차](INVESTIGATION.md). [오프라인 A/B/C 비교 도구](PAIRED_EVALUATION.md)는 별도이며 모델을 호출하지 않는다.

**작업 흐름과 남은 경계:** `task workflow --id ID [--current-inputs observe] [--json]`는 승인·모든 선택 Gate·기준·인계·사람 검토의 의존 관계와 미해결 항목을 읽기 전용으로 보여 준다. [전체 단계별 구현/실험/보류 판정](ROADMAP_CHECKPOINT.md).

**microservice의 격리 사본 회귀:** [전용 VM 검증 실험](MICROSERVICE_COPY.md). 평소 Claude 세션·원본 DB와 별개로 실행하며, 일반 Maven 자동 라우팅이나 원본 변경 승인이 아니다.

**Pi Web에서 사본 수정 요청:** [전용 대화 폴더 연결 방법](PI_WEB_COPY.md). 승인 후 선택한 한 파일의 사본을 수정하고 기존 Gate·npm 테스트·빌드 결과를 대화에 반환한다. 원본이나 평소 쓰는 모든 채팅에 자동 적용하지 않는다.

**평소 CLI 이름으로 자동 시작:** [한 번 연결하는 방법](AUTO_START.md). 활성화한 Bash에서 프로젝트 폴더나 그 하위에서 CLI를 열면 기존 작업을 찾거나 새 검사 계획을 제안한다. 검증을 지원하지 않는 프로젝트는 일반 CLI로 계속할 수 있으며 `NOT_RUN`을 표시한다.

**명시적으로 편집 작업방 등록하기:** [프로젝트 작업방 등록과 사용](WORK_SESSION.md). 검토한 프로젝트에서 `veyrix2 harness work init` 후 활성화한 Bash의 프로젝트 루트에서 `claude`, `codex`, `pi`, `opencode`를 열면 승인 파일의 사본으로 작업한다. 정상 종료하면 변경 파일을 원본에 반영하고 고정 Gate를 실행한다. 검증 실패 시 원본에 쓴 내용은 남는다. 전역 감시나 샌드박스가 아니다.

**편집 권한 없이 상태만 연결:** [한 작업에 연결하는 절차](HOST_LINK.md). 개인 작업 방을 한 번 준비하면 Claude/Codex/Pi는 프로젝트 MCP, OpenCode는 `./vh-status`로 같은 작업을 조회한다. 일반 호스트의 원본 편집이나 Gate 실행 권한을 자동으로 부여하지 않는다.

**다른 CLI의 편집 후보를 받아 검증:** [사본 편집 → 후보 대조 → Pi 반영 → Gate 재실행](SECOND_HOST.md). RG-01에서 Claude Code, Codex CLI, OpenCode를 각각 사본 편집자로 시험했다. `tools/file-candidate.py`는 반영 전 기준/후보를, `tools/candidate-review.mjs`는 후보 bytes와 검토 패킷에 기록된 테스트 입력을 대조한다. 일반 세션에 원본 쓰기 권한을 이전하거나 자동 병합하는 기능은 아니다.

**세션 밖 인계:** `veyrix2 harness review-handoff --help`로 [송수신 절차](DETACHED_REVIEW.md)를 확인한다. `task export-review`가 준비된 작업의 검토 패킷을 출력하고 `review-handoff`가 원본 workspace·Pi·Docker 없이 과거 Gate/파일 지문을 보여 준다. 권한이나 현재 유효성은 이전하지 않는다.

**비코드 산출물:** `veyrix2 harness pilot document-qa`로 설치된 [고객 공지 문서 QA](DOCUMENT_QA.md)를 연다. 같은 task CLI로 사실 원본을 고정하고, 시간대·기능별 영향이 틀린 공지를 거절한 뒤 문서 수정본의 Gate별 SHA-256을 검토한다. 문서 발행이나 의미 전체의 인증은 아니다.

**기존 Node 프로젝트에 첫 Gate 준비:** `veyrix2 harness draft-config --help`. 설정이 없는 독립 Git 사본에서만 사용한다. 의존성 설치가 필요 없는 `src/` 또는 `lib/`와 `test/` 또는 `tests/`의 작은 JS 프로젝트를 지원한다. 실제 프로젝트나 사용자 HOME을 대상으로 하지 않는다.

```sh
# WORKSPACE = 독립 사본. 세 Docker 값은 운영자가 이미 승인한 로컬 endpoint의 값이다.
# stdout은 작업공간 밖의 새 비공개 파일로 받는다. 종료 코드가 0일 때만 검토한다.
DRAFT=$(mktemp) || exit 2
veyrix2 harness draft-config --workspace "$WORKSPACE" --docker-client "$DOCKER_CLIENT" \
  --docker-socket "$DOCKER_SOCKET" --daemon-id "$DOCKER_DAEMON_ID" >"$DRAFT"
```

- `gates.unit.argv`와 `testExpectations.requiredPaths`를 실제 테스트와 대조한다. 이름 후보는 소스의 `test('이름', …)` 선언에서 읽는다. 수집된 전체 테스트나 요구사항 충족을 증명하지 않는다.
- `snapshot.readPaths`는 **실행 시 Docker에 복사할 수 있는 입력**이다. 쓰기 허용 목록이 아니다. 모든 경로를 검토한다. `testInputs.files`는 바이트를 고정한 파일만 나열한다. Git index에 포함한 지시문도 고정하려면 `--reference TASK.md` 또는 `--reference README.md`를 명시한다.
- 초안은 `trustedProjectCode: false`다. Docker 연결, Git 수정, 프로젝트 스크립트 실행, task 생성은 없다. 검토자가 코드·입력과 endpoint를 신뢰하는 경우에만 **사본에 없는 새** `.veyrix-harness/config.json`을 준비하고 해당 필드를 `true`로 결정한다. `inspect`로 계획을 다시 확인한다. task 승인과 `task run`은 별도다. 기존 설정, 관리 프로젝트, 지원하지 않는 도구 체인은 초안 대신 차단 사유를 반환한다.

**원본 연결 전 도입 평가:** `veyrix2 harness pilot`으로 설치된 [장바구니 실습 안내](PILOT.md)를 연다. 안내만 보는 데는 프로젝트나 Docker가 필요 없다. 실제 Docker에서 회귀 수정 전후와 입력이 다른 PASS의 인계 경고를 확인한다. 별도 Pi 로그인/실제 모델 호출은 없다.

**사용자가 지금 해야 할 일:** [USER_HANDOFF.md](USER_HANDOFF.md). 대상·목표·허용 범위를 정하고 계획/결과를 검토하면 된다. 설정 초안·검증은 에이전트가 준비하며 기존 smoke 재시험은 필요 없다. 기술적 미지원은 사용자 숙제로 넘기지 않는다.

최근 전면 회고에서 재현한 문제·수정·남은 완료 조건: [RETROSPECTIVE.md](RETROSPECTIVE.md). 지원하는 부분집합과 전체 설계 완료를 구분한다.

실측 및 제외 범위: [PHASE_1B_REPORT.md](PHASE_1B_REPORT.md). 보존된 설계 0.2 계약과 당시 계획: [SPECIFICATION.md](SPECIFICATION.md), [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md). 출발점: [PHASE_1A_REPORT.md](PHASE_1A_REPORT.md).

## 설치·검사

사용자 진입점은 `veyrix2 harness`다. [통합 빌드](../README.md#install)는 `vh` 별칭을 설치하지 않는다. 아래 명령은 `harness/`에서 실행하는 독립 개발 빌드다.

Node **24.15.0**, Linux가 필요하다. 현재 실제 검사는 WSL2의 Linux 파일시스템에서 수행했다. 다른 OS/Node는 실행 전 차단하며, 다른 Linux 파일시스템은 인증하지 않았다.

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm run typecheck
npm run build
npm test
```

일반 테스트는 CPU/파일 I/O 경합이 시간 한도 시험을 교란하지 않도록 Node test file worker를 최대 **2개**로 고정한다. 테스트 내부의 명시적 동시 실행·취소·fault는 그대로 검사하고 제품 timeout/예산은 늘리지 않는다. 일반 테스트에는 실제 PTY를 사용하는 CLI 회귀가 포함되어 **Python 3**가 필요하다. Python은 테스트 드라이버 전용이며 제품 CLI의 runtime 의존성은 아니다. v1 reader 시험은 저장소 안의 고정 fixture를 사용한다. v2 상호운용 시험은 `cli/`를 빌드한 다음 `node --test test/veyrix2-ownership.integration.ts`로 실행한다. 기존 checkout이나 사용자 HOME은 필요 없다.

`dist/`는 TypeScript 컴파일 결과다. 직접 수정하지 않는다. runtime 의존성은 Ajv다. 개발 의존성은 TypeScript, Node 타입, 회귀검사용 `tsx@4.23.15`이다. 실제 Gate는 하네스의 개발 의존성이 아니라 대상 workspace에 설치된 tsx를 사용한다. Pi는 이 패키지가 설치하거나 번들링하지 않는다.

## 가장 간단한 실행: `run`

이미 설정한 **대상 프로젝트 디렉터리**에서 다음 한 줄을 실행한다. `veyrix2 harness`는 현재 디렉터리의 설정을 사용한다.

```sh
veyrix2 harness run
```

프로젝트·Gate·실제 실행 파일/인자·환경 변수 이름·한도·격리 부재를 표시한다. 내용을 확인하고 **`y` 또는 `yes` + Enter**를 입력하면 그 계획을 한 번 실행한다. digest를 복사하거나 입력할 필요가 없다. 결과도 JSON 대신 통과/실패 개수, 시간, 기록 ID로 표시한다.

- workspace 기본값은 현재 디렉터리다. 다른 위치에서 실행하려면 `--workspace /approved/workspace`를 지정한다.
- Gate가 하나면 선택하고, 여러 개면 `--gate node-unit`처럼 하나를 명시해야 한다. 모든 Gate를 자동 실행하지 않는다.
- 예제의 `trustedProjectCode: false`는 계속 차단한다. `run`은 설정을 수정하거나 trust/필수 통제를 우회하지 않는다. 설정과 프로젝트 코드를 검토한 운영자만 신뢰 여부를 결정한다.
- 빈 입력·거절·EOF·확인 중 Ctrl+C/SIGTERM은 실행하지 않고 종료 코드 **2**를 반환한다. 확인 전에 실행 예약/evidence를 만들지 않는다.
- 실행을 시작한 뒤 Ctrl+C/SIGTERM은 선택한 backend의 abort/cleanup 경로를 사용한다. 기본 native는 관측된 process group, opt-in Docker는 소유 container/image에 한정된다. 종료/저장 결과에 따라 FAIL 또는 BLOCKED이며 PASS로 간주하지 않는다.
- stdin/stdout **둘 다 TTY**여야 한다. 파이프·리다이렉션, `--yes`, `--approve`를 통한 대화형 확인 우회는 지원하지 않는다. TTY도 프로그램으로 구동할 수 있으므로 인간 인증의 증거는 아니다.
- 표시한 계획의 digest를 유지하고 확인 후 및 dispatch 직전에 재검사한다. 달라진 계획을 자동 승인하거나 다시 시도하지 않는다. 소스/테스트 입력 전체를 고정하는 snapshot은 아니다.
- 현재 호출에서 선택한 Gate 하나만 허용한다. 영구 승인, Pi 승인 수집, v0.2 TaskContract/Admission을 추가한 것이 아니다.
- 기본 동작과 기록 형식은 아래 `verify`와 같다. `--state-dir`을 사용했다면 기록 조회에도 같은 값을 준다. 자동화용 `inspect`/`verify`/`report`의 JSON 인터페이스는 유지한다.

도움말: `veyrix2 harness --help`.

## CLI JSON 인터페이스: 계획 확인 → 고정 Gate 실행 → 보고서

`inspect`의 `executionPrecheck`는 현재 runtime·필수 통제·프로젝트 코드 신뢰에 대한 **첫 차단 사유**만 표시한다. `BLOCKED`여도 조회 자체가 성공하면 exit 0이다. `NO_STATIC_BLOCK`은 이 세 항목에서 차단 사유가 없었다는 뜻이며, 승인·Docker 준비·입력 검증·실행 가능 판정이 아니다. 실제 `verify`에서 다시 검사한다.

[설정 예제](examples/verifier-config.json)를 **운영자가 승인한 workspace**의 `.veyrix-harness/config.json`에 준비한다. 예제의 `trustedProjectCode: false`는 의도적인 실행 차단 기본값이다. 해당 코드를 OS 사용자 권한으로 실행해도 되는 경우에만 운영자가 `true`로 바꾼다. 필요한 `requiredControls`를 제거해 통과시키면 안 된다.

```sh
veyrix2 harness inspect \
  --workspace /approved/workspace --config .veyrix-harness/config.json

# 원본 설정의 명령·인자·환경값·프로젝트 코드 위험을 검토한 뒤 planDigest를 명시한다.
# inspect 출력을 무조건 approve로 연결하는 자동 승인 스크립트는 승인 근거가 아니다.
veyrix2 harness verify \
  --workspace /approved/workspace --config .veyrix-harness/config.json \
  --gate node-unit --approve sha256:REVIEWED_PLAN_DIGEST

veyrix2 harness report --id EVIDENCE_UUID
```

- `verify` 종료 코드: **0** 관측 PASS / **1** 관측 FAIL / **2** BLOCKED·입력·저장 오류.
- `report`의 종료 코드 0은 **보고서 읽기 성공**이다. Gate 성공을 뜻하지 않는다. JSON의 `status`를 읽어야 한다.
- 저장 로그는 16 KiB, `failureExcerpt`는 4 KiB로 자른다. 잘릴 때는 TAP `not ok` 블록을 앞에 먼저 남기고 나머지를 출력 끝부분으로 채운다. 판정은 자르기 전 전체 출력으로 한다.
- 별도 저장 경로가 필요하면 `verify`와 `report`에 같은 `--state-dir /private/evidence-root`를 준다. 기본값은 `$XDG_STATE_HOME/veyrix-harness`, 미지정 시 `~/.local/state/veyrix-harness`이다.
- 저장소는 workspace와 중첩할 수 없다. 디렉터리 0700, 파일 0600, 동일 사용자 소유가 필요하다. 기존 공개 권한을 자동 변경하지 않는다.
- 운영자가 고른 Gate ID 외에는 실행하지 않는다. 알 수 없는 CLI 인자, 설정 필드·버전·recordType은 거절한다.

### 설정에서 허용하는 작은 실행 표면

- `claimKind: test`: `executable: node`, `["--test", "--test-reporter=tap", "파일1", "파일2", ...]` 또는 `["--import", "tsx", "--test", "--test-reporter=tap", "파일1", ...]`만 지원한다. 하나 이상의 정확한 상대경로를 명시해야 한다. parser는 `node-test-tap-v1`, `minimumTests`는 양수다. glob·중복 파일·자동 탐색·사용자 reporter·다른 preload/임의 Node 옵션은 거절한다. 전체 argv는 최대 64개다.
- `minimumTests`는 여러 파일의 **eligible leaf pass 합계**에 적용한다. 빈 파일 wrapper는 목록 내 어느 파일이든 제외하며, 파일마다 최소 테스트 수를 보장하는 규칙은 아니다.
- 새 Docker test Gate의 `testInputs: {profile:'fixed-test-inputs-v1',files:[{path,digest}]}`로 검토한 테스트/helper bytes를 고정할 수 있다. 같은 이름의 빈 assertion 교체도 실행 전에 차단하고 Pi 수정 범위 안에서도 보호한다. 직접 argv 테스트 전체를 고정해야 하며 읽기 권한·의미적 참을 추가하지 않는다. [FIXED_TEST_INPUTS.md](FIXED_TEST_INPUTS.md).
- 새 test Gate는 `testExpectations: {profile:'node-required-leaves-v1',requiredPaths:[["suite","required leaf"]]}`로 필수 passing leaf의 exact 계층 이름을 고정할 수 있다. passing 수가 같아도 누락/중복/skip 등은 해당 기준을 충족하지 못한다. 기존 Gate는 자동 변경하지 않으며 이름만으로 assertion 의미/품질·완료를 인증하지 않는다. 계약: [TEST_EXPECTATIONS.md](TEST_EXPECTATIONS.md).
- `tsx`는 workspace 루트의 `node_modules/tsx@4.23.15` 일반 설치만 지원한다. 상위/global/하네스 설치의 tsx로 fallback하거나 자동 설치하지 않는다. symlink/hardlink 기반 package 배치는 미지원이다.
- `inspect`는 loader를 import/실행하지 않고 metadata와 package 바이트를 읽는다. 실행 시 bare `tsx` 대신 승인된 loader의 **절대 file URL**을 사용하므로 하위 cwd의 동명 package가 대체하지 못한다. `resolvedArgv`와 `loader`를 계획 출력에서 확인할 수 있다.
- native 경로는 tsx package 전체(최대 512 entries/16 MiB)의 digest를 계획에 묶어 재검사한다. esbuild 등 전이 의존성, tsconfig, 프로젝트 입력 전체의 digest나 immutable snapshot은 아니다. Docker 경로는 아래의 별도 명시 runtime 프로필로 3개 package를 결합·복사한다. 실제 회귀에서는 tsx 4.23.15 / esbuild 0.28.2를 사용했다.
- `claimKind: check`: `exit-code-v1`. 성공해도 테스트 수는 `null`이다. `node`는 단일 고정 launcher 파일 또는 `--check <파일>`만 지원한다. 다른 실행 파일은 운영자가 지정한 정확한 절대경로만 허용하며, PATH 검색은 하지 않는다.
- config/cwd/테스트 경로는 정확한 workspace 내부 대상이어야 한다. symlink, hardlink 파일, `..`, `@`, `~`, 모호한 경로는 지원하지 않는다. `node`의 설치 경로만 명시적으로 realpath로 해석한다.
- 설정 원문, workspace, 실행 파일 **전체 바이트와 메타데이터**, 명령 인자·환경 설정, 알려진 Node check launcher의 digest를 계획에 묶고 매 호출 직전 재검사한다. 테스트/소스 입력 전체 또는 interpreter/import 의존성 폐쇄를 해시하는 구현은 아니다.
- 환경은 고정 PATH, 비어 있는 임시 HOME/TMPDIR, 명시적인 `env`만으로 만든다. inherited HOME, env passthrough, `NODE_OPTIONS` 등의 loader 주입은 거절한다.
- `shell: false`, 고정 cwd/argv, 최대 실행 시간·출력량을 적용한다. 재시도·설치·다운로드 fallback은 없다.

### 예제 경로 오류와 Atelier 연결

`examples/verifier-config.json`의 `test/unit.test.mjs`는 **실제 파일을 생성하지 않는 자리표시 경로**다. 프로젝트에 존재하는 경로로 수정해야 한다. 누락된 workspace/config/테스트 경로는 `PATH_NOT_FOUND`와 `diagnostic.path`/`message`로 알린다. 경로 확인 단계의 접근 거절은 `PATH_ACCESS_DENIED`, tsx 미설치는 `TSX_NOT_INSTALLED`로 구분한다. 원본 exception/stack을 그대로 출력하지 않는다.

Atelier의 현재 `npm test` 파일 목록을 반영한 [설정 예제](examples/atelier-verifier-config.json)를 제공한다. **단위 테스트만** 포함하며 build·DB 통합 테스트·e2e·`.env` 로딩은 포함하지 않는다. 하네스 개발 회귀는 임시 fixture에서 수행하며 실제 Atelier 테스트를 자동으로 실행하지 않는다.

```sh
HARNESS=/path/to/veyrix/harness
PROJECT=/approved/atelier-copy

# 이전 기본 예제만 복사한 경우: 내용을 먼저 확인하고 덮어쓰기 질문에 직접 응답한다.
cp -i "$HARNESS/examples/atelier-verifier-config.json" \
  "$PROJECT/.veyrix-harness/config.json"
```

기존 사용자 정책이 있으면 전체 덮어쓰기 대신 병합한다. 필요한 `requiredControls`를 없애지 않는다. 예제는 `trustedProjectCode: false`이며, 운영자가 **코드 실행을 신뢰한다고 판단한 경우에만** true로 수정한다. 그 다음:

```sh
veyrix2 harness run --workspace "$PROJECT"
# 계획을 검토하고 y + Enter. digest 복사 불필요.
```

파일 목록·설정·tsx package 변경으로 `planDigest`가 달라질 수 있다. 반대로 소스·테스트 파일 **내용**은 `planDigest`에 포함되지 않는다. 같은 승인으로 이후 수정된 코드를 검사한다. `run` 화면과 `inspect`의 `planDigestScope`가 이 범위를 표시한다. 테스트 bytes를 고정하려면 [고정 테스트 입력](FIXED_TEST_INPUTS.md)을 사용한다. `run`은 매번 계획을 보여주며 확인 후 변경은 차단한다. 자동화용 `verify --approve`에서는 이전 값을 무작정 재사용하거나 inspect 출력에서 자동 승인하지 말고 다시 검토한다. 저장된 과거 evidence는 그대로이며 현재 freshness/VERIFIED를 뜻하지 않는다.

## 작업별 검증 기록: `task`

현재 프로젝트의 고정 계획을 한 번 확인하고, 같은 작업 ID로 검증 이력을 묶을 수 있다. 기본 task 명령 자체는 코드 수정/모델 실행을 하지 않는다. 아래 verifier-only flags 또는 별도 opt-in coding task의 `code` 명령으로 기존 Pi에 명시적으로 연결한다.

```sh
veyrix2 harness task start --id unit-check --goal '현재 단위 테스트 결과 추적'
# 목표·필수 Gate·한도·비격리 실행을 검토하고 y + Enter. 아직 테스트는 실행하지 않음.
veyrix2 harness task run --id unit-check
veyrix2 harness task status --id unit-check
veyrix2 harness task stop --id unit-check
```

- workspace는 현재 디렉터리다. 다른 위치에서는 `--workspace DIR`, 별도 저장소면 **모든 명령에 같은 `--state-dir DIR`**을 사용한다.
- 기본 모든 config Gate를 선택한다. 여러 Gate면 `task run --gate ID`로 하나씩 실행한다. 등록 시 `--gates id1,id2`로 명시할 수도 있다.
- 새 작업의 `--acceptance-json JSON`은 운영자 주장과 이미 선택한 named-leaf test Gate의 관계를 고정한다. criterion별 최근 참조 기록을 표시하지만 의미/참·현재 충족/완료는 인증하지 않는다. 기존 작업·선택 Gate를 자동 변경하지 않는다. 계약: [ACCEPTANCE_MAP.md](ACCEPTANCE_MAP.md).
- 수정 범위는 `--scope src,tests` 같은 **선언용 기록**이다. 쓰기를 허용/차단하거나 격리하지 않는다.
- 기본 예약 한도는 `max(5, Gate 수)`다. `--max-attempts N`으로 등록 시 정한다. 예약 이후 차단도 소비하며 재확인으로 초기화하지 않는다.
- config/계획이 바뀌면 차단한다. 불변 작업을 덮어쓰거나 자동 갱신하지 않는다. 변경된 계약은 새 ID와 새 확인이 필요하다.
- 새 `taskGatePolicy: {profile:'required-test-gates-v1',requiredGateIds:['unit']}`는 task에서 빠질 수 없는 named/pinned test Gate를 고정한다. 누락은 차단하며 Gate/예산을 자동 추가하지 않는다.
- `task handoff --id ID [--current-inputs observe] [--json]`는 최신 참조 evidence/입력 일치/미해결 항목의 읽기 전용 검토 보고서다. 기본은 기록만 조회한다. `REVIEW_INPUTS_AVAILABLE`도 완료/의미적 참이 아니며 exit0은 보고서 생성 성공이다. [USER_HANDOFF.md](USER_HANDOFF.md).
- 상태와 gate 결과는 **과거 관측**이다. 전부 PASS여도 완료/VERIFIED가 아니다. `stop` 성공도 종료 확인과 다르며, `STOP_REQUESTED`이면 아직 예약이 남은 상태다.
- `create`/`approve`로 등록과 확인을 분리할 수 있다. `list`로 목록을 본다. `create/run/status/list/stop`에는 `--json`을 지원한다.

개인 로컬에서 별도 operator CLI를 신뢰하는 새 작업은 `--trust-profile local-operator-v1 --max-verification-ms 300000 --attempt-window-ms 60000`으로 세션 결합과 누적 검증 window를 선택할 수 있다. **v2 입력 정책이 필요**하고 기존 작업은 자동 변경하지 않는다. [LOCAL_OPERATOR.md](LOCAL_OPERATOR.md)의 전제/제한을 먼저 확인한다.

전체 사용법·상태·crash/중단·저장 계약은 [TASK_MVP.md](TASK_MVP.md), 도움말은 `veyrix2 harness task --help`를 참고한다. 기존 단발 `run`과 JSON 인터페이스는 유지한다.

### 입력 변경 감지 (선택)

[INPUT_OBSERVATION.md](INPUT_OBSERVATION.md)의 `snapshot` 추가 필드를 검토해 설정한 **새 작업**은 허용된 공통 입력을 실행 전후와 `task status`에서 관찰한다. 과거 `ACTUAL_PASS`를 고치지 않고 알려진 변경만 현재 view의 `STALE`로 표시한다. config 변경으로 읽기 범위를 자동 확대하지 않는다.

추가 reader는 명시한 파일/디렉터리의 실제 bytes·mode·type을 제한적으로 읽으며 `.env` 등 알려진 비밀 이름과 `.git`/`node_modules`를 제외한다. **부분 관찰**이며 전체 Git domain/의존성·실행 안정성의 인증이 아니다. 전후 해시가 같아도 UNKNOWN이다. 기존 작업에 자동으로 입력 정책을 추가하지 않는다. 현재 입력 재관찰은 `task status`에서 하며 list/stop은 재해시하지 않는다.

선택적 `snapshot.requiredFiles`를 지정하면 **모든 실행 경로(task/단발 CLI/Pi)**에서 필수 일반 파일을 사전 확인한다. 허용 범위 밖·제외·누락·읽기 불명은 `REQUIRED_INPUTS_UNOBSERVED`로 dispatch 전에 차단한다. 지정하지 않은 기존 설정은 동작을 유지한다. 단발/Pi 경로에는 이 사전 검사만 적용되며 전후 task 관찰 쌍은 만들지 않는다. 검사 뒤의 파일 변경을 막는 immutable input binding은 아니다.

`task status --json`의 `inputObservation.coverage`는 기록한 entries/해시 파일/문제 표본, `inputObservation.required`는 선언한 필수 파일의 확인 상태를 제공한다. 프로젝트 전체 커버리지나 FRESH가 아니다. 과거 관찰 오류는 Gate별 `current.observationIssues`에 before/after/current로 구분한다.

### Git·선택 의존성·최초 기준 (새 opt-in)

`workspace-inputs-v2`는 root Git index SHA-1 v2/v3, 선택한 설치 package tree, 고정 runner 계획/환경 지문과 최초 확인 baseline을 추가한다. Git config/hooks를 실행하거나 읽지 않고, index와 실제 worktree bytes를 구분한다. 범위 밖 tracked 입력·불명 index/선택 의존성/환경은 core에서 dispatch 전에 차단한다.

기존 작업은 변환하지 않는다. `dependencyRoots`/`outputPaths`를 명시하고 새 task로 확인해야 한다. Git ignore는 적용하지 않으며 출력 선언도 **입력 해시 제외가 아닌 inventory**다. baseline은 재확인으로 초기화하지 않는다. 여전히 전체 입력/환경 closure나 불변 실행은 아니므로 FRESH/VERIFIED를 부여하지 않는다.

설정·지원 부분집합: [INPUT_DOMAIN.md](INPUT_DOMAIN.md).

### 로컬 Docker 입력 image (실험 opt-in)

[DOCKER_INPUTS.md](DOCKER_INPUTS.md)의 `docker-input-image-v1`을 명시하면 허용 파일 내용을 로컬 daemon의 일회용 image로 복사하고 readonly container에서 고정 Node Gate를 실행한다. 원본 workspace mount, 자동 pull, native fallback은 없다. image 생성 뒤 원본이 변경되어도 복사본을 실행하며, 시작 시 manifest와 실제 복사 bytes를 대조한다.

현재 지원은 고정 Node 24.15.0 image / rootless Docker 29.4.1 / linux-amd64 / cgroup v2의 좁은 부분집합이다. 임의 executable·Gate env는 미지원이다. `snapshot.runtime: {"profile":"tsx-esbuild-linux-x64-v1"}`와 명시한 3개 dependency root를 새 설정에 선택하면 설치된 **tsx4.23.15/esbuild0.28.2/linux-x64** 부분집합도 지원한다. 기본 파일 한도는 유지하고 고정 compiler binary 한 개만 정확한 크기/해시 예외로 복사한다. 상세 조건은 [DOCKER_INPUTS.md](DOCKER_INPUTS.md)를 따른다. 새 설정/새 task 확인이 필요하고 모델 입력은 여전히 Gate ID뿐이다. 취소/정리는 소유 container/image에 한정한다. 기본은 부모 SIGKILL 후 실행이 남을 수 있다. 새 `execution.backend.watchdog: "container-gate-timeout-v1"`은 container 내부 Gate timer를 선택하며 부모 사망 시험에서 실행 종료를 확인했다. container/image·불명 예약은 여전히 남고 자동 복구·총 task/model hard deadline은 아니다.

새 backend는 source 수집의 원자성, host 수정 권한/인간 인증 또는 전체 secret isolation을 증명하지 않는다. **requiredControls 차단, advisory/none/UNAVAILABLE, UNKNOWN/STALE만 제공하는 기존 보장을 유지**한다. 실제 시험·남은 단계: [EXECUTION_PROGRESS.md](EXECUTION_PROGRESS.md).

## Pi 안에서 수정 → 같은 작업으로 검증 (새 opt-in)

운영자가 준비한 **v2 입력 정책 + 고정 Docker Node Gate**의 새 작업에서만 가능하다. 기존 Pi 모델/로그인/TUI를 사용하되 `read`, `write`, `edit`, `vh_verify` 네 도구를 승인 범위에 연결한다. `code`가 고정 task/digest를 넘기므로 digest 복사가 필요 없다.

```sh
veyrix2 harness task start --id fix-01 --goal '소스 수정 및 고정 테스트 재검증' \
  --trust-profile local-operator-v1 --coding-scope src,tests --max-mutations 50
# 범위·한도·Gate/Docker 복사 조건을 검토하고 y + Enter. 아직 모델/테스트 실행 없음.
veyrix2 harness code --id fix-01 --pi /absolute/pi/dist/bundle/cli.js \
  --agent-dir /private/dedicated-pi-agent --model provider/model-id
```

**전용 최소 Pi CLI1.4.0 TUI/RPC 부분집합**이다. 임의 bash/삭제/자동 mkdir/기존 사용자 확장/MCP/Web/Codex/Claude 연결은 없다. tsx Gate는 명시한 Docker runtime 프로필/설치 배치 부분집합만 가능하다. 원본 Atelier 설정을 자동 변경하거나 바로 호환된다고 보장하지 않는다. Veyrix workspace는 새 작업에서 `--coding-ownership veyrix-receipt-v1`을 명시하고 지원 metadata 쌍을 고정할 때만 일반 소스 coding을 허용한다. 관리 파일/Skill 활성화와 입력 domain 검사를 면제하지 않는다. 상세: [MANAGED_WORKSPACE.md](MANAGED_WORKSPACE.md). 원본 프로젝트를 자동 수정하거나 기존 task를 승격하지 않는다. 사용 준비, 로그인 책임, 보호 경로/수정 기록/불명 종료: **[PI_CODING.md](PI_CODING.md)**.

## Pi CLI 확장: 기본 verifier-only 최소 세션

Pi CLI **1.4.0**의 별도 최소 프로필에서 사용한다. 사용자 프로필이나 Pi Web에 기존 세션을 유지한 채 추가하는 방식은 지원하지 않는다. 확장은 전역 설정을 쓰지 않지만, 명시적으로 로드한 **현재 세션**의 active tools를 `vh_verify`로 제한한다.

이미 운영자가 준비한 전용 Pi agent 디렉터리와 host의 모델/인증을 사용한다. Harness가 인증을 복사하거나 모델 연결을 구현하지 않는다. 아래는 형식 예시이며 사용자 설정 자동 변경 명령이 아니다.

```sh
cd /approved/workspace
PI_CODING_AGENT_DIR=/approved/dedicated-pi-agent pi \
  --offline --no-mcp --no-skills --no-prompt-templates --no-context-files \
  -ne -e /path/to/veyrix-harness/dist/pi/extension.js \
  --vh-config .veyrix-harness/config.json \
  --vh-approve sha256:REVIEWED_PLAN_DIGEST --vh-gates node-unit \
  --vh-state-dir /private/evidence-root
```

- 모델 도구는 **`vh_verify({"gateId":"node-unit"})` 하나**다. command, argv, env, approval, waiver, capability, task 수정 필드를 받지 않는다.
- `/vh`는 상태만 표시한다. 선택적 `--vh-task`/`--vh-task-digest`는 운영자가 지정한 기존 승인 task에 검증만 연결한다. 승인 수집, finish, waive, takeover 명령은 없다. RPC `extension_ui_response`를 승인으로 해석하지 않는다.
- `tool_call`에서 다른 도구를 차단하고 `user_bash`도 거절한다. active-tool 목록 제한 자체를 권한 통제로 주장하지 않는다.
- `vh_verify`의 preflight 입력 digest와 execute 직전 입력을 비교하고, ID 원시값을 복사해 내부 설정에서 다시 찾는다. Phase 1A의 **이 도구에 대한 후속 입력 변경**을 실제로 차단했다. 이 기본 모드는 native 수정을 열지 않는다. 별도 coding 모드의 동결 입력/실제 filesystem callback 바인딩은 [PI_CODING.md](PI_CODING.md)의 제한된 경로에만 적용된다.
- 미확인 tool inventory는 차단한다. 하지만 inventory·버전만으로 모든 extension/handler의 부재나 순서를 증명할 수 없다. **이 확장만 로드한 전용 세션**이라는 운영 전제가 필요하다. 신뢰된 확장의 직접 spawn은 통제하지 않는다.
- 이 기본 verifier-only host 검사는 RPC transport다. 새 coding 모드는 별도 fixture에서 CLI1.4.0 TUI/RPC를 검사했다. print/Web, 원본 사용자 설정·MCP·subagent·codemode 프로필을 인증한 것은 아니다.

### 실제 Pi 통합 테스트

```sh
VH_PI_CLI=/path/to/pi-coding-agent/dist/bundle/cli.js npm run test:pi
```

통합 tarball의 회귀를 확인하려면 `harness/`에서 아래 두 검사를 사용한다. 전제는 **임시 prefix에 설치한 bin**, 별도 테스트 HOME, 승인된 기존 rootless Docker와 고정 이미지다. [실습 안내](PILOT.md)의 `VH_DOCKER_CLIENT`, `VH_DOCKER_SOCKET`, `VH_DOCKER_DAEMON_ID`와 위 `VH_PI_CLI`를 명시적으로 export한다. 실계정이나 모델은 필요 없다.

```bash
export VH_INSTALLED_VEYRIX2="$prefix/bin/veyrix2"
python3 test/pilot-release.integration.py "$VH_INSTALLED_VEYRIX2" "$(mktemp -d)"
node --test --test-name-pattern='^actual Harness code launcher enters existing Pi TUI' test/pi.integration.ts
```

첫 검사는 운영자 패치 전후에 Docker로 실행한 두 Gate와 인계의 evidence ID를 대조한다. 두 번째 검사는 별도 fixture에서 설치한 `code`가 실행한 Pi TUI를 로컬 모의 응답으로 구동한다. 편집 전후 같은 Gate의 실패·통과와 종료 후 인계를 검사한다. 둘 다 사용자 프로젝트 수정이나 실제 모델의 성능 시험이 아니다.

Docker case는 [DOCKER_INPUTS.md](DOCKER_INPUTS.md)의 세 `VH_DOCKER_*` 변수를 명시해야 실행되며, 없으면 해당 case는 SKIP/NOT_RUN이다.

`npm run build`를 먼저 실행한다. 설치된 Pi 1.4.0, 임시 HOME/agent 설정, loopback의 결정적 provider fixture를 사용한다. 실제 LLM·구독 인증·외부 모델 호출을 사용하지 않는다. 테스트 HTTP 서버는 제품 구성요소가 아니다. 실행 증거 수집 시 선택적으로 `VH_TEST_ARTIFACTS=/private/fixture-output`을 지정할 수 있다.

### 기존 task로 검증 이력 연결 (선택)

운영자가 이미 확인한 task의 ID/digest를 위 최소 실행에 `--vh-task ID --vh-task-digest REVIEWED_CONTRACT_DIGEST`로 추가한다. config/계획/선택 Gate도 일치해야 한다. DRAFT 자동 승인·다른 task 선택·standalone fallback은 없다.

모델은 여전히 `vh_verify({gateId})`만 호출하며, 응답에 연결 attempt/횟수가 추가된다. session을 바꿔도 예산/이력을 유지한다. 새 local profile에서는 실제 Pi CLI1.4.0 RPC session/profile/task epoch를 결합하고 idle 동안 같은 workspace/state root의 다른 검증 경로를 차단한다. 정상 전환은 새 admission, 불명 종료는 소유 기록/예약 유지다. 이 기본 verifier-only 경로는 native 수정을 열지 않는다. coding 권한은 별도 새 작업의 `codingPolicy`와 전용 coding host binding이 모두 있어야 한다. 자세한 의미는 [TASK_MVP.md](TASK_MVP.md)를 따른다.

## Pi 사용량의 제한된 관찰

새 local 작업에서 `--usage-profile pi-live-usage-v1 --max-usage-samples 32`를 고정하면 live main-assistant metadata의 부분 token/양수 host cost estimate를 기록할 수 있다. 대화/history/인증·실제 청구 API는 읽지 않는다. 0/누락/잘못된 값은 UNKNOWN이며, 관찰 개수는 모델 예산이 아니다. 전체 task 사용량/실제 과금·hard cost cap은 여전히 UNKNOWN/미지원이다. 기존 작업은 자동 승격하지 않는다. 새 `--usage-stop-profile observed-usage-stop-v1 --stop-known-tokens N`과 선택 `--stop-positive-cost-estimate N`은 관측 경계의 task 영구 중단을 추가한다. 조건 도달·불명 값·sample cap에서 멈추며 Pi 세션 교체로 초기화하지 않는다. 응답/도구 효과는 이미 발생할 수 있어 실제 청구액/전체 요청의 hard cap은 아니다. 계약: [HOST_USAGE.md](HOST_USAGE.md).

## 읽기 전용 실패 조사

`diagnose --id UUID --workspace DIR --state-dir DIR`는 저장된 예약·증거·Docker journal을 조회한다. 선택적 `--backend-check read-only`는 승인 config/daemon을 재확인하고 **기록된 소유 ID의 inspect만** 수행한다. owner 생존 판단·잠금 삭제·orphan 채택·재실행은 하지 않는다. 종료 코드 0도 복구/검증 성공이 아니다. source 수정 UUID는 별도 `task diagnose --id TASK_ID --operation MUTATION_UUID [--json]`로 조사한다. 현재 source/config를 읽지 않고 active/committed/orphan 기록과 잠금·lease 연결만 조회하며 자동 복구/재실행은 없다. 0/OBSERVED도 조사 성공만 뜻한다. 두 조사 결과의 `effectReview`는 **과거 결과 기록 / 효과 불명 / 조사 자료 부족**을 근거 코드와 함께 구분한다. 실행·재시도·잠금 해제 권한은 항상 `NONE`이다. 예시와 판단표: [INVESTIGATION.md](INVESTIGATION.md).

개인 로컬 신뢰 전제는 이미 선택해 [LOCAL_OPERATOR.md](LOCAL_OPERATOR.md)에 구현 범위를 명시했다. 더 강한 인증·STRICT Modify·완료의 남은 경계는 [AUTHORITY_BOUNDARY.md](AUTHORITY_BOUNDARY.md), 전체 진행은 [EXECUTION_PROGRESS.md](EXECUTION_PROGRESS.md)를 따른다.

## 판정·증거·한계

| 관측 | 결과 |
|---|---|
| 완전한 pinned TAP, 정상 종료, 최소 eligible leaf pass 충족 | `ACTUAL_PASS / TESTS_PASSED` |
| 고의 assertion 실패, 비정상 테스트 종료, timeout, 실행 후 취소 | `ACTUAL_FAIL` + 구체적 reason |
| 빈 파일 wrapper, skip/todo만 존재, 최소 개수 미달 | `BLOCKED / INSUFFICIENT_ELIGIBLE_TESTS` |
| TAP 불완전·미지원 형태, 출력 초과 | `BLOCKED` |
| 미승인 ID/계획, 설정·launcher drift, 동시 실행, 미지원 필수 통제 | **dispatch 전 BLOCKED** |
| spawn 불가, 알 수 없는 종료/정리, 저장 실패 | `BLOCKED`; 알 수 없는 실행 예약은 유지 |

Node footer의 `# tests`나 exit 0만으로 테스트 PASS를 만들지 않는다. suite·부모 test·파일 wrapper·skip·todo·cancelled를 eligible pass에서 제외한다. 지원하지 않는 TAP dialect는 일반 파서처럼 추측하지 않는다. 테스트 코드는 신뢰된다는 전제이며 악의적인 테스트/출력의 진실성 인증기가 아니다.

저장 구조:

```text
<state-root>/
  locks/<workspace-digest>.lock/owner.json
  runs/<uuid>/state.json
  runs/<uuid>/evidence.json
```

- dispatch 전에 예약과 상태를 fsync하고, 상태는 원자적 replace한다. evidence는 exclusive create하며 checksum/schema를 검증한다. checksum은 서명이나 동일 UID 공격 방어가 아니다.
- 잠금 범위는 **동일 canonical workspace + 동일 state root**다. opt-in local profile은 별도의 검증 session lease와 task epoch를 추가하지만 source writer lease/외부 편집 barrier, 다른 state root·호스트 간 소유권은 구현하지 않았다.
- 프로세스 사망 후 잠금은 남는다. PID/시간만으로 자동 회수하지 않는다. 원인과 이전 writer 종료를 확인하지 않은 채 잠금을 지우거나 다른 state root로 우회하면 안 된다. 자동 복구·tail replay·takeover는 없다.
- `cleanupConfirmed`는 함께 기록한 `cleanupScope`에 한정된다. native의 `observed-linux-process-group-only`는 분리된 session/process group을 포괄하지 않는다. Docker의 `owned-docker-resources-only`는 확인한 소유 container/image 정리만 뜻한다. 다른 프로세스·daemon 전체의 writer 부재를 보장하지 않는다.
- 원문 stdout/stderr는 메모리에서만 제한적으로 수집한다. 알려진 env 값과 흔한 secret 형태를 scrub한 로그를 최대 **16 KiB** 보관하고, 실패 응답에는 최대 **4 KiB**만 전달한다. cap 초과 출력은 본문을 숨긴다. scrubbing/저장 오류에서 성공을 반환하지 않는다.
- **scrubbing은 완전한 비밀 탐지나 접근 차단이 아니다.** 기본 native의 가변 프로젝트 코드는 사용자 권한으로 실행한다. Docker는 별도 실행 경계를 시험했지만 전반적인 보안 인증이 아니며 모든 비어 있지 않은 `requiredControls` 요청은 계속 실행 전에 차단한다.
- 부분 입력 관찰/STALE와 opt-in Docker 복사본 실행을 제공한다. Docker는 raw 내용을 daemon의 staging container/임시 image에 복사하므로 원문이 항상 메모리에만 있다는 뜻은 아니다. 전체 입력 closure/원자적 source snapshot, FRESH, meaningful acceptance, 전체 host/model 누적 예산, 완료 판정은 미구현이다. local profile의 검증 window 예산은 범위를 한정한 협력적 제어다. 과거 `ACTUAL_PASS`도 현재 상태의 검증이나 VERIFIED 승격 근거로 사용할 수 없다.
