# Veyrix + Veyrix Harness 통합 설계

- 작성일: 2026-11-28
- 상태: 사용자 검토 대기
- 대상 저장소: `unofficialmmon/veyrix` (통합 후 단일 저장소)
- 이 문서의 위치: harness 폴더에 임시로 두며, Phase 1 가져오기 때 함께 커밋한다.

## 1. 의도와 이유

Veyrix는 Skill만 관리하는 도구로 먼저 만들어졌다. 그 뒤 작업 검증이 필요해져 Veyrix Harness를 옆에 만들었다. 두 프로젝트는 "Veyrix는 harness가 아니다"(veyrix `AGENTS.md`, `README.md`)와 "Harness와 Veyrix는 소유권이 다른 별개 시스템이다"(harness `PRODUCT_DIRECTION.md` 결정 1)라는 결정으로 분리되어 있다. 사용자는 이 결정이 낡았다고 판단하고 폐기한다.

통합하는 이유는 두 가지다.

1. 저장소 하나, CLI 하나, CI 하나로 관리한다.
2. 두 프로젝트는 harness engineering이 말하는 사용자 harness의 두 절반이다. Veyrix는 **guides**(작업 전 방향: Skill, 프롬프트, 호스트 연결)를, Harness는 **sensors와 통제**(작업 후 검사: Gate, 작업 계약, 증거, 인계)를 맡는다.

통합 후 제품은 **Veyrix**다. 정의는 "기존 에이전트 CLI(Claude Code, Codex, Pi, OpenCode 등)를 위한 프로젝트 harness"다. Skill 배포는 이 제품의 guides 모듈이 된다.

## 2. 목표 그림

```
veyrix  ← 제품 = 기존 에이전트 CLI를 위한 프로젝트 harness
├─ guides : veyrix hosts / init / sync / update / audit / info / doctor / profiles / addons / profile show
├─ sensors: veyrix run / inspect / verify / report / diagnose
├─ task   : veyrix task ...
├─ work   : veyrix work ...   (claude·codex·pi·opencode 감싸서 실행)
├─ review : veyrix review-handoff / review-suggestion
├─ code   : veyrix code       (전용 Pi TUI 진입)
└─ 호스트 연결: MCP 서버(host-link), Pi extension
```

언어와 런타임은 TypeScript, Node 24.15.0 하나로 통일한다.

## 3. 목표

- G1. `unofficialmmon/veyrix` 저장소 하나에 두 프로젝트를 모은다. veyrix의 git 기록은 유지한다.
- G2. TypeScript 패키지 하나와 CLI 이름 `veyrix` 하나로 두 기능을 모두 제공한다.
- G3. veyrix Python 구현(`src/veyrix/*.py`, 약 1,360줄)을 TypeScript로 옮긴다. 옮긴 뒤 Python 런타임 코드와 `pyproject.toml`을 삭제한다.
- G4. 기존 veyrix 사용 프로젝트 9곳의 `veyrix.yml`, `veyrix.lock.json`, `.agents/veyrix/managed.json`을 새 CLI가 그대로 읽는다. 같은 pin에서 `sync`하면 지금과 **바이트 단위로 같은** 결과를 쓴다. 9곳: `dongnemoa`, `smartfarm-flutter`, `fms`, `see-you-later`, `inkmaid`, `microservice`, `kilobox`, `atelier`, `lol-desktop/mini` (모두 `~/development/private/` 아래).
- G5. Harness의 기존 동작, 저장 형식, 종료 코드, 상태 경로(`.veyrix-harness/config.json`, state dir)를 바꾸지 않는다. `atelier`의 `.veyrix-harness/config.json`이 그대로 동작해야 한다.
- G6. CI 하나에서 guides와 harness의 단위 테스트를 함께 돌린다.
- G7. 문서에서 "Veyrix는 harness가 아니다" 계열 결정을 새 정의로 바꾼다.
- G8. 카탈로그 관리 절차를 유지한다. upstream Skill snapshot을 `skills/<id>/`에 provenance와 함께 넣는다. `catalog/*.json`, `addons/*.json`, `profiles/*.json`에 등록한다. 카탈로그 검사를 통과시키고 커밋하면 새 pin이 된다. 이 파일들의 위치와 형식은 바꾸지 않는다. 바뀌는 것은 검사 명령뿐이다(`python3 tools/check_catalog.py` → TS 이식본, 같은 규칙).

