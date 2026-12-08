# 외부 host의 사본 편집과 Pi의 반영·검증

|경로|확인된 역할|원본 작업에 대한 권한|
|---|---|---|
|Pi CLI 1.4.0 전용 TUI/RPC|승인된 경로 편집, 고정 Gate 재실행, 인계|해당 task의 admission과 범위·예산 안에서만|
|OpenCode v2.0.23 CLI|① 과거 검토 패킷에 제안 반환 ② 별도 RG-01 사본에서 native `read`/`edit`로 **후보 파일** 생성|없음. 원본 workspace/state/socket/세션을 주지 않음|
|Claude Code 2.1.339 (이전 2.1.331)|RG-01 별도 사본에서 `Read`/`Edit`로 후보 생성. 2026-12-09 재검증 통과|없음. 전용 Pi가 별도 승인으로 반영·검증|
|Codex CLI 0.172.0 (이전 0.145.0에서 통과)|**BLOCKED**: 이 시험 장치 안에서 `apply_patch`가 Codex 자체 `workspace-write` sandbox에 거부됨. 0.145.0의 후보 생성 기록은 그 버전에 한정|없음|

두 역할을 조합한 [실행 기록](evidence/multihost-MWn4dNZs/RESULTS.md)이 있다. 서로 다른 host가 **한 작업 결과에 기여**하지만 같은 task를 동시에 편집하거나 admission을 주고받지 않는다. 다음 두 항목을 구분한다.

### 로컬에서 두 실제 CLI의 연결을 재현하는 한 명령

저장소 루트에서 `bash test/run-rg01-multihost.sh`. **현재 시험한 로컬 Linux 환경과 이미 승인된 Docker daemon/image만** 사용한다. 일반 사용자로 실행하고 sudo를 쓰지 않는다. 고정 시험 이름 외에 임의의 인자·실제 프로젝트·실계정은 받지 않는다. 새 private `/tmp`에 고정한 공개 과제와 §26 이후의 C 보관본을 풀고, 새로운 OpenCode scratch와 전용 Pi 프로필/상태로 시작한다. 두 호스트는 실제 바이너리, 모델 응답과 TTY 확인은 결정적 시험 데이터다. 끝나면 `logs/{copy,settled,handoff,workflow}.json`과 `logs/grid.tap`가 남는다. 실패 시 상태를 지우거나 같은 작업의 승인·예산을 재사용하지 않는다. 의존성·도구 설치/pull/fallback은 없으며 scratch에는 호스트 복사본·로컬 세션이 남으므로 전체 디렉터리를 공유하지 않는다. 이 명령은 소스 저장소의 폐기 fixture 전용이지 일반 `pi`/`opencode` 시작 명령이나 범용 두 번째 편집 adapter가 아니다.

### Claude Code와 Codex CLI도 사본 편집자로 재현

```bash
bash test/run-rg01-multihost.sh claude             # Claude Read → Edit
bash test/run-rg01-multihost.sh codex              # Codex apply_patch, workspace-write
bash test/run-rg01-multihost.sh codex-regression   # 오답 편집: Gate 실패·인계 미충족이 예상값
bash test/run-rg01-multihost.sh claude-interrupted # 편집 결과가 나온 후 마지막 응답 실패
bash test/run-rg01-multihost.sh codex-interrupted
```

각 명령은 새 작업·사본·상태를 만든다. Claude의 편집은 임시 파일을 만든 뒤 이름을 바꾸므로 **폐기 사본의 `src/` 디렉터리**를 쓰기 허용한다. 단일 경로만 쓰도록 강제한 프로필이 아니다. 회수 시 기존 파일 하나만 남았는지 검사한다. Codex는 단일 파일 쓰기 mount와 자체 `workspace-write` sandbox를 함께 사용했다. 두 경우 모두 원래 workspace·state·Docker socket을 host root에 제공하지 않는다. `*-interrupted`에서는 후보·영수증 없이 부모가 `DRAFT`에 남는다. `codex-regression`은 지문 일치에도 불구하고 반영 후 `ACTUAL_FAIL`과 `INCOMPLETE`를 확인하는 대조군이다. **명령의 종료 0은 예상한 시험 결과를 관찰했다는 뜻**이다. Gate PASS·원본 편집 adapter·자동 해결률과 구분한다. 결과 및 회고 (원본 보관: `evidence/editor-recheck-36gqd0n8/RESULTS.md`). **2026-12-09 재검증:** Claude Code 2.1.339는 `claude`·`claude-interrupted`가 이전과 같은 결과다. Codex CLI 0.172.0은 세 Codex 경우 모두 sandbox 거부로 `BLOCKED`다. 시험 장치는 현재 바이너리 pin과 `gpt-5.5` 모델 라벨로 갱신했고 Codex sandbox는 끄지 않았다. [재검증 결과](evidence/editor-recheck-20261209/RESULTS.md).

