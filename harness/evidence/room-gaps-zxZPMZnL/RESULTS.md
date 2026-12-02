# RG-01 · 회의실 빈 시간 계산: 실행 가능한 합성 과제

작업자는 `RG-01-public.tar`만 받는다. 새 디렉터리에 풀면 `workspace/TASK.md`, `workspace/src/free-slots.mjs`, `workspace/test/free-slots.test.mjs`가 있다. tar의 regular member 3개를 작성한 workspace bytes와 비교했다. 실제 고객 일정이나 의존성 설치가 필요 없다. **배포한 코드는 의도적으로 수정 전 상태**다.

저장소 루트에서 시작하는 예:

```sh
archive="$PWD/evidence/room-gaps-zxZPMZnL/RG-01-public.tar"
work=$(mktemp -d) && tar -xf "$archive" -C "$work" && (
  cd "$work/workspace" && node --test test/free-slots.test.mjs
)
```

초기 exit 1은 예상 결과다. 수정 대상은 사본의 `src/free-slots.mjs`뿐이다. 채점자는 작업자에게 운영자 디렉터리를 주지 않는다. 운영자 대조 시험은 같은 레이아웃의 신뢰하는 폐기용 사본에서 `node --test operator/grid.test.mjs`로 실행한다. 임의의 제출 코드를 실제 환경이나 운영자 원본에서 실행하도록 허가하는 절차가 아니다.

|대상|공개 테스트|추가 대조 검사|
|---|---|---|
|수정 전 사본|ACTUAL_FAIL · 4 통과, 1 실패. 내포된 짧은 예약 뒤에 잘못된 빈 시간이 나타남|ACTUAL_FAIL · 작은 시계의 2,315개 입력 중 134개 불일치|
|별도의 수정 대조 사본|ACTUAL_PASS · 5/5|ACTUAL_PASS · 같은 2,315개 입력 모두 일치|

Node v24.15.0, 분리한 네트워크 namespace, 읽기 전용 사용자 홈 마운트와 임시 HOME에서 실행했다. 테스트 파일과 기준은 대조 사본에서도 같았다. `starter-*.tap`과 `control-*.tap`은 이번 실행 결과다. 정답 패치는 공개 tar에 포함하지 않았다. `fixture-case.json`의 지문 대상은 각각 tar bytes, 공개 TASK.md bytes, 운영자용 grid.test.mjs bytes다. 운영자 검사는 결정적이고 유한하며 전체 입력 공간이나 의미적 정당성을 보장하지 않는다.

**용도:** 개인 로컬 연습 / 평가 절차 교정. 같은 에이전트가 과제와 검사를 작성했으며 독립 검사자·미노출은 확보되지 않았다. 같은 사용자 계정에서 읽을 수 있는 검사 파일이므로 실제 비밀 보장도 아니다. 실사용 A/B/C·모델·계정·과금은 NOT_RUN. Harness 소스/배포 패키지는 변경하지 않았고 전체 플랫폼 테스트는 이번 과제 생성 범위에서 NOT_RUN이다.