## 4. 이번 범위가 아닌 것 (non-goals)

- 에이전트 루프, 모델 로그인, 모델 선택을 재구현하지 않는다. 이 원칙은 유지한다.
- 설정 파일 하나로 합치기(`veyrix.yml`에 Gate·정책 포함)는 후속 프로젝트로 둔다. 이번에는 `veyrix.yml`과 `.veyrix-harness/config.json`을 따로 유지한다.
- 수정 직후 hook이나 MCP로 Gate를 자동 실행하는 기능은 후속 프로젝트로 둔다.
- 명령을 `veyrix gate run`처럼 그룹으로 묶는 개편도 후속 프로젝트로 둔다.
- 새 Skill, 프로필, 카탈로그 내용은 추가하지 않는다.
- 9개 사용 프로젝트의 설치를 이번 작업에서 실제로 갱신하지 않는다. 읽기 전용 검사만 한다.

## 5. 실패로 보는 것 (anti-goals)

이 가운데 하나라도 생기면, 테스트를 통과하더라도 실패로 본다.

- 기존 프로젝트에서 `sync`, `audit` 결과가 조용히 달라진다. lock, receipt, Skill 파일 바이트가 바뀌거나 이전에 막던 상태를 통과시키는 경우다.
- 이식하면서 안전 검사가 약해진다. 예: 중복 키 거부, 소유권 검사, 경로 검사, symlink 검사, 수정된 managed 파일 차단. 테스트를 통과시키려고 검사를 완화하는 것도 여기에 들어간다.
- vendored Skill 본문(`skills/`, `addons/`)의 바이트가 바뀐다.
- Harness evidence나 state 형식이 바뀌어 과거 기록을 읽지 못한다.
- TS 버전이 동등성을 증명하기 전에 기존 Python 설치(`~/.local/bin/veyrix`)를 덮어쓰거나 제거한다.

## 6. 제약

- 런타임: Node **v24.15.0**, Linux(WSL2 실측). Harness의 Gate, Pi, Docker 경로는 지금처럼 정확한 버전을 검사한다(`src/config.ts`의 `NODE_VERSION`). guides 명령에는 새 런타임 차단을 추가하지 않는다.
- 의존성은 최소로 둔다. runtime 의존성은 `ajv`(기존)에 YAML 파서 하나만 더한다. YAML 파서는 PyYAML `SafeLoader`와 `StrictLoader`(중복 키 거부, `src/veyrix/common.py`)와 같은 입력을 받아들이고 같은 입력을 거부해야 한다.
- JSON 출력은 Python `json.dumps(value, ensure_ascii=False, indent=2, sort_keys=True) + "\n"`(`common.encoded`)과 바이트가 같아야 한다. digest가 이 바이트에 걸려 있기 때문이다. 키 정렬은 Python 기준(코드포인트 순)을 따르고, 비ASCII 문자를 그대로 쓰고, 숫자 표기도 같아야 한다.
- JSON 입력 검사도 Python과 같아야 한다. 중복 키를 거부하고 `NaN`/`Infinity` 상수를 거부한다(`common.load_json`).
- JSONC 편집(`jsonc.py`)은 주석과 무관한 값을 보존하는 현재 동작을 그대로 유지한다.
- git 호출 방식(bare-object cache, 정확한 pin, `core.hooksPath=/dev/null` 등)은 `source.py`의 동작을 유지한다.
- harness 개발 규칙을 유지한다. `dist/`는 커밋하지 않고, 테스트 worker는 최대 2개, 실제 PTY 테스트에는 Python 3 드라이버를 쓴다. Python은 테스트 도구로 남고 제품 runtime 의존성이 아니다.
- veyrix 저장소에서 다른 작업이 진행 중이다. 2026-11-28 기준 브랜치 `docs/project-agents-audit`에 main보다 앞선 커밋이 있다. 통합 브랜치는 main에서 따고, 진행 중인 브랜치와 충돌을 피한다.
- 커밋, push, PR은 사용자가 각 단계에서 요청할 때만 한다.

