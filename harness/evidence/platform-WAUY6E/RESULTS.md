# 플랫폼 검토 적용 결과 — 기준선과 비교

이번 결정을 읽는 순서: [제품 방향·목표 구조·로드맵](../../PRODUCT_DIRECTION.md) → [근거별 비교/Gap 판단](../../PLATFORM_REVIEW.md) → [현행 기능](../../README.md). **제품 목표를 바꾼 것이지 전체 설계를 구현한 것이 아니다.**

|방법|§26 보존 기록|이번에 실제 수행한 결과|
|---|---|---|
|TypeScript `npm run typecheck` / `npm run build`|PASS|ACTUAL_PASS / ACTUAL_PASS. 별도 출력에 빌드, 변경된 `dist/src/cli.js`만 반영하고 전체 dist 대조|
|`npm test` (worker 2)|425/425|**428/428 ACTUAL_PASS**, 새 compiled CLI 3경우 포함|
|`npm run test:docker`|31/31|**31/31 ACTUAL_PASS**, 기존 rootless endpoint와 pinned image|
|`npm run test:pi`|40/40|**40/40 ACTUAL_PASS**, 실제 전용 CLI 1.4.0 + loopback provider|
|추출 npm 패키지 pilot|17개 조건 통과|**17/17 ACTUAL_PASS**, 자동 테스트 PTY는 인간 인증 아님|
|`npm pack --ignore-scripts`, bytes 비교|당시 tarball 보존|62 regular members, repo와 일치, npm integrity 확인. 로컬 deps 5개 staging. registry install/publish는 NOT_RUN|

최종 TAP fail/cancel/skip/todo 모두 0. 원본 HOME을 read-only로 마운트하고 별도 HOME·user/mount/net namespace·loopback에서 검증했다. 이는 테스트 장치이지 제품 sandbox가 아니다. 패키지 (원본 보관: `veyrix-harness-0.1.0.tgz`)와 `tests.tap`, `docker.tap`, `pi.tap`, `pilot.json`은 이번 결과, §26 증거는 이전 결과다. 범위가 다른 두 suite를 합쳐 제품 가치 지표로 쓰지 않는다.

**구현 파일:** `src/cli.ts`가 기존 `executionBlockReason` 결과를 inspect JSON에만 투영, `test/cli.test.ts`에서 필수 통제 우선 거부·신뢰 거부·정적 차단 부재여도 미승인 거부 확인. `dist/src/cli.js`는 빌드 산출물. `package.json` 배포 설명과 가이드 포함 목록, `README.md`/`USER_HANDOFF.md`/`EXECUTION_PROGRESS.md` 안내 갱신. `PRODUCT_DIRECTION.md`, `PLATFORM_REVIEW.md` 추가. dispatch 권한·record schema·계약 digest 계산·모델 tool·Gate 최소 조건 변경 없음. CLI 모듈 bytes 자체가 `local-profile.ts`의 지문에 포함되므로 **이전 승인/활성 세션의 profile 일치까지 보증하지 않는다**. 운영 중인 세션에서 바이너리를 교체하지 말고 pinned 구버전을 유지하거나 새 계약·admission을 검토한다. lock/예산/지문을 자동 갱신하지 않는다. 임의 JSON 출력 키를 엄격하게 제한한 외부 inspect reader는 추가 필드 호환 확인 필요.

**보존:** 비-Git 트리에서 시작 hash 대조. 역사 9문서·lockfile·기존 evidence와 보고서를 수정하지 않았다. 다른 작성자의 독점권은 추정하지 않았고 Git 이력 생성·checkout·형제 Veyrix 수정·Pi 전역 설정 변경은 하지 않았다. 임시 backup/검증 로그 `/tmp/vh-platform-WAUY6E`는 영구 보존이 아니다. `SHA256SUMS`는 이 디렉터리의 선택 결과에 대한 정적 체크섬이지 인증 서명이 아니다.

**NOT_RUN:** 유료 모델 비교, 원본 프로젝트 실행, 경쟁 제품별 고객 성과 시험, 독립 agent review, enterprise/remote 경계. 별도 lint script 없음. TypeScript/테스트/패키지 정적 대조가 이를 대체한다고 주장하지 않는다. 다음 투자 결정과 실제 계정 권한은 제품 방향 문서의 단계표·평가 프로토콜을 따른다.
