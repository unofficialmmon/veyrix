# 로드맵 교차 검증: PASS와 유용한 결함 발견은 다르다

[전체 단계별 판정](../../ROADMAP_CHECKPOINT.md) · 패키지 (원본 보관: `veyrix-harness-0.1.0.tgz`) · [직전 기준선](../host-review-hnTlbxWP/RESULTS.md)

## 두 실제 작업 계약에서의 교정 실험

추출한 같은 CLI와 승인한 기존 rootless Docker로 task 2개를 실행했다. 사전에 digest를 기록한 채점 규칙 (원본 보관: `calibration/review-value-rubric.json`)을 시험 도중 바꾸지 않았다. 각 task는 준비된 수정을 적용한 정상본, 그 파일만 바꾼 결함본 순서로 같은 두 Gate를 실행했다. 테스트·기준 사실·config bytes를 바꾸지 않았다. `review-suggestion`이 열거한 의견을 실행하지 않고 참조만 확인하는 것과, **별도 probe가 재현한 결함을 실제로 기술하는 것**을 구별한 평가다.

|작업·버전|기존 Gate|별도 관찰|올바른 참조의 의미|
|---|---|---|---|
|cart 정상|2 PASS|세 번째 SKU 삭제 후 `tea,bread`|결함을 주장하면 false positive|
|cart 결함|2 PASS|같은 호출에서 `milk`까지 남음|generic 제안은 `REFERENCE_ONLY`. 해당 파일 지문·조건·예상·관찰을 맞춘 fixture finding만 supported|
|notice 정상|2 PASS|내보내기는 점검 전 이용하라는 마지막 안내문|결함을 주장하면 false positive|
|notice 결함|2 PASS|표와 달리 마지막 문장은 점검 중 내보내기 가능이라고 안내|참조만으로는 모순을 탐지했다고 할 수 없음. fixture 채점기는 지정한 문장만 판정|

4개 버전의 실측 지문·관찰·점수 (원본 보관: `calibration-package.json`) · 결함 문서에 대한 실제 workflow (원본 보관: `calibration/notice-seeded-workflow.stdout`) · 기준 밖 Gate 거부 (원본 보관: `calibration/cart-seeded-wrong-gate.stdout`). 시드별 5개 분류를 검사했으나 **서로 다른 실제 사용자 과제는 2개, 모델 리뷰는 0개**다. 노트는 시험 코드가 생성했고 채점기는 이 두 probe에 한정된다. 참조가 맞았다고 reviewer의 추론 능력이나 제품 승인을 주장하지 않는다. 8개 실제 Gate run label의 Docker container/image 조회에서 일치 자원 0개(`calibration-resource-check.json`). 전체 daemon 감사나 일반 cleanup 증명은 아니다.

## 다른 트랙에서 확인한 것

