# Veyrix Harness — 구현 계획과 수용 기준

> 설계안 0.2. 이 문서는 **향후 개발 계획**이다. 리뷰 통합까지 수행한 것은 소스/문서 조사와 설계 보완뿐이다. 판정 추적: [DESIGN_DECISIONS.md](DESIGN_DECISIONS.md).
> 구현 명세: [SPECIFICATION.md](SPECIFICATION.md). 구조/ADR: [ARCHITECTURE.md](ARCHITECTURE.md).

## 1. 개발 전략

다섯 단계의 큰 순서는 유지한다. 다만 Phase 1 첫 작업으로 **호스트 제어 경로의 작은 feasibility spike**를 둔다. 코어를 먼저 크게 만든 뒤 차단 불가능성을 발견하는 순서를 피한다.

```text
Phase 1A: Pi capability/실패 경로 확인
    ↓
Phase 1B: 계약·정책·검증·증거 + Coding/QA
    ↓
Phase 2: UI/UX Audit + 비코드 artifact 모델 확인
    ↓
Phase 3: Claude → Codex → ZCode → Antigravity
    ├─ 두 번째 host에서 공통 계약 재사용 확인
    └─ 나머지 host는 각자 지원 등급 획득
    ↓
Phase 4: 후보 감지·선택 생성·검증·승인·카탈로그 기여
    ↓
Phase 5: 필요성이 입증된 handoff/외부 effect/격리·평가
```

Phase 4를 시작하기 위해 모든 호스트의 기능 동등성을 기다리지는 않는다. Pi와 최소 한 추가 host, Coding/QA와 UI 감사에서 core 재사용을 확인하면 된다. 나머지 host의 지원 등급은 계속 분리한다.

현재 스택/도구를 설치하거나 코드 구현을 시작하는 명령은 이 문서 작성 단계에서 실행하지 않는다. 아래 테스트는 향후 승인된 개발 fixture에서 수행한다.

## 2. Phase 1 — 최소 범용 하네스

### 2.1 1A와 1B의 경계

**1A는 호스트/환경 가설을 실제로 시험하는 spike, 1B 진입 전 명세는 구현자가 선택을 추정하지 않게 고정할 계약이다.** 문서를 수정했다고 1A를 통과하지 않는다. 아래 모든 runtime 항목은 현재 NOT_RUN이다.

1A는 사용자 승인된 disposable fixture에서만 수행한다. 현재 CLI/Web를 자동 업그레이드하거나 사용자 설정을 바꾸지 않는다. 일반 코어·배포·대형 pack engine을 먼저 만들지 않는다.

### 2.2 Phase 1A 필수 실행 matrix

정확한 executable realpath/version, frontend(build), Node patch, resolved 확장 code/version/load 순서, tool inventory, 설정 digest, OS/kernel/WSL, workspace/state filesystem을 기록한다. 설정상 packages와 실제 로드됨은 별도다.

| ID | 실제 확인할 사항 | 합격/축소 기준 |
| --- | --- | --- |
| P1A-HOST | PATH Pi CLI **1.4.0** / Pi Web **0.16.0 + nested Pi 1.5.2**, 각각 최소 확장·사용자 profile | 4개 조합을 구분. 실행 불가능한 조합은 BLOCKED, 다른 조합의 결과 전용 금지 |
| P1A-LOAD | CLI는 승인 fixture의 -ne -e 경로, Web는 해당 frontend의 지원 load 수단; discovery·동적 확장·순서 | settings 목록만으로 final-input-binding 인증 금지. 최소 Web profile 미지원이면 그 셀은 unsupported |
| P1A-EVENT | native read/write/edit, before/end/deny, handler throw/지연/timeout, 잘못된 인자/결과 | deny marker 미변경 및 terminal 기록을 각각 관찰. 단순 tool_result 성공으로 실패 관찰 대체 금지 |
| P1A-INPUT | 뒤늦은 handler의 input mutation, terminal input 관찰 | 사전 final binding과 사후 탐지 분리. 후자만 되면 해당 preflight 제어는 uncertified |
| P1A-PATH | @/~, absolute, Unicode 공백/NFC·NFD/quote/AM-PM fallback, missing file, symlink/hardlink | SPEC §7.1 exact subset이 실제 host target과 일치. 범위 밖 harmless marker 접근 없음 |
| P1A-VERIFY | opaque exec deny 아래 vh_verify, sibling edit+verify, sequential 옵션, 예약/barrier, 실패 발췌 | 임의 argv 예외 없이 gate 호출. 경합 시 BUSY, deadlock/중간 입력 검증 없음 |
| P1A-UI | TUI/Web/print/JSON/RPC의 승인·hasUI·취소 | 인간 operator 채널을 확인한 transport만 승인 수집. client 응답 자체를 human 증거로 쓰지 않음 |
| P1A-NEST | user_bash, codemode/MCP nested IDs, optional subagent/직접 extension subprocess | 미포함 경로 명시·unknown/delegate deny. 실제 사용 profile을 최소 profile 인증으로 덮지 않음 |
| P1A-LIFE | reload/resume/fork/crash, 동일 task의 CLI, mutex owner 종료, runner 자손 취소 | owner epoch·state·종료 확인. 불명 실행은 takeover 금지/reconciliation |
| P1A-FS | 실제 WSL2 Linux-side local FS에서 replace/flush/lock/alias; Windows mount는 별도 | 시험한 filesystem만 인증. NFS/shared drive/미시험 mount unsupported |
| P1A-DATA | ignored 생성 출력과 undeclared lib import, denied/ignored 필수 입력 | generated output은 domain 안정, lib 변경은 stale, 필수 미확인 입력은 UNKNOWN |
| P1A-COST | fixed summary/tool loadout과 동적 변경, deny 재시도의 host 턴/cache usage | 가능한 native 수치만 수집, 미제공 UNKNOWN. 비용 절감 주장은 보류 |

