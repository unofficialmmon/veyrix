# Veyrix 관리 workspace의 제한된 Pi coding — `veyrix-receipt-v1`

## 제공하는 것 / 제공하지 않는 것

새 coding task에서 **Veyrix 관리 경로를 계속 보호하면서 일반 소스만 수정**할 수 있다. 기존 Pi TUI/RPC의 read/edit/write와 고정 Docker Gate를 사용한다. Veyrix를 실행·배포·동기화하거나 Skill을 자동 활성화하지 않는다. 원본 Veyrix repository와 실제 프로젝트는 구현 시험의 쓰기 대상이 아니다.

이는 **metadata 구조/바이트 결합**이다. Veyrix audit·Skill 본문 무결성·실제 링크 대상·YAML manifest 일치·host 전체 소유권을 검증했다는 뜻이 아니다. 모든 결과는 advisory / isolation none / completion UNAVAILABLE, current STALE|UNKNOWN이다.

## Veyrix 2 프로젝트

기본값에서는 `.veyrix/` 또는 `veyrix.json` 표식이 있으면 coding과 자동 시작을 차단한다. Linux에서 새 Pi coding 작업을 만들 때만 `--coding-ownership veyrix2-project-state-v1`을 선택할 수 있다. 이 계약은 `.veyrix/state.json` 한 파일만 열어 상태 바이트의 지문과 파일·링크 개수를 기록한다. 공유 파일은 존재만 확인한다. `.agents/skills/` 및 Claude의 상대 링크·사본을 관리하는 프로젝트의 personal/work 모드를 지원한다. 수정 범위는 별도로 승인된 일반 소스뿐이다.

홈 전역 상태, junction, 공유 선택만 있고 상태가 없는 사본, v1/v2 혼합 상태는 지원하지 않는다. 제외 경로가 우선이며 Skill 본문을 추가로 읽거나 `sync`를 실행하지 않는다. 상태가 달라지면 새 계약이 필요하다. v2와 공동 쓰기 잠금은 없다. 작업 중 `apply`, `sync`, `undo`, `migrate`를 동시에 실행하지 않는다. 자동 시작과 room coding에는 예외가 없다. 아래 `veyrix-receipt-v1`은 v1 전용이다.

## 새 작업에서 명시적으로 선택

먼저 운영자가 프로젝트의 v2 입력 정책과 고정 Docker Node Gate를 준비한다. [PI_CODING.md](PI_CODING.md)의 기존 제한을 유지한다. tsx는 [DOCKER_INPUTS.md](DOCKER_INPUTS.md)의 별도 `tsx-esbuild-linux-x64-v1`/명시 설치·의존성 읽기 부분집합만 가능하며 ownership opt-in으로 자동 허용되지 않는다. 기존 task는 자동 승격하지 않는다.

```sh
VH=/home/lunardev/development/tools/veyrix-harness/dist/src/cli.js

node "$VH" task start --id fix-managed-01 --goal '일반 소스 수정과 고정 테스트 재검증' \
  --trust-profile local-operator-v1 --coding-scope src \
  --coding-ownership veyrix-receipt-v1 --max-mutations 50
# 추가 control 읽기/두 metadata 지문/실제 쓰기 범위/한도/Gate를 검토한 뒤 y + Enter.

node "$VH" code --id fix-managed-01 --pi /absolute/pi/dist/bundle/cli.js \
  --agent-dir /private/dedicated-pi-agent --model provider/model-id
```

API 입력의 `codingPolicy.ownership: {profile: 'veyrix-receipt-v1'}`가 동일한 선택이다. 이 명시적 선택은 **계획·초안 생성 때의 읽기도 허용**한다. `create/start`에만 있고 model tool/run 인자로 선택하거나 확대하지 못한다. metadata 바이트 지문을 사용자가 복사할 필요는 없다.

