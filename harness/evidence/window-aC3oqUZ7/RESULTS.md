# §26 실행 전후 인계 근거 — 검증 결과

- 변경·한계: [PHASE_1B_REPORT.md](../../PHASE_1B_REPORT.md) §26, [TASK_MVP.md](../../TASK_MVP.md).
- 최종 확인: 타입 검사·TypeScript 빌드, 일반 **425/425**, 실제 Docker **31/31**, 실제 Pi **40/40**, 포장본 pilot **17/17**. 실제 Pi는 loopback fixture만 사용했다.
- 실제 Docker 회귀 증거: 수정 전 실패 TAP (원본 보관: `window-red.tap`), 수정 전 보고서 (원본 보관: `handoff-before-fix.json`), 수정 후 동일 조건 (원본 보관: `handoff-after-fix.json`), 통제된 새 검증 (원본 보관: `handoff-window-rerun.json`). 실행 판정은 PASS로 남고 보고서만 `INCOMPLETE / GATE_WINDOW_INPUTS_DIFFER`로 달라졌다.
- 로컬 npm 패키지 (원본 보관: `veyrix-harness-0.1.0.tgz`): 네트워크·설치 스크립트 없이 작성했다. 추출본에 기존 로컬 runtime 의존성 5개를 복사해 검증했다. 패키지 자체에 의존성은 들어 있지 않다. `npm pack` integrity 및 regular member 60개를 현재 저장소 bytes와 검증했다. 이전 pilot 패키지는 역사본으로 유지한다.
- SHA256: 이 디렉터리에서 `sha256sum -c SHA256SUMS`. 저장소 루트에서 `sha256sum -c evidence/window-aC3oqUZ7/workspace-hashes.sha256`로 이 단계 때 선택한 현재 파일 지문을 비교할 수 있다. 이후 단계가 파일을 바꾸면 이전 지문과 달라지는 것이 정상이다.
- 이 증거는 선택된 fixture 출력과 정적 bytes다. 전체 실행 환경의 보존·외부 writer 배제·입력 안정성·인간 인증·완료 증명이 아니다. 원본 프로젝트, 실제 계정/유료 모델, 독립 agent review는 **NOT_RUN**.