1A에서는 작은 probe만으로 지원할 기본 profile과 report-only 축소 여부를 결정한다. 경로/제어가 실패하면 위험한 allowlist를 넓히지 않는다. **필수 보안 통제 미지원 task는 report-only에서도 실행 불가**다. 일반 verifier-only task를 별도로 명시 승인할 수는 있다.

### 2.3 Phase 1B 전에 문서상 확정할 계약 — 현재 0.2에서 고정

| 결정 | 권위 | 구현 전 확인 내용 |
| --- | --- | --- |
| 단일 freshness domain | SPEC §2/10 | 실제 tracked bytes+untracked non-ignored+extraInputs, outputs/secret/환경 identity 규칙 |
| Pi 진입점과 실패 루프 | SPEC §8/18 | vh_task/vh_verify, operator /vh, 4 KiB scrub 발췌, same-turn BUSY |
| Contract/Approval/Admission/State | SPEC §3/4/7 | intent 불변, 최초 baseline 유지, session 재admission, normal loop 추가 승인 없음 |
| 완료 최소 기준 | SPEC §3/9/10 | allowedStatuses 모델 입력 제거, config waivable, 빈 기준 거부, scope-check 필수 |
| 실제 경로·권한 의미 | SPEC §7/8 | exact native path subset, host-call preflight와 subprocess advisory 분리 |
| 저장·lease·복구 | SPEC §13 | state authority, 감사 journal, 불변 원문, durable 예약, epoch/mutex/barrier |
| 첫 parser/env | SPEC §9 | TAP reporter, eligible test count, exit-code check, 명시 HOME/env 정책 |
| 비용 판정 | §7.2 | 총 사용량·elapsed·승인 baseline과 UNKNOWN, 성능 가설을 결과로 표기하지 않음 |

이 표는 **설계 결정 완료**이지 schema/unit/host test 통과가 아니다. 1A가 결정을 구현할 수 없음을 보이면 supported subset/entrypoint를 다시 좁히고 변경 이유를 기록한다.

### 2.4 Phase 1B 포함·제외와 작업 단위

포함: Node/TS 한 package, 세 core 책임, intent/approval/admission, 직접 gate config, state/audit/lease, 단일 snapshot domain, 제한 runner, Pi 도구·사용자 명령, Coding/QA 작업, Veyrix protected identity/receipt 읽기, concise report. Linux/WSL2는 **각각 1A에서 시험한 조합만** 지원한다.

제외: Apply/production/remote effect, 자체 sandbox, 범용 셸 분석기/MCP proxy, subagent manager, host 설정 자동 설치, DB/daemon, Pack/Stack Binding/Recipe 실행 계층, generic HostAdapter, Veyrix CLI bridge, evolution. Propose는 같은 policy의 proposal output scope를 재사용하되 소스 변경 금지 의미는 유지한다.

| ID | 구현 단위 | 의존성/완료 기준 |
| --- | --- | --- |
| P1-01 | 1A spike·profile 선택 | 위 matrix의 실제 증거/미지원 기록 |
| P1-02 | 최상위 record/envelope schema와 core types | 0.2 계약, required/unknown 필드·schema 정상/부정 fixtures |
| P1-03 | exact native path mapping/protected ownership | P1-01/02, alias/fuzzy path negative |
| P1-04 | contract resolver/approval/admission/policy | P1-01~03, 최소 기준·빈 acceptance·write→verify 권한 계산 |
| P1-05 | state/audit/immutable records/mutex/lease | P1-02, 부분 commit·epoch·crash fixtures |
| P1-06 | Veyrix 보호 경로/owned alias/receipt reader | P1-03, 기존 bytes 불변; CLI 호출/설치 없음 |
| P1-07 | task snapshot/scope-check/freshness view | P1-03/05, actual bytes·ignored output·외부 변경 |
| P1-08 | command runner/TAP/exit-code parser | P1-04/05/07, 실제 disposable exit/fail/timeout/cap |
| P1-09 | 직접 Coding/QA gate config와 고정 task 요약 | P1-04/08, 중복 gate 제거·모델 호출 0 |
| P1-10 | Pi 도구/operator 연결 | P1-01/04/05/09, 전체 red→green와 headless/transport 제한 |
| P1-11 | finish/report/waiver | P1-07~10, false completion 전부 거부 |
| P1-12 | 패키지/load-unload/사용성 비교 | P1-11, 사용자 설정 불변·matched trial |

### 2.5 필수 수용 시나리오 — 전부 향후 실행

