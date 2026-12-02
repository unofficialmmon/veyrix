# 원본 없이 과거 검토 자료 읽기 — detached review v1

[사용법](../../DETACHED_REVIEW.md) · 패킷 예시 (원본 보관: `packet.json`) · 수신 결과 JSON (원본 보관: `detached.stdout`) · [직전 체크포인트](../document-vX1eQKNP/RESULTS.md)

실제 추출한 npm 패키지 CLI와 일회용 고객 공지 task를 사용했다. 두 Gate가 같은 정정본을 검사한 뒤 별도 exporter에서 현재 입력을 새로 관찰하고 패킷을 출력했다. 수신 프로세스는 다른 디렉터리, 빈 별도 HOME, Node `--permission --allow-fs-read=<추출 패키지>`에서 실행했다. 같은 조건의 음성 probe가 원본 workspace 및 state root의 디렉터리 읽기 모두 `ERR_ACCESS_DENIED`임을 확인했다. 수신자는 명시적으로 연 비공개 패킷 fd만으로 공지 파일 지문·두 Gate의 evidence ID·수용 조건 ID를 확인했다. 원본 파일의 현재 상태나 evidence 내용을 재검사하지 않았다. Node permission과 namespace는 검증용 장치이지 제품 수준의 격리 보장이 아니다.

- 정상 입출력: `task export-review`의 stderr pin = 패킷 바이트 SHA-256. `review-handoff --expect`가 동일 기대값으로 기록을 표시. 실행 권한 `NONE`, 출처 `NOT_AUTHENTICATED`, 현재 입력 `NOT_OBSERVED`, 완료 `UNAVAILABLE`.
- 거부: 다른 기대값·공개 파일·내용 drift·pending task 또는 workspace barrier·읽기 변화·필수 파일 미지정. 구문/버전/키/한도·일부 관계 검사에서 재계산한 pin도 잘못된 패킷을 유효하게 만들지 않음. 로컬 pending Gate를 run ID로 바꾸거나 실행/복구하지 않는다. 모든 위협에 대한 인증이 아니다. 공격자가 정상 형식의 패킷과 pin을 함께 바꾸면 신뢰할 독립 기준이 없다.
- 출력은 새 버전의 독립 패킷이며 기존 handoff JSON이나 task 기록은 import하지 않는다. 코드 변경은 프로필 모듈 지문에 반영되므로 진행 중인 pinned 세션을 몰래 업그레이드/재승인하지 않는다. 새 호스트 어댑터나 egress, registry 배포 없음.

|검증|결과|
|---|---|
|구현 전 새 CLI 거부 경로 회귀|의도한 ACTUAL_FAIL 1 (`red.tap`; 기존 CLI는 전용 오류 계약 없음)|
|타입 검사·staged build / dist 대조|ACTUAL_PASS / ACTUAL_PASS|
|일반 `npm test`, concurrency 2|ACTUAL_PASS **455/455**|
|실제 rootless Docker / 실제 Pi 1.4.0 + loopback|ACTUAL_PASS **32/32**, **40/40**|
|같은 추출 패키지: 코딩 pilot / 문서 QA + 분리 검토|ACTUAL_PASS **17/17**, **16/16** (기존 문서 10 + 신규 6)|

최종 TAP fail/cancel/skip/todo 모두 0. TypeScript로 dist 생성. `comparison.json`: 시작 312파일 중 의도한 기존 파일 13개만 바이트 변경, tarball regular member 73개 대조 및 npm integrity 확인. 실험 중 기존 smoke/유료 모델·원본 프로젝트 실행 없음. `/tmp/vh-detached-S6YcvUEW`의 일부 기록을 이곳에 보존했다. `SHA256SUMS`와 같이 보관한 예시 pin은 보존 바이트의 일관성 검사이지 별도의 신뢰 채널이나 인증 서명이 아니다.

**NOT_RUN:** 두 번째 실제 agent host, 원격 전달, 원격 사용자 인증, 작업 재개/복구, 독립 agent review, 실제 고객 도입·생산성 비교. 다음은 읽기/제안만 할 두 번째 host의 지원 가능한 버전·frontend·권한 경계를 좁혀 시험하는 단계다.
