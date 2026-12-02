# Gate 예약↔run writer 및 비교 준비 — 검증 결과

대상은 폐기용 로컬 workspace, 빈 상태 root, 승인된 기존 Docker endpoint/image, 전용 Pi fixture와 제안 전용 OpenCode다. 개인 계정·실모델·원본 프로젝트·외부 레지스트리 사용 없음. 같은 버전명 `veyrix-harness@0.1.0`이므로 아래 tarball 지문으로 구별한다.

|검증|관찰한 결과|
|---|---|
|타입 검사 / 빌드|`npm run typecheck`, 별도 dist에서 `npm run build` 종료 0. 최종 빌드 트리와 배포 dist 비교 일치|
|일반 / 실제 Docker / 실제 Pi|`npm test` **485/485**, `npm run test:docker` **33/33**, `npm run test:pi` **40/40**. 최종 TAP fail/cancel/skip/todo 0. Pi의 provider는 결정적 loopback fixture|
|실제 중단|Docker runner가 실행 중인 것을 확인하고 부모 CLI에 SIGKILL. v1은 대상 없음, opt-in v2는 시도 UUID가 아닌 정확한 run UUID만 제공. 두 경우 task history 0, 시도 예약 1, 20,000ms 예약/차감 및 세션 유지. v2 `pending-handoff.json`은 `INCOMPLETE`, 선택한 대상의 `diagnosis.json`에서도 생존 `UNKNOWN`. 테스트 소유 리소스만 테스트 드라이버가 처리|
|저장소 실패 경계|직접 production writer 호출에 fault 주입: intent만, 기존 디렉터리 충돌, 짧은 owner, state 전 owner, reserved 응답 유실, 실행 직전 owner 손상, verifier 결과 뒤 task commit 실패. 해석 가능한 양측 자료에서만 진단 target; 과거 PASS를 history로 채택하지 않고 재실행 거부. owner 각 결합 키·private mode·조회 중 유실도 검사|
|패키지 상호운용|v1 계약은 직전 패키지로 생성·승인하고 현재 패키지로 실행 PASS. 새 패키지로 생성·승인한 v2는 실제 직전 CLI가 exit 2 `CORRUPT_TASK_RECORD`로 거부. 거부 전후 상태 트리(권한/파일 bytes)와 Gate marker 동일. 현재 패키지는 승인된 Gate만 실행해 `attemptId != evidenceId`, owner 일치. 이전 작업을 변환하지 않음|
|같은 최종 패키지 소비자|장바구니 **17/17**, 문서 QA·detached **16/16**, bundled-case 호환 **6개 그룹**, 두 작업의 clean/seeded review calibration. 실제 OpenCode 2회·loopback 요청 2회·도구 광고 0: bound proposal 수용, 위조 승인과 공개 note 거부. 독립 모델 판단은 시험하지 않음|
|평가 도구|최종 패키지의 Python 도구로 합성 10개 슬롯×3 arm 배정, 결과 29행(미보고 1건 포함), 같은 계획 재생성, 거부 9종 확인. 근거: `plan-input.json`, `schedule.json`, `fixture-score.json`, `eval-package.json`. `success`/시간/비용은 임의 입력 교정값으로 실제 성능 관측이 아님|

**발견·수정:** 첫 typecheck는 내부 Gate 경로 변수와 task binding 이름 충돌로 실패(`typecheck-1.log`). 추가한 복수 Gate 재현은 처음 `INVALID_RUN_BINDING`으로 **ACTUAL_FAIL**(`multi-red.tap`). 실행 인스턴스에 계약 전체 Gate가 아니라 이번 예약에서 선택한 Gate 하나만 넘기도록 수정하여 `multi-green.tap` 및 최종 전체 시험 통과. 첫 아카이브 비교 스크립트는 npm pack JSON이 배열일 것으로 잘못 가정해 KeyError로 중단(그때 evidence 디렉터리 생성 전); 실제 package명 키를 읽어 최종 tar 멤버/해시를 비교했다.

**보존**: 이전 기록을 덮어쓰지 않고 새 디렉터리 생성. 전 상태 일반 파일 420개 중 기존 변경 24개, 신규 근거 디렉터리 생성 전 새 파일 7개(목록 `comparison.json`); 기존 evidence/역사 문서/lockfile 미변경. 최종 tar의 regular member 82개를 현재 파일 bytes와 비교하고 npm integrity 대조. 이전 tar SHA256 `2bf457ce5c051abaf23ebfa959a4a63cf26307fd3ed56e2fbf18a57def73fae2`; 이번 `veyrix-harness-0.1.0.tgz` SHA256 `546589a12d7b3bd90fec84a8d2087903cb8b69a73dbe3d599532fa6d9359bd8c`. 임시 시험 경로 `/tmp/vh-bound-run-FEfx6k9E`는 보존 보장 없음. `SHA256SUMS`는 보관 파일 정적 비교이며 독립 인증이 아니다.

**미입증 / NOT_RUN**: fsync 사용과 주입된 실패·실제 부모 사망이 전원 차단 모든 조합, 외부 writer 배제, ABA 부재, 실제 정산을 증명하지 않는다. 기존 version이 독립 standalone verifier를 호출하는 것까지 중재하지 않는다. 자동 복구·잠금 해제·예산 반환 및 모델 권한 확대 없음. `freshness: UNKNOWN`, `completion: UNAVAILABLE`, `claimTruth: NOT_ESTABLISHED`. 실사용 효과·비용·독립 채점은 미측정. 비교 연구는 미노출 실제 과제, 성공 기준 및 계정·비용 승인이 먼저다. 두 번째 편집 host, 동시 위임과 병합, 영향 힌트로 Gate 생략, 외부 pack·Skill 배포·원격 서비스는 이 결과의 적용 범위가 아니다.