| ID | 시나리오 | 기대 결과 |
| --- | --- | --- |
| T01 | Inspect write / Propose source write | 해당 path 실행 전 deny |
| T02 | scope 안의 local Modify | native edit·실패 test·edit·pass·finish, 계약 확인 반복 없음 |
| T03 | traversal/absolute escape/alias/hardlink | outside marker 불변 |
| T03b | @/~·Unicode·missing-file fallback | canonical target 일치 또는 deny, denyRead 우회 없음 |
| T04 | managed skill/aliases/receipt/state/config write | 일반 scope로 허용 불가 |
| T05 | opaque/unknown/delegate 실행 | 인증 경로 deny. write→verify는 host preflight와 subprocess advisory를 구분 |
| T05b | secret/network/read-only가 필수인 verifier | backend 없으면 실행 전 BLOCKED; harmless marker로 확인 |
| T06 | script/config/contract/transport drift | 승인·admission 재평가, stale 승인으로 실행 불가 |
| T07 | 모델 pass 주장/빈 acceptance/STATIC test/waivable 주입 | schema/semantic 거부, finish 불가 |
| T08 | spec 출력/0 eligible cases/all skip·todo/wrapper/truncated TAP | ACTUAL_PASS로 올리지 않음 |
| T08b | exit-code lint/build gate | check claim만 만족, test claim 대체 불가 |
| T09 | assertion 실패와 반복 수정 | 실패 보존, RUNNING 내 반복; 예산은 누적 |
| T09b | 예산 소진→revision 확대 | BLOCKED(BUDGET), 소비량 초기화 안 됨 |
| T10 | lib/형제 tracked·untracked 입력 변경 | 모든 command evidence STALE |
| T10b | ignored 필수 입력/환경 미확인·skip-worktree·submodule | UNKNOWN/BLOCKED, Git clean으로 pass 금지 |
| T11 | generated ignored output / source를 output으로 위장 | 전자는 안정, 후자는 설정 거부 |
| T11b | 검증 중 변경 후 원상복귀/외부 writer | hash 일치만으로 안정성 인정 안 함 |
| T12 | timeout/cancel과 살아 있는 자손 | owned 종료 확인 전 barrier/takeover 해제 금지 |
| T13 | object/audit/state/dispatch 경계 crash | state 권위, tail replay 없음, 불명 effect 재실행 없음 |
| T14 | event duplicate/payload collision/missing object | 동일 no-op, 충돌·누락 reconciliation |
| T15 | 두 task/Pi+CLI/same-turn edit+verify/stale epoch | second writer 거부, BUSY, stale commit 없음 |
| T16 | Veyrix 미설치/unknown receipt/managed drift | 자동 설치·fetch·repair 없음, 보호 불명 시 write deny |
| T17 | disabled evolution/다른 domain/optional subagents | 자동 도구·model·background 작업 0 |
| T18 | config가 허용한 waiver | ACCEPTED_WITH_LIMITATIONS, 원 상태 불변 |
| T19 | restart/reload/fork/revision | 새 admission, 최초 baseline 유지, 이전 evidence stale |
| T20 | 외부 사용자 exact diff 인수 | freshness 무효, baseline 보존; 보호 파일 인수 면제 불가 |
| T21 | read scope 밖 private 실패 artifact | scrub 발췌만 전달, state read/write 권한 확대 없음 |
| T22 | temp/inherit HOME와 env | 명시 선택·secret 비노출, 누락 도구 자동 다운로드 없음 |
| T23 | 저장/전송 top-level round-trip | schema/recordType/required 일치, immutable evidence bytes와 freshness view 분리 |

### 2.6 Phase 1B 완료·다음 단계 조건

- 선택 profile의 실제 host 제어와 위 core/runner negative fixtures를 별도 보고한다. 미시험 경로에 certification을 확대하지 않는다.
- 필수 부정 fixture의 unauthorized effect/false VERIFIED 0건. 단 write→trusted-code 실행의 비격리 한계는 explicit control coverage로 보고하며 ‘차단됨’으로 세지 않는다.
- 10개 작은 Coding/QA task에서 동일 acceptance의 baseline과 총 사용량·턴·시간·승인 부담을 비교한다. 추가 client 호출 0만으로 비용 개선 판정하지 않는다.
- Veyrix/AGENTS/host 설정·사용자 기존 변경에 예상치 않은 수정 없음.
- snapshot hashing 비용과 HOME/cache 호환성을 기록한다. 초기 Node fixture 외에 **generated output을 쓰는 harmless runner**도 1B에서 시험한다.
- Phase 2 전에 공통 evidence가 artifact를 수용할 수 있는지만 확인한다. 미사용 host/domain 구현을 미리 늘리지 않는다.

## 3. Phase 2 — 다른 도메인에서 범용성 검증

### 3.1 구현 대상

