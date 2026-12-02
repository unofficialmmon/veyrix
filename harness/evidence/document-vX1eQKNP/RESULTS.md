# 고객 공지 문서 QA: 두 번째 산출물 유형을 실제 패키지 CLI에서 검증

검토할 최종 공지 (원본 보관: `reviewed-customer.md`) · 인계 보고서 JSON (원본 보관: `review.stdout`) · [재현 가이드](../../DOCUMENT_QA.md) · [직전 기준선](../pending-links-NT9nBgio/RESULTS.md)

|단계|실행한 결과|
|---|---|
|문서 초안|`window`와 `impact` 각각 ACTUAL_FAIL / TEST_FAILURE. UTC→서울 월 경계 오류 및 내보내기 상태 오류. 두 Gate는 동일한 초안 바이트 `sha256:f9c27ecc83fffb7c7299683869f930605a29e993ad400e501931f85e6210cad3`를 검사|
|문서 정정|배포한 패치를 일회용 workspace에 적용. Git diff 경로 1개(`notice/customer.md`), 검사 파일/기준 JSON/config는 바이트 동일|
|같은 task·Gate 재검증|두 Gate ACTUAL_PASS. 각 참조된 Gate의 materialized 파일 SHA-256 `2ad18b721efb38c66f2affd3093df35d131c00efe90d8fe488ac3e958f44053c`. 별도 보관한 최종 공지와 일치. 두 주장에 최신 PASS; `REVIEW_INPUTS_AVAILABLE`, `claimTruth: NOT_ESTABLISHED`, `completion: UNAVAILABLE`|
|최종 인계 이후 결함 주입|문서에 개행 추가 → `CURRENT_INPUTS_DIFFER`, 과거 지문 불변. 사실 원본에 개행 추가 → `TEST_INPUTS_CHANGED`, Gate 미실행, Docker journal 미생성. 새 차단 결과의 파일 지문은 null, 옛 PASS 대입 없음|

**구현 경계:** `handoff`가 이미 읽은 최신 참조 manifest에서 승인된 필수 입력·수정 선언 범위 교집합만 투영한다. 새 필드 `gates[].scopedRequiredFiles`는 문서뿐 아니라 코드에도 동일하다. 원문·추가 읽기 권한·도메인별 실행기·동적 plugin·저장 형식 변경은 없다. 엄격한 JSON 소비자는 추가 필드를 확인해야 한다. 컴파일된 모듈이 바뀌므로 기존 profile 지문/세션의 자동 갱신은 하지 않는다. 파일 지문은 *검사에 전달된 입력*을 식별하며 최종 공지가 서비스 사실 전체와 일치한다거나 발행됐다는 뜻은 아니다.

**검증 방법:** 구현 전 자료 누락 회귀 2/2 ACTUAL_FAIL (`red.tap`). TypeScript 검사 및 별도 디렉터리 빌드 후 dist 비교 ACTUAL_PASS. 최종 일반 **439/439**(worker 2), Docker **32/32**, Pi CLI 1.4.0 + loopback provider **40/40**. fail/cancel/skip/todo 모두 0. 추출한 같은 npm tarball로 기존 코딩 pilot **17/17**, 새 문서 QA **10/10**. 새 사례는 소스 트리의 빌드에서도 통과. 승인 PTY는 시험 자동화이지 인간 인증이 아니다. 별도 HOME/user/mount/net namespace, 기존 rootless Docker endpoint와 고정 image, 로컬 runtime deps만 사용했다. npm tarball 71개 regular member 바이트 및 integrity 확인. 시작 285파일 중 예상된 기존 파일 10개만 변경. 이전 evidence·lockfile·역사 문서 보존. 체크섬은 정적 지문이다.

**NOT_RUN / 미입증:** 실제 고객/서비스에 대한 사실 조사, 공지 발행, 유료 모델·AI 문서 작성 성능·생산성 비교, 다른 실행 host, 독립 agent review, registry 설치·배포. 사실은 fixture로 고정했고 수정은 알려진 패치다. 검사 범위 밖 문장·가독성·모순은 별도 검토한다. 범용 pack 계약이나 플랫폼 전체의 완성을 주장하지 않는다.
