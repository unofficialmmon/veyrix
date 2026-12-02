# microservice: 로컬 사본 회귀 실험

일반 `auto.mjs`가 임의 Maven 프로젝트를 신뢰하도록 바꾸지 않는다. 이 **저장소 전용 운영자 실험**은 Claude 실행/모델 전송, 원본 수정, TaskStore 승인·완료와 독립적이다. 실행 자체가 필요할 때만 사용한다. `source activate.bash && claude`에 자동 연결된 기능이 아니다.

* 현재 `~/development/private/microservice`의 **추적된 작업 트리 바이트**를 읽는다(HEAD로 되돌리지 않음). 선택 소스와 기존 `workspace-web/node_modules`의 파일 및 `.bin` 링크를 해시하고 종료 후 원본을 다시 관찰한다. 공개 형식의 추적된 `.env.example`은 레이아웃 검사 입력이다. 실제 `.env`, `.git` 이력, 호스트 설정, 사용자 계정, 개인 DB, 원래 `target`/`dist`는 VM으로 복사하지 않는다. `archive`는 문서/링크·존재 검사에 필요한 일부만 포함한다. 사본 레이아웃 검사이지 원본 전체에 대한 검사가 아니다.
* 준비 시 로컬 rootless daemon의 ID를 확인하고 **기존** PostgreSQL 16 Alpine/Ryuk 이미지 두 개를 `image save`한다. pull/build/prune 없음. JDK 21, Maven 3.9.16, 로컬 Maven artifact 캐시(JAR/POM/metadata), Python, Node 24/npm, Docker 실행 파일, WSL2 커널·모듈을 사용한다. 개인 Maven 설정/인증을 복사하지 않는다. 로컬 artifact 캐시도 비공개 입력이므로 신뢰할 수 있는 프로젝트에서만 사용한다.
* 검증 VM에는 가상 NIC·공유 파일시스템·호스트 소켓이 없다. 입력은 별도 ext4 작업 디스크, 루트는 snapshot. VM **내부** Docker 소켓/bridge와 일회용 합성 DB는 Java 통합 테스트용이다. 게스트 테스트 코드는 게스트를 제어할 수 있다. 보고서는 적대적 게스트에 대한 독립 증명이 아니다. 호스트가 운영 중인 DB/서비스를 검사하지 않는다.
* CI workflow SHA-256이 달라지면 중단한다. Python 레이아웃/도구 테스트, Web format/Vitest/production build, 40초 clock preflight, Java 7모듈 전체 `clean verify`(오프라인), 별도 Surefire 종료 진단을 구분한다. 선행 clock 검사나 격리 Docker 준비 실패 시 Maven으로 넘어가지 않는다. 빨간 항목이 있어도 독립 항목 결과는 보존한다. 패키지 설치 금지 때문에 `npm ci`는 `NOT_RUN`; 기존 의존성을 사용한 회귀이고 CI 설치 재현이 아니다.

## 실행 (선택, 소스 체크아웃에서만)

`python3 -I tools/micro-vm-base.py --help`와 `python3 -I tools/micro-copy.py --help`로 준비/실행 인자를 확인한다. 새 전용 비공개 디렉터리를 `~/.local/state` 아래 만들고, 현재 사용을 승인한 커널, Docker 경로, 소켓·daemon ID로 appliance를 한 번 준비한다. **기존 파일을 덮어쓰지 않는다.** 출력된 manifest pin과 내용·자원 범위를 검토한 뒤:

```bash
python3 -I tools/micro-copy.py "$HOME/development/private/microservice" \
  "$PRIVATE/appliance" "$REVIEWED_APPLIANCE_SHA256" "$PRIVATE/new-run"
```

원본 작업 트리에 새 미추적 활성 소스가 생기면 자동 포함하거나 누락시키지 않고 `UNTRACKED_ACTIVE_INPUT`으로 멈춘다. 이전 회차를 **그 당시의 바이트로만** 진단하려면 새 실행 경로와 `--historical-snapshot PRIOR_PRIVATE_RUN REVIEWED_INPUT_SHA256`을 명시할 수 있다. 이 모드는 원본 대신 기록된 사본의 파일·모드·의존성 링크를 재비교한다. 원본 현재 상태는 `UNKNOWN`이고 이전 승인을 승계하지 않는다.

KVM, 2 vCPU, 4.5 GiB 게스트 RAM, 여러 GiB 여유 디스크 및 최대 45분 필요. `result.json`은 게스트 정상 종료·보고서 및 입력 재비교 뒤에만 작성한다. `report.json`은 항목별 결과, `*.log`는 원문이다. 중단/기반 오류에서 `result.json`이 없으면 PASS로 간주하지 않는다. raw 디스크·로그·입력 목록은 사설 코드와 테스트 데이터를 포함하므로 공유하지 않는다. 자동 재시도/정리, 설치, 원본 반영, 운영 E2E는 없다.
