# 평소 CLI에서 편집하고 종료할 때 검증하기

`veyrix2 harness work`는 개인용 Linux/Bash 프로젝트에서 **편집 사본 → 승인된 원본 파일 → 같은 프로젝트의 테스트**를 연결한다. 예전 [상태 조회](HOST_LINK.md)나 [후보 파일 전달](SECOND_HOST.md)과 달리, 이 경로에서는 별도 Pi 세션에 변경을 다시 입력할 필요가 없다. 검증 시점은 매 도구 호출이 아니라 **CLI가 정상 종료한 뒤**다.

## 첫 등록 (작업마다 한 번)

1. 원본 대신 수정 권한이 있는 작업 복사본으로 시작한다. Node 24.15.0, Bash 4 이상, 추적할 파일이 있는 지원 Git 인덱스, 고정 로컬 Docker 데몬/이미지 및 `PATH`에 신뢰하는 호스트 CLI가 필요하다. 통합 설치물은 `veyrix2`만 제공한다. 독립 개발 빌드는 `veyrix2 harness` 대신 `node /절대경로/harness/dist/src/cli.js`로 실행할 수 있다.
2. 프로젝트 `.veyrix-harness/config.json`을 검토한다. 기존 설정을 덮어쓰지 않는다. Node 내장 테스트가 있는 작은 프로젝트라면 다음 명령이 **설정 후보를 stdout에만 출력**한다. 자리표시자는 실제 경로, 이름, 소켓·데몬 ID로 바꾼다.

   ```bash
   veyrix2 harness work config --id demo --scope src/add.mjs --test test/add.test.mjs \
     --leaf 'adds two numbers' --docker-client /absolute/path/to/docker \
     --docker-socket /absolute/path/to/docker.sock --daemon-id SELECTED_DAEMON_ID
   ```

   `--leaf`는 실제 필수 테스트 이름, `--inputs`는 Gate에서 추가로 읽을 파일들, `--context`는 작업방에도 보여 줄 문맥 파일들을 설정에 포함시킨다. 생성기는 테스트 파일의 현재 바이트를 고정하며, 소스의 런타임 의존성을 추론하지 않는다. 테스트와 실행 입력, 이미지, Gate 범위가 적절할 때만 운영자가 `trustedProjectCode`를 `true`로 설정하고 설치한다. 기존 프로젝트의 필수 제어를 제거해 통과시키지 않는다. Docker 이미지를 가져오거나 빌드하지 않는다.
3. 프로젝트 루트의 대화형 Bash에서 새 작업을 등록한다. `PROFILE_PARENT`는 **프로젝트 및 state 바깥의 본인 전용(0700) 디렉터리**다. `add-01` 프로필은 아직 없어야 한다. 다음 예는 `src/add.mjs`만 수정 가능하고 테스트는 문맥으로만 읽힌다.

   ```bash
   veyrix2 harness work init --id add-01 --goal '덧셈 오류 수정' \
     --profile "$PROFILE_PARENT/add-01" \
     --scope src/add.mjs --context test/add.test.mjs
   ```

   후보 실행 파일의 **절대 경로와 지문**, 사본에 포함할 파일, 원본 자동 쓰기, *모든* Gate 및 누적 한도를 확인한 후 승인한다. `--hosts codex,pi`처럼 제한할 수 있다. 생략하면 설치된 네 이름 중 탐지된 것만 등록한다. 승인 취소·불완전 등록 후 기존 디렉터리를 재사용해 이어가지 않는다.
4. 같은 셸에서 아래처럼 사용한다. 다른 Bash에서는 다시 source한다. 전역 셸 설정, 신뢰 목록, 인증, 기존 프로젝트 설정을 몰래 바꾸지 않는다.

   ```bash
   source "$PROFILE_PARENT/add-01/activate.bash"
   codex   # 또는 등록한 claude / pi / opencode
   ```

   **정확한 프로젝트 루트 + 인자 없는 이름**만 관리한다. 작업방 경로와 자동 반영 안내가 뜬 것을 확인하고 호스트에서 평소처럼 요청한 뒤 정상 종료한다. 등록한 루트에서 인자를 주면 거절한다. 기존 동명 alias/함수와 충돌하면 활성화하지 않는다. 다른 디렉터리, `command codex`, GUI 등은 관리되지 않는다. 여러 프로젝트의 스크립트를 한 Bash에서 source할 수 있다. 같은 루트·호스트면 가장 최근 등록이 선택된다.

## 종료 후 판단