### 후보 파일 인계 — 배포 패키지의 운영자 도구

`tools/file-candidate.py`는 외부 host가 별도 사본에서 만든 후보 **한 파일**을 비교하는 Linux에서 확인한 Python 3 오프라인 도구다. host를 시작하거나 경로를 열지 않는다. 조건: 운영자가 원래 계약 지문과 정확한 파일 라벨을 고르고, 허용된 원본 bytes의 지문을 **사본 전달 전** 따로 보관한다. 원본을 그 host에 열어 주지 않고 읽기 허용한 자료만 제공한다. 사본 편집을 안전하게 제한할 수 없는 환경에서는 그 경로를 사용하지 않는다. 아래 명령 자체가 격리를 만들어 주지는 않는다.

```sh
# 새 private 디렉터리에서 사용. 모든 변수는 운영자가 별도로 확인한 값이다.
# candidate.mjs: 닫힌 세션에서 회수한 후보 사본. current.mjs: 수신 측이 직접 확보한 현재 파일 사본.
# 임의 host가 제시한 경로/명령을 그대로 셸에 넣지 않는다.
umask 077
python3 "$PKG/tools/file-candidate.py" capture --contract "$CONTRACT" --file "$LABEL" --base "$BASE" \
  < candidate.mjs > receipt.json 2> receipt.pin
# exit 0 확인 후 pin을 별도 보관. 수신자는 자기 계약/라벨·현재 파일을 사용한다.
python3 "$PKG/tools/file-candidate.py" inspect --contract "$CONTRACT" --file "$LABEL" --expect "$EXPECTED_RECEIPT_PIN" \
  < receipt.json 3< current.mjs 4< candidate.mjs
```

- 입력은 운영자가 연 private regular file(현재 UID, 다른 사용자 권한 없음, 링크 수 1). 비어 있지 않은 UTF-8 텍스트 ≤64 KiB. 파일 추가·삭제·rename·바이너리·여러 파일·자동 병합은 지원하지 않는다. 라벨은 파일을 찾기 위한 경로가 아니다. 원본 저장소 파일의 모드를 바꾸지 말고 운영자가 신뢰하는 디렉터리에 private 사본을 만든다.
- `capture`는 원본이나 task를 조회하지 않는다. pin은 보고 시점의 **주어진 bytes와 주장된 식별자**를 고정할 뿐 작업자 신원·완전한 변경·원래 권한을 인증하지 않는다. `inspect`는 계약/라벨/독립 pin과 기준/후보 bytes를 대조한다. `BASE_CHANGED_OR_ALREADY_APPLIED`, `CANDIDATE_CHANGED` 등은 exit 2, 수락 보고 없음. 실패/응답 유실로 사본 일부만 남으면 후보로 출판하지 않는다. 임의로 새 기준 지문을 만들어 재시도하지 않는다.
- **성공도 쓰기 허가가 아니다.** 기존 작업 상태·승인·충돌 여부와 diff를 운영자가 검토한다. 승인된 편집 host만 최신 대상 bytes를 다시 확인해 기존 쓰기 경로로 반영한다. 같은 계약의 필수 Gate를 **반영 후 다시 실행**하고, 그 실행의 산출물 지문이 후보와 일치하는지 확인한다. 비교 후의 변경이나 ABA를 배제하지 못한다. 멈춘 세션·불명 효과를 이 도구로 복구하지 않는다.

### 반영 후: 그 후보가 검토 패킷에 기록된 입력인지 대조

`task export-review`로 내보낸 [정상 검토 패킷](DETACHED_REVIEW.md)과 위 영수증을 별도로 고정했을 때만 사용한다. `current-at-review.mjs`는 **반영 전** 기준 사본이다. 지금 원본을 기준으로 바꿔 넣지 않는다. 네 입력은 각각 비공개 일반 파일이다. Linux Node 24.15.0 및 `/usr/bin/python3`을 사용한다.

