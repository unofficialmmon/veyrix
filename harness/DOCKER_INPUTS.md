# 실험 Docker 입력 image — `docker-input-image-v1`

## 구현 범위

명시적으로 선택한 **기존 로컬 rootless Docker**에 허용된 파일 내용을 복사해 일회용 image를 만들고, readonly container에서 고정 Node Gate를 실행한다. 원본 workspace를 bind mount하거나 실패 시 native runner로 fallback하지 않는다. 새로운 sandbox/daemon/모델 실행기를 구현하지 않았다.

현재 시험 범위: WSL2 Linux, Docker client/Engine **29.4.1**, API **1.54**, cgroup v2/systemd, linux/amd64, Node **24.15.0**. 사용자가 승인한 `node:24.15.0-bookworm-slim`의 취득 identity:

```text
sha256:4e6b70dd6cbfc88c8157ba19aa3d9f9cce6ba4703576d55459e45efcbc9c5f5d
```

제품은 image를 다운로드/build하거나 다른 tag/version으로 대체하지 않는다. 이 image ID를 인식하지 못하는 image store/backend도 자동 변환하지 않는다. 이번 준비 과정의 **승인된 1회 pull**과 제품 실행 동작은 별개다.

실제 fixture에서 readonly/네트워크/자원/자식 종료 동작을 확인했지만 **일반적인 hostile-code 보안 인증은 아니다.** 결과는 계속 `assurance: advisory`, `isolation: none`, `freshness: UNKNOWN`, `completion: UNAVAILABLE`이다. 여기서 `none`은 기존 공개 보장 등급을 유지한다는 뜻이며 backend 실행 경로는 `execution.backend`에 따로 기록한다. 비어 있지 않은 `requiredControls`는 여전히 **실행 전에 BLOCKED**다. 통과시키려고 필요한 통제를 제거하지 않는다.

## 명시적 설정

다음은 **새 fixture 설정의 fragment**다. 기존 정책을 덮어쓰거나 `requiredControls`를 지우는 템플릿이 아니다. 실제 client 경로/로컬 socket/daemon ID를 운영자가 별도로 선택해야 한다. 기존 작업은 변경된 설정을 자동 승인하지 않는다.

```json
{
  "execution": {
    "trustedProjectCode": false,
    "requiredControls": [],
    "backend": {
      "profile": "docker-input-image-v1",
      "client": "/absolute/path/to/docker",
      "socket": "/run/user/1000/docker.sock",
      "daemonId": "OPERATOR-SELECTED-DAEMON-ID",
      "image": "sha256:4e6b70dd6cbfc88c8157ba19aa3d9f9cce6ba4703576d55459e45efcbc9c5f5d",
      "platform": "linux/amd64"
    }
  },
  "snapshot": {
    "profile": "workspace-inputs-v2",
    "readPaths": ["test"],
    "excludePaths": [],
    "dependencyRoots": [],
    "outputPaths": []
  }
}
```

- `backend`가 없으면 이전 native 동작이다. Docker 선택은 새 계획 지문/새 task 확인을 요구한다. `inspect`는 daemon에 접속하지 않는다.
- client는 정확한 일반 파일이며 바이트 해시를 계획에 묶는다. socket은 정확한 로컬 절대 경로, 실제 Unix socket, 현재 사용자 소유여야 한다. TCP/SSH/context 자동 선택·사용자 Docker 인증 복사는 하지 않는다.
- 명시한 daemon identity/version/rootless/seccomp/cgroup metadata와 image identity/platform을 확인한다. client에는 비어 있는 private HOME/config와 고정 API/최소 환경만 제공한다. 이 지문은 daemon/host를 인증하는 암호학적 증명이 아니다.
- 기존 명시 파일 TAP/Node check grammar는 유지한다. 임의 executable·비어 있지 않은 Gate `env`는 거절한다. `--import tsx`는 아래 runtime opt-in과 정확한 설치 부분집합만 지원하며, flag 없는 기존 작업은 자동 승격하지 않는다. 자동 패키지 설치/상위 package fallback은 없다.
- Gate 인자와 cwd는 `/vh-workspace`의 동일 상대 경로에 적용한다. host 절대 경로를 전제로 한 코드, workspace에 쓰는 테스트, 제외한 config/비밀 파일에 의존하는 테스트는 실패할 수 있다.
- 모델 표면은 계속 **`vh_verify({gateId})`**다. backend/image/socket/정책/waiver를 넣을 수 없다. CLI, task API, 전용 최소 Pi extension은 같은 verifier를 호출한다. Pi의 task 연결은 별도 `--vh-task`/`--vh-task-digest`로 운영자가 고정한 기존 task만 가능하다. 자동 task 선택이나 수정 권한은 없다.

