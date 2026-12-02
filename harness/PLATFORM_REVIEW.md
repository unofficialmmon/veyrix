# 플랫폼 전환 검토: 무엇을 빌리고 무엇을 유지할 것인가

범위: 2026-11-24 로컬 기준. **STATIC**은 소스·문서·보존 bytes를 확인했다는 뜻이다. 아래 비용·효과·순서는 설계 판단이지 실측치가 아니다. [제품 목표와 단계별 수용 기준](PRODUCT_DIRECTION.md), [현재 실행 체크포인트](EXECUTION_PROGRESS.md)를 함께 본다.

## 출발점 및 변경 안전성

- Pi 호스트, 전역 `AGENTS.md` 적용. 조상 및 작업 대상 트리에 별도 프로젝트 지침 없음. `git status --branch`, `git log -1`, `git worktree list` 모두 `.git` 부재로 실패. 브랜치, 최근 커밋, 미커밋/신규 구분, Git worktree는 **NOT_AVAILABLE**. Git 초기화·reset·checkout·stash하지 않았다. `/proc` cwd에 이 경로의 도구 프로세스들이 보였지만 파일별 작성자/독점권은 **UNKNOWN**이다. 프로세스를 중단하지 않았다.
- Git 대신 변경 전 일반 파일 SHA256 목록과 수정 가능 파일 사본을 `/tmp/vh-platform-WAUY6E`에 보존했다(의존성 제외). §26의 선택 workspace hashes와 증거 sidecar 확인. 설계 이력은 커밋이 아니라 `DESIGN_DECISIONS.md` D01–20, `IMPLEMENTATION_PLAN.md` P1A/B~P5, `PHASE_1B_REPORT.md` §16~26으로 추적한다. §24 불변 상태 전이·고정 test bytes → §25 최소 Gate·usage stop·handoff → §26 실행 전후 입력 대조 순서다. §26은 끝난 단계이며 다음 복구 경계는 계획이지 진행 중인 구현이 아니다.
- 실제 근거: [§26 결과](evidence/window-aC3oqUZ7/RESULTS.md), `workspace-hashes.sha256`, [도입 평가](PILOT.md). **당시 ACTUAL_PASS** 일반 425/Docker 31/Pi 40, 패키지 pilot 17. Pi는 결정적 loopback, 유료 계정 품질 비교 아님. §16 settings 변경 원인 불명, Phase1A 임시 링크 누락을 소급 수정하지 않는다. CodeGraph 로컬 index 없음; 새 index/모델/외부 저장소 동기화 없이 직접 소스와 테스트를 읽었다.
- 충돌 대응: 기존 설계 9문서, 보고서 prefix, 형제 Veyrix, runtime·저장 writer·복구 경로는 변경 대상에서 제외. 이미 존재하는 파일은 baseline과 다시 비교하고 예상치 않은 차이는 병합하지 않는다. 큰 분할/adapter 추가는 독립 작업 단위로 보류. 이는 외부 동시 쓰기 부재의 증명이 아니다.

## 비교 조사와 제품 결정

**근거 등급**: 발표=제작사 설명(효과 검증 아님), 문서=공식 기능/사용 예, 소스=고정 버전에서 확인된 설계([기존 기준 SHA와 경로](BENCHMARK.md)), 실행=본 프로젝트 fixture. 제품별 최신 버전 동등성이나 경쟁 제품 성능 순위를 시험한 것은 아니다. 아래 오른쪽은 Veyrix 관점의 비용·판단이다.