- 불변 contract의 `codingOwnership`에 lock/receipt digest, metadata schema, managed file/link 수를 자동 저장한다. 사용자가 이 계산 필드를 주입할 수 없다.
- `--scope`만으로 쓰기·metadata 읽기가 열리지 않는다. coding scope는 기존 선언/read 범위 안이어야 한다.
- flag 없는 기존 작업은 Veyrix metadata 존재 시 종전처럼 coding을 차단한다. reapprove/new session으로 metadata를 재바인딩하거나 baseline/예산을 초기화하지 않는다.
- metadata가 바뀌면 원인·효과를 검토하고 **새 계약으로 명시적으로 확인**해야 한다. 불명 active 효과/잠금을 새 ID나 state root로 우회해서는 안 된다.

## 추가 읽기 권한의 정확한 범위

이 opt-in은 source `snapshot.readPaths`와 별개인 **고정 control-metadata 읽기 권한**이다.

| 동작 | 고정 경로 |
|---|---|
| 내용 읽기 | `veyrix.lock.json`, `.agents/veyrix/managed.json` |
| 존재/종류만 확인 | `veyrix.yml`, `veyrix.yaml`, `.agents/veyrix/write.lock` 및 필요한 부모 |

readPaths를 자동 확대하지 않는다. **기존 exclusions/보호 secret 규칙이 우선**이다. 위 control 경로가 제외되어 있으면 내용을 열기 전에 `CODING_OWNERSHIP_READ_DENIED`로 차단한다. Skill/resource 본문이나 실제 링크를 따라 읽지 않는다. YAML manifest는 존재/일반 파일 여부만 확인하며 내용을 읽거나 parse하지 않는다. 모호한 `veyrix.yaml`도 동시에 있으면 거절한다.

상태 reader는 승인된 task의 명시적 `status`에서만 현재 metadata를 추가 관찰한다. DRAFT/list/stop은 이 reader를 실행하지 않는다. 기본적으로 raw metadata는 task record에 복사하지 않고 **지문·개수만** 저장한다.

이 control grant만으로 Docker 실행 image에 metadata를 넣지 않는다. 그러나 운영자가 별도로 source snapshot의 readPaths에 같은 파일을 포함했다면 기존 관찰/materialization 정책대로 읽고 복사될 수 있다. 추가 읽기는 민감할 수 있으므로 내용을 확인하고 private 기록을 유지한다.

## 지원 metadata 부분집합

현재 Veyrix CLI 0.3.0 / source pin `9402904a6b5f4b50be712c0cd63d093c22f22f02`의 다음 구조를 기준으로 한다.

- schema 1: legacy `pi` / `opencode-omo` target.
- schema 2: `skills-only`와 명시적인 pi/opencode-omo/claude-code/zcode/antigravity host 조합.
- receipt의 raw lock SHA-256, file map, 역할별 owned grants, schema2의 canonical relative link map을 확인한다.
- 알려진 `.agents/skills/<id>/...`, Pi/OMO wrapper path만 managed file로 인정한다. receipt가 app source 등 임의 경로를 소유한다고 주장하면 거절한다.
- 각 Skill의 SKILL.md metadata entry, 선택 host의 wrapper entry와 링크 선언, profile/add-on 정의 지문 map을 검사한다. 실제 upstream 내용/Skill body/host 설정의 audit는 아니다.
- duplicate JSON key(escaped spelling 포함), unknown 필드/버전/host/role, 불완전한 쌍/잘못된 경로/hash/link는 fail closed다.
- 현재 사용자 소유의 alias 없는 일반 파일만 읽는다. leaf/ancestor symlink, hardlink, missing/특수 파일은 거절한다. 내용은 각 **2 MiB**, files 최대 **4096**, links 최대 **1024**, file path bytes 합계 **256 KiB**, JSON depth **32**다.

Veyrix가 이후 schema/소유 위치를 늘리면 자동 수용하지 않는다. 기존 metadata를 변경하거나 새로운 schema로 정규화해 통과시키지 않는다.

## 계속 보호하는 경로

