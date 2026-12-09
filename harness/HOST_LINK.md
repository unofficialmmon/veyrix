# 원하는 CLI에서 같은 Harness 작업 열기

**지금 공통으로 되는 일은 등록된 작업의 진행 상태 조회다.** 방을 한 번 만든 뒤 그 디렉터리에서 Claude Code, Codex CLI, Pi, OpenCode 중 원하는 것을 연다. 새 대화에 task ID나 경로를 모델 인자로 넘기지 않는다. 호출 때마다 같은 workspace/state/작업 ID/계약 지문의 기록을 다시 읽는다. 대화를 옮기거나 모델 로그인을 공유하지 않는다.

## 1. 한 번 준비

필요한 것: Node 24.15.0, 신뢰하는 경로의 압축 해제된 Harness 패키지와 기존 런타임 의존성, **이미 등록한 로컬 작업**. `PKG`, `WORKSPACE`, `STATE`는 정규 절대 경로다. `$TASK`와 `contractDigest`는 운영자가 의도한 작업의 `task create` 또는 `task status --json` 출력에서 직접 확인한다. `contractDigest`는 `sha256:`로 시작하는 전체 값이다. 다른 작업의 지문으로 자동 갱신하지 않는다.

```bash
# Bash. 먼저 내 작업의 계약과 권한을 별도로 확인한다.
veyrix2 harness task status --workspace "$WORKSPACE" --state-dir "$STATE" --id "$TASK" --json
binding=("$WORKSPACE" "$STATE" "$TASK" "$CONTRACT_DIGEST")
link="$PKG/tools/host-link.mjs"
node "$link" status "${binding[@]}"  # 호스트 없이 먼저 확인

# owner만 읽을 수 있는 기존 상위 디렉터리 아래, 아직 없는 방 이름을 준다.
# 예: PARENT=$(mktemp -d); ROOM="$PARENT/review"
node "$link" room "$ROOM" "${binding[@]}" && cd "$ROOM"
./vh-status
```

방은 원본·state 밖에만 만든다. 기존 디렉터리·설정에는 쓰지 않고 전역 설치나 trust 변경도 하지 않는다. 새 방에는 `.mcp.json`, `.codex/config.toml`, `.pi/mcp.json`, `vh-status`만 있다. 코드 사본은 없다. 생성이 실패한 방을 열지 않는다. room/config 실행 계정은 선택한 작업의 비공개 상태를 읽을 수 있어야 한다. 설정과 실행 파일은 신뢰하는 개인 디렉터리에 두고 자동으로 커밋하거나 공유하지 않는다.

## 2. 방에서 평소 명령으로 시작

|명령|사용법|이번에 확인한 범위|
|---|---|---|
|`claude`|프로젝트 `.mcp.json`의 이름·서버 명령·작업을 확인하고 이 서버를 허용한다. “Veyrix 작업 상태를 조회해 줘.”|Claude Code 2.1.331(2026-12-09 2.1.340 재검증)의 프로젝트 발견/승인 대기. 명시적으로 같은 config를 선택한 실제 CLI가 로컬 합성 모델의 요청으로 `vh_task_status`를 호출하고 결과를 받음. 대화형 trust 클릭은 시험하지 않음|
|`codex`|신뢰하는 프로젝트에서 `.codex/config.toml`을 로드하고 같은 요청을 한다.|codex-cli 0.145.0(2026-12-09 0.172.0 재검증)의 실제 app-server thread에서 프로젝트 MCP 도구 목록과 호출 결과 확인. 모델 호출 없이 검증|
|`pi`|프로젝트 `.pi/mcp.json`을 검토하고 호스트의 정상 trust 절차를 거친다. `pi mcp list`로 연결 확인.|Pi 1.4.0이 신뢰하지 않는 방은 무시, 신뢰한 방에서는 서버 및 `vh_task_status` 하나를 발견. 일반 Pi의 쓰기 도구에 Harness 가드를 설치한 것이 아님|
|`opencode`|“이 디렉터리에서 `./vh-status`를 실행해 상태를 읽어 줘.” 또는 터미널에서 직접 `./vh-status`.|v2.0.23 native shell → 같은 계약의 상태 반환을 로컬 합성 모델로 확인. MCP 자동 연결은 확인하지 못해서 OpenCode 서버 설정을 만들지 않음. shell 권한이 없으면 확대하지 말고 터미널 사용|