## 7. 접근 방식 (검토한 선택지)

| 선택지 | 내용 | 장단점 | 결정 |
|---|---|---|---|
| A. 저장소만 합치기 | 한 저장소에 Python 패키지와 Node 패키지를 두고 CLI는 `veyrix`, `vh` 두 개로 둔다 | 가장 싸다. 하지만 제품은 여전히 둘이고 언어도 둘이다 | 탈락. 첫 단계로만 흡수 |
| B. 명령만 합치기 | Python `veyrix`가 Node harness를 하위 프로세스로 부른다 | 설치할 때 Python과 Node가 모두 필요하다. 두 언어를 계속 유지해야 한다 | 탈락 |
| C. TS로 통일한 단일 제품 | veyrix를 TS로 옮기고 harness와 한 패키지, 한 CLI로 만든다 | 이식 비용과 바이트 동등성 검증이 든다. 대상 호스트 생태계(npm), MCP, Pi extension과 맞고, 옮길 양도 작은 쪽(약 1,360줄)이다 | **채택 (사용자 선택)** |
| C'. Python으로 통일 | harness(약 5,400줄)를 Python으로 옮긴다 | 옮길 양이 4배이고 Pi extension과 MCP가 TS다 | 탈락 |

## 8. 결정된 설계

### 8.1 저장소 구조 (최종)

```
veyrix/                      (저장소 루트, 기존 veyrix 저장소)
├─ package.json              name "veyrix", bin { veyrix, vh(전환용 별칭) }
├─ tsconfig.json, tsconfig.build.json
├─ src/
│  ├─ cli.ts                 최상위 명령 분배 (기존 harness cli.ts를 확장)
│  ├─ *.ts                   기존 harness src/*.ts (위치 그대로)
│  └─ guides/                veyrix Python 모듈의 TS 이식 (모듈 이름 1:1)
│      common.ts jsonc.ts source.ts resolve.ts deploy.ts links.ts
│      hosts.ts discovery.ts provenance.ts feedback.ts cli.ts
├─ pi/                       기존 harness pi/ (Pi extension)
├─ tools/                    harness tools + check-catalog.ts (이식)
├─ test/
│  ├─ *                      기존 harness test/ (위치 그대로)
│  ├─ guides/                veyrix 단위 테스트의 TS 이식
│  └─ parity/                Python↔TS 차분 테스트 (Phase 4에서 삭제)
├─ examples/                 harness examples
├─ skills/ addons/ catalog/ profiles/ pi-prompts/ commands/   (바이트 변경 없음)
└─ docs/
   ├─ (기존 veyrix docs)
   ├─ harness/               harness 현행 문서 (README 일부, TASK_MVP, AUTHORITY_BOUNDARY 등)
   ├─ harness/history/       PHASE_1A/1B_REPORT, REVIEW, OPUS_REVIEW 등 과거 기록
   └─ superpowers/specs/     이 문서
```

harness 코드는 `src/`, `test/` 바로 아래 위치를 그대로 쓴다. harness 테스트, 도구, 예제, 통합 스크립트 30곳 이상이 `dist/src/cli.js`와 `../src/*.ts`를 직접 참조하기 때문이다(2026-11-29 확인). harness가 제품의 중심이고 guides가 하위 모듈이라는 구성과도 맞는다. 저장소의 Python 테스트 폴더(`tests/`)와 harness 테스트 폴더(`test/`)는 이름이 달라 겹치지 않는다.

전환 기간에는 Python 구현이 `src/veyrix/`와 `pyproject.toml`에 그대로 남는다. TS 디렉터리에는 `__init__.py`가 없으므로 setuptools 패키지 탐색에 섞이지 않는다.

### 8.2 CLI 이름 공간

명령은 **평평하게 합친다**. 두 CLI의 명령 이름이 겹치지 않는다.

- veyrix: `hosts init sync update audit info doctor profiles addons profile`
- harness: `run inspect verify report diagnose review-handoff review-suggestion code work task`

