# 입력 domain v2 — Git 메타데이터·선택 의존성·최초 기준

## 상태와 범위

`workspace-inputs-v2`는 새로운 opt-in **부분 입력 모델**이다. v1의 선택 파일 관찰/필수 파일 검사에 Git index identity, 선택한 설치 tree, 고정 runner 환경 identity, 출력 inventory, 최초 확인 기준을 추가한다. 설계 0.2의 완전한 Snapshot/Admission을 구현한 것은 아니다.

**모든 결과는 여전히 advisory / isolation none / completion UNAVAILABLE이다.** 현재 view는 STALE 또는 UNKNOWN만 제공한다. `domainReady`는 이 프로필의 사전 관찰 조건일 뿐 입력 완전성·실행 안정성·FRESH가 아니다.

기존 설정·작업은 자동 업그레이드하지 않는다. 새 정책은 새 task ID와 확인이 필요하다. 원본 프로젝트, Veyrix 배포물, 사용자 Pi 설정은 자동 수정하지 않는다.

## 설정 예시

기존 verifier config의 `snapshot`에 넣을 fragment다. 프로젝트의 실제 경로에 맞게 검토한다. 이 예시는 실행 명령·trust·필수 통제를 변경하지 않는다.

```json
{
  "snapshot": {
    "profile": "workspace-inputs-v2",
    "readPaths": ["."],
    "excludePaths": ["fixtures/private"],
    "requiredFiles": ["package.json", "package-lock.json"],
    "dependencyRoots": ["node_modules/tsx"],
    "outputPaths": ["coverage"]
  }
}
```

- `readPaths`와 `excludePaths`는 기존의 정확한 상대 경로 규칙이다. `.`은 넓은 재귀 읽기이므로 특히 검토해야 한다. 수정 선언 `--scope`에서 읽기 권한을 추론하지 않는다.
- v2 선택은 **루트 `.git/index`의 별도 메타데이터 읽기**를 포함한다. TTY 확인에 표시한다. `excludePaths`가 `.git` 또는 `.git/index`를 제외하면 읽지 않고 차단한다. index 경로 열거가 가리키는 파일을 자동으로 읽기 범위에 넣지 않는다.
- `dependencyRoots`는 필수 필드이며 빈 배열도 허용한다. `node_modules/name` 또는 `node_modules/@scope/name` 형태의 최대 16개 정확한 package root만 지원한다. 이 선택은 해당 tree에 대한 명시적 추가 읽기다. 다른 package와 중첩 `node_modules`를 자동 탐색하지 않는다.
- 선택된 package root는 directory와 읽힌 `package.json`이 있어야 한다. 읽을 수 있는 선택 tree의 실제 bytes/type/mode를 해시한다. manifest의 의미, 설치 성공, lockfile 일치, import graph 또는 transitive closure를 인증하지 않는다. 위 예시는 tsx만 선택하므로 esbuild 등 전이 입력의 확인을 대신하지 않는다.
- `.env*`, credential/key 등 기존 보호 이름과 사용자 제외는 의존성 내부에도 적용한다. 읽기 제외가 실행 비의존성을 증명하지는 않는다. 큰 binary/큰 저장소가 한도를 넘으면 자동으로 한도를 늘리거나 다운로드하지 않는다.
- `outputPaths`도 필수 필드이며 빈 배열을 허용한다. 최대 16개, 기존 `readPaths` 안에서만 지정한다. 필수 파일/선택 의존성과 겹치거나 config·test·launcher를 출력으로 지정하면 거절한다. Git tracked 파일을 출력으로 위장해도 사전 검사에서 차단한다.
- **출력은 inventory에 표시하지만 입력 해시에서 제외하지 않는다.** 생성물의 비의존성과 쓰기 범위를 아직 증명하지 못하기 때문이다. 출력 변화도 STALE을 만들 수 있으며 이 선언은 쓰기 권한이 아니다.

## Git 지원 부분집합