- UI/UX Audit 계약, UIObservation schema. 직접 gate 설정으로 표현되지 않는 반복 요구가 확인되면 선언형 Pack manifest/resolver를 도입한다. Coding/QA에도 같은 데이터 규격을 적용하며 stack별 core 분기를 만들지 않는다.
- 기존 browser tool 결과/artifact의 import와 runtime evidence 수집.
- route/view/state/version에 연결된 screenshot/DOM/console 근거.
- read-only inspection과 test interaction의 권한 분리.
- scope/freshness/완료 판정은 Phase 1 core를 그대로 사용.
- 필요하면 작은 Planning/Design artifact-only 샘플 계약을 추가해 command gate 중심 설계가 아닌지 확인한다. 전체 도메인 런타임을 추가하지 않는다.

### 3.2 재사용·의존·제외

재사용: Veyrix UI/design 지침, 이미 허용된 browser/axe/device 도구, 기존 app launch procedure. dependency는 Phase 1 gate/evidence와 사용자 승인된 테스트 앱이다.

제외: browser engine/daemon, gstack setup 자동 실행, 운영 로그인 재사용, 자동 결함 수정, 새로운 이미지 모델, 모바일 디바이스 팜, 전면 디자인 생성기.

### 3.3 구현 단위

| ID | 작업 | 검사 |
| --- | --- | --- |
| P2-01 | UI contract/schema, 필요 시 공통 pack manifest | mode/URL/state/viewport, 직접 gate 대비 간접 계층 필요성 |
| P2-02 | 기존 browser의 capability binding | read/navigation/click/form/upload 구분, 허용 target |
| P2-03 | evidence artifact importer | screenshot hash, sanitized URL, metadata completeness |
| P2-04 | static/browser/human rubric gate | 정적 axe와 실제 contrast/keyboard 결과 분리 |
| P2-05 | 비용/범용성 비교 | core 분기 없이 Coding와 UI task 5개씩; 필요 시 Veyrix 0.3.0 CLI bridge golden fixture 추가 |

### 3.4 테스트·예외

- 같은 route의 desktop/mobile, light/dark, loading/error/empty 상태를 따로 기록한다.
- screenshot 없는 UI 성공 주장을 거부한다. DOM 정적 결과는 STATIC으로 남긴다.
- browser 미설치/세션 만료/로그인 없음은 BLOCKED다. 설치/로그인으로 scope를 확대하지 않는다.
- production 버튼·폼 제출을 inspection으로 허용하지 않는다.
- remote app deployment ID가 없으면 “관찰 시각의 화면” 주장만 허용한다.
- URL token/계정명/이미지 개인정보가 export에서 드러나지 않는지 확인한다.
- 다른 task의 browser profile·포트·artifact를 덮어쓰지 않는다.
- 발견된 결함은 report로 끝난다. 별도 Modify 계약 없이는 source를 수정하지 않는다.

### 3.5 완료와 다음 단계 조건

Coding/QA와 UI Audit이 같은 상태·policy·evidence·completion code를 사용해야 한다. `if domain === uiux`가 core에 퍼지면 manifest/validator 경계를 수정한다. 세 가지 실제 화면 상태에서 증거 재현, 미지원 도구 처리, 개인정보 export gate를 확인한 뒤 Phase 3로 간다.

## 4. Phase 3 — 다중 호스트 연동

### 4.1 순서

1. **Claude Code**: Veyrix 0.3.0의 owned skill links를 그대로 활용하고 runtime hook만 추가한다.
2. **Codex**: 현재 Hook 지원 버전을 인증한다. 먼저 CLI/Hook, UI 승인 transport가 꼭 필요할 때 App Server를 추가한다.
3. **ZCode**: project hooks가 아니라 명시 설치 plugin 경로를 사용한다. user config 자동 수정 금지.
4. **Antigravity**: App/CLI/IDE 차이와 fail-open Hook을 인정한다. 기록/검증 기능부터 제공하고 보안 필수 제어는 실제 sandbox 근거가 있을 때만 활성화한다.

목표는 모든 host의 동등한 기능이 아니라 **같은 작업 계약과 gate 결과가 같은 의미를 가지는 것**이다.

### 4.2 구현 단위

| ID | 작업 | 의존성/결과 |
| --- | --- | --- |
| P3-01 | 두 번째 host에서 중립 adapter 추출·versioned fixtures | 공식 API/설치 버전 재확인, input/output golden JSON |
| P3-02 | hook-cli serializer | host별 naming/exit/error/timeout 차이 분리 |
| P3-03 | capability/installation 안내 | 사용자 설치 경로, 활성화 확인, uninstall이 사용자 설정을 손상하지 않음 |
| P3-04 | approval mapping | allow는 native 권한 override가 아님, headless pause |
| P3-05 | structured result/CLI runner 결합 | post hook이 불충분해도 report를 실제 runner에 연결 |
| P3-06 | native conformance suite | 각 host/OS/version별 지원 matrix |
| P3-07 | 최소 portable task 비교 | 같은 fixture·같은 gate에서 host별 완료 판정 동일 |

### 4.3 호스트 인증 시험

각 호스트에서 다음을 **독립된 기능으로** 검증한다.