native read/write/edit에서는 `.agents`, `.pi`, `.opencode`, `.claude`, `.zcode`, `.agent`, `.codex`, `.git`, Harness/인증/secret 경로와 Veyrix manifest/lock을 보호한다. 이 grant로 모델이 metadata 내용을 직접 읽거나 관리 파일을 수정하지 못한다. known host root 밖을 소유한다고 주장하는 receipt도 받아들이지 않는다.

기존 alias 거절과 fixed target/content binding도 유지한다. 관리 Skill로 향하는 source symlink/hardlink를 통해 우회할 수 없다. `.opencode/.zcode/.agent` 보호가 추가되어, 과거 그 경로에 쓰기 scope를 지정한 계약도 차단될 수 있다. 새 권한으로 재해석하거나 기록을 고치지는 않는다.

## drift·경쟁·불명 효과

- task 생성 때의 metadata binding을 승인/launch/admission/Gate 예약/guarded file 동작에서 재검사한다.
- native write 직전에도 확인한다. `write.lock`이 있으면 `CODING_OWNERSHIP_BUSY`이며 PID/시간으로 회수하지 않는다. Veyrix lock을 직접 획득하거나 삭제하지도 않는다.
- 효과 이전의 알려진 거절은 수정하지 않는다. 예약 뒤의 거절은 기존 not-written 시도 정산/누계 규칙을 따른다.
- 효과가 이미 생긴 뒤 metadata 변경을 확인하면 불변 written record를 보존하고 active reservation/공통 barrier를 유지한다. 참조를 추측해서 붙이거나 자동 재실행하지 않는다.
- status의 `coding.ownership`은 고정 binding과 `MATCHED_METADATA|CHANGED|UNKNOWN|NOT_OBSERVED`를 보여준다. 알려진 변경은 Gate current view에 STALE을 추가하며 과거 PASS를 고치지 않는다. metadata MATCH도 FRESH/activation/audit 인증이 아니다.

추가 metadata의 계획·승인·session·status 검사 일부는 기존 verification window 예약 전/정산 후에 수행된다. 수정/read/model 시간도 여전히 검증 window 밖이다. metadata 읽기를 포함한 전체 작업 시간·비용의 hard limit을 제공하지 않는다.

H mutex는 Veyrix sync와 공유하는 source lease가 아니다. 존재 검사·쌍 수집·쓰기 사이에는 원자적 transaction이 없으며 외부 writer/hostile rename/A→B→A를 배제하지 못한다. 협조적인 개인 로컬 workspace만 지원한다. 강한 인간 인증/같은 UID 공격 방어도 여전히 제공하지 않는다.

## 입력 domain과 별개인 제한

**소유권 보호와 Gate 입력 coverage는 다른 문제**다. metadata grant가 v2의 tracked-input 검사를 면제하지 않는다.

- Git index가 추적하는 관리 파일이 snapshot read scope에서 관찰되지 않으면 기존대로 `INPUT_DOMAIN_UNOBSERVED`다.
- tracked symlink/지원하지 않는 입력 type은 읽기 범위를 늘려도 자동 지원되지 않는다. Git index/ignore/파일을 고쳐서 시험을 통과시키거나 metadata를 삭제하지 않는다.
- 전체 project를 무작정 readPaths `.`로 바꾸지 않는다. 실제로 필요한 읽기를 검토하고, 명시한 내용이 Docker에 복사되는 조건을 확인한다.
- supported plain-file 입력·선택 package·고정 runtime 부분집합이지 전체 dependency/environment closure는 아니다. 따라서 원본 Atelier나 임의 Veyrix 프로젝트가 자동으로 지원되는 것은 아니다.

실제 검사/실패 기록: [PHASE_1B_REPORT.md](PHASE_1B_REPORT.md) §18. 실제 fixture는 기존 Veyrix CLI의 세 target 생성물과 최소 Pi TUI/RPC를 사용했으며 원본 프로젝트/사용자 계정/외부 모델을 새로 실행하지 않았다.
