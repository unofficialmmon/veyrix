# 제한된 두 호스트 협업 — OpenCode 사본 편집 → Pi 반영 → 재검증

**판정:** 같은 공개 RG-01 과제에서 실제 OpenCode CLI가 만든 후보 bytes가 실제 Pi TUI의 승인된 편집을 거쳐 Docker Gate의 실행 입력이 됐다. 공유 workspace의 동시 writer나 OpenCode 원본 편집 권한은 필요하지 않았다. 제품에 추가한 것은 **단일 파일 후보 대조기**다. host 격리·자동 확인·모델 응답은 폐기 fixture 전용이다. 일반 OpenCode용 `vh code` adapter가 생긴 것은 아니다.

|시험|관찰|
|---|---|
|사본 생산|고정한 `opencode v2.0.23` + private root/HOME·loopback SSE. `src/free-slots.mjs` 사본만 `/work`에서 쓰기 가능. 같은 shell boundary probe로 `TASK.md` 쓰기와 옆 파일 생성 거부, source 열기 가능 확인. read와 edit tool event 모두 `completed`, 종료 0, 요청 3개. 원래 task의 workspace/state/socket을 mount하지 않음. (`final-copy.json`)|
|효과 불명 처리|별도 사본에서 실제 edit가 끝난 **다음** provider 응답을 HTTP 400으로 거부. host가 비정상 종료하고 scratch가 바뀌었으나 candidate 파일을 출판하지 않음. 원래 소스는 unchanged. 자동 replay·채택·환불 없음. (`fault.json`)|
|결합과 충돌|작업 contract/기준 digest/라벨을 별도로 고정. 다른 현재 bytes → `BASE_CHANGED_OR_ALREADY_APPLIED`, 잘린 후보 → `CANDIDATE_CHANGED`; 각각 exit 2, 수락 stdout 없음. 반영 후 실제 부모 사본으로 재사용해도 거부. 새 패키지의 `inspect`는 같은 입력에 같은 보고서. `receipt/` 참조|
|수신·반영|시험 운영자가 고정된 한 줄 diff를 확인하고 별도 v2 task의 범위(기존 파일 1개)·예산(수정 1회, Gate 2회)을 PTY에서 확인. **기존 Pi admission**으로 원본 역할의 폐기 사본에만 반영. 실제 native edit 1회. OpenCode session·tool 권한이나 후보 대조 성공을 승인으로 사용하지 않음|
|반영 후 확인|같은 Docker `public-slots` Gate에서 반영 전 **4 PASS/1 FAIL** → 반영 후 **5 PASS/0 FAIL**. receiver의 실제 after 지문과 최신 Gate의 materialized file 지문은 모두 후보 `sha256:fd9454cbfd0cf0f4adf4fade55751ac767a1f99da08516a7658c1acc9a495e25`. 원래 source는 `sha256:4744224812babe82a482070e5a8f3794ee83e9ab8ceb4d5302e64c173aac8263`. 테스트/과제/설정 bytes 그대로. `REVIEW_INPUTS_AVAILABLE`, `HUMAN_ARTIFACT_REVIEW`, `completion: UNAVAILABLE`. 별도 읽기 전용 복사본의 grid 시험 2,315입력 일치. (`chain.json`, `grid.tap`)|
|한 명령 재현|저장소 루트에서 **`bash test/run-rg01-multihost.sh`**. 바뀐 설정·임의 프로젝트를 받지 않고 매번 새 stage 생성. 새 task·새 host 프로필에서 같은 후보 지문, red→green, 인계 및 별도 grid 시험을 한 번 더 확인했다. 두 실행의 총 네 Gate run 라벨만 대상으로 사후 container/image 조회 결과 0. 이는 전역 자원 정리 증명이 아님. (`one-command.log`, `repeated.json`, `repeated-grid.tap`, `exact-label-observation.json`)|
|기존 경로와 패키지|전용 읽기-only OpenCode 회귀: tools 0, 실제 2세션, 참조 제안 수용/위조 승인 거부. 최종 패키지의 `test/file-candidate.integration.py` **5/5 시험 그룹**: 정상, drift/replay, contract/라벨/pin 변경, 위조 승인·중복 키, private·크기·UTF-8 검사. 최종 tar 83개 일반 멤버 bytes와 npm integrity 대조. 기존 C 보관본과 모든 `dist/` 멤버의 bytes/mode 일치. 시험 중 동결한 런타임을 교체하지 않았다. (`comparison.json`, `transfer-release.log`, `packaged-review.json`)|

**실패에서 확인한 호환 한계:** 첫 프로필에서 `edit/read`만 예상한 transport는 실제 광고 `edit/read/write`를 보고 **거부**했다. 명시적으로 write를 끈 두 번째 프로필에서는 `read`만 남아 그 조합도 거부했다. 이 버전·프로필에서 edit-only 정책은 인증하지 않는다. 성공한 별도 프로필은 disposable 단일 파일에 edit/write 모두 허용하는 조건으로 시험했으며 원본이나 다른 파일의 쓰기 통제는 낮추지 않았다. 세 번째 시도에서 `read.filePath`를 보내 host가 필수 `path` 누락으로 거부했다. 실제 광고된 스키마에 맞춰 `path`로 변경 후 재실행했다. 초기 실패 자료 `limits/`.

**한계:** helper의 `capture`는 제공된 bytes를 기록할 뿐 생산 host가 정상 종료했거나 몸체가 완전하다는 것을 알 수 없다. 종료·출처·diff를 검사하고 pin을 별도 보관하는 것은 수신 운영 절차다. `inspect`는 전달받은 private fd만 대조하며 실제 workspace·허용 경로·현재 admission·후속 변경을 인증하지 않는다. 서로 다른 root/동일 UID 외부 writer/관측 사이 ABA 부재 미입증. 사본이 같은 문제를 만들 수 있으므로 반영 뒤 검증 필수. 단일 입출력 경로를 넘는 안전한 일반 병합·직접 두 번째 writer·일반 모델 선택/라우팅·의미적 완료는 미구현. 타 호스트 제품을 지원한다고 일반화하지 않는다.

실행 조건: 로컬 Linux, Node 24.15.0 / Pi 1.4.0 / OpenCode 2.0.23, 승인된 기존 rootless daemon·image, 별도의 폐기 workspace. 실제 모델 추론·인간 독립 승인·외부 전송·로그인·과금·원본 프로젝트 변경은 **NOT_RUN**. 비용·생산성 비교 결과가 아니다. TS 변경이 없어 전체 TS/Docker/Pi suite는 이번 턴에 재실행하지 않았다. 이전 자료 보존, 새 tarball (원본 보관: `veyrix-harness-0.1.0.tgz`) SHA256 `15ac1d2daca3d72096a0fa1f95877f1d0365bc93afd24ed8d99e4def417b0cfd`. [실제 사용 범위와 절차](../../SECOND_HOST.md).
