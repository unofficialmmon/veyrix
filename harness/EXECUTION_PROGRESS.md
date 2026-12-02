# 연속 진행 상태 — 핵심 1~7

최신 증분: 새 v2 task에 선택형 Gate 예약↔run writer, 양측 관측 일치 시 진단만 연결. 기존 v1·자동 복구 금지 유지. [보존된 시험 결과](evidence/bound-run-FEfx6k9E/RESULTS.md) · [오프라인 비교 배정/집계; 실모델 연구 NOT_RUN](PAIRED_EVALUATION.md).

**현재 제품 체크포인트 — F/C/R/W/I/U 전체 점검:** 읽기 전용 `task workflow`, 두 번들 사례의 지문 고정 data manifest, 리뷰 결함 판정 교정, 양측 기록 후보·영향 힌트 실험. 일반 475/475, Docker 32/32, Pi 40/40. [로드맵 및 보류 사유](ROADMAP_CHECKPOINT.md) · [실행 근거](evidence/roadmap-JNT9roCr/RESULTS.md). 자동 복구나 host/model 품질 비교 완료를 뜻하지 않는다.

**이전 제품 체크포인트 — 두 번째 host 읽기/제안:** OpenCode v2.0.23 CLI의 실제 JSON 응답을 `review-suggestion`으로 확인했다. 고정 환경·루프백 합성 모델에서 세션별 요청 1개, advertised tools 0개. 정상 참조는 표시하고 승인 필드를 포함한 응답은 거부했다. 일반 464/464, Docker 32/32, Pi 40/40. [재현 및 제한](SECOND_HOST.md) · [시험 결과](evidence/host-review-hnTlbxWP/RESULTS.md).

**이전 제품 체크포인트 — 세션 밖 인계:** 원본 workspace/state에 대한 파일 읽기를 차단한 별도 프로세스에서 `review-handoff`가 준비된 문서 QA 패킷의 Gate·주장 ID·파일 지문을 조회했다. 필수 자료·pin·형식이 맞지 않으면 거부한다. `completion: UNAVAILABLE`, 실행 권한 없음. 일반 455/455, Docker 32/32, Pi 40/40. [사용법](DETACHED_REVIEW.md) · [검증 근거](evidence/detached-S6YcvUEW/RESULTS.md).

**이전 제품 체크포인트 — 고객 공지 문서 QA:** 코드가 아닌 공지 초안에서 잘못된 서울 날짜와 서비스 영향을 각각 거절했고, 문서만 수정한 뒤 동일한 기준으로 인계했다. `gates[].scopedRequiredFiles`는 최신 참조 Gate의 입력 복사본 지문을 보여 주며 현재 파일/이전 PASS를 대입하지 않는다. 일반 439/439, Docker 32/32, Pi 40/40. [문서 QA 실행법](DOCUMENT_QA.md) · [검증 자료](evidence/document-vX1eQKNP/RESULTS.md).

**이전 구현 — 미해결 예약에서 진단으로:** `task handoff`는 같은 로컬 task의 active 파일 예약만 `task diagnose` 대상으로 안내한다. Gate 예약에는 run 참조를 추정하지 않는다. 두 읽기 사이 기록이 변하면 대상을 숨긴다. 예약 출판 직후 응답 유실/결과 저장 후 참조 출판 실패도 각각 재현했다. 일반 437/437, 실제 Docker 32/32, Pi 40/40. [실패 재현과 최종 근거](evidence/pending-links-NT9nBgio/RESULTS.md).

아래는 현행 구현과 설계 0.2의 추적표다. 이후 제품 우선순위·단계 통과 기준은 [제품 방향](PRODUCT_DIRECTION.md), 근거별 유지/변경 판단은 [플랫폼 검토](PLATFORM_REVIEW.md)를 따른다. 플랫폼 전체를 구현 완료로 승격하지 않는다.

승인 범위는 Harness와 일회용 fixture다. 기존 Pi TUI를 사용하는 제한된 coding 경로를 추가하되 새 UI runtime·다른 host·Skill Evolution으로 확장하지 않는다. 원본 프로젝트/Veyrix를 수정하거나 사용자 설정을 자동 변경하지 않는다. 이전 사용자 Pi settings 지문 예외는 아래에 별도 보존한다. 설계 0.2 문서는 보존한다.

