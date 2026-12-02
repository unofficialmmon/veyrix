# 입력 스냅샷과 변경 감지 — 부분 관찰 MVP

목표는 **이전 코드의 PASS를 수정된 코드의 완료 근거로 재사용하지 않는 것**이다. 기존 host의 편집·모델 실행을 대체하지 않는다.

이번 구현은 `workspace-observation-v1`이라는 opt-in **부분 입력 관찰**과 선택적인 **필수 파일 사전 검사**다. 설계 0.2 §10.2의 전체 Git domain, 최초 task baseline, Admission, 안정된 실행 snapshot을 구현한 것이 아니다. `FRESH`/`VERIFIED`는 부여하지 않는다.

이 문서는 v1의 의미를 유지한다. Git index·명시적 package tree 읽기·최초 기준을 추가하는 별도 `workspace-inputs-v2`는 [INPUT_DOMAIN.md](INPUT_DOMAIN.md)를 따른다. v1 작업은 자동 변경하지 않는다.

## 설정과 사용

기존 프로젝트 설정의 Gate·trust·필수 통제를 유지하면서 운영자가 아래 **추가 필드**를 검토한다. 전체 설정 파일 예제가 아니며, 경로는 해당 프로젝트 구조와 읽기 허용 범위에 맞춰야 한다.

```json
{
  "snapshot": {
    "profile": "workspace-observation-v1",
    "readPaths": ["src", "tests", "package.json", "package-lock.json", "tsconfig.json"],
    "excludePaths": ["tests/fixtures/private"],
    "requiredFiles": ["package.json", "package-lock.json"]
  }
}
```

- `readPaths`는 1~64개의 정확한 workspace 상대 경로다. 파일 또는 디렉터리를 지정하고, 디렉터리는 재귀적으로 관찰한다. `.`은 workspace 전체를 선택하므로 특히 신중히 검토한다. glob/상위 이동/절대 경로는 거절한다.
- `excludePaths`는 최대 64개이며 해당 경로와 하위 경로를 **추가 관찰에서 읽지 않는다**. 제외가 검증 결과에 영향이 없다는 뜻은 아니다. 모든 관찰의 completeness는 `partial`이다.
- `requiredFiles`는 선택 필드다. 지정하면 1~64개의 중복 없는 정확한 **일반 파일**을 모든 Gate의 사전 검사 대상으로 삼는다. 필요하지 않으면 필드 자체를 생략한다. 빈 배열/디렉터리/glob/waiver 옵션으로 필수 검사를 대신하지 않는다.
- 필수 선언은 읽기 권한을 확대하지 않는다. `readPaths` 밖, 명시 제외, 보호 이름 또는 설정 파일 자체를 필수로 지정하면 추가 읽기하지 않고 미확인으로 차단한다. 읽을 수 없는 파일을 확인하기 위해 제외/보안을 자동 완화하지 않는다.
- 수정 선언인 `--scope`를 읽기 범위로 재사용하지 않는다. Gate별 축소 목록도 만들지 않는다. 한 작업의 모든 Gate가 이 공통 관찰 범위를 사용한다.
- **Git ignore를 적용하지 않는다.** 선택한 디렉터리 안의 ignored 입력도 읽을 수 있다. 불필요한 생성물·큰 디렉터리·비밀 자료를 검토해야 한다. 출력 inventory/scope-check나 안전한 non-input 제외 판정은 아직 없다.
- `.git`, `node_modules`, `.env`로 시작하는 이름, `.ssh`, `.aws`, `.gnupg`, `.direnv`, `.npmrc`, `.pypirc`, `auth.json`, `credentials`, `id_rsa`, `id_ed25519`, `.pem/.key/.p12/.pfx` 이름은 이 관찰기에서 제외한다. 대소문자를 구분하지 않는다. 이 목록은 **완전한 비밀 탐지기가 아니다**. 평범한 이름의 파일에도 비밀이 있을 수 있다.
- 설정 파일 자체는 기존 plan identity로 비교하며 추가 관찰 내용 해시에서 제외한다. 이 관찰 정책은 **추가 reader에만** 적용한다. 기존 plan resolver의 설정·실행 파일·launcher·tsx identity 읽기나 실행된 프로젝트 코드, host/MCP의 접근을 차단하는 보안 정책이 아니다. 필수 read/secret/network 통제는 여전히 미지원이며 `requiredControls`가 요청하면 dispatch 전에 차단한다.