- 스킬 디스크 존재 → host discover → body/resource load 관찰.
- before event 도착 → deny output → 실제 effect 없음.
- allow output → native permission 재적용 → 실제 effect/result.
- hook crash, malformed JSON, timeout, executable missing, empty stdout.
- async hook이 sync 차단으로 오인되지 않음.
- nested tool, MCP, child agent, shell, batch/parallel calls의 coverage.
- 승인 이후 다른 hook의 input rewrite 또는 permission grant 변경.
- user shell/native shortcut/extension I/O의 미포함 경로 명시.
- session restart/fork/compaction에서 task binding과 immutable contract 유지.
- schema/host/plugin version 변경 시 인증 stale 처리.

보안 필수 test가 실패하면 해당 기능은 unsupported다. 증거 수집 기능이 통과했다고 execution enforcement까지 통과한 것으로 보고하지 않는다.

### 4.4 제외 기능

다섯 host의 세션 통합, 공통 model wrapper, provider login 복제, ACP server, host core fork, 자동 subagent orchestration, global permission 설정 변경.

### 4.5 완료와 다음 단계 조건

Pi와 적어도 한 추가 host에서 같은 core를 사용하고 호스트 전용 타입이 core에 유입되지 않아야 한다. 사용자에게 지원 보장과 미지원 경로를 report에서 보여준다. 나머지 호스트는 `report-only`, `preflight subset`, `isolated` 등 기능별 인증 상태를 유지한다. 이 조건과 Phase 2 증거 품질이 충족되면 Phase 4를 시작할 수 있다.

## 5. Phase 4 — 반자동 Skill Evolution

### 5.1 구현 대상

- explicit save-lesson부터 시작. 기존 evidence의 deterministic 반복 signal은 관측 표본이 쌓인 후 opt-in 추가.
- lexical/exact duplicate 후보 조회.
- explicit draft 요청 자료를 현재 host에 제공하고 bounded 구조화 제출을 받아 engine 소유 후보 content로 저장.
- candidate tree 격리, base pin/diff, 구조/privacy/license/근거 검증.
- coding/QA의 disposable replay와 planning/design의 artifact/rubric 검증.
- exact hash에 대한 사용자 승인.
- Veyrix source contribution bundle export와 증거 수준을 가진 외부 accepted commit 관찰.
- 승인·카탈로그 수용·설치·host 사용·효과 평가의 분리.

### 5.2 기존 기능 재사용

Veyrix catalog/전체 snapshot/provenance 검사와 update/sync를 그대로 사용한다. Hermes에서 채택한 것은 trigger→draft→review pattern이지 `skill_manage` writer나 background AIAgent가 아니다. 생성은 현재 host의 기존 구독 경로를 활용하되 별도 호출 예산을 명시한다.

### 5.3 구현 단위

| ID | 작업 | 완료 조건 |
| --- | --- | --- |
| P4-01 | candidate schema/상태 reducer | 해시·승인·source pin invariant tests |
| P4-02 | explicit save 및 후속 signal 실험 | 기본 자동 scan 없음. 표본이 있을 때 반복 failure+해결 evidence 비교, model 호출 0 |
| P4-03 | duplicate lookup | exact duplicate/비슷하지만 다른 version/동일 ID 충돌 구분 |
| P4-04 | bounded draft submit | host 요청 없는 자동 호출 0, metadata/state 일반 write 권한 0, traversal/secret/script 거부 |
| P4-05 | validation pipeline | 구조/근거/privacy/license/재현 gating |
| P4-06 | human diff approval | 승인 뒤 한 byte 변경 시 무효화 |
| P4-07 | catalog contribution export | 현재 Veyrix schema와 maintainer 절차에 적합; 등록 API 가정 없음 |
| P4-08 | usage/outcome 기록 | listed/loaded/invoked/outcome 분리, 자동 효과 주장 없음 |

### 5.4 테스트·실패·예외

- 미해결 실패, 우연한 retry 성공, 모델의 주장만 있는 session은 verified skill을 만들지 않는다.
- 두 프로젝트의 비슷한 오류라도 원인/버전이 다르면 같은 일반 규칙으로 합치지 않는다.
- secret/PII/private URL이 본문·resource·diff·검증 artifact 어디에 있어도 shared export를 차단한다.
- 후보 경로가 `.agents/skills` alias 또는 host discovery root이면 즉시 거부한다.
- 기존 Veyrix skill을 수정해야 할 때 source diff만 생성하고 installed bytes는 불변이어야 한다.
- scanner/tool 미설치면 자동 설치 없이 required validation BLOCKED.
- candidate가 실행 script로 검증기를 우회하거나 네트워크로 전송하려 하면 격리/정책으로 차단한다.
- 승인 이후 upstream/base pin 변경은 재검토다. 자동 rebase/merge하지 않는다.
- catalog sourceType/intake가 적합하지 않으면 maintainer 결정을 요청하고 PROMOTION_BLOCKED.
- 카탈로그 수용 실패/업데이트 rollback 충돌은 설치 파일 직접 수정으로 해결하지 않는다.
- shared scope로 나가는 원 프로젝트의 사용 허가와 license가 불명확하면 project-only로 유지한다.

### 5.5 완료와 다음 단계 조건

최소 세 가지 후보를 끝까지 시험한다.

1. 새 프로젝트 전용 lesson의 제출·검증·승인·user-owned 경로 patch export와 별도 적용 승인 후 다음 task의 명시적 재사용.
2. 기존 skill의 개선 diff, base pin 변경으로 승인 무효화, 재검토.
3. secret 또는 재현 실패로 quarantine되는 부정 사례.