| 순서 | 현재 상태 | 근거와 남은 경계 |
|---|---|---|
| 1. 입력 범위 정교화 | **ACTUAL_PASS — 지원 부분집합** | `workspace-inputs-v2`: root SHA-1 index v2/v3, 허용 파일/선택 package, runner 지문, output inventory, 최초 관찰 baseline. 전체 closure/원자적 snapshot은 아님 |
| 2. 실행 입력 안정성 | **ACTUAL_PASS — 실험 Docker 부분집합** | 고정 Node image, 같은 read buffer의 복사본/manifest, 원본 mount/native fallback 없음. 새 명시 `tsx-esbuild-linux-x64-v1`은 3개 설치 package·고정 compiler binary를 결합·복사하며 전역 파일 한도를 늘리지 않음. readonly/network/resource/취소/분리 자식·불명 효과 시험. host writer·수집 원자성·hard 총 시간 lease는 미충족. 새 opt-in container Gate timer는 부모 SIGKILL 뒤 종료를 실제 확인했으나 자원/예약 자동 복구는 하지 않음 |
| 3. 정식 계약·권한 | **ACTUAL_PASS — 개인 로컬 검증 세션 부분집합** | 사용자가 operator CLI 신뢰 전제를 선택. 새 task의 별도 assumed-approval, session/profile/task epoch 결합, 협력적 workspace 검증 lease, 누적 window 선예약/정산 구현. 인간 인증·전체 설계 계약·source Modify 권한은 아님 |
| 4. Pi task-aware 수정 루프 | **ACTUAL_PASS — 전용 최소 TUI/RPC coding 부분집합** | 새 `pi-coding-v1`의 native read/edit/write→고정 Gate red/green, 동결 입력/callback binding, 수정 선예약/공통 barrier/별도 누계/불변 기록, `code`→기존 Pi execve. 기본 verifier-only 유지. 새 `veyrix-receipt-v1` opt-in의 고정 metadata 쌍과 관리 경로 보호 추가. 일반 사용자 프로필·외부 writer/hostile rename·전체 Veyrix audit/STRICT Modify는 미지원 |
| 5. 실패 조사·복구 | **ACTUAL_PASS — 읽기 전용 조사; 자동 복구 미구현** | 두 조사에 `effectReview` 추가: 과거 결과/효과 불명/자료 부족, 근거 및 복구 권한 `NONE`. [판단표](INVESTIGATION.md) · [검증 결과: 일반 432/432, Docker 32/32, Pi 40/40](evidence/effect-review-0kaflTeJ/RESULTS.md). `diagnose`: state/evidence/manifest/journal/현재 기록 session owner와 선택적 Docker ID inspect. `task diagnose --operation UUID`는 수정 active/committed/orphan·잠금/lease 기록을 두 번 읽어 구분하며 현재 source/config/프로세스는 읽지 않음. 불명 승인/lease/결과 commit은 예약·예산 유지. lock 해제/orphan 채택/효과 재실행/owner 사망 추정 없음 |
| 6. 완료 판정 | **BLOCKED — 선행 조건 미충족** | FRESH/VERIFIED/finish를 추가하지 않음. 기본 usagePolicy는 관찰만, 새 stopPolicy는 관측 경계의 영구 중단만 제공. 전체 사용량/실제 청구/총 시간 hard cap은 UNKNOWN/미지원. 새 testExpectations는 고정 passing leaf identity의 누락/중복만 추가 검사한다. 새 acceptancePolicy는 운영자 주장–named-test Gate 관계와 최근 기록을 결합한다. 추가 testInputs는 검토한 테스트 bytes를 고정해 같은 이름의 빈 assertion 교체를 차단하지만 주장 참은 NOT_ESTABLISHED이며 의미/전체 acceptance 인증은 아님. completion UNAVAILABLE 유지 |
| 7. 실사용 비교 | **NOT_RUN — 대상·계정·비용 상한 미정** | 외부 모델/원본 프로젝트를 사용하는 10-task 비교는 아직 실행하지 않음. fixture provider 결과로 비용/품질 이득을 주장하지 않음 |