Linux의 일반 repository root와 **SHA-1 index v2/v3**만 지원한다. `.git`이 실제 directory여야 한다. checksum, 길이, 정렬, UTF-8 경로, stage/mode/flag, extension 경계를 검사한다.

- `assume-valid`/`skip-worktree`/`intent-to-add`를 기록해도 worktree bytes를 생략하지 않는다. Git stat cache나 object blob을 파일 내용 증거로 쓰지 않는다.
- 읽기 허용된 tracked 파일의 삭제는 알려진 `missing` 상태로 기록한다. 필수 파일 삭제는 별도 필수 검사에서 차단한다. 범위 밖·제외·alias·읽기 실패로 tracked 상태를 확인하지 못하면 v2 실행을 차단한다. config 자체는 기존 plan identity로 결합한다.
- index bytes 자체의 변화도 `<git-index>` 변경이다. 단순 stat cache refresh도 보수적으로 STALE을 만들 수 있다.
- **Git 명령을 실행하지 않는다.** `.git/config`, includes, hooks, fsmonitor, HEAD/refs, object DB, global Git 설정도 읽지 않는다. 파일별 object ID나 index 원문은 저장하지 않고 index 전체 지문과 경로/mode/flag만 저장한다.
- linked worktree의 `.git` 파일, SHA-256, index v4, split/sparse index, unmerged stages, gitlinks/submodules는 지원하지 않는다. 누락/손상/불명은 빈 정상 index로 처리하지 않는다. 자동 init/add/format 변경도 없다.
- **Git ignore를 해석하지 않는다.** 허용된 선택 범위의 untracked와 ignored 파일을 모두 보수적으로 관찰한다. 따라서 정확한 Git non-ignored 집합/전체 repository coverage를 제공한다는 주장은 하지 않는다.

