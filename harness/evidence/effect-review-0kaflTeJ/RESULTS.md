# R 첫 단계 — 중단 효과의 읽기 전용 진단

[사용자 판단표](../../INVESTIGATION.md) · [방향과 후속 단위](../../PRODUCT_DIRECTION.md) · [직전 기준선](../platform-WAUY6E/RESULTS.md)

두 기존 진단 CLI가 과거 결과 기록, 효과 불명, 근거 부족을 `effectReview.{state,basis,recoveryAuthority}`로 구분한다. 저장 형식·시도/예산·모델 도구는 바꾸지 않았다. 새 classifier도 local profile의 모듈 지문에 포함한다. 이전 실행 중인 profile을 교체하거나 승인 지문을 자동 갱신하지 않는다. 출력 키를 엄격하게 검사하는 소비자는 추가 필드를 검토해야 한다.

|실행한 방법|ACTUAL_PASS|
|---|---|
|`npm run typecheck`, 별도 dist에서 `npm run build` 후 바이트 비교|둘 다 통과|
|진단 두 suite (`targeted.tap`)|41/41|
|`npm test` (concurrency 2)|432/432|
|`npm run test:docker` (명시적 rootless Docker, 기존 고정 image)|32/32|
|`npm run test:pi` (Pi 1.4.0, loopback provider)|40/40|
|패키지 추출·로컬 runtime deps staging 후 `test/pilot-release.integration.py`|17/17|

진단 표적 suite는 일반 suite와 겹친다. 각 최종 TAP의 fail/cancel/skip/todo 0. 분리한 HOME/user/mount/net namespace는 테스트 장치이지 제품 격리 보장이 아니다.

**구별한 실제 사례:** 결과 저장 직후 `finished` 출판 실패 → 과거 PASS가 있어도 `RUN_NOT_SETTLED`; Docker commit 응답 유실 → 이름으로 image를 채택하지 않고 BUSY 유지; controller SIGKILL 뒤 watchdog의 runner exit 122 → 정지 관측만 있고 정산된 Gate 결과는 아님. Pi SIGKILL 뒤 남은 수정 예약·lease, 결과 파일 없음 → `ACTIVE_MUTATION_NO_RESULT`; 파일 저장 뒤 task reference 출판 실패 → `MUTATION_RESULT_NOT_COMMITTED`. 정상 Docker PASS와 재계산한 journal 지문이 서로 다른 archive를 가리키면 `INSUFFICIENT_RECORDS`, `--backend-check`도 daemon 호출 전 거부. 과거 결과가 없다는 사실은 미실행 증거가 아니다. `recoveryAuthority: NONE`은 모든 상태에 공통이다.

**정적 대조:** `checks.json`에 시작 257파일 바이트 비교와 의도한 기존 변경 19개를 기록했다. 새 제품 파일은 `src/effect-review.ts`와 컴파일한 `dist/src/effect-review.js`. tarball 63개 regular member의 현재 파일 바이트와 npm integrity 일치. 과거 패키지·보고서·lockfile 보존. `SHA256SUMS`는 이 디렉터리 바이트의 정적 지문이다. 직접 수행한 suite·패키지 검증이지 독립 검토나 공급망 인증은 아니다.

**수집 도구 오류:** pilot 스크립트는 stdout JSON을 쓰므로 종료 후 `summary.json` 경로 확인은 실패했다. 저장된 stdout(`pilot.json`)에서 성공과 17건을 확인했다. 로컬 npm의 pack JSON이 배열이라는 첫 checker 가정도 `KeyError: 0`로 실패했고, 실제 package name 키로 다시 읽어 전체 member를 비교했다. 두 오류 때문에 제품·테스트·기준을 변경하지 않았다.

**NOT_RUN:** 운영 프로젝트/계정, 유료 모델, registry 설치·배포, 자동 recovery, 전체 효과 부재 증명, 독립 agent review, 비용·생산성 비교. 현 단계는 읽기 전용 조사이며 task 완료 또는 안전한 재실행을 증명하지 않는다.