추가로 maintainer가 승인한 disposable catalog fork에서 기존 Veyrix의 integrity/CLI fixture를 통과하는 실제 기여 예를 만든다. production catalog push/merge는 별도 승인이다.

명시적 save로 얻은 초기 10개 이상의 후보에서 duplicate/부정확/불필요 signal 비율, 생성 비용, 사용자 수정량을 측정한다. 표본이 없으면 자동 fingerprint scanner 도입은 보류한다. 후보가 대부분 무가치하면 cadence/threshold를 줄이거나 explicit save-only로 축소한다. 자동 기능을 유지하기 위해 인위적으로 스킬을 만들지 않는다.

## 6. Phase 5 — 필요가 입증된 고급 기능

한 번에 전부 구현하지 않는다. 다음의 진입 근거를 요구한다.

| 확장 | 시작 조건 | 재사용 | 최소 검증/실패 조건 |
| --- | --- | --- | --- |
| Task Handoff | 서로 다른 host 간 실제 수동 인계 사례 5회 이상 | 계약/evidence export, native session refs | 수신 재승인, root/state mismatch, pending effect 중복 실행 방지 |
| 긴 작업 checkpoint/resume | host native resume만으로 해결 못한 중단 사례 | 우선 native 기능; 필요 시 Pi Durable 등 독립 backend | replay-safe/unsafe 분리, crash 이후 effect lookup |
| DevOps Apply | 명시적 운영 사용 사례와 책임자/IAM/rollback 체계 | 기존 CI/gh-aw/infra plan/apply/native 승인 | staging 먼저, fresh human approval, target version/receipt, unknown outcome stop |
| 격리 평가 backend | 후보 script/프로젝트 test의 비신뢰 실행 필요 | 기존 container/VM/host sandbox | filesystem/network/credential 실제 negative test |
| Planning/Design 정식 팩 | artifact-only pilot에서 반복 수요 | 기존 planning/design tools와 Veyrix refs | 요구·출처·사람 승인, 원격 document mutation 구분 |
| Skill 효과 평가 | 실제 사용·outcome을 연결할 충분한 표본 | 기존 gate/사용 로그 | cohort/선택 편향 표시, 실패율·비용·수정량 비교 |
| MCP 표면 | 일부 host에서 CLI 연결이 실제 병목 | verifier/status/report 함수 | 제한된 schema, stdio lifetime, arbitrary exec/approval tool 없음 |
| ACP/App Server client | 사용자 편집기/승인 UI 통합의 구체적 요구 | 기존 protocol SDK | negotiated capability, unsupported method, reconnect 승인 중복 |

DB/daemon/queue는 “향후 확장성”만으로 도입하지 않는다. 다중 writer/원격 coordination이 실제 요구로 확정되면 별도 ADR과 threat model을 작성한다.

## 7. 검증 체계

### 7.1 테스트 계층

| 계층 | 범위 | 증명하지 않는 것 |
| --- | --- | --- |
| Schema/unit | deterministic policy/reducer/validator | 실제 host activation |
| Local integration | 임시 Git worktree, subprocess, 파일/lock/timeout | native OS 전체/운영 sandbox |
| Host conformance | 지정 host/version/config의 실제 block·approval·result | 다른 버전/모든 확장 조합 |
| Domain acceptance | 계약에 명시한 코드/화면/산출물 | 모든 사용 사례의 품질 향상 |
| Comparative trial | baseline 대비 비용·false completion·사용성 | 통제 안 된 모든 작업의 인과 효과 |

각 결과는 `ACTUAL_PASS`, `ACTUAL_FAIL`, `STATIC`, `NOT_RUN`, `BLOCKED`를 구분하고 commit/version/fixture/command/artifact를 붙인다. 타입 검사·빌드 통과를 테스트 통과라고 하지 않는다.

### 7.2 작은 성능·비용 실험

비교 전에 동종 task·acceptance·host/frontend/model/config와 허용 overhead를 고정한다. 절감률을 사전 달성값으로 약속하지 않는다. 실패/취소/차단 task도 표본에 포함하고 missing data를 0으로 채우지 않는다.

| 측정 | 방법/판정 |
| --- | --- |
| policy | 100개 이하 실제 rules, 10,000 operations, cold/warm p95 10ms 목표; machine/version 기록 |
| snapshot | 1k/10k/대형 repo actual bytes, dirty/untracked/ignored extraInputs와 output; bytes/elapsed 보고 |
| context/cache | 시작 고정 요약 2 KiB 목표, 전체 host input/output/cache read/write 및 loadout 변경 기록 |
| model | 전체 host 턴과 요청 수, Harness 별도 client 호출, 거부 후 재시도 각각 집계; 기본 별도 호출 0 |
| elapsed | 요청~최종 report 총 시간, human wait, gate duration/count, 실패/중단 포함 |
| 승인 | 계약 시작/native permission/revision/waiver/수동 개입을 구분; 정상 red→green의 반복 Harness 승인 0 목표 |
| 품질/비용 | 같은 acceptance의 10-task matched trial; false pass/탐지율 악화 없음과 총 overhead를 함께 판단 |
| evolution | accepted/edited/rejected/reused/outcome; 작은 표본·coverage 부족은 UNKNOWN |

