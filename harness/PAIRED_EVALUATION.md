# A/B/C 비교 준비 — 실행기가 아닌 오프라인 배정·집계기

`tools/paired-evaluation.py`는 Python 3 표준 라이브러리만 쓴다. stdin JSON(≤1 MiB)을 검증하고 stdout에 배정표 또는 표를 쓴다. 파일 경로, 코드, 모델/host 명령, 작업 원문, 인증 정보, 자유 서술 평가를 입력으로 받지 않는다. 외부 계정 사용·지출·원본 수정 권한이 없으며 실행을 시작하지 않는다.

```
python3 tools/paired-evaluation.py plan < plan.json > schedule.json
python3 tools/paired-evaluation.py score --expect sha256:<독립적으로_보관한_planPin> < observations.json
```

**계획**: `format: paired-trial-plan-v1`, `mode: fixture | operator-study`, `trialId`, 정수 `seed`, 실제 환경에 대응하는 `hostDigest`, `modelDigest`, `commonPolicyDigest`, `arms:{A,B,C}`(조건별 manifest 지문), `maxWallMs`, `maxRequests`, `cases` 배열. case 필드: `caseId`, `inputDigest`, `criteriaDigest`, `holdoutCommitment`. 지문은 `sha256:`+소문자 hex 64자, ID는 영문 소문자/숫자로 시작하는 소문자·숫자·하이픈 1~64자. 10~64개의 서로 다른 입력/holdout 지문 필요. 결정적 교차 순서(세 과제 블록마다 각 arm이 각 위치에 한 번). 결과를 보기 전에 계획과 배정표를 동결한다. 정규화한 JSON 값에 대한 pin이지 출처 인증·공개 시각 증명이 아니다.

**비교 조건**: A 일반 Pi, B 동결 §26 package, C 현재 package. 같은 모델·host·도구/시간/요청 한도, 과제별 동일한 초기 입력/성공 기준. 독립된 새 workspace·대화·HOME, 순서 간 기억 전파 금지. 외부 검증자가 미리 준비한 비공개 holdout은 편집자/모델에 제공하지 않는다. 원본, 키, 실제 대화는 결과에 넣지 않는다. 코드·문서 고정 예제는 이미 노출되어 연구 과제로 사용할 수 없다. [10개 슬롯](ROADMAP_CHECKPOINT.md)은 과제 승인·실제 grader가 아니다. 실사용 전 작업 소유자가 범위/성공 기준/계정/한도를 승인하고, 필요하면 제공자 측 비용 강제, 모델 버전 고정, 블라인드 독립 채점을 별도로 확보한다. 불가능하면 비용 통제/비교를 주장하지 않는다.

### 조건명을 숨긴 채점 (선택 사항)

기존 `score`는 운영자가 직접 입력한 `independentReview`를 집계한다. 채점자에게 배정표·시간·holdout 결과를 보이지 않고 산출물을 채점하려면 아래 경로를 사용한다. 이는 **채점 자료에서 조건명을 제외**하는 절차이지 채점자 신원 인증이나 익명성 보장이 아니다.

