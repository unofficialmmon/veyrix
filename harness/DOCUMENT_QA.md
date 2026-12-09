# 두 번째 작업 사례: 고객 공지 문서 QA

**검토할 산출물은 코드가 아니라 `notice/customer.md`다.** 예시는 합성 변경 요청 `CHG-014`의 점검 시간을 UTC에서 서울 시각으로 변환하고, 기능별 서비스 영향을 고객에게 안내하는 일이다. 원본의 1월 31일 15:30–16:00 UTC는 서울의 **2월 1일 00:30–01:00**이다. 조회는 가능하지만 내보내기는 중단된다. 초기 문서는 날짜와 내보내기 상태가 틀렸다.

|역할|예시 경로|검증하는 것|
|---|---|---|
|검토한 사실 원본|`source/change.json`|두 Gate에 bytes 고정. 사실이 현실과 맞는지는 별도 판단|
|수정 대상|`notice/customer.md`|필수 파일이자 유일한 수정 선언 경로. 수정 전후 같은 Gate 사용|
|수용 조건|`criteria.json` (패키지에서 task 생성 시 입력)|서울 일시 → `window`, 변경 ID와 영향 표 → `impact`|
|검사 구현|`test/window.test.mjs`, `test/impact.test.mjs`|승인 시 파일과 named leaf 고정. 본문의 지정된 줄·표를 검사하며 자유문장 전체를 해석하지 않음|

### 재현 (선택)

기존 [코딩 파일럿 준비 조건](PILOT.md)과 같은 **승인된** 로컬 Docker endpoint·고정 이미지·Linux x64·Node 24.15.0이 필요하다. 모델/로그인/네트워크 서비스는 필요하지 않다. Bash에서 운영자가 승인한 `VH_DOCKER_CLIENT`, `VH_DOCKER_SOCKET`, `VH_DOCKER_DAEMON_ID`를 설정하고 export한다. 안내(`veyrix2 harness pilot document-qa`)와 예제 경로 조회(`--kit`)에는 Docker나 소스 checkout이 필요 없다. `prepare.mjs`는 `/tmp`에 새 실습을 준비한다. 준비가 차단되면 다른 daemon이나 native 실행으로 대체하지 않는다.

```bash
KIT=$(veyrix2 harness pilot document-qa --kit) || exit 1
R=$(node "$KIT/prepare.mjs") || exit 1
W="$R/workspace"; S="$R/state"
task() { veyrix2 harness task "$1" --workspace "$W" --state-dir "$S" --id customer-notice "${@:2}"; } # bash

task start --goal '고객 공지의 일시와 영향 표 정정' --scope notice/customer.md \
  --gates window,impact --max-attempts 5 --trust-profile local-operator-v1 \
  --max-verification-ms 120000 --attempt-window-ms 30000 --acceptance-json "$(<"$KIT/criteria.json")"
# TTY에서 표시된 기준을 확인하고 승인. 다음 두 줄은 초기 오류 때문에 각각 exit 1 예상.
task run --gate window --json
task run --gate impact --json

git -C "$W" apply --check -- "$KIT/correction.patch" && git -C "$W" apply -- "$KIT/correction.patch"
task run --gate window --json && task run --gate impact --json
task handoff --current-inputs observe --json
```

검토 자료가 준비되면 `gates[].scopedRequiredFiles`에서 **각 Gate가 복사한 공지 바이트**의 경로와 SHA-256을 확인한다. 현재 작업 파일의 `sha256sum "$W/notice/customer.md"`과 비교할 수 있다. 이 목록은 *필수 파일 ∩ 선언한 수정 범위*만 보여 준다. 실행 후 생성된 산출물 목록이 아니고, 실제 쓰기 권한을 추가하지 않는다. manifest가 없으면 `materializedDigest: null`, FAIL에도 복사본이 있으면 해당 지문을 보여 준다. 현재 파일 관측이나 오래된 PASS로 채우지 않는다. handoff 기본 모드는 여전히 records-only다.

원본 작업공간 없이 다른 검토자에게 넘길 때는 **녹색 Gate 두 개로 인계가 준비된 시점**에 `veyrix2 harness review-handoff --help`로 [송수신 절차](DETACHED_REVIEW.md)를 확인한다. 수신자는 패킷의 과거 공지 지문과 기준별 Gate를 확인할 수 있지만, 실제 문서 본문이나 현재 상태를 재검증하는 것은 아니다.

자동 통합 시험은 실제 패키지 CLI로 승인·실패·문서 수정·재검증 후, 별도 fault 단계에서 ① 공지가 재변경되면 기존 PASS로 인계 불가 ② 사실 원본이 변경되면 실행 전 차단도 확인한다. 수정은 알려진 패치를 적용한 것이지 AI 작성 능력 시험이 아니다. [실행 근거](evidence/document-vX1eQKNP/RESULTS.md) (저장소). 고객에게 공지를 보내거나 서비스 상태를 확인하지 않았다. `REVIEW_INPUTS_AVAILABLE`은 내용 전체의 정확성·가독성·발행 승인이 아니다.