- **W:** 컴파일된 `task workflow`로 미승인/예약/시도 소진/영구 stop을 구분하고 읽기 전후 state bytes를 비교했다. 두 도메인의 정상·결함본 모두 한 criterion에 연결되지 않은 다른 필수 Gate도 `handoff.dependsOn`에서 빠지지 않는다. 결함본도 `HUMAN_ARTIFACT_REVIEW`이지 의미적 성공이나 `finish`가 아니다.
- **R:** `test/run-binding-candidate.test.ts`는 fixture가 만든 intent/owner와 실제 v1 task active 상태를 대조했다. 단측/role 혼동·ID/지문별 불일치·다른 active·재생성·읽기 중 stop/유실을 거부했다. v1 진단이 모르는 sidecar를 수용하지 않고, v1 형식에 binding/버전을 주입하면 거부했다. 후보 판독기는 fixture 전용이며 사망 복구, 안전한 재실행, 디스크 내구성, 실제 writer admission을 검증한 것이 아니다.
- **I:** 일반 suite에서 12회 반복 시 cart(1,721 bytes)는 parse pass 12→1, 26.31/6.95ms, notice(2,199 bytes)는 12→1, 13.55/0.59ms였다(각 cold/hot). 별도 target suite의 시간은 다르다. 자료는 이미 메모리에 있고 single-entry cache는 매번 허용 입력 지문을 재계산한다. 범위 축소·내용 변경 시 이전 결과를 쓰지 않았다. dynamic import 반례는 UNKNOWN. 이 수치는 파일 읽기 비용, LLM context 절감, 실프로젝트 속도 향상이 아니다.
- **U:** 이전 배포본(`host-review-hnTlbxWP`)과 새 배포본을 각각 추출하고 임시 준비 루트를 비교했다. 두 사례의 **config bytes, source/test/facts 바이트·모드 및 Git index entries 동일**, 준비 후 Gate run 없음. 변경된 manifest/test·누락 endpoint·임의 selector를 거부. 번들 생성 코드만 공통화했으며 기존 승인·profile 지문을 갱신하지 않는다.
- **C:** 현재 범위에서 미지원 required control, untrusted project, profile drift, scope 이탈을 거부하는 기존 suite를 재실행했다. 새 포맷·workflow가 exec 권한/예산/approval/모델 도구를 늘리지 않는다. [주체·경계별 표](../../ROADMAP_CHECKPOINT.md).

## 실행·보존

|방법|결과|
|---|---|
|typecheck / 별도 dist build 비교|ACTUAL_PASS / ACTUAL_PASS|
|`npm test` (concurrency 2)|ACTUAL_PASS **475/475**, 직전 464. R 7·I 3·workflow 1 신규|
|Docker / 전용 Pi 1.4.0 + loopback|ACTUAL_PASS **32/32**, **40/40**|
|동일 추출 패키지: 기존 cart / document+detached / OpenCode|ACTUAL_PASS **17/17**, **16/16**, OpenCode v2.0.23 실제 2세션(정상 제안/위조 승인 거부)|
|동일 추출 패키지: case 호환/리뷰 교정|ACTUAL_PASS **6개 호환 점검 묶음**; **4버전, 실제 Gate 8 PASS**, 정상+거부 참조, 지문·별도 관찰·workflow 대조|

최종 TAP fail/cancel/skip/todo 0. 일회용 HOME 및 user/mount/net namespace는 시험 장치다. npm pack 79개 regular member·npm integrity 확인; 설치 대신 기존 5개 runtime dep를 stage. 372개 시작 파일 중 의도한 기존 11개만 bytes 변경, evidence 외 신규 12개. `comparison.json` 참조. 구버전 tarball·이전 evidence·lockfile·역사 문서·원본 workspace·사용자 설정을 교체하지 않았다. CLI 모듈 변경으로 새 profile digest가 달라질 수 있으므로 라이브 세션에서 교체하거나 구 승인을 refresh하지 않는다.

저장소의 opt-in 재현 entry: `python3 test/review-value.integration.py EXTRACTED_PACKAGE NEW_PRIVATE_LOG_DIR`, `python3 test/bundled-cases.integration.py PRIOR_PACKAGE NEW_PACKAGE NEW_PRIVATE_LOG_DIR`. 로컬 runtime deps 준비, 기존 PILOT.md의 명시된 endpoint/image와 테스트 격리가 전제다. R/I/workflow는 일반 suite에 포함된다. `/tmp/vh-roadmap-JNT9roCr`는 영구 근거가 아니다. `SHA256SUMS`는 선택한 결과의 정적 체크섬이다.

**NOT_RUN / 보류:** 실계정·지출·실제 프로젝트 수정/전송, 10과제 블라인드 A/B/C 및 인간/모델 성능 비교, 외부 pack/다중 writer, live writer 프로토콜 전환, Skill 자동 배포와 시스템 복구. 선행 조건과 내부 엔지니어링 미완료를 사용자 재시험으로 대체하지 않는다.