- 변경 없음: `NO_OBSERVED_EDIT`, Gate **미실행**. 변경 있음: 고정한 원본과 반환 목록/바이트를 대조하고, 승인된 경로별로 쓰기를 기록한 뒤 모든 Gate를 시도한다. 관측 입력과 Docker가 실제 사용한 manifest가 일치해야 결과를 연결한다. 출력되는 Gate별 `ACTUAL_PASS` / `ACTUAL_FAIL`과 evidence ID를 확인한다. PASS는 목표 달성 판정이 아니다.
- 호스트 오류 종료, 문맥 변경, 추가/누락/링크 파일, 원본 drift 등은 가져오지 않는다. **검증 실패나 적용 도중 중단되면 이미 쓴 원본은 자동 복구하지 않는다.** 여러 파일은 하나의 트랜잭션이 아니다. 차단되면 뒤 Gate가 실행되지 않을 수 있다. 예산·기존 승인을 초기화하거나 불명 효과를 재시도하지 않는다.
- private profile에 세션 작업방과 정상 정산 경로의 `<session-id>.json` 요약을 남긴다. 강제 종료 시 요약은 없을 수 있다. `veyrix2 harness task status --id add-01` / `veyrix2 harness task handoff --id add-01`로 같은 workspace/state의 작업 기록을 확인하고 원본 diff를 직접 검토한다. 새로운 전송이나 모델 호출은 아니다. 사본은 코드일 수 있으므로 보관 위치와 보존 기간을 직접 관리한다.

### 수정 전후 테스트 기록만 비교하기

`node tools/gate-history.mjs "$WORKSPACE" "$STATE_DIR" "$TASK_ID" "$CONTRACT_DIGEST"`는 같은 v2 계약에서 참조한 완료된 검증 기록을 작업 기록에 추가된 순서대로 표시한다. 계약 지문은 원래 승인한 작업에서 보관한 값을 사용한다. 각 행에는 Gate와 증거 ID, 결과, 사유 코드, 통과·실패·생략 등의 테스트 개수가 있다. 검증 결과가 없으면 빈 목록이며, 호스트 로그인 실패나 no-op을 실패/성공 테스트로 꾸며 넣지 않는다. 시험 입력·소스·로그 본문·모델 대화는 출력하지 않는다. 여러 Gate의 숫자를 합산해 작업 완료로 판정하지 않으며, 현재 파일을 재검증하거나 실제 사용 모델을 인증하지 않는다. 종료 코드 0은 이력을 읽었다는 뜻이며 그 안에 `ACTUAL_FAIL`도 있을 수 있다.

## 지원 경계

사본에는 승인한 **기존 UTF-8 일반 파일만** 들어간다(최대 64개, 각각 64 KiB, 전체 2 MiB). 새 파일·삭제·이름 변경, 프로젝트 전체 복제, 임의 테스트 명령/언어, 자동 Git 병합은 지원하지 않는다. 작업방에 호스트가 자체 파일을 남겨도 추가 파일로 보아 차단한다. v2 입력 관측과 고정된 named test Gate가 필요하다. 관리 메타데이터가 있는 프로젝트는 이 프로필의 대상이 아니다. workspace 및 코딩 경로 제한은 [PI_CODING.md](PI_CODING.md) 참고.

**작업방은 보안 샌드박스가 아니다.** 제품은 호스트 프로세스를 사용자 권한과 통상 환경으로 실행한다. 셸, 절대 경로, 플러그인, 부모 디렉터리 접근, 대화 기록, 인증 및 provider 전송/비용을 가로채지 않는다. 허용 지정은 Harness가 *가져오는* 파일에 관한 것이지, 같은 UID의 호스트가 따로 읽거나 쓰지 못한다는 보증이 아니다. 코드와 문맥을 사용 중인 provider에 전달해도 되는지 먼저 확인한다. 보안상 강제 격리가 필요하면 이 경로만으로는 부족하다. 원본 수정 권한이 없는 제안 작업은 기존 후보 전달 경로를 사용한다.

개발 회귀: `bash test/run-work-session.sh`는 합성 편집기와 실제 Bash·Docker를, `bash test/run-work-clients.sh [claude|codex|opencode|pi]`는 고정 RG-01과 로컬 응답기로 실제 네 CLI의 편집 기계를 검사한다. 테스트 진입 shim은 격리/입력 자동화 전용이며 제품에 설치되지 않는다. 실제 계정·과금·독립 문제 해결·임의 프로젝트 사용성은 이 검사의 대상이 아니다.