## 명시적 tsx runtime — `tsx-esbuild-linux-x64-v1`

고정 Node image에 이미 있는 compiler를 추측하거나 native 호스트의 설치를 mount하지 않는다. **workspace 루트의 기존 일반 설치**에서 `tsx@4.23.15`, `esbuild@0.28.2`, `@esbuild/linux-x64@0.28.2`를 모두 읽기 정책에 선언하고 그 bytes를 image로 복사한다. 다음은 기존 Docker execution/Gate를 별도로 검토한 **새 설정의 snapshot fragment**다. 기존 정책·필수 통제를 삭제/덮어쓰는 예시가 아니다.

```json
{
  "snapshot": {
    "profile": "workspace-inputs-v2",
    "readPaths": ["src", "test"],
    "excludePaths": [],
    "dependencyRoots": ["node_modules/tsx", "node_modules/esbuild", "node_modules/@esbuild/linux-x64"],
    "outputPaths": [],
    "runtime": {"profile": "tsx-esbuild-linux-x64-v1"}
  }
}
```

Gate argv는 기존 정확한 `['--import','tsx','--test','--test-reporter=tap',FILE...]` grammar다. `runtime`만 선언하고 tsx Gate가 없거나, 3개 root 중 하나가 없거나, root/자식이 exclude와 겹치면 차단한다. runtime은 **새 읽기·자원 프로필**이며 쓰기 권한/불명 의존성 waiver가 아니다.

- package 전체의 normalized file/directory records를 계획에 결합한다(3개 합계 최대 512 entries/32 MiB). manifest/export/version, 추가 dependencies/중첩 node_modules/aliases/hardlinks/secret 이름·비지원 파일을 거절한다. inspection은 loader/binary/postinstall을 실행하지 않는다. 일반 npm 배치만 지원하며 pnpm links/Yarn PnP/다른 version/누락 binary를 설치·다운로드·대체하지 않는다.
- esbuild native binary는 기본 파일당 8 MiB보다 크다. **전역 한도는 유지**하고 새 profile에서 `node_modules/@esbuild/linux-x64/bin/esbuild` 한 개만 정확히 **11427952 bytes**, `sha256:e1698a3d5c6c0798fee4fd3b5cc816651f460c63d390a7a26ea4beb0b1884100`, 실행 mode0755로 허용한다. 이 값은 이번에 실제 검사한 설치 artifact identity이며 upstream 서명/신뢰 인증이 아니다. 다른 파일/이름/비실행 mode/bytes/hash에는 예외가 없다. 총 32 MiB/2048 관찰 entries/5초 cooperative 관찰 한도는 유지한다.
- 바인딩 때와 materialization 때 각각 읽은 결과를 대조하고, **실제로 관찰·복사한 같은 buffers**의 package 지문이 승인 계획과 같아야 한다. source collection 자체의 원자성이나 A→B→A 부재 증명은 아니다. runtime binding은 `input-manifest.json.runtime`에도 결합되고 container bootstrap이 모든 복사 bytes를 실행 전에 확인한다.
- root loader URL은 `file:///vh-workspace/node_modules/tsx/dist/loader.mjs`로 고정한다. nested cwd의 동명 package를 loader로 선택하지 않는다. 고정 compiler 환경은 image 내부 `ESBUILD_BINARY_PATH`, `TSX_DISABLE_CACHE=1`, `ESBUILD_WORKER_THREADS=0`이며 부모 환경을 상속하거나 사용자 Gate env를 여는 기능이 아니다.
- 이 3개 package는 선택한 compiler 설치 부분집합일 뿐이다. 프로젝트의 다른 packages/tsconfig/추가 config는 별도 read/required/dependency 정책과 기존 coverage 한도를 만족해야 한다. 전체 전이 의존성/OS/environment closure, 임의 실제 프로젝트 호환성은 보장하지 않는다. package/계획 변경 시 새 검토가 필요하며 기존 task 재승인으로 binding/budget을 초기화하지 않는다.
- native `--import tsx`의 이전 관찰/실행 의미는 유지한다. runtime profile 없이 dependency tree를 선언하는 것만으로 큰 binary 읽기 예외를 얻지 않는다. 모델 API는 계속 `vh_verify({gateId})`뿐이다.