**이미 작업하는 프로젝트에서 쓰려면:** 방을 만드는 대신 `node "$link" config claude "${binding[@]}"` (또는 `codex`, `pi`)로 해당 설정 조각만 출력한다. 프로젝트 소유자가 명령과 절대경로를 검토한 뒤 위 표의 프로젝트 설정에 **해당 엔트리만** 병합하고 호스트를 다시 열거나 다시 로드한다. 기존 파일에 `>`로 덮어쓰지 않는다. 프로젝트 설정 파일 반영도 workspace 변경이므로 작업 범위에 포함되지 않으면 방을 사용한다. `veyrix_harness` 이름이 이미 있으면 자동 교체하지 않는다. 단순히 어떤 디렉터리에서 CLI를 여는 것만으로 설정되지 않으며 IDE 플러그인·데스크톱 앱·원격 호스트는 미시험이다.

## 조회와 편집·검증은 별개

- `vh_task_status({})` 하나만 노출한다. 응답은 단계, 시도 수/상한, 중단·작업 대기 여부, Gate별 **기록된** 상태와 계약 지문이다. 목표 자유 본문, 경로, 대화나 상세 로그는 출력하지 않는다. 출력 메타데이터도 모델에 전송될 수 있으므로 외부 provider 사용 여부/전송 범위는 별도로 결정한다. 신뢰 결정은 host의 것, 계약 승인이나 사람 인증이 아니다.
- `executionAuthority: NONE`, `currentInputs: NOT_OBSERVED`, `completion: UNAVAILABLE`. 시점 사이에 상태는 바뀔 수 있다. 과거 `ACTUAL_PASS`는 현재 파일을 다시 테스트했다는 뜻이 아니다. 기록이 없거나 결합이 맞지 않으면 실패하며 직전 성공을 돌려주지 않는다. 모델은 다른 경로·작업 ID·argv·Gate·예산을 지정하지 못한다.
- **Claude/Codex에서 파일을 수정했다고 Harness가 그 수정을 중재하거나 기록하지 않는다.** 원본에 Harness가 통제하는 편집·테스트가 필요하면 [전용 Pi의 `code` 경로](PI_CODING.md)를 사용한다. 외부 편집 결과는 따로 허용된 사본과 [후보 대조/반영 후 Gate](SECOND_HOST.md) 절차를 이용한다. 상태 도구 자체에는 편집 기능이 없다. 별도 [RG-01 사본 편집 실험](SECOND_HOST.md)에서는 Claude의 `Read`/`Edit`, Codex의 `apply_patch` 후보가 각각 전용 Pi를 거쳐 재검증되는 것까지 확인했다. 일반 사용자의 Claude/Codex 세션이 원본에 쓰거나 Gate를 직접 실행할 수 있다는 뜻은 아니다. 일반 호스트의 shell·다른 MCP 도구·같은 UID 프로세스까지 격리하지 않는다.
- 프로젝트 연결 해제는 해당 호스트를 닫고 운영자가 추가한 엔트리만 제거하면 된다. 작업 중단은 별도의 `veyrix2 harness task stop`이다. 방을 닫거나 서버가 종료돼도 승인·예산·잠금·task state를 바꾸지 않는다.

실험 재현(해당 고정 Linux 환경): `bash test/run-host-link.sh`. [2026-12-09 재검증](evidence/host-link-recheck-20261209/RESULTS.md). 버전/바이너리가 맞지 않으면 중단한다. 사용자 HOME 및 외부 네트워크 없이 폐기 namespace에서 새 작업/프로필을 사용한다. 실제 계정·유료 모델·Docker는 사용하지 않는다.