설정 변경은 plan digest를 바꾸므로 **새 작업 ID로 확인**한다. 기존 작업에 읽기 범위나 승인을 자동 추가하지 않는다.

```sh
# 대상 프로젝트 디렉터리에서, 설정을 직접 검토·준비한 후:
VH=/home/lunardev/development/tools/veyrix-harness/dist/src/cli.js
node "$VH" task start --id input-check --goal '입력 변경과 검증 이력 추적'
# 명령·한도·추가 읽기·격리 부재를 확인하고 y + Enter. 테스트는 아직 실행하지 않음.
node "$VH" task run --id input-check
node "$VH" task status --id input-check
```

여러 Gate면 `task run --gate ID`로 하나를 지정한다. 확인 후에는 고정 계획/한도 안에서 같은 명령을 반복할 수 있다. digest 복사는 필요하지 않다. Atelier 설정/소스나 실제 테스트를 이 기능 설치 과정에서 변경·실행하지 않는다.

## 필수 파일 검사

`requiredFiles`를 명시한 설정은 **task run, 단발 run/verify, Pi `vh_verify` 모두** 같은 core 사전 검사를 사용한다. 모델은 여전히 Gate ID만 전달하며 파일 목록·allowMissing·waiver를 주입할 수 없다. `inspect`에도 표시용 snapshot 정책이 나오며, TTY 확인은 추가 읽기와 필수 파일 목록을 보여준다. 기존 필드 없는 설정에는 자동 필수 검사나 추가 읽기를 붙이지 않는다.

기존 승인/신뢰/필수 통제/취소 확인과 workspace/store lock 획득 후 허용된 공통 domain을 관찰한다. 필수 파일은 같은 범위 안에서 우선 읽으며, 나머지 공통 domain을 제거하지 않는다. 필요한 파일의 내용 해시를 얻지 못하면 **`BLOCKED / REQUIRED_INPUTS_UNOBSERVED`, `execution: null`**로 저장하고 Gate를 dispatch하지 않는다. 진단은 기존 scrubbed/bounded failure excerpt에 남긴다. 모델 도구의 Gate-ID-only 입력과 기존 core evidence/verification-result 형식은 바꾸지 않는다.

필수 검사가 충족되면 config/실행 파일/launcher plan을 다시 검사한 뒤 dispatch한다. 필수 파일이 나중에 준비되어도 자동 재실행하지 않는다. 남은 한도 안에서 명시적으로 다시 호출해야 한다. task 예약 뒤의 사전 차단도 한 번을 소비하고 과거 BLOCKED 기록을 보존한다.

**보장 범위는 사전 검사에서 선언한 파일을 읽었다는 사실뿐**이다. 검사 뒤 삭제·변경, A→B→A, 외부 writer를 막거나 해당 bytes를 실행에 고정하지 못한다. 실제 fixture에서 검사 후 파일을 삭제한 뒤에도 독립된 테스트가 PASS할 수 있음을 재현했다. 따라서 OBSERVED/FRESH/VERIFIED를 혼동하면 안 된다. `requiredFiles`는 `requiredControls`의 격리 backend를 대체하지 않는다. lockfile 해시만으로 설치된 dependency가 lockfile과 같다고 증명하지도 않는다.

## 무엇을 비교하는가