|대상·근거|사용자 문제 → 해결 방식·장점|한계/운영 부담 → 결정|
|---|---|---|
|AI SyncOps Studio · [제작사 배포 발표](https://www.newswire.co.kr/newsRead.php?no=1047632), [공개 보도](https://www.thelec.kr/news/articleView.html?idxno=65731)|SI에서 개발과 문서가 따로 진행됨 → 영향 범위 분석, sprint 단위 Scope/Code·Quality·Doc 역할로 명세/시험/산출물 연결을 표방|역할별 강제력·분석 정확도·고객 성과·공개 실행 계약은 미검증. 자동 정합화는 잘못된 구현에 명세를 맞출 위험. **변경→영향 가설→테스트→문서 차이**만 먼저 보여주고 요구 변경은 별도 승인. 다중 역할 런타임 복제 비용 큼|
|Claude Code · [hooks](https://code.claude.com/docs/en/hooks), [skills](https://code.claude.com/docs/en/skills)|세션 맥락·도구 요청에 개입하는 hook, 선택적 지시 로딩으로 맞춤 실행|host별 event 시점/다른 실행 경로가 다름. Skill을 권한으로 승격하지 말고 실제 pre-effect 차단을 frontend별 시험. adapter 비용 중~높음|
|Codex · [승인과 sandbox](https://developers.openai.com/codex/agent-approvals-security/), [소스](https://github.com/openai/codex)|workspace-write와 on-request approval의 조합으로 자동 편집과 경계 밖 실행을 분리|권한 상승과 cloud/local 차이, 병렬 결과 통합은 별도 문제. host 통제의 대상·예외를 기록; worktree 단독 격리 주장 금지. 추가 인증 시험 비용 높음|
|Pi · [고정 소스](https://github.com/earendil-works/pi/tree/827383a15262905f82e418483825a49dbb1adbf5), §17–26 실행|native tool 알고리즘과 extension event 재사용 → 편집기·모델 client 중복 없음|trusted extension/late handler, frontend·로드 상태 의존. 검증한 CLI 1.4.0 최소 profile만 유지. Web/일반 profile 호환 비용 높음|
|OpenCode · [permissions](https://opencode.ai/docs/permissions/)|공급자를 바꿔도 도구별 allow/ask/deny와 역할별 설정으로 사용자 경험 유지|permission rule의 우선순위와 plugin 구성을 검증해야 함. provider 선택과 실행 경계 분리만 채택, 추상 wrapper부터 쓰지 않음|
|Kiro · [specs](https://kiro.dev/docs/specs/)|기능 요구→설계→추적 가능한 task로 복잡한 변경 합의|작은 수정에는 승인·문서 유지 비용. 고위험 작업에만 선택적 명세 경로|
|GitHub Spec Kit · [소스/명령](https://github.com/github/spec-kit)|도구에 걸쳐 spec/plan/tasks 템플릿 공유; 확장으로 단계 추가|템플릿 생성은 이행 증거가 아님. 프로젝트 소유 문서 참조만 수용, 템플릿/명령 자동 설치 보류(낮은 도입비)|
|Hermes · [고정 소스](https://github.com/NousResearch/hermes-agent/tree/1408145c11104aa3c27b7ca5ff8f543695ae1bbc), BENCHMARK §3|반복 절차를 Skill로 축적해 다음 탐색 비용 감소 가능|오래된 경험·민감 데이터·추가 모델 비용. 후보와 활성 카탈로그를 격리; 사람이 선택한 export부터, 자동 학습 보류|
|OpenHands · [SDK](https://github.com/OpenHands/software-agent-sdk)|workspace/runtime과 agent 실행을 구분해 대규모 작업에 원격 실행 선택 가능|컨테이너·서버 운영과 새 모델 loop 부담. 실행 provider 경계만 재사용, 자체 런타임 도입 안 함|
|GitLab Duo · [flows](https://docs.gitlab.com/user/duo_agent_platform/flows/)|issue→MR, CI 수정처럼 SDLC 객체 중심 흐름과 책임 추적|GitLab 권한·계정·원격 효과 필요. 로컬 계약이 원본, MR/issue는 선택적 export, 자동 push 금지|
|Temporal · [Activities](https://docs.temporal.io/activities), [retry](https://docs.temporal.io/encyclopedia/retry-policies)|실패 후 진행 복원을 위해 결정론적 workflow와 외부 효과 activity 분리|재시도에는 멱등 키와 대상 시스템 협조 필요. 효과 분류는 채택, 별도 서버·무조건 replay는 거절|
|LangGraph · [durable execution](https://docs.langchain.com/oss/python/langgraph/durable-execution)|그래프 checkpoint와 thread 경계로 사람 개입 후 계속 가능|상태 snapshot은 외부 효과의 사실 증명이 아님. 분기/체크포인트 개념만 차용, 현 단일 사건 전이 유지|
|OPA · [overview](https://www.openpolicyagent.org/docs)|정책 결정과 실제 enforcement point 분리로 설명·감사 가능|Rego/배포 도입해도 host 차단 능력은 생기지 않음. 같은 결정 함수를 CLI·dispatch가 사용, 별도 엔진 보류|
|OpenTelemetry · [traces](https://opentelemetry.io/docs/concepts/signals/traces/), [민감 데이터](https://opentelemetry.io/docs/security/handling-sensitive-data/)|span 관계로 단계별 대기·실행 비용 진단|sampling/외부 전송/저장 부담. evidence는 비표본 로컬 참조, OTLP는 나중에 opt-in scrub된 파생 통계만|
|CodeGraph 계열·[LSP references/call hierarchy](https://microsoft.github.io/language-server-protocol/specifications/specification-3-16/)|구문/심볼 관계로 후보 영향 범위 축소|동적 호출 누락·index stale. 먼저 파일 검색, 실제 지원 언어만 LSP/AST. 결과는 힌트이지 읽기 권한/무영향 증거 아님. graph/vector DB 보류|
|SonarQube · [quality gates](https://docs.sonarsource.com/sonarqube-community-build/quality-standards-administration/managing-quality-gates/introduction-to-quality-gates)|스캔 규칙과 통과 조건 분리, 새 코드 품질을 팀 기준으로 비교|분석기/프로필 버전·규칙 비용, 이슈 0도 무결함 아님. verifier ID·버전·룰 지문 pin한 별도 check로만 고려|
|Dagger · [engine 개념](https://devel.docs.dagger.io/reference/glossary/), [secrets](https://docs.dagger.io/config/secrets/)|입력 명시 container 작업을 로컬/CI 재사용|엔진 준비·캐시 수명·secret 전달 경계. 우선 기존 immutable copy 사용, 캐시 hit를 새 검증으로 표시하지 않음|

실제 사용 패턴과 시장 성과를 구분한다. 예컨대 GitLab의 issue→MR과 Codex의 workspace-write는 **문서화된 사용법**이다. SyncOps의 고객 배포 성과, 각 제품의 실제 비용 절감률, 동일 과제에서의 우위는 확보하지 못했다. 공개되지 않은 SyncOps 내부 구현을 Veyrix의 필수 설계로 쓰지 않는다.

## 기능별 판단 (6.1–6.16)

비용/호환위험/작업충돌은 **상대 추정** 소·중·대 순서(비용/위험/충돌). 현재 확인 근거는 저장소 상대 경로. 시점 F/C/R/W/I/U는 [단계표](PRODUCT_DIRECTION.md) 참조. KEEP은 확장하지 않을 이유까지, REFACTOR는 실제 중복이 생길 때의 국소 변경만 뜻한다.

|책임·현재 상태/근거|분류와 이유 → 기대 효과|비용/위험/충돌 · 영향·시점|검증 기준|
|---|---|---|---|
|정체성/패키지: `package.json`, `VISION.md`의 별도 CLI+host|IMPROVE: 제품 목표와 구현 slice 분리, 사용자가 현재 보장을 과대평가하지 않음|소/소/소 · 안내만 F|배포 README에서도 목표/현재 구별|
|6.1 계약·명세: `tasks.ts`, `acceptance.ts` goal/범위/최소 Gate 고정|EXTEND: 산출물/위험별 spec 참조를 새 계약에서만 추가. 자연어는 draft이지 승인 아님|중/대/중 · schema와 reviewer F|낮은 위험에는 단일 Gate, 정책 축소 및 변경 명세 거부|
|6.2 workflow: `task-transition.ts` 단일 합법 전이|KEEP + 이후 EXTEND: 경로는 선택, 필수 Gate는 불변; 단일 작업 추가 지연 없음|중/중/대 · planner만 W|분기가 필수 검증 생략 시 거부|
|6.3 위임: `pi/extension.ts` 전용 profile에 임의 위임 없음|DEFER: 단일 agent 기준 대비 개선 입증 뒤 독립 읽기 검토부터|대/대/대 · 병렬 writer 금지 W|중복 결과·동일 파일 경합 시 통합 보류|
|6.4 host/routing: `launch-pi.ts`, `task-verifier.ts` 명시 모델·실제 세션 binding|EXTEND: 런타임 능력과 모델 품질/가격 분리. 후보 선택 설명은 새 admission 근거|중/대/대 · 기존 Pi binding 유지 C→W|필수 통제 미충족 후보 제외, 미지원 host에 credential 접근 없음|
|6.5 정책: `verifier.ts:executionBlockReason`, `coding-policy.ts`|IMPROVE: `inspect`와 dispatch에 같은 선행 차단 사유, 정책 선언을 enforcement로 오해 방지|소/소/소 · 출력 추가만 F|검사 exit0이어도 실제 미지원 통제는 실행 전 BLOCKED|
|6.6 executor: `runner.ts`, `docker-backend.ts`, `materialize.ts`|KEEP: shell-free·고정 이미지/복사본. writer/서비스 전체 격리 주장 금지|대/대/대 · 새 provider만 C|부모 사망·대상 바뀜·응답 유실 fault; 다른 backend fallback 금지|
|6.7 검증: `tap.ts`, `test-inputs.ts`, `test-expectations.ts`|KEEP: 이름/bytes/eligible leaf로 대체 통과 차단; 새 verifier는 의미별로 구분|중/중/중 · parser 추가 시 F/C|빈 suite·이름 대체·stale 입력으로 VERIFIED 불가|
|6.8 evidence/저장: `store.ts`, `redact.ts`, `task-store.ts`|IMPROVE: private bounded JSON·scrub 재사용. 무제한 task 누적/보존 의무 추적 필요|중/대/대 · 삭제 없는 inventory부터 R|민감값 미출력, 손상 참조 거부, pending이 있는 삭제 계획 거부|
|6.9 lifecycle/오류: `diagnose.ts`, `file-diagnose.ts`, `handoff.ts`|EXTEND: 불명 효과 별도, 기록된 사실과 다음 조사 근거 연결; 자동 takeover 대체 아님|중/대/대 · 읽기 전용부터 R|사망·reply loss·stopped 컨테이너에도 no-effect/retry 승인 불가|
|6.10 context: `observation.ts`, `git-index.ts` bounded input ≠ semantic index|EXTEND: 요청형 file/symbol lookup. 권한 있는 자료만 revision별 캐시|중/중/중 · 새 선택 provider I|권한 축소 시 cached body 재사용 금지; 탐색비 비교|
|6.11 영향 분석: `input-check.ts`, `handoff.ts` 관측 차이만|EXTEND: 호출자/API/schema/test 후보를 사실·관측·추론·불명으로 분리|중/중/소 · 보고서만 I|동적 의존 누락을 무영향으로 표기하지 않음|
|6.12 지식·Skill/Profile: `managed-ownership.ts`, `MANAGED_WORKSPACE.md`|KEEP ownership, EXTEND 후보: 근거·수명·승인 후 Veyrix 관리 경로로 export. 학습이 권한 변경 못함|중/중/중 · 별도 opt-in U|거절된 후보 비활성, 기존 lock/receipt·Skill bytes 불변|
|6.13 산출물: `acceptance.ts`, `handoff.ts` claim→Gate는 operator 주장|EXTEND: claim→artifact digest→검증 참조를 연결. 문서 차이는 제안만|중/중/중 · 새 schema F|같은 이름 다른 파일·과거 PASS·누락 산출물 거부|
|6.14 관측/성능: `usage-policy.ts`, `local-session.ts`, `HOST_USAGE.md`|IMPROVE: 누락은 UNKNOWN. time/usage·설정 부담 포함 paired 평가로 투자 결정|중/소/소 · offline 분석 F~I|0 비용 대입 금지, 누락률·분모·장애 포함|
|6.15 Core/pack: `src/config.ts`에 Node·TAP·Docker 검증 결합; `local-profile.ts` 고정 module 지문|REFACTOR **조건부**: 두 번째 domain/host가 같은 계약을 소비할 때만 pack별 verifier 해석 추출. versioned data 먼저|대/대/대 · 단일 ESM 유지 U|기존 plan digest/거부 경로 golden 비교, 새 권한 요구 시 새 계약|
|6.16 UX/배포: `src/cli.ts`, `package.json`, `PILOT.md`|IMPROVE CLI 먼저; Studio/API DEFER. npm install과 이미 설치된 deps로 추출 실행은 다름|소/소/소 · 안내·inspect F; read-only UI W 이후|UI 없이 전체 pilot, 잘못된 필수조건/exit 의미 확인|
|회귀·유지비: `test/*.test.ts`, `docker.integration.ts`, `pi.integration.ts`|KEEP 실제 host+fault+단위 분리. mock 성공을 host 인증으로 승격하지 않음|중/소/중 · 전 단계|음성 fixture와 exit/count 보존; fail/skip/NOT_RUN 별도|

**REPLACE/REMOVE:** 지금 교체·삭제할 검증된 제품 기능은 없다. 중앙 DB/메시지 브로커/별도 에이전트 runtime을 기본 전제로 삼는 *설계 대안*은 기각한다. 이 결론은 원본 기록을 삭제할 이유가 아니다. 신규 schema가 필요하면 별도 version, opt-in 새 계약, 구버전 읽기 회귀 및 downgrade 거부를 먼저 정의한다. 동일 plan digest의 의미나 남은 예산을 조용히 바꾸지 않는다.