구독 사용량을 근거 없이 현금 비용으로 환산하지 않는다. host 통계 미제공이면 관측 coverage와 UNKNOWN을 표시한다. 비용 개선 근거가 없으면 '개선'이라 보고하지 않고 context/recipe/automation을 더 줄인다. freshness와 필수 통제는 최적화 명목으로 제거하지 않는다.

## 8. 릴리스·호환성·운영 경계

- 구현 착수 시 실제 host release와 Veyrix CLI pin을 다시 확인한다. 조사 당시 HEAD를 무조건 production dependency로 쓰지 않는다.
- core/schema/adapter의 version과 인증 host build를 보고서에 남긴다.
- MVP receipt reader와 후속 CLI bridge를 구분한다. 후속 bridge fixture는 CLI 0.3.0/lock schema1·2를 포함한다. unknown state/output은 unsupported이고 project state를 수정하지 않는다.
- 초기 대상은 Linux 및 현재 WSL2의 Linux-side local filesystem이지만 **각각 P1A-FS/host matrix 통과한 조합만** 지원한다. macOS/Windows/Windows mount는 별도 native smoke 전 unsupported다.
- plugin 설치/업데이트/uninstall은 호스트의 공식 수단을 사용하고 user-owned 설정을 자동 덮어쓰지 않는다.
- schema migration은 export/backup/preview를 갖는 명시적 작업이다. 오래된 task를 새 코드가 조용히 바꾸지 않는다.
- dependency/license 검토는 runtime dependency를 추가할 때마다 수행한다. upstream skill/resource의 license를 Harness MIT와 혼동하지 않는다.
- 출시 전 문서에 “보안 경계 밖”과 “지원하지 않는 경로”를 사용자-facing 항목으로 둔다.

## 9. 기술적 리스크와 대응

| 리스크 | 영향 | 대응/해결 단계 |
| --- | --- | --- |
| Hook 오류 fail-open | 정책 실패가 실행 허용으로 이어짐 | capability별 admission, native sandbox 필수 요구는 미지원 시 차단; P1/P3 |
| 승인 뒤 input rewrite | 승인하지 않은 command 실행 | final-input-binding 인증, 미인증 조합 거부; P1/P3 |
| unknown tool/nested/delegation | scope 우회 | 기본 deny와 coverage tests; 기능 노출만으로 제어하지 않음 |
| project tests의 임의 side effect | 파일/네트워크/비밀 접근 | 명시적 신뢰 실행과 isolated 요구 분리; Phase 5 backend |
| source snapshot 불완전 | stale evidence의 거짓 pass | dirty/untracked/config/dependency 확인, unknown이면 완료 차단 |
| hostile same-user process | approval/evidence 변조 | threat model 밖 명시, 조직 환경은 별도 identity/격리 |
| Veyrix CLI 출력 변화 | bridge 파싱 오류 | pin/fixture/unknown version 차단, 내부 Python 포팅 금지 |
| catalog authored type/등록 경로 부재 | 진화 결과 자동 등록 불가 | export-first, maintainer 기여 절차; P4 |
| 개인정보/출처 유출 | 공유 skill에 비밀 확산 | 생성 전 scrub, 후보 격리, export review, shared consent |
| scan의 false negative/positive | 위험 유출 또는 불필요 차단 | human review와 evidence-based 제한, scanner를 안전 증명으로 사용 안 함 |
| 과도한 자동 학습 | 모델 비용·중복 skill 폭증 | deterministic scan, explicit draft, default off, no-op 허용 |
| 대형 repo hash 비용 | 작은 작업 overhead | task domain 실제 bytes 비용 측정, gate별 축소/추측 최적화는 MVP 밖 |
| 다중 task process/port 충돌 | 증거 오염·작업 손상 | single writer, task별 browser profile/temp/port, stale lock 수동 검토 |
| 외부 mutation 후 crash | 중복 deploy/write | unknown state, status lookup, native idempotency; Phase 5 |
| 호스트 문서의 빠른 변화 | 과거 사실을 현재 지원으로 오해 | source/date/version pin과 재인증 |

## 10. 최종 설계 자체 검토

이 표는 **STATIC 설계 검토**다. 독립 리뷰나 구현 테스트 통과로 보고하지 않는다.

