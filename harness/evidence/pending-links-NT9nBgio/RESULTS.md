# 미해결 예약에서 로컬 진단으로

[사용법](../../USER_HANDOFF.md) · [출판 경계와 차기 계약 후보](../../INVESTIGATION.md) · [직전 체크포인트](../effect-review-0kaflTeJ/RESULTS.md)

`task handoff`의 `pendingInvestigation.{basis,target}`은 같은 workspace/state root에서 사람이 별도로 조회할 진단을 안내한다. 기본 handoff의 파일/서비스 읽기 범위를 넓히지 않았다. 저장된 task 형식, 모델 도구, 누계, 권한, 성공 기준은 그대로다. 이 필드는 실행 명령이나 권한 토큰이 아니며, 보고서 digest에 포함된다. 출력 키를 엄격히 제한한 기존 소비자는 추가 필드를 검토해야 한다. 모듈 바이트가 바뀌므로 진행 중인 pinned local session을 업그레이드하거나 승인을 자동 갱신하지 않는다.

- **파일:** active 수정 예약에 직접 결합한 `(taskId, operationId)`만 표시. 실제 Pi 사망 후 예약/lease 상태에서 이 쌍으로 기존 진단을 열었다. 별도 fixture에서는 결과 파일이 손상돼도 인계는 조회 대상을 표시하고, 실제 `task diagnose`는 `INVALID`와 exit 2를 반환했다. 전후 상태 트리 동일. 읽기 중 stop 기록이 변하면 예약이 보여도 대상은 null.
- **Gate:** 실제 Docker 실행 도중 CLI를 중단하면 task에 예약만 있고 verifier run 참조가 없다. 현재 실행 중인 runner를 별도로 관찰해도 handoff는 `GATE_RUN_NOT_BOUND`. 동일 UUID의 loose run·이전 PASS·잠금으로도 연결하지 않는 음성 사례 포함.
- **추가 출판 경계 시험:** 실제 로컬 task/verifier 경로에서 테스트 전용 저장 실패를 주입했다. ① task 예약 출판 직후 응답 유실: run 0개 ② 실제 native Gate PASS 후 task 참조 출판 실패: 별도 run 1개. 둘 다 task 시도 1회와 잠금 유지, handoff는 참조·복구 권한을 생성하지 않았다. 새 양측 바인딩 형식은 **설계 후보**이지 구현 결과가 아니다.

|방법|결과|
|---|---|
|구현 전 표적 회귀|의도한 ACTUAL_FAIL 2/2 (`pendingInvestigation` 없음), `red.tap` 보존|
|구현 후 표적 suite / 추가 fault 시험|ACTUAL_PASS 60/60 및 2/2; 일반 suite와 중복|
|typecheck / 별도 출력에 빌드 후 dist 비교|ACTUAL_PASS / ACTUAL_PASS|
|일반 `npm test` (worker 2)|ACTUAL_PASS **437/437**|
|실제 고정 Docker / 전용 Pi 1.4.0 + loopback provider|ACTUAL_PASS **32/32**, **40/40**|
|신규 npm tarball 추출 + 로컬 deps staging + Docker pilot|ACTUAL_PASS **17/17**|

최종 suite fail/cancel/skip/todo 0. 기존 Docker endpoint와 image만 사용. 원본 HOME read-only, disposable HOME, user/mount/net namespace와 loopback은 시험 환경이지 제품 보장이 아니다. `checks.json`: 시작 파일 271개 중 의도한 12개만 바이트 변경. 이전 evidence 보존. tarball regular member 63개 바이트·npm integrity 비교. `SHA256SUMS`는 선택 파일의 정적 지문이다. 외부 배포, 원본 프로젝트, 실제 계정·유료 모델, 다른 host, registry install, 독립 agent review는 NOT_RUN. 사용자 재시험은 필요하지 않다.