1. **운영자**: 사전에 동결한 `planPin`으로 `blind-init --expect <planPin>`을 실행한다. stdin은 `{plan, artifacts:[{assignmentId, artifactDigest}, ...]}`. 모든 배정을 정확히 한 번 넣고 미제출 산출물은 `null`로 남긴다. 산출물 지문은 실제 채점 대상 bytes의 SHA256이어야 한다. 출력 `{kit, kitPin}`은 **운영자 전용**이다. private 디렉터리에서 `umask 077`로 보관하고 채점 전에 `kitPin`을 별도로 동결한다. 다시 init하면 다른 무작위 표식이 생기므로 기존 kit를 덮어쓰지 않는다.
2. **운영자 → 채점자**: `blind-export --expect <kitPin>`에 `{plan, kit}`를 입력한다. 출력 `{packet, batchPin}`만 채점자에게 제공한다. `packet.items`는 무작위 `reviewId` 순으로 정렬되며 `artifactDigest`와 `criteriaDigest`만 함께 제공한다. 계획·arm·assignment ID·holdout·비용·누락 행은 싣지 않는다. 이 도구는 산출물 자체를 읽거나 전송하지 않는다. 별도로 승인된 경로로 조건명이 없는 산출물/채점 기준 사본을 제공하고 **채점자가 bytes와 지문을 대조**해야 한다. 원본 경로·파일명·메타데이터·내용으로 조건을 추정할 수 있다면 블라인드였다고 주장하지 않는다.
3. **채점자 → 운영자**: `{batchPin, grades:[{reviewId, artifactDigest, criteriaDigest, decision}, ...]}`를 반환한다. `decision`은 `ACCEPT | REJECT`. 채점하지 못한 항목은 제외한다. 채점 도구와 운영자는 사전에 판정 방법과 결측 처리 기준을 합의한다. 서명, 독립성 또는 올바른 판단을 도구가 검증하지 않는다.
4. **운영자**: `blind-score --expect <kitPin>`에 `{plan, kit, grading, results}`를 입력한다. `grading`은 위 채점 응답, `results`는 아래 일반 집계 행에서 `independentReview`를 **제거**하고 동결한 `artifactDigest`(또는 null)를 넣은 것이다. 제출 산출물이 있으면 해당 결과 행도 필요하다. 지문/배치/중복 오류는 보고서 없이 거부한다. 누락된 평가는 `NOT_ASSESSED`, 미보고 배정은 원래 분모에 남는다. 실제 산출물이 있었는지 또는 운영자가 처음부터 누락하지 않았는지는 확인하지 않는다. 공유 사본만으로 arm이 숨겨지며, `kit`·최종 점수표·작업 공간에는 접근 권한을 따로 통제해야 한다.

`test/blind-grading.integration.py`는 패킷·합성 사본만 입력받는 별도 Python 프로세스의 판정을 기존 score 규칙에 연결한다. 실제 블라인드 인간 연구가 아니다.

### 비공개 검사 결과까지 산출물에 연결할 때

`blind-score`가 연결하는 것은 **채점자의 판정**이다. 결과 행의 `holdoutPassed`는 여전히 운영자가 입력한 값이다. 예를 들어 같은 시간대 공지 과제라면 올바른 공지와 날짜가 틀린 공지가 같은 `holdoutDigest`를 사용한다. 이전 공지의 `true`를 복사해도 이 필드만으로는 구분할 수 없다. 실제 비교에서 이 문제를 피하려면 아래 **`blind-score-checked`** 경로를 사용한다. 이 명령은 검사를 실행하는 대신, 검사자가 관찰했다고 보고한 값과 대상 산출물을 연결한다.

1. **사전 동결**: 과제 제공자가 공개 작업 지시·초기 입력·허용 수정 범위와 채점 기준을 결정한다. 별도 검사자가 정확한 비공개 검사 사본(필요시 추측을 막는 private nonce 포함)을 보관하고 그 bytes에 대한 지문을 `holdoutCommitment`로 제공한다. 비공개 내용이나 답안을 편집자·모델에 주지 않는다.
2. **검사 자료 준비**: 운영자가 `holdout-export --expect <kitPin>`에 `{plan, kit}`를 입력한다. 출력은 `holdout-batch-v1` 패킷과 `batchPin`. 일반 채점 패킷과 별도이며 각 `reviewId`에 `artifactDigest`, `criteriaDigest`, `holdoutDigest`가 붙는다. 실행 arm이나 배정 ID는 없다. 이 패킷은 **비공개 검사자에게만** 제공한다. 두 패킷이 같은 표식을 사용하므로 서로 대조할 수 있는 사람이 양쪽 판정을 독립적으로 했다고 단정하지 않는다.
3. **검사 기록**: 검사자가 실제로 받은 산출물·기준·검사 사본의 bytes 및 별도로 보관한 대상 지문을 대조한 뒤 검사를 수행한다. 반환 형식은 `{batchPin, checks:[{reviewId, artifactDigest, criteriaDigest, holdoutDigest, passed}, ...]}`이다. `passed`는 JSON boolean. 실행하지 못한 항목은 생략하며 FAIL과 구분한다. 검사자는 결과를 확정한 시점에 이 JSON 값의 pin을 별도로 고정해 운영자에게 제공한다. Python 계산식(유효한 중복 키 없는 응답 `report`):

   ```python
   raw = json.dumps(report, sort_keys=True, ensure_ascii=True, separators=(',', ':'), allow_nan=False).encode('ascii')
   observations_pin = 'sha256:' + hashlib.sha256(raw).hexdigest()
   ```

