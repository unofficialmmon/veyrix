# 세션 밖에서 검토 기록 읽기

`task export-review`는 한 시점에 준비된 로컬 인계 보고서에서 **과거 검사 결과를 식별할 최소 metadata**만 출력한다. `review-handoff`는 설치된 Harness와 그 패킷, 미리 확보한 SHA-256만 있으면 된다. 수신 측에 원본 프로젝트·상태 저장소·Pi·Docker·계정은 필요하지 않다. 작업 재개, 파일 발행, 다른 host에 권한을 넘기는 명령은 아니다.

### 1. 송신: 검토 가능한 작업에서만 출력

설치된 CLI에서 `veyrix2 harness review-handoff --help`로 이 안내를 열 수 있다. [문서 QA](DOCUMENT_QA.md) 실습(`veyrix2 harness pilot document-qa`)에서 공지만 정정하고 두 Gate가 통과한 **직후**, 같은 Bash에서 실행한다. `W`, `S`는 실습에서 정한 workspace와 state-dir이다. 승인된 경로의 현재 입력 관찰이 필요하므로 `--current-inputs observe`를 명시해야 한다.

```bash
umask 077
OUT=$(mktemp -d) || exit 1
veyrix2 harness task export-review --workspace "$W" --state-dir "$S" \
  --id customer-notice --current-inputs observe >"$OUT/packet.json" 2>"$OUT/sender-pin" || exit 1
```

성공 시 stdout은 단일 UTF-8 JSON + LF, stderr는 정확한 파일 바이트의 `sha256:…` 한 줄이다. 검토 조건 미충족은 exit 2이며 패킷을 출력하지 않는다. 패킷 쓰기에 실패하면 성공 지문을 출력하지 않는다. 지문 쓰기에 실패해도 exit 2다. 출력 오류 시 파일에 일부 또는 전체 바이트가 남을 수 있으므로 두 출력 모두 사용하지 않는다. 성공은 출력 스트림에 썼다는 뜻이지 디스크 영구 보존이나 전송 완료 증명은 아니다. 기존 파일로 리다이렉트하면 shell이 먼저 잘라내므로 반드시 새 비공개 경로를 쓴다. active 예약·잠금·세션·불일치 읽기, 최신 Gate 실패·누락, 다른 바이트의 PASS 또는 현재 drift이면 내보낼 수 없다. 로컬 handoff가 준비돼도 공통으로 식별된 **수정 선언 범위 내 필수 파일**이 없으면 v1 대상이 아니다. 중단된 작업은 원래의 `task handoff` / `diagnose`에서 조사한다.

별도 리뷰어의 구조화된 의견을 **실행하지 않고** 이 패킷의 기준·Gate·파일과 대조하려면 [두 번째 host 시험 및 `review-suggestion`](SECOND_HOST.md)을 참조한다.

### 2. 수신: 폴더 탐색 없이 한 파일만 읽기

같은 사용자가 관리하는 별도 로컬 폴더에 `packet.json`을 비공개 일반 파일(예: `0600`)로 두고, **신뢰하는 송신 결과에서 따로 보관한 pin**을 사용한다. 보낸 쪽의 경로나 현재 파일을 읽어 다시 pin을 계산할 필요가 없다. 수신한 패킷에서 방금 계산한 지문을 기대값으로 주면 바꿔치기 검사의 의미가 없다. 파일과 pin을 같이 바꿀 수 있다면 방어하지 못한다. 자동 전송이나 서명·신원 인증은 제공하지 않는다.

```bash
veyrix2 harness review-handoff --expect "$EXPECTED_PIN" < packet.json
```

수신자는 stdin에 리다이렉트한 본인 소유 비공개 일반 파일만 읽는다(최대 128 KiB, 파이프·TTY 불가). 다른 workspace/state/계정 입력은 받지 않는다. 패킷 안의 경로는 **표시용 이름**이고 열거나 실행하지 않는다. 지문, 형식, 필수 필드, 중복·교차 참조를 검사하고 exit 0이면 보고서를 반환한다. 읽기 실패·형식 위반·버전 불명·pin 불일치는 exit 2다. pretty print, 개행 수정도 pin을 바꾼다.

|확인할 수 있는 기록|의도적으로 포함하지 않거나 확인할 수 없는 것|
|---|---|
|task·contract·plan·handoff 식별자와 지문, 사용 시도/최대 횟수, 당시 stop 기록|승인 토큰, 남은 실행 권한, 전체 사용량·비용|
|Gate ID별 당시 PASS·named test 충족·evidence ID, criterion ID → Gate ID, 주장 문자열의 SHA-256|목표·주장 자유문장, 실제 테스트 본문·의미, 원본 evidence 재검증|
|공통 Gate 입력 복사본의 지문, 수정 선언 범위 내 필수 파일의 상대 경로·당시 바이트 지문|소스·로그·대화·절대 경로, 파일의 현재 상태, 배포 산출물 자체|

경로·ID·해시도 민감한 정보일 수 있다. 비밀탐지나 비식별화를 보증하지 않으므로 공유 전 metadata를 검토한다. v1의 파일명은 보수적인 ASCII 상대 경로 부분집합이다. 지원하지 않는 이름은 조용히 생략하지 않고 거부한다. 형식 오류나 결측이 없는 것은 **출처나 사실의 증명**이 아니다. 수신 결과는 `origin: NOT_AUTHENTICATED`, `evidenceRecheck: NOT_RUN`, `currentInputs: NOT_OBSERVED`, `executionAuthority: NONE`, `completion: UNAVAILABLE`이다.