1. 확인된 작업의 고정 읽기 정책으로 `task run`의 기존 verifier 호출 **전후**를 관찰한다. 이 구간은 실제 자식 프로세스 실행 구간보다 넓다. 아직 workspace writer lease/barrier가 없다.
2. 일반 파일의 실제 bytes를 SHA-256으로 읽고 type/mode/size, 읽은 디렉터리의 제외되지 않은 이름 목록을 기록한다. stat/index cache나 Git clean 출력으로 파일 bytes를 대체하지 않는다. 매번 다시 읽으며 내용 cache는 없다.
3. `task status`는 기존 실행이 있는 승인된 opt-in 작업만 같은 정책으로 다시 읽고, 승인된 config/plan identity도 확인한다. 편집된 config의 새 읽기 범위를 따라가지 않는다. config digest 불일치는 새 명령/경로를 해석하기 전에 차단한다.
4. 이전/이후/현재의 **확인 가능한 차이**가 있으면 해당 evidence의 현재 view는 `STALE`이다. 변경 경로는 최대 32개/총 4096 bytes의 완전한 경로만 표시하고 나머지는 `changesTruncated`로 알린다.
5. 관측된 bytes가 같아도 `UNKNOWN`이다. `MATCHED_OBSERVATIONS`는 얻은 부분 관찰이 같다는 뜻일 뿐이다. 의존성 전체와 실행 중 안정성을 증명하지 않는다. A→B→A 복귀를 배제하지 못한다.

새 파일/삭제는 관찰한 디렉터리 목록이나 명시한 파일 경로에서 감지한다. 관찰하지 않은 하위 경로의 변경을 감지한다고 주장하지 않는다. symlink/알려진 hardlink, 특수 파일, 읽기 실패, 누락, 캡처 중 변동, 지원하지 않는 경로는 읽기/완전성의 한계로 남긴다. 알려진 차이가 있으면 STALE을 유지하되, 알 수 없는 부분을 일치로 추정하지 않는다.

정책 밖의 파일·전이 의존성·외부 상태와 Git index는 확인하지 않는다. Git status를 사용하지 않으므로 `skip-worktree`/`assume-unchanged`로 가려진 **선택 범위 안 파일**도 실제 bytes로 비교하지만, 이것은 전체 Git domain/의존성 폐쇄 인증이 아니다.

### 결과 읽기

```text
unit: ACTUAL_PASS (과거 실행 기록); 현재 유효성 STALE
freshness: STALE / completion: UNAVAILABLE / assurance: advisory / isolation: none
```

- `result.status`, `history[].status`, `gates[].latestStatus`와 기존 evidence/report는 **당시 실행 관측**이다. 변경 감지로 과거 PASS를 FAIL로 고쳐 쓰지 않는다.
- `inputObservation.required`는 `NOT_CONFIGURED`/`NOT_OBSERVED`/`OBSERVED`/`INCOMPLETE`, 선언 수·관찰 수·미확인 수와 제한된 사유를 제공한다. 실행 전/DRAFT/list에서는 관찰하지 않은 것을 0건 누락으로 단정하지 않는다.
- `inputObservation.coverage`는 **기록된 entries** 수·내용 해시 파일 수·읽은 byte 수·문제 표본이다. 프로젝트 전체 파일 수, 테스트 커버리지 비율 또는 의존성 완전성이 아니다. 문제 표본은 최대 16개/합계 JSON 4096 bytes이며 생략 여부를 표시한다.
- `history[].current.observationIssues`와 `gates[].current.observationIssues`는 before/after/current의 제한을 분리한다. 파일이 복구되어도 과거 읽기 실패나 한도 초과를 숨기지 않는다.
- `history[].current`와 `gates[].current`가 별도의 현재 비교 view다. task의 `freshness`는 마지막 Gate 관측 중 알려진 STALE이 하나라도 있으면 STALE, 아니면 UNKNOWN이다. `gatesWithoutLatestPass`는 계속 과거 기록용이다.
- `task run`의 exit 0은 기존과 같은 실행 관측 PASS다. `task.freshness`가 STALE일 수도 있으며 **완료/현재 코드 PASS 인증이 아니다**. 결과는 항상 advisory, completion UNAVAILABLE, isolation none이다.
- `task list`와 `task stop`은 현재 입력을 다시 해시하지 않는다. 저장된 실행 구간의 알려진 차이만 유지하고 현재 관찰 시각은 null이다. 명시적인 `task status`는 STOPPED 작업에도 승인된 읽기를 수행할 수 있다.
- DRAFT/시도 전 작업, snapshot 설정이 없는 기존 작업에는 자동 파일 관찰을 추가하지 않는다. 필수 입력 차단 기록이 있는 승인된 작업은 `task status`에서 복구 여부를 재관찰할 수 있지만 과거 상태를 PASS로 바꾸지는 않는다.
- 단발 `run`/`verify`와 Pi `vh_verify`는 `requiredFiles`가 있을 때만 사전 부분 관찰을 추가한다. 전후 task 관찰 쌍은 수집하지 않으며 기존 `freshness: UNKNOWN`을 유지한다. `report`는 과거 기록만 읽는다.