## 입력과 실행 순서

1. 기존 Gate/계획/신뢰/필수 통제/예약 검사와 v2 입력 사전 검사를 한다.
2. 승인한 읽기 정책으로 바이트를 다시 제한적으로 읽는다. 관찰 해시와 **같은 read buffer**를 tar에 넣는다. 필수 파일/domain 불명·alias·용량 초과·취소는 차단한다.
3. 일반 파일/디렉터리만 담는다. `.git` 원문, 실제 config, 보호 이름, 사용자 제외 경로는 복사하지 않는다. `.git/index`는 별도 metadata 관찰만 한다. 읽기 범위는 `--scope`에서 유도하지 않는다.
4. 파일/디렉터리 mode를 **0644 또는 0755**로 정규화한다. 원래 mode는 observation identity에 남는다. 링크/특수 파일/PAX 확장/임의 tar header는 없다. `vh-workspace/`를 포함한 각 archive 경로는 UTF-8 **100 bytes 이하**, 생성 부모 포함 최대 4096 entries, archive 최대 40 MiB다. 원래 관찰의 기본 파일 8 MiB/내용 32 MiB/2048 entries 한도도 유지한다. 위의 명시적 runtime에서 고정 compiler binary 한 개만 예외다.
5. manifest를 private store에 exclusive 저장한다. 소유 UUID/name/tag와 intent를 fsync한 뒤 **시작하지 않는 staging container**를 생성한다. 생성한 tar를 stdin으로 복사하고 image로 commit한다. rootfs write layer는 이 준비 단계에만 사용하며 project code는 실행하지 않는다.
6. 반환한 image ID로 새 readonly 실행 container를 만든다. 고정 bootstrap이 실제 Node 버전/UID/cgroup/capability/no-new-privileges/seccomp/네트워크 interface/readonly root와 manifest 바이트 지문, 복사된 파일의 type/mode/size/hash 및 디렉터리 membership을 검사한다. 통과한 뒤에만 고정 Node argv를 spawn한다. helper manifest는 `/vh-control/manifest.json`이며 프로젝트 입력과 구분한다.
7. 실행 후 자신의 container ID와 image label/tag를 재확인하여 정리한다. 기존 container/volume/image를 검색해 채택하거나 prune하지 않는다. 원래 base image는 남긴다.

이 image의 입력은 source의 후속 편집과 분리된다. 그러나 **source 수집 자체는 원자적 snapshot이 아니며**, 서로 다른 파일의 동시점 일관성, 최초 baseline과 현재 source의 일치, A→B→A, 외부 writer/host mutation lease를 증명하지 않는다. baseline은 여전히 관찰 record일 뿐이다. 전체 의존성/OS/environment closure도 미구현이다.

Docker 선택 시 v2 환경 지문은 `docker-declared-environment-v1`로 선언된 backend/계획을 구분한다. status는 daemon을 조회하지 않는다. 실제 runtime 점검과 image identity는 dispatch evidence에 별도로 결합한다. 기존 native/v1 기록의 identity는 바꾸지 않는다.