`veyrix <기존 명령>`은 지금과 같은 인자와 출력을 쓴다. `veyrix <harness 명령>`은 지금의 `vh <명령>`과 같다. `vh` 별칭은 전환 기간 동안 유지한다. 도움말(`veyrix --help`)은 guides/sensors/task/work 묶음으로 보여 준다. 각 모듈은 자기 오류·출력 형식을 유지한다. veyrix는 JSON 오류 코드, harness는 `Rejected` 코드와 0/1/2 종료 코드를 쓴다. 출력 형식 통일은 하지 않는다.

### 8.3 guides와 harness의 연결

harness `src/managed-ownership.ts`는 지금처럼 `veyrix.lock.json`과 `.agents/veyrix/managed.json`을 독립된 엄격 파서로 읽는다. 이 파일 계약(`veyrix-receipt-v1`)이 두 모듈의 경계다. 이번에는 파서를 공유하지 않는다. 중복 제거는 후속으로 둔다.

harness 테스트 가운데 sibling Veyrix Python source(`/home/lunardev/development/tools/veyrix/src`)를 쓰는 상호운용 회귀(`test/veyrix-fixture.py` 등)는 단계별로 바꾼다. Phase 1에서는 저장소 안의 `src/veyrix`를 쓰고, Phase 3에서는 TS `veyrix` CLI를 쓴다.

### 8.4 배포

GitHub Release에 `npm pack`으로 만든 tarball을 올린다. 설치는 `npm install -g <release tarball URL 또는 파일>`로 한다. 사용자 기계에서 빌드하지 않으므로 `--ignore-scripts` 원칙과 맞다. 기존처럼 정확한 commit 또는 tag로 고정한다. 기존 `uv tool install git+...@<SHA>` 설치는 과거 SHA에서 계속 동작한다(pin은 변하지 않는다).

**설치 출처(provenance).** 지금 `src/veyrix/provenance.py`는 pip의 `direct_url.json`에서 설치 commit을 읽는다. `init`에 `--ref`가 없으면 이 commit을 Skill source pin으로 쓴다(`installed_pin`). npm tarball에는 이 메타데이터가 없다. 그래서 대신 이렇게 한다.

- release를 빌드할 때 CI가 `dist/build-info.json`에 `{repository, commit}`(전체 40자 SHA)을 넣는다.
- TS CLI는 이 파일이 있고 형식이 맞을 때만 `installed_source`를 돌려준다. evidence 이름은 `BUILD_EMBEDDED_COMMIT`이다. 실행 중인 패키지 경로와 파일 위치가 일치하는지도 지금처럼 검사한다.
- 파일이 없거나(로컬 빌드, 개발 실행) 형식이 틀리면 지금과 같이 `PIN_REQUIRED`를 내고 `--ref`를 요구한다. 움직이는 ref로 대신하지 않는다.
- 문서에 증거 수준이 바뀐 점을 적는다. pip 설치 메타데이터에서 "release 빌드가 기록한 값"으로 바뀌므로 release 빌드를 신뢰한다는 전제가 붙는다.

### 8.5 CI

기존 `.github/workflows/ci.yml`에 job을 더한다.

- python job(전환 기간만): 기존 단계 그대로.
- node job: Node 24.15.0, `npm ci --ignore-scripts`, `typecheck`, `build`, guides 단위 테스트, harness 단위 테스트(`test/harness/*.test.ts`), `check_catalog`, parity 테스트(전환 기간), `npm pack` 후 설치 smoke(`veyrix --version`, `veyrix hosts`. 기존 wheel smoke와 같은 단언).
- PTY, Docker, Pi, 실제 호스트가 필요한 통합 테스트는 CI에 넣지 않는다. 로컬 게이트로 문서화한다.

### 8.6 단계

각 단계는 별도 브랜치와 PR이다. 단계마다 끝나는 시점에 기존 기능이 동작해야 한다.