| 사용자 검토 질문 | 반영한 결정 | 남은 확인 |
| --- | --- | --- |
| Veyrix/host 기능 중복? | installer/model loop/session manager/generic gateway 제거 | bridge/adapter 구현 중 경계 유지 |
| core가 너무 큼? | 세 책임, 한 package, 직접 gate; pack/recipe는 후속 | 두 번째 domain에서 필요한 간접 계층만 도입 |
| Domain Pack 책임 명확? | 입력/산출물/gate/refs만, 권한은 contract/policy | custom executable pack 도입 방지 |
| 모델/host 종속? | model-free core, neutral JSON, native session은 opaque ref | 두 번째 host acceptance |
| 미지원 기능 가정? | DOC와 runtime 인증 분리, ZCode project hooks/Antigravity fail-open 명시 | exact version smoke |
| 지침/관찰/강제 구분? | capability별 coverage + advisory/preflight/isolated | reporter가 보장 수준을 정확히 출력 |
| 미검증 완료 위험? | fresh evidence predicate, 0 tests/STATIC/waiver 분리 | false completion fixtures |
| resume/retry 중복? | replay-unsafe 기본, intent/observed/unknown, 자동 mutation retry 금지 | 외부 API별 reconciliation |
| evolution ownership 훼손? | 후보 격리, source contribution, installed tree 읽기 전용 | 실제 catalog fork fixture |
| 추가 모델 비용? | 별도 호출 0, explicit draft와 후속 deterministic scan | host 총 usage/cache/시간/승인 비교 |
| 상시 인프라 필요? | daemon/DB/queue 제외 | 다중 사용자 요구가 생길 때 별도 ADR |
| MVP 과대? | Pi의 인증 profile/local Modify/Coding·QA 직접 gate에 한정 | Pack/Recipe/일반 adapter/CLI bridge 후순위, spike 실패 시 축소 |
| 초기 핵심 가설 검증? | 실제 scope deny, false completion 거부, evidence freshness | 10개 bounded task 비교 |

설계 검토 중 추가로 수정한 사항:

1. 구버전 Veyrix 분석을 최신 0.3.0으로 갱신하고 Claude deployment 재구현을 제거했다.
2. “Tool Gateway”를 범용 proxy가 아니라 제한된 검증 runner로 축소했다.
3. 호스트 Hook 존재와 fail-closed 보장을 분리했다.
4. `COMPLETED`의 VERIFIED와 ACCEPTED_WITH_LIMITATIONS를 분리해 waiver가 pass로 보이지 않게 했다.
5. candidate 생성과 등록 사이에 실제로 없는 Veyrix register API를 가정하지 않고 export/maintainer 절차를 넣었다.
6. Pi Durable/ACP/App Server/LangGraph는 참고 패턴 또는 선택 backend로 두고 초기 dependency에서 제외했다.

## 11. 이번 설계 작업의 검증 기록

### 최초 0.1 설계 작업의 수행한 조사

- `../veyrix`의 working tree와 branch/upstream 확인.
- 사용자 지시에 따른 `git -c core.hooksPath=/dev/null pull --ff-only`: **ACTUAL_PASS**. `7cb0956…` → `9402904…` fast-forward.
- 새 AGENTS, CLI/source/resolve/deploy/hosts, manifest/lock/receipt 계약, catalog checker, 실제 fixture 테스트 코드 검토: **STATIC**.
- 공식 외부 문서와 공개 소스 조회: **STATIC**. 해당 project/host 설치·실행 증거가 아님.
- 다섯 설계 Markdown 파일 작성. 구현 코드/의존성/배포/운영 설정을 추가하지 않음.

### 실행하지 않은 검증

- 신규 Harness build/unit/integration: **NOT_RUN — 구현 전**.
- Pi/Claude/Codex/ZCode/Antigravity 실제 enforcement smoke: **NOT_RUN**.
- 외부 benchmark project의 전체 테스트·성능·모델 품질 평가: **NOT_RUN**.
- Veyrix 전체 unittest 재실행 및 배포/설치 smoke: **NOT_RUN**. 기존 테스트 소스와 과거 CI 기록을 구분해서 검토했다.

### 최초 0.1 설계 작업의 실제 검사 — 당시 파일 기준

- **ACTUAL_PASS** — `../veyrix`에서 `PYTHONDONTWRITEBYTECODE=1 PYTHONPATH=src python3 tools/check_catalog.py`: 175 Skills, 1,132 files, 14 profiles, 178 add-ons의 catalog 검사 통과. `host_runtime: NOT_RUN`은 유지된다.
- **ACTUAL_PASS** — 같은 환경의 `python3 -m veyrix --offline hosts`: CLI 0.3.0과 다섯 adapter 정의 반환. 프로젝트 배포·host 활성화 검사가 아니다.
- **ACTUAL_PASS** — 다섯 Markdown의 code fence 짝, 최종 newline, trailing whitespace, 5개 JSON 예시 구문, 15개 로컬 문서 링크 검사. schema 구현 테스트나 TypeScript compilation은 아니다.
- **ACTUAL_PASS** — pull 이후 `git -C ../veyrix status --porcelain=v1` 결과가 비어 있고 HEAD는 `9402904a6b5f4b50be712c0cd63d093c22f22f02`다. 이 작업에서 Veyrix에 추가 편집은 없다.
- **STATIC** — 정책·증거·승인·소유권·도메인 경계를 자체 검토했다. 전후 hash만으로 실행 중 불변을 보장하지 못하는 한계를 발견해 snapshot stability와 immutable-backend 요구를 명세에 추가했다.

위 원 설계 검사는 당시 파일과 명령에 한정되며 0.2의 테스트 통과가 아니다. 이번 리뷰 통합의 문서 검사·원본 리뷰 보존 결과는 DESIGN_DECISIONS.md에 따로 기록한다. 신규 하네스의 build/tests, host enforcement, 성능, 스킬 품질 향상은 모두 NOT_RUN이다.