## 통제·시간·정리

- `--read-only`, `--network=none`, `--ipc=none`, UID/GID 65534, cap-drop ALL, no-new-privileges, builtin seccomp, init, restart 없음. 원본 workspace/HOME/Docker socket bind나 volume은 없다.
- 메모리 **256 MiB**, swap 추가 허용 없음, **64 PID**, **CPU 1개 상당 quota**. 내부 bootstrap도 실제 cgroup 값을 확인한다. `/tmp`만 지정된 64 MiB noexec/nosuid/nodev tmpfs로 제공한다. Docker의 표준 `/dev`/`proc`/`sys`/hostname/resolver 가상 파일까지 일반 프로젝트 입력 closure라고 주장하지 않는다.
- container logging driver는 **none**으로 고정하고 확인한다. attach stream만 수집하며 daemon에 원문 Gate 로그를 별도로 보관하지 않는다. 연결 유실 후 `docker logs`로 결과를 복구/재구성하지 않는다.
- management 요청별 15초와 제한된 응답량, Gate start/attach부터 설정 timeout/output cap을 적용한다. 시간이 차면 CLI만 죽였다고 끝내지 않고 해당 container를 조회하고 필요 시 **KILL** 후 정리한다. Gate 시간 제한은 capture/commit까지 합친 전체 wall-clock budget이 아니다.
- 정상 `execution.durationMs`는 start/attach에서 정리까지다. 준비 단계에서 막힌 실행은 backend 진입에서 종료까지다. observation/materialization 시간은 제외한다. 정확한 task 전체 시간/모델 예산은 아니다.
- main command 뒤 살아 있는 프로세스가 있으면 `UNEXPECTED_DESCENDANTS`, OOM 관찰은 `DOCKER_RESOURCE_LIMIT`이며 PASS가 아니다. reserved exit **123/124/125**를 Gate가 직접 반환해도 보수적으로 차단한다. 125는 bootstrap 또는 Gate의 거절을 구분하지 않는다.
- Docker 정리 범위는 `owned-docker-resources-only`다. native의 `observed-linux-process-group-only`와 다르며 전 시스템/다른 daemon/host 프로세스 부재 주장은 아니다.
- **기본 설정은 부모 Harness SIGKILL 뒤 container가 계속 실행될 수 있다.** 새 설정에서만 `execution.backend.watchdog: "container-gate-timeout-v1"`을 명시할 수 있다. container 내부 bootstrap이 manifest 검사를 마친 뒤 Gate spawn 직전에 같은 `gate.timeoutMs`의 timer를 설치한다. 만료 시 launcher가 reserved exit **122**로 종료되고 container init/runtime이 나머지 프로세스를 종료한다. 부모가 살아서 이 결과를 관측하면 `ACTUAL_FAIL / TIMEOUT`이며 정상 소유 자원 정리를 거친다. 기존 host timeout은 완화하지 않는다.
- watchdog은 **daemon 독립 watchdog·hard 총 시간 lease가 아니다.** daemon/container/launcher pause·정지·CPU starvation, timer 설치 이전 준비·manifest 검사, 원본 host 수정·모델 호출·cleanup/응답 유실까지 통제하지 않는다. 승인된 trusted code와 Docker 동작을 전제하며 악의적 자식의 launcher signal 방어도 아니다.
- 실제 부모 SIGKILL 시험에서 opt-in runner가 exit122로 정지하는 것을 확인했다. 그래도 container/image와 불명 예약·journal은 남고 evidence를 새로 만들지 않으며 다음 실행은 BUSY다. PID/종료 관찰은 효과 부재·재실행 허가가 아니다. 자원 정리는 테스트 소유자가 자기 fixture에만 수행했다.
- create/commit 응답 유실, 소유권/정리/저장 불명은 `NEEDS_RECONCILIATION`과 lock 보존이다. 이름으로 orphan을 자동 채택하거나 PID/시간으로 lock을 삭제하지 않는다. 복사한 파일이 daemon storage에 남을 수 있다. 삭제 ACK는 forensic secure erasure가 아니다.

