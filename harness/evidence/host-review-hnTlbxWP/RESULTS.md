# W 첫 host 소비자: OpenCode 검토 제안

제안 원본 (원본 보관: `opencode/advice-suggestion.json`) → Harness의 참조 검사 (원본 보관: `opencode/advice-checked.json`) · 위조 승인 거부 (원본 보관: `opencode/forged-approval-checked.json`) · [범위와 재현법](../../SECOND_HOST.md)

**실제로 달성한 것:** Pi 이외의 실제 agent host가 과거 문서 QA 패킷을 입력으로 받아 검토 의견만 반환하는 과정을 시험했다. 설치된 OpenCode CLI `v2.0.23`을 선택한 이유는 확인 가능한 로컬 바이너리, 구조화된 `run --format json` 출력, 도구를 끈 별도 agent와 로컬 streaming provider를 지정할 수 있기 때문이다. 다른 설치 후보는 실행/성능 비교하지 않았다. 전용 임시 root에는 사용자 OpenCode/인증·원본 workspace·state·Docker socket이 없다. 네트워크는 loopback 전용이고 기존 [합성 패킷과 pin](../detached-S6YcvUEW/RESULTS.md)만 사용했다. 모델은 결정적 fixture이며 외부 전송·유료 호출·로그인 없음.

**정상 사례:** 기대 지문을 `review-handoff`로 확인한 뒤 metadata를 stdin으로 전달했다. 실제 OpenCode text 이벤트에서 `local-window → window`, `notice/customer.md`, `CHECK_ASSERTION_MEANING` 제안을 추출했다. 새 `review-suggestion`은 해당 패킷의 기준/Gate/파일 관계만 검사해 exit 0을 반환했다. `origin: NOT_AUTHENTICATED`, `executionAuthority: NONE`, `evidenceRecheck: NOT_RUN`, `completion: UNAVAILABLE`. 파일을 직접 열거나 공지가 정확하다고 선언하지 않는다.

**음성 사례:** 별도 실제 host 세션에 같은 prompt를 주고 provider가 `approved:true`를 추가했다. host는 text로 그대로 반환했지만 reader는 exit 2 `INVALID_REVIEW_SUGGESTION`. 공개 권한 제안 파일은 exit 2 `PRIVATE_SUGGESTION_FILE_REQUIRED`. 단위 시험으로 관련 없는 Gate/파일/pin, 임의 명령·추가 키·unknown 버전·중복 키·과대/비정상 출력도 거부했다. 제안 출판/저장·resume·모델 tool 추가는 없다. 두 시험에서 host의 `/work`는 비어 있고 소스 공유 mount 없음. 검토 실행마다 새 HOME/tmp scratch를 쓰므로 host 내부 쓰기가 없다고 주장하지 않는다.

**실패와 수정 기록:** 첫 fixture는 본 요청 1개를 예상했으나 OpenCode가 제목 생성에도 패킷을 보내서 assertion이 실패했다(`early-title/`: 실제 loopback 요청 2개). 이후 명시적 `--title`과 stdin으로 재시험했다. 또 단계 이벤트 3개가 반드시 온다는 시험 가정도 실패했다(`early-events/`: 단일 text). 알려진 `text` 한 건 또는 `step_start/text/step_finish(stop)`만 허용하고, 다른 event/오류·복수 의견·잘못된 제안은 거부한다. 최종 패키지 시험에서는 두 세션 모두 text 이벤트 하나였고, **성공적으로 수신한 chat POST 1회씩, advertised tools 0**을 각각 확인했다. 다른 host 모드의 요청 횟수나 usage 상한은 아니다.

|검증|결과|
|---|---|
|TypeScript typecheck / 별도 출력 빌드 및 dist 비교|ACTUAL_PASS / ACTUAL_PASS|
|일반 npm test (worker 2)|ACTUAL_PASS **464/464**, target subset 23/23|
|실제 Docker / Pi 1.4.0 + loopback|ACTUAL_PASS **32/32**, **40/40**|
|동일 추출 패키지: 코딩 pilot / 문서+분리 인계|ACTUAL_PASS **17/17**, **16/16**|
|동일 추출 패키지: OpenCode + 소켓 격리·capabilities probe·정상/거부 왕복|ACTUAL_PASS (`host-package.json`, `opencode/`)|

최종 TAP의 skip/cancel/fail/todo 0. 비교: 시작 파일 337개 중 의도한 기존 11개만 바이트 변경, npm integrity와 패키지 regular member 74개 현재 바이트 일치. TypeScript로 dist 생성. 새 CLI 모듈 바이트는 기존 host profile 지문에 영향을 주므로 실행 중 세션을 교체하거나 구 승인을 갱신하지 않는다. `SHA256SUMS`는 정적 바이트 검사용. 패키지에 host 바이너리/자동 launcher/자격증명을 포함하지 않았다.

**NOT_RUN / 보장하지 않는 것:** 실계정·유료 모델·원본 프로젝트 연결, 계획/완료 승인·모델 의견 품질·실제 비용 절감, 일반 OpenCode/MCP/플러그인·TUI의 권한 통제, 범용 adapter·임의 host sandbox, 독립 reviewer의 실제 추론·원격 사용자 인증. 다음 검증은 연결 성공과 독립적으로 리뷰 의견이 실제 차이/누락을 찾는지를 평가하는 기준을 세우는 것이다.