## 저장·실패·한도

```text
<state-root>/tasks/<workspace-digest>/<task-id>/
  contract.json                  # 선택적으로 snapshotPolicy 고정
  state.json                     # attempt의 observationId 참조
  observations/<uuid>.json        # verifier-input-observation: 전후 관찰 쌍
```

관찰 record에는 원문 파일 내용을 저장하지 않는다. 별도로 명시한 [Docker backend](DOCKER_INPUTS.md)는 허용된 바이트를 daemon의 staging container/임시 image에 복사하므로 일반 관찰만 수행하는 경우와 구분한다. private observation record에 상대 경로/type/mode/size/hash, 제한 사유, plan 비교와 task/contract/evidence binding을 저장한다. 파일별 선택적 `issue` 필드로 누락/alias/읽기 실패/캡처 변동/한도를 구분하며, 이 진단 필드는 내용 identity에 포함하지 않는다. 이전 issue 없는 관찰도 읽고 원문을 고치지 않는다. 디렉터리 0700/파일 0600, exclusive create/fsync, schema/checksum 검사를 적용한다. 파일명·hash도 민감할 수 있으며 checksum은 동일 UID 공격자에 대한 인증이 아니다.

Task 예약 → 전 관찰 → 기존 verifier/evidence → 후 관찰/plan 확인 → immutable 관찰 record → stop 제어 재확인 → task 참조 commit → 예약 해제 순서다. 관찰 데이터는 source 일관성이나 immutable execution image를 제공하지 않는다. paired record를 publish하기 전 crash이면 전 관찰의 메모리 데이터도 잃을 수 있으며 예약은 미해결로 남는다.

관찰 record나 연결 commit 실패, 잘못된 binding/손상/누락, 후 관찰 도중 stop 제어 손상은 자동 성공/재시도/복구하지 않는다. orphan core PASS/관찰 record를 자동 채택하지 않는다. 이전 기록이 손상되면 다음 실행도 차단한다. 예전 schema의 snapshot 없는 작업/evidence는 그대로 읽으며 변환하지 않는다. 새 선택 필드를 모르는 이전 바이너리와의 전방 호환성은 보장하지 않는다.

추가 관찰 1회당 최대 **2048 entries, 경로 합계 128 KiB, 기본 파일 8 MiB, 읽은 내용 합계 32 MiB**다. v1은 이 한도를 그대로 유지한다. 새 v2 runtime profile의 고정 compiler binary 한 개에만 [DOCKER_INPUTS.md](DOCKER_INPUTS.md)의 명시적 정확 크기/해시 예외가 있으며 나머지 예산은 유지한다. I/O 사이에서 확인하는 5초 soft 한도와 취소 검사가 있다. 정지한 파일시스템 syscall의 hard timeout은 아니다. 캡처 한도/읽기 불명은 부분 관찰의 UNKNOWN 사유이며, 관측된 테스트 실행 자체를 가짜 FAIL로 바꾸지 않는다. 저장 무결성 실패는 별도로 task 연결을 차단한다. `recordedExecutionMs`에는 입력 관찰·plan 재검사·UI 시간이 포함되지 않는다.

`O_NOFOLLOW`와 알려진 ancestor/alias 검사는 **악의적인 rename race에 대한 openat 기반 격리가 아니다**. 외부 writer를 통제하지 않는다. 테스트의 namespace/read-only mount는 개발 실험 보호이며 제품 backend가 아니다.

## 다음 단계

설계 0.2의 완전한 Git/input domain·전체 필수 입력 해석·dependency/environment closure, formal read/deny 정책과 admission, 실행 안정성 보장은 남아 있다. v2에서 제한적인 index/의존성/환경 identity·output inventory·최초 관찰 baseline을 추가했지만 이 전체 계약을 완성하지 않는다. 그 근거 없이 FRESH/VERIFIED나 안전한 finish를 추가하지 않는다. 실제 host 비용/시간/품질 개선도 아직 측정하지 않았다.