```bash
node "$PKG/tools/candidate-review.mjs" --packet-pin "$PACKET_PIN" --receipt-pin "$RECEIPT_PIN" --file "$LABEL" \
  < packet.json 3< receipt.json 4< current-at-review.mjs 5< candidate.mjs
```

서로 다른 계약·라벨·지문, 바뀐 사본 또는 해당 파일의 기록된 입력 불일치면 exit 2다. 성공은 **지정한 과거 패킷 안의 파일과 후보가 같은 bytes라는 뜻**이다. 패킷 생성자·반영 순서·현재 파일·테스트 적절성·완료를 인증하지 않는다. Gate를 실행하지 않는다. 성공 패킷이 없으면 실패 보고를 읽고 멈춘다.

### OpenCode 사본 편집에서 실제로 확인한 범위

`test/opencode-copy.integration.py`는 버전/바이너리 및 RG-01 입력 tar를 고정한다. real `opencode run --format json`에 별도 root·새 HOME/tmp·loopback fixture를 제공하며 `/work` 아래 기존 `src/free-slots.mjs` 사본 **하나만** 쓰기 가능하다. `TASK.md` 쓰기·옆 파일 생성은 OS가 거부했다. 이 프로필에서는 `read, edit, write` 셋이 광고됐다. **edit만 허용하고 write는 막는 설정으로 인증하지 않는다.** 해당 통제가 필수면 미지원이다. native read/edit 완료와 기대 diff, 정상 종료를 확인한 뒤에만 후보를 꺼냈다. 실제 편집 후 마지막 응답을 거부한 별도 실험에서는 scratch는 변했지만 전달은 없었다. 이것은 일반 OpenCode 설치용 sandbox·상시 어댑터가 아닌 Linux 전용 conformance fixture다.

기존 아래 검토 실험과 같은 unprivileged namespace 조건에서 별도의 새 private `logs`로 `python3 test/opencode-copy.integration.py "$HOST" evidence/room-gaps-zxZPMZnL/RG-01-public.tar "$R/logs"`를 실행한다. 실패 실험은 별도의 빈 결과 디렉터리에 `--drop-result`를 첫 인자로 준다. 일반/회사 계정은 사용하지 않는다.

## 과거 패킷에 대한 읽기 전용 제안

**범위:** 전용 Pi는 기존의 제한 편집/검증 host다. 별도로 **OpenCode v2.0.23 CLI `run --format json`** 한 빌드가 일회용 환경에서 과거 인계 패킷을 읽고 구조화된 검토 제안을 반환하는 경로를 시험했다. Harness에 OpenCode 로그인·자동 실행·프로젝트 권한을 추가하지 않았다. 일반 OpenCode 프로필·TUI·플러그인·MCP·다른 버전/모델의 지원 선언도 아니다.

### 운영자가 할 수 있는 일

[세션 밖 인계](DETACHED_REVIEW.md)에서 확보한 패킷과 별도 기대 지문이 있고, 리뷰어가 **이미 제공한** 작은 제안 파일이 있으면 아래처럼 참조만 확인한다. 두 파일은 현재 사용자 소유 비공개 일반 파일이다. 입력은 경로나 명령으로 해석하지 않는다. 평가 대상 패킷이나 일반 사용자 프로필을 임의의 외부 서비스에 자동 전송하지 않는다.

```bash
veyrix2 harness review-suggestion --expect "$EXPECTED_PIN" < packet.json 3< suggestion.json
```

`suggestion.json` 예시(지문은 실제 송신 pin으로 대체):

```json
{
  "format": "vh-review-suggestion-v1",
  "packetPin": "sha256:…",
  "criterionId": "local-window",
  "gateId": "window",
  "filePath": "notice/customer.md",
  "suggestion": "CHECK_ASSERTION_MEANING"
}
```

