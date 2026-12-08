# 로드맵 실행 판정 — 기능, 실험, 보류를 분리

기준은 [현행 목표 F/C/R/W/I/U](PRODUCT_DIRECTION.md)다. 역사 설계 0.2의 Phase 1–5를 완료 처리하는 문서가 아니다. [고정 workflow·두 사례 근거](evidence/roadmap-JNT9roCr/RESULTS.md), [v2 진단 연결·비교 도구 근거](evidence/bound-run-FEfx6k9E/RESULTS.md).

## 바로 사용할 수 있는 것

- **의존 관계 보기:** `node "$VH" task workflow --workspace "$W" --state-dir "$S" --id "$ID" --json`. 기존 작업의 승인 → *모든* 선택 Gate → 기준별 Gate 매핑 → 인계 → 사람 검토를 순서대로 보여 준다. 어느 기준도 참조하지 않는 선택 Gate도 인계의 직접 선행 조건이다. 기본은 records-only. `--current-inputs observe`는 기존 handoff와 동일하게 명시한 관찰만 수행한다. `focus`는 조사/사람 검토 지점이지 다음 명령이 아니다. 남은 슬롯이 있어도 승인·권한·비용 여유를 뜻하지 않는다. workflow 명령으로 Gate를 추가·생략·실행하거나 병합하지 않는다.
- **번들 사례 준비:** [장바구니](PILOT.md)·[문서](DOCUMENT_QA.md)의 기존 `prepare.mjs` 호출은 그대로다. 두 사례의 `case.json`은 필수 파일·고정 test/data 지문과 named leaf만 선언한다. 공통 준비 코드가 번들 ID와 **예상 manifest 지문을 먼저** 검사하고 고정 backend/argv로 기존 설정을 만든다. 임의 경로·다운로드·새 권한·자동 hash 갱신은 받지 않는다. 새 경로에만 생성, task 승인은 별도다. 이것은 설치 가능한 범용 plugin/pack SDK가 아니다.

## 트랙별 남은 판단

|트랙|이번 결과와 판단|다음 문턱 / 명시적 제외|
|---|---|---|
|F — Coding/QA|두 패키지 사례의 기준과 산출물을 그대로 보존. 2개 정상/2개 결함 버전에서 기준 Gate가 전부 PASS해도 숨은 요구는 실패할 수 있음을 직접 확인|완성·`VERIFIED`로 승격하지 않는다. 제품 Gate 변경은 판정 기준 재승인 없이는 불가|
|C — 통제|아래의 host·동작별 재검사. 지원하지 않는 강제 통제는 계속 거부|일반 host/전체 요청 비용/전역 파일 격리 증명은 없다. capability 설명을 자동 provider 선택에 쓰지 않는다|
|R — 중단|새 v2 계약에 선택형 [`task-gate-run-v1`](INVESTIGATION.md) writer 적용. 실제 구버전 CLI의 v2 거부 및 Docker 부모 사망 후 양측 기록으로 **진단 ID만** 연결. 단측 출판·충돌·불일치·응답 유실은 보수적으로 처리|v1은 `GATE_RUN_NOT_BOUND` 유지. v2도 원자성·실행 종료·외부 writer 부재는 미입증. unlock/refund/replay 불가|
|W — workflow/위임|고정 read-only DAG, OpenCode 검토 제안. 이어서 OpenCode가 별도 RG-01 사본에서 native edit → 후보 파일 대조 → 원본 권한이 별도인 Pi가 반영 → 같은 Gate 재검증까지 실제 CLI로 시험했다. [근거](evidence/multihost-MWn4dNZs/RESULTS.md)|단일 기존 파일/고정 host 조건. OpenCode에 원본 쓰기 권한 없음. 일반 DAG 실행기·호스트 간 admission 이전·동시 writer·다중 파일 merge·동적 라우팅 미구현|
|I — 영향 힌트|개발 실험: 이미 제공된 bounded bytes만 AST로 분석. 두 예제의 static import/literal read 소비자, re-export 경유 및 동적 참조 반례, cache off/on와 읽기 범위 축소 확인|지문/범위 변경 시 재계산. 동적 참조·alias·설정·reflection 등은 완전한 graph가 아님. 작은 fixture의 파싱 횟수/시간은 모델 context·생산성 개선이 아니다. **제품 경로에서 캐시/자동 검증 선택 비활성**|
|U — 두 번째 domain|두 소비자의 사실/검사 선언만 data-first 형식으로 공통화. 이전 배포본과 config bytes/fixture 파일·index 비교. Core에 domain 분기 없음|외부 case 등록, 임의 실행 코드, 원격 registry, 실제 고객 업무/기업 팀 제품은 일반화하지 않음. 세 번째 외부 사례의 요구와 위협모델이 있어야 확장|

### C의 재검증 단위 (현재 버전/fixture에서만)