## Docker 준비·사용 범위

로컬 Docker 사용 및 공식 `node:24.15.0-bookworm-slim` 한 이미지 다운로드를 승인받았다. 빈 임시 client 설정/명시적 Unix socket으로 **1회 pull** 후 image/platform을 고정했다.

```text
로컬 rootless endpoint: unix:///run/user/1000/docker.sock
Docker client/Engine: 29.4.1 / API 1.54 / cgroup v2 systemd
platform: linux/amd64
Node 실제 실행: v24.15.0
image: sha256:4e6b70dd6cbfc88c8157ba19aa3d9f9cce6ba4703576d55459e45efcbc9c5f5d
```

다른 기존 Node 24.22.1/application image는 실행하거나 대체 runtime으로 사용하지 않았다. 기존 container/volume/service와 원본 workspace mount는 건드리지 않았다. 제품은 image 다운로드/build를 하지 않고 `--pull=never`를 사용한다. 실험에서 만든 staging/input image/container만 확인된 소유 ID로 정리하며, 부모 사망/응답 유실 fixture는 **테스트 소유자**가 별도로 자기 자원을 정리했다. 원래 예약 기록은 유지했다.

## 보장과 다음 결정

Docker 실행 경계를 시험했어도 source 관찰/최초 baseline의 원자성을 주장하지 않는다. 개발 namespace를 제품 격리로 재명명하지 않으며 **필수 requiredControls 차단을 유지**한다. 모두 advisory / isolation none / completion UNAVAILABLE이고 current는 STALE/UNKNOWN만 가능하다.

사용자가 **개인 로컬에서 별도 operator CLI를 신뢰**하는 전제를 선택했다. [LOCAL_OPERATOR.md](LOCAL_OPERATOR.md)의 새 opt-in에 그 전제를 명시하고 세션·협력적 검증 소유권·누적 예산을 구현했다. TTY/RPC/nonce를 인간 인증으로 승격하지 않으며 이 선택을 다시 묻지 않는다. 새 Pi coding 경로는 예방적 요청/callback binding과 같은 workspace/state root의 수정 barrier·보호 이름 검사를 제공한다. 외부 writer/전체 관리 소유권/audit/STRICT Modify, 전체 입력 closure·완료와 별도 실사용 비용 계약은 남아 있어 1~7 전체 완료로 표시하지 않는다.

이번 local profile 후검사에서 9개 역사 문서는 동일했지만 사용자 Pi settings 지문이 시작 대비 달라졌다(원인 UNKNOWN). 현재 값을 복원/덮어쓰지 않았고 설정 보존 성공을 주장하지 않는다. 원래 사용자 프로필은 NOT_RUN이며 시험은 별도 임시 설정/read-only home mount 범위다. 상세는 보고서 §16을 따른다.

구체 계약: [INPUT_DOMAIN.md](INPUT_DOMAIN.md), [DOCKER_INPUTS.md](DOCKER_INPUTS.md), [LOCAL_OPERATOR.md](LOCAL_OPERATOR.md), [PI_CODING.md](PI_CODING.md), [MANAGED_WORKSPACE.md](MANAGED_WORKSPACE.md), [TASK_MVP.md](TASK_MVP.md), [HOST_USAGE.md](HOST_USAGE.md), [TEST_EXPECTATIONS.md](TEST_EXPECTATIONS.md), [ACCEPTANCE_MAP.md](ACCEPTANCE_MAP.md), [INVESTIGATION.md](INVESTIGATION.md), [AUTHORITY_BOUNDARY.md](AUTHORITY_BOUNDARY.md). 시험 checkpoint/실패 이력은 [PHASE_1B_REPORT.md](PHASE_1B_REPORT.md) §14~26이다. Pi launcher의 provider/model·필수 인자·TTY 오류에 준비 안내를 추가했으나 자동 설치/로그인/프로필 변경/모델 요청이나 startup 전체 진단은 제공하지 않는다. `/tmp` 증거는 장기 보존을 보장하지 않는다.

## 회고·보강 체크포인트 (§24)