**Phase 0. 준비 (코드 변경 없음)**
- harness 폴더 전체를 백업한다(`evidence/` 포함 tar).
- 기준선을 기록한다. veyrix: `python3 tools/check_catalog.py`, `python3 -m unittest discover -s tests -v`. harness: `npm run typecheck`, `npm run build`, `npm test`. 결과를 저장한다.
- 9개 사용 프로젝트에서 현재 Python CLI로 `veyrix audit`를 실행해 기준 출력을 저장한다(읽기 전용).
- 완료 조건: 기준선 3종이 저장되어 있고, 실패한 항목은 실패한 그대로 기록되어 있다.

**Phase 1. harness 가져오기 (Python 그대로)**
- main에서 통합 브랜치를 딴다. harness를 8.1의 최종 위치로 옮긴다(`src/`, `test/`, `pi/`, `tools/`, `examples/`는 같은 상대 위치, 문서는 `docs/harness/`). 코드의 상대 import는 바뀌지 않는다.
- 문서 안의 상대 링크(`examples/`, `test/`, `tools/` 대상)와 `package.json`의 `files` 목록을 고친다.
- `.gitignore`에 `node_modules/`, `dist/`, `evidence/`, `coverage/`, `*.tsbuildinfo`를 더한다. `evidence/`(28MB)는 저장소에 넣지 않는다.
- 하드코딩된 절대 경로(`development/tools/veyrix-harness` 참조 9개 파일, sibling veyrix 경로 2곳)를 저장소 기준 상대 경로로 바꾼다.
- CI node job(harness 부분)을 추가한다.
- 완료 조건: harness 기준선 테스트가 새 위치에서 같은 결과를 낸다. veyrix Python 테스트도 그대로 통과한다. `node dist/src/harness/cli.js --help`(또는 `vh`)가 동작한다.

**Phase 2. guides를 TS로 이식**
- Python 모듈을 의존 순서대로 1:1로 옮긴다: `common → jsonc → provenance → source → resolve → hosts → links → discovery → deploy → feedback → cli`.
- 단위 테스트(`tests/*.py`, 약 3,150줄)를 `node:test`로 옮긴다. 테스트 이름과 단언을 대응시켜 빠진 케이스가 없게 한다.
- `tools/check_catalog.py`(320줄)를 TS로 옮긴다.
- parity 테스트를 만든다. 같은 일회용 git fixture에서 Python CLI와 TS CLI를 각각 실행하고 종료 코드, stdout JSON, 결과 파일 트리(바이트, 모드, symlink 대상)를 비교한다. 성공 경로와 거부 경로(중복 키, 수정된 managed 파일, 소유되지 않은 파일, 경로 탈출, 모호한 json/jsonc 소유)를 모두 넣는다. 비교 전에 정규화하는 것은 stdout의 `cli_version`, `installation` 필드뿐이다(`hosts`, `info`, `doctor`). lock/receipt에는 버전이나 시간이 없으므로(2026-11-28 확인) 정규화하지 않고 그대로 비교한다. 임시 파일 이름과 recovery 디렉터리의 `uuid`는 결과 트리에 남지 않아야 하며, 남으면 불일치로 본다.
- 완료 조건: TS 단위 테스트, `check_catalog`, parity 테스트가 모두 통과한다. Python 테스트도 계속 통과한다.

**Phase 3. 단일 CLI**
- `src/cli.ts`가 두 모듈을 분배한다. `bin.veyrix`는 TS CLI, `bin.vh`는 별칭이다.
- harness 상호운용 테스트가 TS guides CLI를 쓰도록 바꾼다.
- 9개 사용 프로젝트의 **복사본**에서 TS CLI로 `audit`와 `sync --dry-run`을 실행해 Phase 0 기준 출력과 비교한다.
- 완료 조건: 9곳 모두 기준과 같다. 다르면 원인을 기록하고 Phase 4로 넘어가지 않는다.

