# Superpowers Skill 도입

> **참고 (2026-12-01):** 제거된 v1 CLI 기준으로 쓴 기록입니다. v1의 프로필과 add-on은 키트(`kits/`)와 개별 Skill로 바뀌었고 `veyrix2`에서 고릅니다. 아래 카탈로그 내용은 그대로 유효합니다.

[obra/superpowers 7.0.2의 고정 커밋](https://github.com/obra/superpowers/tree/22f0b463e7a5e579904dd6211a520321035526f7)에 있는 15개 Skill을 검토했습니다. 14개는 원본 그대로 선택형 add-on으로 추가합니다. `writing-skills`는 보류합니다. 기존 프로필과 add-on은 변경하지 않습니다.

| Skill / add-on ID | 쓰는 시점 | 조건부 |
| --- | --- | --- |
| `brainstorming` | 구현 전 요구사항과 설계 정리 | 예 |
| `writing-plans` | 합의한 설계를 구현 계획으로 작성 | 아니요 |
| `executing-plans` | 현재 세션에서 계획 실행 | 예 |
| `subagent-driven-development` | 별도 승인된 위임으로 계획 실행 | 예 |
| `dispatching-parallel-agents` | 서로 독립적인 문제를 병렬 조사 | 예 |
| `test-driven-development` | 실패하는 테스트부터 작성 | 예 |
| `systematic-debugging` | 수정 전 실패 원인 추적 | 예 |
| `requesting-code-review` | 리뷰 요청 및 검토 근거 정리 | 예 |
| `receiving-code-review` | 받은 리뷰의 타당성 판단 | 아니요 |
| `verification-before-completion` | 완료 보고 전 최신 검증 근거 확인 | 아니요 |
| `using-git-worktrees` | 작업 공간 격리 | 예 |
| `finishing-a-development-branch` | 통합 또는 보존 여부 판단 | 예 |
| `using-superpowers` | Superpowers 탐색과 호출 방식 참고 | 예 |
| `diagnosing-superpowers` | 문제가 발생한 Superpowers 세션 분석 | 예 |

**보류:** [`writing-skills`](https://github.com/obra/superpowers/tree/22f0b463e7a5e579904dd6211a520321035526f7/skills/writing-skills)는 원본 디렉터리에 Anthropic의 공식 가이드 사본 `references/anthropic-best-practices.md`를 포함합니다. 해당 문서의 별도 재배포 허가는 확인하지 못했습니다. 파일을 떼어내 불완전한 스냅샷으로 배포하지 않습니다. [Anthropic 공식 가이드](https://platform.claude.com/docs/en/agents-and-tools/agent-skills/best-practices)는 직접 참고할 수 있습니다.

## 겹칠 때 선택하는 기준

- **계획 실행:** 같은 계획에는 `executing-plans`와 `subagent-driven-development` 중 하나를 적용합니다. 둘 다 선택하면 CLI가 `superpowers-plan-execution-modes`를 경고하지만 배포를 막지는 않습니다.
- **검토와 검증:** 이미 `engineering-quality`를 쓰고 있다면 완료 검증 기준을 하나로 정합니다. 리뷰 요청은 프로젝트의 기존 리뷰 절차를 우선합니다. `receiving-code-review`는 별도 리뷰 단계를 추가하는 대신 받은 의견을 검증하는 데 쓸 수 있습니다.
- **TDD와 디버깅:** 프로젝트 테스트 규칙과 기존 작업을 우선합니다. TDD를 적용하더라도 테스트보다 먼저 작성된 코드라는 이유만으로 삭제하지 않습니다. `systematic-debugging`은 먼저 원인을 확인하는 데 사용합니다.
- **설계와 계획:** 프로젝트에 승인된 요구사항, 계획 방식 또는 문서 경로가 있다면 그대로 사용합니다. `brainstorming`과 `writing-plans`를 이유로 이미 끝난 승인이나 계획을 반복하지 않습니다.
- **격리와 위임:** 호스트의 작업 공간 관리 규칙을 우선합니다. Skill을 선택했다고 해서 worktree 생성, 의존성 설치, 서브에이전트 위임, 커밋·푸시·정리 또는 세션 로그 공유가 승인되는 것은 아닙니다.

## 배포 경계

- `catalog/additions.json`에 각 Skill의 커밋, Git tree, 파일별 blob 및 upstream mode를 기록합니다. 원본 `LICENSE`는 `LICENSE.source.txt`로 함께 배포합니다. 스크립트 바이트는 그대로지만 실행 권한은 제거합니다.
- `receiving-code-review`와 `verification-before-completion`의 과거 `EXCLUDE` 기록은 그대로 둡니다. 이번에는 프로필 기본값이 아닌 별도 선택으로만 다시 추가합니다.
- `superpowers:` 이름, 세션 시작 및 compaction 후 부트스트랩, 호스트 플러그인, 도구 등록은 Veyrix가 제공하지 않습니다. 다른 Skill이 필요한 경우 ID를 명시적으로 선택합니다. 같은 ID를 이미 검색하는 Superpowers 설치와 중복 배포하지 않습니다.
- `brainstorming`의 시각 도우미는 별도 실행 시 로컬 서버를 열고 외부 로고를 요청할 수 있습니다. upstream은 `SUPERPOWERS_DISABLE_TELEMETRY`로 이 요청을 끄는 방법을 제공합니다. Veyrix는 서버를 실행하거나 환경 변수를 설정하지 않습니다.
- 조건부 항목은 `veyrix2` 검토 화면에 표시되는 제한을 읽은 뒤 적용합니다. 실제 호스트 로딩, 플러그인 작동, 스크립트 실행, 모델 출력은 **NOT_RUN**입니다.