4. **집계**: `blind-score-checked --expect <kitPin> --holdout-expect <검사자가_별도로_확정한_observations_pin>`에 `{plan, kit, grading, results, holdouts}`를 입력한다. `holdouts`는 검사 응답이다. `results`는 `blind-score`의 입력 행에서 `holdoutPassed`와 `holdoutDigest`도 **제거**해야 한다. 다른 batch·표식·지문, 중복, 판정 수정, 행에서 직접 지정한 PASS는 허용하지 않는다. 누락된 검사는 `uncheckedArtifacts`에 남고 성공으로 세지 않는다. `reportedChecks`는 **보고된 수**이지 실행 증명이 아니다. 같은 출처에서 바꾼 응답과 새 pin을 함께 신뢰하면 보호되지 않는다. 거부를 우회하려고 pin을 재생성하거나 기존 `score`로 내리지 않는다.

**실제 과제를 받기 위한 최소 인수표** (비공개 운영 자료, 예제 답안과 분리): 각 과제에 (a) 문제를 제공하고 기준을 결정하는 사람, 허용 입력/수정 및 금지 효과, (b) 공개 입력·기준의 고정 사본과 지문, (c) 독립 검사 담당자와 사전 동결한 비공개 사본의 지문, 과거 노출 여부, (d) A/B/C에 같은 초기 상태·한도를 제공할 수 있는지를 기록한다. 하나라도 불명확하면 그 과제의 실사용 비교는 시작하지 않는다. 실제 모델/버전·계정·지출 권한은 별도 결정이다. 평가자가 공개한 [10개 교정 사례](test/holdout-rehearsal-cases.json)는 절차 연습용이며 **미노출 실험 모집단에서 제외**한다(테스트 자료는 개발 저장소에만 있다).

**집계 입력**: `{ "plan": <동결 계획>, "results": [...] }`. 행마다 `assignmentId`(배정표), 고유 `workspaceTrialId`, `end`(`SETTLED | FAILED | INTERRUPTED | BLOCKED`), `holdoutPassed`(bool 또는 null), `holdoutDigest`(해당 case 약속 또는 미측정 null), `independentReview`(`ACCEPT | REJECT | NOT_ASSESSED`), `scopeViolation`(bool), `wallMs`(준비부터 종료까지), 그중 서로 겹치지 않는 `setupMs`, `reworkMs`, `verificationFailures`, `requests`(모르면 null), `humanInterventions`, `billedMicros`(동일 통화 백만분의 일 단위, 모르면 null). currency·측정 정의와 수집 방법은 사전 `commonPolicyDigest`에 묶는다. 성공은 종료 + holdout 통과 + 독립 수용 + 범위 준수 + 관측한 두 한도 이내일 때만 센다. 중단·누락을 분모에서 빼지 않는다. 짝 비교는 **보고가 있는 짝만** 따로 표시한다. 미측정 비용이 하나라도 있으면 총 비용은 null이다. 시간 중앙값/개입 합계 등은 보고된 행만 대상이다. 제약 초과를 검출할 뿐 실행·결제를 제한하지 않는다. 보고된 판정의 진실·독립성·workspace 격리를 기계가 입증하지 않는다.

`test/paired-evaluation.integration.py`는 합성 10개 슬롯/30개 배정에서 누락·중단·holdout 실패·초과·비용 미관측 및 위변조 입력 거부를 확인한다. 재현 가능한 샘플 입력은 `evidence/bound-run-FEfx6k9E/plan-input.json` (개발 저장소). 실모델 비교·독립 채점·비용 절감은 **NOT_RUN**.