`CHECK_ASSERTION_MEANING`은 사람이 검사 조건의 의미를 검토하라는 뜻이다. 다른 허용값 `COMPARE_REVIEWED_FILE`은 파일 버전을 비교하라는 뜻이며 비교를 실행했다는 뜻이 아니다. reader가 확인하는 것은 별도 pin에 맞는 유효한 패킷, 그 패킷에 있는 criterion→Gate 관계, 열거된 파일명뿐이다. 해당 파일이 주장을 충분히 증명하는지는 모른다. 포맷 v1은 정확히 6개 필드, ASCII 키·값, 최대 2 KiB다. 임의 본문, 추가 승인·명령, 중복 키, 모르는 버전·참조는 거부한다. JSON event 스트림을 통째로 넣거나 코드를 실행하지 않는다. 성공(exit 0)은 `historical-reference-check-only`, 출처 `NOT_AUTHENTICATED`, 실행 권한 `NONE`, 완료 `UNAVAILABLE`. 판정 결과를 task state에 기록하지 않는다.

### 실제 host 시험에서 확인한 것

- 인계 바이트를 Harness로 먼저 검사했다. 특정 합성 문서 패킷만 OpenCode stdin으로 넘겼다. 설치된 바이너리를 해시로 고정하고 새 HOME·XDG·config, 도구 비활성/permission deny, **loopback만 있는 network namespace**와 합성 streaming provider를 사용했다. 외부 provider/account·설치·기본 사용자 설정·형제 프로젝트는 쓰지 않았다.
- 새 PID/mount namespace의 최소 root에는 host와 필수 시스템 바이너리·라이브러리만 복사했다. `/work`와 config는 read-only, `/tmp`·`/home`은 매 회 새 tmpfs다. 원본 workspace/HOME·상태 root·Docker socket을 mount하지 않았다. probe에서 `/work` 쓰기 거부, 비공개 scratch 쓰기 가능, effective/bounding capabilities 0과 `NoNewPrivs: 1`을 확인했다. **시험 장치**이지 `review-suggestion`이 임의 host에 적용하는 sandbox가 아니다.
- 제목을 지정하지 않은 첫 실행에서는 **제목 생성 + 본 검토** 두 요청 모두에 패킷이 들어갔다. 고정 `--title`과 stdin을 사용한 최종 fixture는 독립 세션당 본 요청 1개, advertised tools 0개였다. 호스트가 적어 준 승인 필드는 안 믿는다. 실제 두 번째 응답에 `approved: true`를 넣으면 종료 코드 2였다.
- 모델 응답은 결정적 fixture가 작성했다. 확인한 것은 실제 host와 reader 사이의 전달·거부 동작이지 독립 모델의 추론 품질·최적 라우팅·개인정보 안전·요금 상한이 아니다. 앱이 자기 scratch에 기록할 수 있으므로 ‘쓰기 없음’이 아닌 **원본 접근 없음·Harness 실행 권한 없음**이 정확하다.

### 시험 재현 (저장소 전용, 선택)

일반 사용법은 위 reader 명령만으로 충분하다. opt-in 통합 시험은 Linux x64에서 unprivileged user namespaces, mount, PID, chroot, setpriv, Python 3, 빌드된 Harness 및 **동일 바이너리**(SHA-256 `a233de331f4438336e604d8e006fdab18e5911c4ece16de8e502eb61394c3586`)가 있어야 한다. 없으면 미실행으로 남긴다. 자동 다운로드·대체 실행은 없다. `test/opencode-review.integration.py`가 유일하게 허용하는 패킷은 `evidence/detached-S6YcvUEW/packet.json` 합성 fixture다.

```bash
umask 077
R=$(mktemp -d /tmp/vh-opencode-check-XXXXXXXX) || exit 1
mkdir -m700 "$R/logs" "$R/home" "$R/tmp"
D=evidence/detached-S6YcvUEW
# HOST는 확인한 OpenCode 실행 파일의 절대 경로. 일반 사용자로 실행한다 (sudo 금지).
env -i PATH="$(dirname "$(command -v node)"):/usr/sbin:/usr/bin:/bin" HOME="$R/home" TMPDIR="$R/tmp" PYTHONDONTWRITEBYTECODE=1 \
  unshare --user --map-root-user --net --mount --fork bash -c 'ip link set lo up; exec python3 "$@"' _ \
  test/opencode-review.integration.py "$HOST" "$PWD" "$D/packet.json" "$(<"$D/export.stderr")" "$R/logs"
```

`logs`에는 복사된 host와 합성 실험 결과가 남는다. 이 launcher를 원본 프로젝트 또는 사용자 프로필을 실행하는 도구로 재사용하지 않는다.