[RETROSPECTIVE.md](RETROSPECTIVE.md)에 5개 재현 결함, 수정 및 남은 완료 조건을 분리했다. native callback 수명, state publication의 단일 사건/예약–결과 binding, private evidence 및 모순 PASS 검사를 강화했다. 새 [고정 테스트 입력](FIXED_TEST_INPUTS.md)과 container Gate watchdog은 명시 opt-in이며 기존 task를 승격하지 않는다.

최종 **ACTUAL_PASS: 일반 390/390, Docker 28/28, Pi 35/35**, typecheck/build. 실패 재현 5/5는 별도 ACTUAL_FAIL 증거로 남긴다. 전체 의미적 acceptance·writer/input closure·모델 총 예산·안전한 회수·완료 판정은 아직 미충족이다. 지원 부분집합의 안정화와 설계 0.2 전체 완료를 혼동하지 않는다.

## 인계 도입 체크포인트 (§25)

- 프로젝트 최소 named/pinned test Gate의 선택 누락 차단.
- 새 observed-usage-stop 정책: 누적 관측 한도·불명 값·sample cap에서 영구 중단. 실제 Pi에서 후속 요청 및 `/new` runtime 교체 우회 차단. 전체 모델/과금 hard cap은 아님.
- 읽기 전용 `task handoff`: 최신 참조 Gate, 고정 test 정책, materialization 관측/entries/runtime 및 선택한 현재 입력 비교, baseline 범위 밖 변경, pending/lock/session을 한 보고서로 제공. 자동 승인·recovery·finish는 없음.
- **ACTUAL_PASS: 일반 417/417, Docker 30/30, Pi 40/40**, typecheck/build. 최종 fail/cancel/skip/todo0. 최초 Pi 사용량 session-reset 실패와 수정 과정은 보고서에 보존.
- 사용자 참여는 대상/목표/범위·성공 기준 결정, 고정 계획 확인, 필요 시 본인 인증, 결과의 의미 검토다. 상세 양식/명령: [USER_HANDOFF.md](USER_HANDOFF.md).

기술적 미지원 항목은 사용자 수동시험으로 해결되는 숙제가 아니다. 현재 지원 경계의 구현·검증·인계 준비와 전체 설계 0.2의 완성은 구분한다.

## §26 체크포인트: 실행 전후 근거 대조

- 실제 Docker에서 복사본을 만든 뒤 원래 fixture 입력을 바꿨다. Gate는 복사된 입력으로 PASS했고, 바뀐 실행 후 관측이 남았다. 원래 bytes를 복원하자 기존 `task handoff`가 이를 놓쳐 `REVIEW_INPUTS_AVAILABLE`을 출력하는 결함을 재현했다.
- 각 최신 참조 PASS의 저장된 전·후 관측을 실행 manifest에 **각각** 대조하고, 실행 뒤 계획 확인도 요구한다. 현재 일치가 기록된 차이를 가리지 않는다. 읽기 전용이며 과거 Gate 판정과 참조는 바꾸지 않는다.
- **ACTUAL_PASS: 일반 425/425, Docker 31/31, Pi 40/40**, typecheck/build. 같은 fixture의 값 복원만으로는 `INCOMPLETE`, 통제된 새 검증 후에는 `REVIEW_INPUTS_AVAILABLE`을 실제 확인했다. 여전히 자동 완료·truth·원자적 스냅샷은 아니다.
- 다음 기술 작업: 독립적 근거가 필요한 불명 실행의 조사·회복 경계와 입력 관측 범위를 검토한다. 기존 잠금 삭제/재시도나 사용자의 smoke 반복으로 대체하지 않는다.

## 제품 방향 재정립 이후

`inspect`가 실제 dispatch와 동일한 선행 정책 함수의 첫 차단 사유를 설명한다. `NO_STATIC_BLOCK`은 admission이나 전체 준비 완료가 아니다. 이번 전체 **ACTUAL_PASS**: 일반 428/428, Docker 31/31, Pi 40/40; typecheck/build. 상세 비교·미실행 범위·파일 지문은 [검증 결과](evidence/platform-WAUY6E/RESULTS.md). 이전 §26 수치/아카이브는 그대로 둔다. Core 분할, 새 adapter, 자동 복구, Studio는 이번 구현이 아니다.