형식 근거: [Git 공식 index 형식](https://git-scm.com/docs/gitformat-index). 실제 fixture는 Git 2.43.0의 v2/v3와 제어된 부정 binary를 사용했다. 다른 Git/파일시스템 전체 인증은 아니다.

## 환경과 실행 전 검사

native 환경 identity는 승인한 config/전체 gate plan, 실행 파일/launcher/tsx binding, platform/architecture/Node/kernel, 부모 환경 미상속·임시 HOME·PATH 구성 전략을 결합한 지문이다. 명시적 Docker backend는 `docker-declared-environment-v1`로 선언된 image/daemon/계획과 container tmpfs 전략을 구분한다. 이 status 관찰은 daemon에 접속하지 않으며 실제 Docker runtime 점검은 dispatch 시 별도 수행한다. env 값은 별도로 저장/표시하지 않는다. 설정 변경은 승인된 config digest를 먼저 확인하므로 새 command/path를 해석하여 확인 범위를 넓히지 않는다.

이것은 **고정 runner 계획의 identity**다. `/usr/bin` 내용, 공유 library, OS 설정, 시간/난수, 네트워크/외부 DB, 임의 dynamic import까지 확인하지 않는다. `DEPENDENCY_COVERAGE_UNKNOWN`, `ENVIRONMENT_COVERAGE_UNKNOWN`, `STABILITY_UNVERIFIED`를 유지한다.

v2는 task/단발 CLI/Pi에서 같은 core 사전 검사를 실행한다. Git 비추적 파일이라도 고정 계획의 명시적 test/Node check 입력은 관찰되어야 하며, 범위 밖이면 읽기 권한을 확대하지 않고 차단한다. index·선택 tree·환경 identity 또는 tracked/명시 command 입력 상태가 불명하거나 캡처 한도를 넘으면 `BLOCKED / INPUT_DOMAIN_UNOBSERVED`, execution null이다. 필수 파일 실패는 기존 `REQUIRED_INPUTS_UNOBSERVED`를 유지한다. 검사 후 plan을 다시 확인한다. 모델 입력은 Gate ID뿐이며 정책/의존성/출력/baseline을 전달할 수 없다.

일반 파일 한도는 한 관찰당 2048 entries / 경로 128 KiB / 기본 파일 8 MiB / 내용 32 MiB와 I/O 사이 5초 soft 한도다. 새 v2 `runtime: {profile:'tsx-esbuild-linux-x64-v1'}`만 [DOCKER_INPUTS.md](DOCKER_INPUTS.md)의 고정 compiler 한 파일에 정확한 크기/내용 해시 예외를 적용한다. 총 예산/다른 파일/v1 한도는 바꾸지 않고, runtime opt-in의 domain revision도 별도로 결합한다. index는 별도로 한 번 2 MiB / 2048 entries / 경로 128 KiB까지 전후 두 번 읽는다. `bytesRead`는 일반 파일 내용만 집계하며 index/plan/실행 파일 hash I/O를 포함하지 않는다. blocking filesystem call의 hard timeout을 보증하지 않는다. 이 시간은 Gate execution duration에 포함되지 않는다.

## 최초 확인 기준과 이력

```text
초안 생성 → 읽기 정책 표시 → 명시적 확인
→ 최초 부분 관찰 → immutable baseline 저장
→ stop/취소 재확인 → approval의 baseline 참조 commit
```

- baseline은 v2에서 최초 확인 시 한 번만 저장한다. 테스트는 실행하지 않는다. 초기 dirty/untracked 상태도 남기며 이미 있던 변경을 task가 만든 것으로 단정하지 않는다.
- baseline이 불완전해도 그대로 보존한다. 나중에 더 잘 관찰된 기준으로 바꾸지 않는다. 이는 정식 Admission baseline이 아니라 bootstrap 작업의 최초 관찰이다.
- 재확인으로 baseline/소비 예산을 초기화하지 않는다. state transition도 기존 baseline 참조 교체/제거를 거절한다.
- baseline 저장/참조 commit 또는 stop 제어가 불명하면 operation lock을 유지한다. orphan을 자동 채택하지 않으며 사망한 writer를 PID/시간으로 추정하지 않는다.
- 승인된 v2의 `task status`는 첫 Gate 실행 전에도 현재 입력과 baseline을 비교한다. DRAFT/list/stop은 추가 관찰하지 않는다. 중단된 승인 작업의 명시적 status 관찰은 가능하다.
- `baseline.comparison`은 CHANGED / MATCHED_OBSERVATIONS / UNKNOWN / NOT_OBSERVED이다. 최대 32개/4096 bytes 변경 경로를 표시한다. 수정 귀속, scope enforcement, FRESH 또는 완료 판정이 아니다.
- `inputObservation.domain`에 index 상태·tracked 미관찰·`planInputsUnobserved`·관찰된 untracked/출력 entries·의존성/환경 지문이 나온다. 과거 evidence/관찰 원문은 바꾸지 않는다. 단발 CLI/Pi 실행은 baseline을 만들지 않는다.

저장: `<task-dir>/baselines/<uuid>.json`. schema/checksum/task/contract/domain binding을 검사한다. private 권한과 checksum은 같은 UID의 악의적인 재작성이나 인증을 해결하지 않는다. 경로/해시도 민감할 수 있다.

## 실행 안정성과 남은 차단점

기본 native runner는 여전히 mutable workspace에서 OS 사용자 권한으로 실행한다. **더 많이 관찰했다고 검사 후 변경이나 A→B→A를 막은 것은 아니다.** 개발 namespace/read-only mount를 제품 backend로 재명명하지 않는다.

별도 opt-in [Docker 입력 image](DOCKER_INPUTS.md)는 관찰과 같은 buffer를 복사하여 원본 후속 변경과 분리된 실행을 시험했다. v2만 설정했다고 자동 사용하지 않는다. source 수집 자체의 원자성, 전체 입력 closure, host writer lease/정식 Admission은 여전히 미구현이며 `requiredControls`는 차단을 유지한다. 현재 진행은 [EXECUTION_PROGRESS.md](EXECUTION_PROGRESS.md)를 따른다.