**Phase 4. 전환과 Python 제거**
- Release tarball 배포 경로를 만든다. 사용자 기계에서 설치 smoke를 한다.
- 문서를 바꾼다: README(제품 정의, 설치), `AGENTS.md`("not a second harness" 삭제, 새 정의와 TS 검증 명령), `docs/harness/PRODUCT_DIRECTION.md` 결정 1, CHANGELOG. 버전은 `0.4.0`.
- `pyproject.toml`, `src/veyrix/`, Python 단위 테스트, parity 테스트, CI python job을 삭제한다. PTY용 Python 테스트 드라이버는 남긴다.
- 사용자가 승인하면 `~/.local/bin/veyrix`(Python 설치)를 TS 설치로 바꾼다.
- 완료 조건: CI node job 녹색, 설치 smoke PASS, 9곳 읽기 전용 `audit` 기준 일치, 원래 harness 폴더는 보관용으로만 남는다.

## 9. 위험과 대응

| 위험 | 영향 | 대응 |
|---|---|---|
| JS YAML 파서가 PyYAML과 다르게 받아들이거나 거부한다(중복 키, 타입 해석: `yes/no`, 날짜, 8진수 등) | 기존 manifest가 다르게 해석된다 | YAML 1.1 호환 모드를 쓰고, 경계 입력 목록을 parity 테스트에 넣는다 |
| JSON 직렬화 바이트 차이(키 정렬, 유니코드, 부동소수) | lock/receipt digest가 바뀐다 | `encoded` 동등 함수를 별도로 테스트한다. 9곳의 실제 lock을 다시 직렬화해 바이트를 비교한다 |
| symlink, 권한, 파일 모드 처리 차이 | 링크 소유권 검사가 달라진다 | parity에서 트리를 비교할 때 mode와 링크 대상을 포함한다 |
| harness 이동 중 경로 수정 누락 | 테스트가 sibling 경로를 계속 읽는다 | Phase 1 완료 조건에서 원래 폴더 이름을 바꾼 상태로 테스트를 돌린다 |
| tarball 설치에서 설치 출처 증거가 약해진다 | `--ref` 없는 `init`의 pin 근거가 바뀐다 | 8.4의 `BUILD_EMBEDDED_COMMIT`, 실패 시 `PIN_REQUIRED` 유지, 문서에 명시 |
| 다른 세션의 veyrix 작업과 충돌 | 병합 충돌 | main 기준 브랜치, 단계별 작은 PR, 시작 전 진행 중인 브랜치 확인 |

## 10. 결정 기록 (내 판단, 사용자가 바꿀 수 있음)

- 통합 저장소는 veyrix 저장소로 한다. git 기록, origin, CI가 이미 있기 때문이다.
- 설정 파일 통합, hook 자동 Gate, 명령 그룹화는 이번 범위에서 뺀다. 이식과 동등성 검증만으로도 충분히 큰 작업이기 때문이다.
- 명령 이름은 평평하게 합치고 `vh` 별칭을 둔다. 이름 충돌이 없고 harness 테스트와 문서의 변경을 최소화할 수 있기 때문이다.
- 배포는 Release tarball로 한다. 사용자 기계에서 빌드하지 않기 때문이다.
- 설치 출처는 release 빌드가 기록한 commit(`BUILD_EMBEDDED_COMMIT`)으로 대신한다. 없으면 `--ref`를 요구한다.
- harness evidence는 저장소에 넣지 않고 원래 폴더 백업으로 보관한다. 예외로 문서가 링크하는 `evidence/*/RESULTS.md`(24개, 약 97KB)만 `docs/harness/evidence/<run>/RESULTS.md`로 가져온다. 링크가 깨지지 않게 하기 위해서다. 가져오기 전에 비밀값과 개인 경로를 검사한다.
- Python 테스트 이식 누락은 검사 테스트로 막는다. veyrix에 Python 테스트가 계속 추가되고 있기 때문이다(2026-11-29 `tests/test_catalog_removal.py` 신규). 모든 Python `test_*` 이름에 대응하는 TS 테스트가 있어야 Python을 삭제할 수 있다.
- 버전은 `0.4.0`으로 한다.

## 11. 구현자에게 맡기는 것

- YAML 라이브러리 선택. 단 6장의 동등성 조건을 만족해야 한다.
- 모듈 내부 구조와 타입 설계. 모듈 경계와 이름은 1:1을 유지한다.
- harness 문서 가운데 현행 문서와 과거 기록의 구체적인 분류.
- CI job의 세부 구성.