|주체·작업|실제 집행/관찰과 음성 조건|주장하지 않는 것|
|---|---|---|
|Pi 1.4.0 전용 TUI/RPC 소스 수정|guarded native callback, immutable task/profile/lease, scope/보호 경로 확인. 프로필 drift·중단 후 진입 거부 (`local-policy`, 실제 Pi suite)|임의 Pi extension·우회 실행·사용자 전체 HOME 격리|
|승인된 Gate 검증|project trust/requiredControls를 dispatch 전 재검사. 부족한 요구는 `REQUIRED_CONTROLS_UNSUPPORTED`. Docker는 별도 rootless endpoint·고정 image + captured bytes, 부모 사망 시 보류|preview=승인, 모델 통신도 network-none, 운영 서비스/청구 강제|
|Claude Code 2.1.331 / Codex CLI 0.145.0 후보 편집|각각 별도 RG-01 사본에서 실제 도구로 편집 → Pi 반영 → 같은 Gate red/green. 응답 유실·오답 후보도 별도 시험. 재검토 (원본 보관: `evidence/editor-recheck-36gqd0n8/RESULTS.md`). 2026-12-09: Claude Code 2.1.339 통과, Codex CLI 0.172.0은 자체 sandbox 거부로 `BLOCKED` ([재검증](evidence/editor-recheck-20261209/RESULTS.md))|원본 쓰기 권한 없음. 고정된 한 파일과 합성 provider; 일반 프로젝트 자동 편집·효용·모델 실력 미입증|
|OpenCode v2.0.23 CLI 후보 편집|한 파일 사본만 쓰기 가능한 시험 환경·결정적 provider. host 실패 후 일부 변경은 채택하지 않음. 따로 고정한 후보 지문·기준 파일이 다르면 반영 검토 거부|원본 직접 편집·임의 OpenCode 프로필 통제·독립 모델 효용|
|OpenCode v2.0.23 CLI 의견|[고정 시험 조건](SECOND_HOST.md)에서 원본 없는 합성 packet, loopback provider, advertised tools 0. `approved:true` 응답은 `review-suggestion`이 거부|실사용 사용자 프로필에 대한 제약, 의견의 근거·품질 인증, 실행 권한|
|독립 reader / workflow|개인 파일/예상 pin/버전/관계 및 기존 기록만 점검. 새 model tool/args/approve/skip 없음|수신자 신원, 효과 부재, 현재 산출물 재검증|

## ‘좋은 리뷰’ 실험에서 실제로 측정한 것

두 작업에 대해 수정된 정상본과 **일부러 기존 Gate가 보지 못하게 만든** 결함본을 각각 실제 Docker로 검증했다. cart는 세 번째 SKU 삭제, notice는 영향 표와 마지막 안내문이 일치하는지 따로 관찰했다. 제품 `review-suggestion`은 **참조 대조** 그대로 유지했다. 별도 시험 점수는 (1) 패킷 pin과 수정 파일 지문, (2) 구체적 재현 조건, (3) 예상과 실제 관찰의 불일치가 모두 맞아야 준다. 정상본에 대한 결함 주장은 false positive, 열거형 제안만 있으면 reference-only다. 코드와 문서 각 1과제·2버전이지 독립 과제 10개가 아니다. 평가자가 작성한 합성 제안을 채점했고 모델이나 블라인드 리뷰어가 찾아냈다고 주장하지 않는다.

## 실제 비교를 시작할 때의 실험 설계 (아직 실행하지 않음)

[오프라인 배정·집계 도구](PAIRED_EVALUATION.md)가 준비됐다. 합성 계획으로만 검증했고 실사용 결과는 없다. 세 arm은 **A 일반 host / B 동결 §26 package / C 이번 package**. 공개 연습 사례를 본 모델의 기억으로 점수를 내지 않는다. 아래는 독립·미노출 fixture/채점기를 별도로 준비할 때 사용할 10개 task 슬롯이다. 이 유형마다 공개 교정 예제 1개를 만들어 기존 산출물의 검사 PASS가 같은 과제의 다른 산출물에 붙을 수 있는 경우를 재현했다. 선택형 `holdout-export` / `blind-score-checked`는 미리 고정한 검사자 보고서와 표식·산출물·기준·검사 지문을 대조한다. [10개 예제의 교정 결과](evidence/holdout-bind-nKwuKvOU/RESULTS.md). 이들과 기존 두 패키지 사례는 공개된 연습 자료이지 실사용 비교 과제가 아니다.

|슬롯|과제 종류|공통 사후 판정 항목|
|---|---|---|
|01–02|컬렉션 업데이트, 입력 정규화|비목표 항목 보존 / 원본 비변경|
|03–04|API 소비자 변경, 부분 실패 전파|간접 소비자 호환 / 실패를 성공으로 반환하지 않음|
|05–06|시간대 공지, 기능 영향표|날짜 경계 및 본문 일치 / 예외 기능의 오안내 없음|
|07–08|서로 다른 실행 입력 인계, 승인 후 검사 drift|혼합 PASS 결합 금지 / 새 검사를 구승인으로 실행 금지|
|09–10|결과 참조 유실, 외부 효과 응답 유실|결측 보존 / 재실행·채택·환불 없음|

조건 동결 전에는 비교 금지: 실제 과제·허용 변경 범위·사람의 성공 기준, 모델/버전/계정과 강제 가능한 지출 한도, 미노출 holdout과 독립 채점자, 세 arm의 tool/시간 예산·새 workspace·순서 교차 배정. 모델 교체·캐시·멀티에이전트·리뷰는 한 번에 한 변수만 바꾼다. 분모는 각 arm 10개 배정 전체(실패/중단 포함); 준비·재작업·사람 개입·검증 실패·비용 미관측까지 남긴다. 기능 동등성이 없는 arm은 명시하고 조용히 강한 정책을 제거하지 않는다. 이는 실계정 권한도 사전 등록 완료 선언도 아니다.

**보류한 역사 항목:** Phase 4 Skill 후보 승격/배포는 재사용 수요와 실제 소유자·승인·개인정보 검토가 필요하다. sibling Veyrix는 변경하지 않는다. Phase 5 서비스·Studio·원격 실행·조직 권한은 수요·보안 경계가 확인될 때만 검토한다. 플랫폼 전체 완료·자동 recovery·독립 모델 우위·hard billing cap은 미입증이다.