host/kernel/Docker daemon/client/Harness 코드와 동일 UID의 비적대적 운영을 신뢰한다. 승인 채널 인증, host native editing 보호, 커널 탈출·동일 UID 공격, 완전한 secret isolation의 인증은 이 backend의 claim이 아니다.

## 고정 참조 테스트

새 Gate의 `testInputs`는 검토한 테스트/명시 helper의 bytes를 승인 계획에 고정한다. 직접 호출하는 테스트 파일 전체가 필요하며 snapshot 권한은 늘리지 않는다. 같은 수·같은 이름의 빈 assertion 교체도 해시 mismatch면 materialization 전에 차단한다. [FIXED_TEST_INPUTS.md](FIXED_TEST_INPUTS.md)의 범위/제약을 따른다. 의미적 acceptance나 현재 원본 일치 인증은 아니다.

## 기록과 재현

```text
runs/<uuid>/input-manifest.json     # 불변 metadata; 원문 파일 내용 없음
runs/<uuid>/docker-operation.json   # atomic/fsync 진행 journal; checksum + run/workspace/plan/config/자원 identity
runs/<uuid>/docker-client/          # 빈 private client 설정 디렉터리
runs/<uuid>/evidence.json           # 기존 evidence + execution.backend
```

`execution.backend`는 base/input image, manifest/archive 지문, daemon/engine/platform, container ID를 묶는다. 시작 전 차단된 실행의 값은 선언값이며 실행 인증으로 읽지 않는다. report/task는 참조 manifest의 구조/지문/plan binding도 검사한다. 기존 evidence는 바꾸지 않으며 구버전 reader는 새 backend 기록을 거절할 수 있다. 승인 내용·task 전후 관찰은 이전과 동일하고 source 원문은 **Docker staging container/임시 image에** 복사한다. host store에는 파일 내용 대신 manifest를 남긴다. 경로/해시 자체도 민감할 수 있다.

```sh
# 별도로 준비·승인한 로컬 endpoint/image만 사용. 자동 discovery/pull 없음.
VH_DOCKER_CLIENT=/absolute/path/to/docker \
VH_DOCKER_SOCKET=/run/user/1000/docker.sock \
VH_DOCKER_DAEMON_ID=OPERATOR-SELECTED-DAEMON-ID \
  npm run test:docker
```

`npm run build`가 먼저 필요하다. `VH_DOCKER_ARTIFACTS`는 fixture 보존 경로다. 같은 세 변수를 실제 Pi 테스트에도 명시하면 Docker 경로가 추가되며, 없으면 그 Pi case만 **SKIP/NOT_RUN**이다. 일반 `npm test`는 daemon에 접속하지 않는다. 읽기 전용 journal/자원 조사는 [INVESTIGATION.md](INVESTIGATION.md)의 `diagnose`를 사용한다. 자동 cleanup/retry는 없다.

이 Docker/tsx 자동 시험은 일회용 fixture/최소 Pi/결정적 로컬 provider에서만 수행했다. 원본 프로젝트·원래 Pi/Web·새 외부 모델 시험은 하지 않았다. 이전 사용자의 실제 모델 disposable smoke와 별개다.

공식 참조: [Docker create](https://docs.docker.com/reference/cli/docker/container/create/), [cp의 tar stdin](https://docs.docker.com/reference/cli/docker/container/cp/), [commit](https://docs.docker.com/reference/cli/docker/container/commit/), [logging driver 설정](https://docs.docker.com/engine/logging/configure/). 문서 기능 설명과 이 환경의 실제 결과는 구분한다. 결과/실패 이력은 [PHASE_1B_REPORT.md](PHASE_1B_REPORT.md) §14, 다음 권한 경계는 [EXECUTION_PROGRESS.md](EXECUTION_PROGRESS.md)에 기록한다.
