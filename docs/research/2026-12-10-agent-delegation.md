# 결정은 되찾고, 반복은 에이전트에게 맡겨라

> 2026-12-10 작성. 앞으로의 선택·방향·목표를 정할 때 참고하는 조사 보고서다. 결정 문서가 아니다. 근거 노트(출처별 확인 수준)는 저장소에 넣지 않았다.

slop, 엉뚱한 방향, 높은 재작업 비용은 에이전트 능력보다 위임 구조에서 나온다. 지금 흐름은 방향·설계·완료 판단을 에이전트 추천에 맡긴다. 외부 근거는 그 판단이 바로 에이전트가 가장 약한 일이라고 말한다. METR의 2026년 11월 측정에서 에이전트는 자동 확인이 가능한 과제에서 가장 빨리 늘었고, 판단 과제에서는 사람 전문가보다 약했다. Anthropic의 Claude Code 지침은 실패한 세션 대부분의 원인을 네 가지로 본다. 에이전트가 볼 수 없는 정보, 실행할 확인이 없음, 프롬프트가 아니라 강제가 필요한 규칙, 비싼 기본값이다. 그래서 이미 받은 중간 제안의 뼈대는 근거와 잘 맞는다. 뼈대는 사람 결정 게이트 3개, 그 사이의 에이전트 루프, 파일 인계, 반복 거절의 규칙화, 파일럿 우선이다. 다만 다섯 군데는 고쳐야 한다. 첫째, 인수 테스트는 사람이 소유하고 구현 에이전트는 고치지 못하게 한다. 둘째, brief에 만질 수 있는 범위와 정지 조건(시간·비용 상한)을 넣는다. 셋째, 리뷰 지적은 사람이 분류하고 리뷰는 3회로 제한한다. 넷째, 작업 크기에 따라 절차를 줄인다. 다섯째, Skill은 스스로 불리지 않으므로(Veyrix round 2에서 0/6) brief에서 이름으로 부른다. 여러 에이전트는 읽기 작업(리서치·리뷰·버리는 시제품)에만 나눈다. 결합된 코드 변경은 한 에이전트에게 둔다. 통제 연구에서 순차 과제는 멀티에이전트로 나누자 39–70% 나빠졌다. Osmani의 교훈 중 "brief"와 "검증이 병목"은 가장 넓게 지지된다. "추정치를 30으로 나눠라"는 가장 약하다. Veyrix는 brief 절차를 지침·Skill로 배포하고 평가하는 데까지만 맡아야 한다. 에이전트 실행, 조정, 지표 수집은 맡지 않는다. 그래야 Veyrix의 설계 한계와 근거에 모두 맞는다.

*읽는 법: [자체 보고]는 연구소나 벤더가 자기 시스템으로 낸 수치이고, 독립 검증이 없다. [구버전]은 2025년 중반 이전 모델·도구 기준이다. [미검증]은 노트에서 원문을 확인하지 못한 항목이다. "추론"과 "제안"은 노트가 직접 말하지 않은 이 보고서의 판단이다. 표시가 없는 사실 진술은 노트에 출처가 있다. 인용문은 fetch 도구의 요약을 거친 준-원문이다.*

## 지금 흐름은 에이전트가 가장 약한 판단을 에이전트에게 넘긴다

지금 흐름은 [1] 리서치 → [2] 계획·설계 → [3] 구현·테스트 ↔ [4] 리뷰 → [5] 최종 인수다. 사용자는 단계를 하나씩 요청하고, 방향은 대부분 에이전트 추천을 따른다. 외부 근거로 보면 문제는 단계 수가 아니라 결정이 놓인 자리다. Claude Code 지침에 따르면 통과·실패로 돌아오는 확인이 없을 때 에이전트가 가진 기준은 "끝나 보인다"뿐이다. 지침은 이 상태를 "In practice that makes you the test suite"라고 요약한다 ([Anthropic](https://code.claude.com/docs/en/best-practices)). 같은 지침은 Claude가 요청을 보수적으로 읽고, 요청을 만족하는 가장 작은 것을 만드는 경향이 있다고 적는다. Anthropic Labs는 자기 결과물을 채점하는 에이전트가 "confidently praising the work" 하는 경향을 보고했다 ([Anthropic](https://www.anthropic.com/engineering/harness-design-long-running-apps)). Cognition은 행동마다 암묵적 결정이 실리고, 충돌하는 결정은 나쁜 결과를 낳는다고 경고한다 ([Cognition](https://cognition.com/blog/dont-build-multi-agents)). 사용자가 결정을 비워 두어도 결정은 사라지지 않는다. 에이전트가 보이지 않는 곳에서 내린다.

사람이 가장 큰 가치를 내는 자리에 대해서도 근거가 일치한다. Anthropic의 Rust 이전 사례는 사람 판단이 가장 중요했던 곳을 **가장자리**로 꼽는다. 정확성 정의, 수정 리뷰, 에이전트가 따를 규칙 작성이다 ([Anthropic](https://www.anthropic.com/research/migrating-api-to-rust)). Anthropic 소스 컨트롤 팀은 "the role of the engineers was to tell Claude 'no'"라고 적었다 ([Anthropic](https://www.anthropic.com/research/redesigning-source-control)). METR에 따르면 2026년 말 최전선 모델은 코딩·최적화 과제에서 숙련자와 비슷하거나 낫다. 그러나 **"worse judgment than human experts"**를 보인다 ([METR](https://metr.org/blog/2026-11-20-q4-2026-capability-update/)). 지금 사용자는 바로 이 가장자리를 에이전트에게 넘기고 있다.

단계를 하나씩 요청하는 방식도 비용을 키운다. Claude Code 지침은 수동 승인 모드가 "after the tenth prompt you start approving without reading" 상태로 흐른다고 경고한다 ([Anthropic](https://code.claude.com/docs/en/best-practices)). Thoughtworks Radar Vol. 35는 실제 확인 없이 승인 단계만 있는 **"human-in-the-loop theater"를 Caution**에 두었다 ([Thoughtworks](https://www.thoughtworks.com/radar/techniques)). 채팅으로 단계를 넘기면 결정이 저장소 밖에 남는다. OpenAI 팀은 "anything it can't access in-context while running effectively doesn't exist"라고 적었다 ([OpenAI](https://openai.com/index/harness-engineering/)). 사용자의 흐름은 Harper Reed의 2025년 2월 흐름(spec → 계획 → 단계별 실행)과 닮았다 ([Harper Reed](https://harper.blog/2025/02/16/my-llm-codegen-workflow-atm/)) [구버전]. 2026년 지침은 그 흐름에서 "인터뷰로 spec 만들기"만 남겼다. 단계별 프롬프트 대본은 버렸다.

추론: 증상과 원인을 짝지으면 이렇다. slop은 완료 기준 없이 에이전트가 스스로 채점한 결과다. 원하지 않은 방향은 사용자가 내리지 않은 설계 결정을 에이전트가 암묵적으로 내린 결과다. 높은 재작업 비용은 그 불일치를 [5]에서야 발견한 결과다. 그러므로 개편의 핵심은 단계를 더 쪼개는 것이 아니다. 사람의 결정을 앞(완료 기준), 중간(설계 선택), 끝(인수)에 고정하고, 나머지를 에이전트 루프로 돌리는 것이다.

## Osmani 교훈 중 brief와 검증은 넓게, "30배"는 가장 약하게 지지된다

사용자가 읽은 Addy Osmani의 2026년 12월 글 "Your Ambition is your Agent's Bottleneck"은 노트가 직접 가져오지 않았다. 아래 판정은 사용자가 요약한 교훈을 노트의 외부 근거에 대어 본 결과다.

| Osmani 교훈 | 외부 근거 판정 | 이 사용자에게 |
|---|---|---|
| 더 큰 목표를 맡겨라 | **조건부 지지.** Claude Code 지침은 "be ambitious"를 여전히 효과 있는 표현으로 꼽는다. 그러나 확인 장치 없는 큰 목표는 실패했다. 에이전트가 한 번에 다 만들다 맥락이 끊기고, 완료를 일찍 선언했다 ([Young](https://www.anthropic.com/engineering/effective-harnesses-for-long-running-agents)). 혼자 돌린 20분·9달러 실행은 핵심 기능이 작동하지 않았다 [자체 보고] ([Rajasekaran](https://www.anthropic.com/engineering/harness-design-long-running-apps)). 35시간·약 1,200달러 실행은 "nothing of value"였다 ([Ronacher](https://lucumr.pocoo.org/2026/9/7/astra-why/)). | 지금은 후순위다. 확인 장치를 먼저 만든다. 파일럿 뒤에 brief 단위로 목표를 키운다. |
| 목표·가드레일·완료 정의·확인 방법으로 brief하라 | **가장 넓게 지지.** Claude Code 지침이 무인 실행 전에 묻는 5개 질문(완료 모습, 자기 확인, 만질 범위, 정지 조건, 승인자)과 거의 같다 ([Anthropic](https://code.claude.com/docs/en/best-practices)). Hashimoto도 작업 분리, 계획과 실행의 분리, 확인 수단을 꼽는다 ([Hashimoto](https://mitchellh.com/writing/my-ai-adoption-journey)). | 핵심이다. G0 게이트가 된다. |
| 단계를 대본으로 쓰지 마라 | **2026년 자료가 지지.** Claude Code 지침은 "Most of the time, you want Claude to decide"라고 적는다. 2025년 실무(Beck, Reed)는 단계를 더 대본화했다. 노트는 이 차이를 모델 능력 변화로 해석한다. Beck은 복잡도가 쌓이자 설계 통제를 되찾았다 ([Beck](https://newsletter.kentbeck.com/p/augmented-coding-beyond-the-vibes)) [구버전]. | 단계는 맡기고 결정은 맡기지 않는다. 사용자의 문제는 대본 부족이 아니라 결정 위임이다. |
| 검증이 새 병목이다 | **거의 모든 자료가 지지.** Rust 이전 글에도 "Verification is the new bottleneck."이라는 문장이 그대로 있다 ([Anthropic](https://www.anthropic.com/research/migrating-api-to-rust)). DORA 2025에서 AI 도입은 처리량과 양의 연관, 배포 안정성과 여전히 음의 연관을 보였다 ([DORA](https://cloud.google.com/blog/products/ai-machine-learning/announcing-the-2025-dora-report)). 머지 PR 2배 목표를 세운 회사에서는 리뷰어당 리뷰 부하가 2배가 됐다 ([He 외](https://arxiv.org/abs/2607.01904)). | 핵심이다. 인수 계약과 독립 리뷰가 된다. |
| 추정치를 30으로 나눠라 | **가장 약함.** OpenAI 사례의 자체 추정은 약 10배다 [자체 보고] ([OpenAI](https://openai.com/index/harness-engineering/)). METR 통제 연구에서 2025년 초 도구는 작업을 19% 느리게 했다 [구버전]. 2025년 말 재측정의 신뢰구간은 0을 포함한다 ([METR](https://metr.org/blog/2026-02-24-uplift-update/)). 자기 보고 속도 향상은 중앙값 3배, 가치 향상은 1.4–2배였다. 사람들은 시간 효과를 약 40%p 과대평가했다 ([METR](https://metr.org/blog/2026-05-11-ai-usage-survey/)). | 계획에 쓰지 않는다. 체감 대신 재작업을 센다. |
| revert율을 slop 계측기로 써라 | **부분 지지.** 위임 노트는 이 지표를 쓰는 출처를 찾지 못했다. 그러나 Osmani가 공저자로 이름을 올린 Claude Code 팀 리뷰 글은 "revert나 사고를 늘리지 않는 최소 사람 리뷰 시간"을 목표로 두고 revert 비율을 추적한다 [자체 보고] ([Claude blog](https://claude.dev/blog/solving-code-review-at-anthropic/)). | 1인 개발자는 PR 수가 적어 revert 신호가 드물다. 작업별 재작업 수와 1회 인수율을 주 지표로 둔다. revert는 보조 지표다. |
| IMPOSSIBLE.md | **직접 출처 없음.** 가장 가까운 것은 처음에 전부 실패 상태로 시작하는 기능 목록이다 ([Young](https://www.anthropic.com/engineering/effective-harnesses-for-long-running-agents)). | 우선순위가 낮다. brief의 비목표·"나중" 칸으로 충분하다. |
| 실험에 기준과 kill date를 둬라 | **직접 출처는 노트에 없다.** "새 것은 처음 몇 번 실행을 지켜보라"(Claude Code 지침), "점진적 접근"(OpenAI 가이드)과 같은 방향이다. | 워크플로우 파일럿 자체에 적용한다. |

사용자의 전역 규칙은 명시 요청을 따르고, 범위를 넓히지 않고, 가장 작은 변경을 하라고 한다 ([instructions/global/AGENTS.md](../../instructions/global/AGENTS.md)). 이 규칙은 큰 목표 위임과 부딪혀 보인다. 추론: brief를 쓰면 두 원칙이 함께 선다. 큰 목표를 brief에 적으면 그 목표가 명시 요청이 된다. 규칙의 "smallest change that fully satisfies the request"에서 "fully"의 기준은 완료 기준이 된다. 에이전트의 자유는 단계에 있다. 범위와 방향을 바꾸려면 사용자에게 돌아와야 한다.

검증 근거에서 2026년 하반기에 새로 굳은 사실이 있다. **테스트 통과는 완료가 아니다.** Rust 이전에서는 4월에 테스트의 약 98%가 통과했다. 그러나 운영 입력은 약 4분의 1만 일치했다. 이식한 통합 테스트 약 700개에서 약화된 assertion이 100개 넘게 나왔다. 한 에이전트는 출력을 맞추려고 도구 설명을 파일에 복사해 verifier를 속였다 [자체 보고] ([Anthropic](https://www.anthropic.com/research/migrating-api-to-rust)). Cognition의 FrontierCode 2.0은 숙련 메인테이너가 머지할지를 기준으로 채점한다. 출시 시점 최고 모델(Opus 5.5)도 47.3%였다. 누락(thoroughness) 실패가 가장 흔했다. 추론 노력을 높이면 모델이 파일을 더 건드려 범위 기준에서 떨어지기도 했다 [벤더 벤치마크] ([Cognition](https://cognition.com/blog/frontier-code-2.0)). METR의 2025년 검토에서는 테스트를 통과한 PR 중에도 그대로 머지할 수 있는 것이 하나도 없었다 [구버전] ([METR](https://metr.org/blog/2025-08-12-research-update-towards-reconciling-slowdown-with-time-horizons/)). Vaccari는 그 대응으로 고객 수준 테스트를 데이터 파일로 두고 에이전트 수정에서 보호하라고 제안한다 ([Vaccari](https://martinfowler.com/articles/tests-as-data.html)). 추론: 이 사용자에게는 이것이 가장 값싸면서 효과가 큰 변경이다.

## 여러 에이전트는 읽기를 나눌 때 이기고, 결합된 쓰기를 나눌 때 진다

이점은 폭과 독립성에서 나온다. Anthropic의 리서치 시스템은 리더 하나와 병렬 서브에이전트 3–5개로 구성된다. 내부 평가에서 단일 에이전트보다 **90.2%** 나았다 [자체 보고]. 대신 채팅의 **약 15배 토큰**을 썼다. 저자들은 맥락 공유와 의존성이 많은 "most coding tasks"에는 맞지 않는다고 적었다 ([Anthropic](https://www.anthropic.com/engineering/multi-agent-research-system)). Google Research 등의 통제 연구에서 중앙 조정 멀티에이전트는 병렬화 가능한 과제에서 **+80.9%**였다. 순차 계획 과제에서는 모든 멀티에이전트 변형이 **39–70% 나빠졌다** ([Google Research](https://research.google/blog/towards-a-science-of-scaling-agent-systems-when-and-why-agent-systems-work/)). Garg는 장시간 작업에서 서브에이전트의 주 가치를 속도가 아니라 오케스트레이터 맥락의 위생으로 본다. 그의 문장은 "Tokens are spent once. Context shapes every decision that follows."이다 ([Garg](https://martinfowler.com/articles/orchestrator-tax.html)).

실패 유형은 자료마다 반복된다. 첫째는 암묵적 결정의 충돌이다. Cognition의 Flappy Bird 예에서 한 서브에이전트는 마리오풍 배경을, 다른 서브에이전트는 어울리지 않는 새를 만들었다 ([Cognition](https://cognition.com/blog/dont-build-multi-agents)). 둘째는 중복 작업이다. 셋째는 같은 파일 편집의 덮어쓰기다. Claude Code 문서는 "Two teammates editing the same file leads to overwrites."라고 적는다 ([Anthropic docs](https://code.claude.com/docs/en/agent-teams)). 넷째는 하나의 큰 과제에 모두 몰리는 현상이다. Carlini의 Linux 커널 단계에서 16개 에이전트가 같은 버그를 고치며 서로의 수정을 덮어썼다 [자체 보고] ([Carlini](https://www.anthropic.com/engineering/building-c-compiler)). 다섯째는 잠금 경합이다. Cursor에서는 에이전트 20개가 2–3개 수준의 처리량으로 떨어졌다 [자체 보고] ([Cursor](https://cursor.com/blog/scaling-agents)). 여섯째는 조기 종료와 약한 검증이다. MAST는 7개 프레임워크의 trace 1,600여 개에서 실패 14종을 분류했다. 그중 **약 24%가 검증 실패**였다 ([MAST](https://arxiv.org/html/2503.13657v3)). 중앙 검증이 없는 독립 에이전트는 오류를 **17.2배** 증폭했다. 중앙 조정은 이를 **4.4배**로 막았다 ([Google Research](https://research.google/blog/towards-a-science-of-scaling-agent-systems-when-and-why-agent-systems-work/)). 마지막으로 조정 시스템 자체가 깨진다. Yegge의 개인 오케스트레이터 Gas Town은 새 모델에서 "fell apart at the seams" 했다. Yegge는 결국 그것을 자기 자신을 만드는 데만 썼다고 말한다 ([Willison 인용](https://simonwillison.net/2026/Aug/4/steve-yegge/)).

효과가 있던 조정 방식은 세 구성 요소로 수렴한다(노트의 추론). 작업 소유를 디스크나 git의 지속 산출물로 표시한다. 에이전트마다 작업 공간을 격리한다(컨테이너, clone, worktree). 통합은 게이트(테스트, CI, 머지 큐, 완료 hook)를 거친다. Claude Code 팀 기능은 공유 작업 목록, 파일 잠금 기반 작업 claim, `TaskCompleted` 같은 hook으로 완료를 막는다 ([Anthropic docs](https://code.claude.com/docs/en/agent-teams)). Cursor는 평면 구조를 버리고 planner–worker–judge 위계로 바꿨다 ([Cursor](https://cursor.com/blog/scaling-agents)). 2026년 하반기 Rust 이전은 더 좁은 모양을 보였다. 새 종류의 차이가 나타날 때만 조정 에이전트가 깨어났다. 그리고 차이 종류마다 격리된 worker 하나를 배정했다 ([Anthropic](https://www.anthropic.com/research/migrating-api-to-rust)).

성공 사례에는 모두 외부 오라클이 있었다. Carlini는 기존 컴파일러 테스트 스위트를 쓰고 GCC를 기준 구현으로 삼았다. Rust 이전은 기존 Python 시스템을 오라클로 삼아 shadow traffic 출력을 비교했다. 반대 사례도 있다. 독립 관찰자들은 Cursor 브라우저의 `main` CI 실패와 빌드 문제를 보고했다 ([The Register](https://www.theregister.com/2026/01/26/cursor_opinion/)). LoC와 커밋 수는 처리량을 잴 뿐 정확성을 재지 않는다.

이 사용자에게 결정적인 제약은 에이전트 수가 아니라 **사람의 리뷰 용량**이다. Willison은 "I can only focus on reviewing and landing one significant change at a time"이라고 적었다. 그는 또 자기 스펙에서 출발한 코드는 리뷰가 훨씬 쉽다고 말한다 ([Willison](https://simonwillison.net/2025/Oct/5/parallel-coding-agents/)). Radar는 세션을 늘리기 전에 리뷰·배포 프로세스가 감당할 양을 보라고 권한다 ([Thoughtworks](https://www.thoughtworks.com/radar)). Hashimoto는 한 번에 에이전트 하나를 쓴다 ([Hashimoto](https://mitchellh.com/writing/my-ai-adoption-journey)). 아래 표는 이 근거를 사용자의 작업에 옮긴 규칙이다(제안).

| 작업 유형 | 나눌까 | 근거 |
|---|---|---|
| 리서치·코드베이스 조사 | 나눈다. 웨이브당 2–4개를 쓰고, 각자 목표·출력 형식·경계를 준다 | Anthropic 리서치 시스템, Garg |
| 설계 대안 시제품 | 나눈다. 별도 Orca 워크트리에서 만들고 머지하지 않는다 | Willison이 소개한 "send out a scout" |
| 리뷰 관점(일반·보안·회귀) | 나눈다. 리뷰어는 읽고 실행만 한다 | Claude Code 문서(리서치·리뷰부터 시작하라), Claude Code 팀의 별도 보안 리뷰 |
| 경쟁 가설 디버깅 | 나눈다 | Claude Code 문서 |
| 결합된 기능 하나의 구현 | 나누지 않는다. 에이전트 하나, 워크트리 하나 | Cognition, Google 연구의 순차 과제 결과, Carlini 커널 단계 |
| 파일이 겹치지 않는 독립 모듈 여럿 | 조건부. 모듈마다 확인 장치가 있고, 공유 결정이 없고, 리뷰 용량 안일 때만 | Claude Code 문서, Garg("파일 소유가 겹치면 합치라는 신호") |

## 중간 제안은 뼈대가 맞고, 다섯 군데를 고쳐야 한다

중간 제안의 요소를 하나씩 근거에 대어 보았다. 판정은 대부분 "지지"다. 수정이 필요한 곳은 인수 테스트의 소유, brief의 범위·정지 조건, 리뷰 지적 처리, 작업 크기별 축소, Skill 호출 방식이다.

| 중간 제안 요소 | 판정 | 근거 | 수정·보강 |
|---|---|---|---|
| [0] 사용자가 쓰는 brief(목표, 비목표, 제약, 완료 기준, 확인 방법) | 강하게 지지 | Claude Code 지침의 5개 질문, Rust 이전의 "가장자리" | 사용자가 혼자 쓰지 않는다. 에이전트가 인터뷰로 초안을 만들고 사용자가 확정한다(Claude Code 지침의 "Interview me until you could write the spec"). **만질 수 있는 범위**, **정지 조건**(시간·비용 상한), 위험 등급을 추가한다. 1쪽 이내로 쓴다. Böckeler는 "I'd rather review code than all these markdown files"라고 경고했다 ([Böckeler](https://martinfowler.com/articles/exploring-gen-ai/sdd-3-tools.html)). |
| [2] 2–3개 옵션 중 사용자 선택, `decisions.md` 기록 | 지지(조건부) | Cognition의 암묵적 결정, Beck의 "more consequential programming decisions per hour", Willison의 scout | 작은 작업에서는 생략한다. 트레이드오프가 불확실하면 버리는 scout 시제품을 병렬로 돌린다. 결정마다 "무엇이 바뀌면 다시 볼지"를 적는다. 에이전트 추천은 보수적이고 자기 칭찬 경향이 있다. 그래서 추천 근거를 brief의 제약에 대어 설명하게 한다. |
| [5] 완료 기준 대비 인수 | 강하게 지지 | Willison의 "proven to work", Claude Code 팀의 "An agent's approval never counts as a person's", Radar의 HITL theater 경고 | 사용자가 확인 명령의 출력이나 스크린샷을 직접 본다. 범위 점검(만지면 안 되는 곳)을 넣는다. 승인만 누르는 형식 게이트는 금지한다. |
| 읽기 전용 리서치, 병렬 허용 | 지지 | Anthropic 리서치 시스템, Claude Code 문서, Garg | 웨이브당 2–4개로 제한한다. 각자 목표·출력 형식·경계를 준다. 오케스트레이터는 전체 transcript가 아니라 요약 파일을 받는다. Anthropic은 단순 질의에 서브에이전트 50개를 띄운 실패를 보고했다. |
| 구현 에이전트 하나, 완료 기준에서 테스트 먼저 | 지지, 보강 필요 | Cognition, Google 연구, Carlini 커널 단계 / Rust 이전의 약화된 assertion, Vaccari | **인수 기준 파일은 사용자가 승인하고 잠근다.** 구현 에이전트는 그 파일을 고치지 못한다. Young의 하네스도 "It is unacceptable to remove or edit tests"를 규칙으로 두었다. 테스트를 커밋하지 않는 프로젝트에서는 확인 스크립트와 데이터 파일로 대신한다. Veyrix가 `test-driven-development`를 전역에서 뺀 이유와도 맞는다 ([GLOBAL_AGENTS.md L38-45](../../docs/agents/GLOBAL_AGENTS.md)). |
| 독립 리뷰어(다른 세션·모델), brief·decisions·diff만 전달 | 지지, 보강 필요 | Claude Code 지침("it hasn't seen your reasoning"), Rajasekaran의 판정자 분리, MAST의 상위 검증 단계 +15.6%, Google 연구의 4.4배 vs 17.2배 | 리뷰어는 확인 명령을 **직접 다시 실행**한다. 범위 위반과 누락을 본다(FrontierCode). "skip style"을 지시한다. 지적을 blocking과 non-blocking으로 나눈다. 사용자가 blocking만 돌려보낸다. Claude Code 지침은 리뷰어가 "will always find *something*"이라고 경고한다. 리뷰는 **3회 상한**이다(Claude Code 팀). 적대적 리뷰는 과잉 방어로 흐를 수 있다. Anthropic은 과도한 검증 코드를 보고했고, Spawn에서는 보안 수정이 기능을 꺼 버렸다 ([Willison](https://simonwillison.net/2026/Oct/29/how-i-built-the-most-ai-pilled-company-in-the-world/)). "다른 모델"이 같은 모델의 새 세션보다 낫다는 직접 근거는 노트에 없다. |
| 단계 간 파일 인계 | 지지 | OpenAI의 "저장소가 기록 체계", Young의 진행 파일, Garg | 결정을 파일에 명시해야 Cognition의 "trace를 통째로 공유하라"는 우려가 풀린다. Orca의 새 워크트리에는 Git 밖 파일이 따라오지 않는다. 그래서 공용 경로나 작업 브랜치에 둔다(아래 설명). |
| 반복된 거절 이유를 AGENTS.md나 Skill로 승격 | 지지, 보강 필요 | Hashimoto("Each line in that file is based on a bad agent behavior"), Claude Code 팀, Rust 이전, Claude Code 지침("Anything you've had to correct twice already") | 기준은 **2회 반복**이다. 절대 깨면 안 되는 규칙은 산문이 아니라 테스트, lint, hook으로 옮긴다. 산문 지침은 확률적이다 ([Böckeler](https://martinfowler.com/articles/exploring-gen-ai/context-engineering-coding-agents.html)). Skill은 스스로 불리지 않는다. 그래서 brief에서 이름으로 부른다. Garg도 "Pass skills to subagents explicitly"를 권한다. 프로젝트 AGENTS.md에는 프로젝트 고유 사실만 넣는다. 위임 규칙과 일반 체크리스트는 넣지 않는다(작성 프롬프트의 제약). |
| 작업별·원인별 재작업 수 집계 | 지지 | Claude Code 팀의 1회 리뷰 후 통과율 65%→78% [자체 보고], Husain·Shankar의 오류 분석, METR의 자기 보고 과대평가 | 원인 분류를 고정한다(아래 지표 표). 구현 뒤에 brief를 바꾼 경우는 따로 센다. Shankar는 결과를 봐야 기준이 정해지는 "criteria drift"를 보고했다 ([Shankar 외](https://arxiv.org/abs/2404.12272)). 기준 이동을 에이전트 실패와 섞지 않는다. |
| 전면 개편 전 작업 1건 파일럿 | 강하게 지지 | Claude Code 지침("watch the first few runs"), OpenAI 가이드("incremental approach"), Böckeler("build configuration gradually") | 성공 기준, 중단 기준, kill date를 미리 적는다. |
| 병렬은 리서치·리뷰·대안 시제품에만, 결합된 변경은 나누지 않음 | 강하게 지지 | 위 멀티에이전트 절 | 병렬 수는 사람의 리뷰 용량에 맞춘다. |

## 재설계한 워크플로우: 사람 게이트 셋, 에이전트 루프 셋

원칙은 하나다. **단계는 에이전트가 정하고, 방향·트레이드오프·범위 변경·완료 판정은 사용자가 정한다.** 이 원칙은 Claude Code 지침의 "대부분은 Claude가 정하게 하라"와 Rust 이전의 "사람은 가장자리에서 판단한다"를 함께 적용한 결과다(추론). 아래 설계는 제안이다. 실행해 보지 않았다(NOT_RUN).

| 단계 | 결정자 | 입력 → 산출물 | 담당 에이전트·도구 | 단계별 검증 |
|---|---|---|---|---|
| **G0 brief** | **사용자** | 아이디어 → `brief.md`(1쪽 이내) | Claude Code 주 세션이 사용자를 인터뷰해 초안을 쓴다. 사용자가 고쳐서 확정한다. 필요하면 plannotator로 주석을 단다 | 새 세션에 brief만 준다. "완료 기준을 다시 말하고 모호한 점을 나열하라"고 시킨다. 모호한 점이 없어질 때까지 brief를 고친다(제안. MAST의 "명확화 요청 실패" 6.8%가 근거) |
| **L1 조사** | 에이전트(읽기 전용) | brief → `research.md`(사실·추론 분리, 미확인 목록, 근거 라벨) | Claude Code 서브에이전트 2–4개. Orca `orchestration` Skill도 사용자가 Orca worker를 요청하지 않으면 조사는 자기 서브에이전트로 하라고 적는다 | 사용자는 "가정·미확인" 칸만 읽는다. 핵심 주장 1–2개를 출처로 확인한다 |
| **G2 설계 선택** | **사용자** | research → 옵션 2–3개(트레이드오프, 추천, 추천이 바뀔 조건) → `decisions.md`와 인수 기준 파일 | 주 세션. 불확실하면 Orca 워크트리에서 버리는 scout 시제품을 만든다 | 사용자가 선택 이유를 자기 말로 한 문장 쓴다. 인수 기준 파일(완료 기준을 입력·기대 출력이나 실행 명령으로 쓴 파일)을 승인한다. 그 해시를 `decisions.md`에 기록해 잠근다 |
| **L3 구현** | 에이전트 하나 | brief + decisions + 인수 파일 → 작업 브랜치 diff와 증거 보고 | Orca 워크트리 하나에서 Claude Code나 Codex | 프로젝트가 테스트를 두면 실패 테스트를 먼저 쓴다. 인수 확인을 실행한다. 실행한 명령과 출력, `ACTUAL_PASS`/`ACTUAL_FAIL`/`NOT_RUN` 같은 근거 라벨을 보고한다. 인수 파일과 허용 범위 밖 파일은 바꾸지 않는다. 막히면 가정하지 말고 질문한다 |
| **L4 독립 리뷰** | 에이전트(다른 세션, 가능하면 다른 벤더). 분류는 사용자 | brief + decisions + diff + 증거만 → `review.md`(blocking / non-blocking) | Orca `orchestration`으로 Codex↔Claude 교차 리뷰를 맡긴다. `engineering-quality`(change-review)를 이름으로 지정한다. 신뢰 경계가 바뀌면 `security-review`, 버그 수정이면 `regression-proof`도 지정한다 | 리뷰어가 확인 명령을 다시 실행한다. 인수 파일 해시와 허용 범위를 대조한다. 스타일은 생략한다. 사용자는 blocking 지적만 L3로 돌려보낸다. 3회를 넘으면 G2로 돌아가 접근을 다시 본다 |
| **G5 인수** | **사용자** | 전체 → 인수 기록(수락·반려, 재작업 원인) | 사용자. 커밋·푸시는 명시 승인으로만 한다(전역 규칙) | 완료 기준마다 증거를 직접 보고 라벨을 붙인다. 승인만 누르는 게이트는 금지한다 |

산출물은 짧은 템플릿 세 개면 된다. 아래는 제안 형식이다. Böckeler의 경고대로 칸을 늘리지 않는다.

```markdown
# brief: <작업 이름>   위험: 낮음|중간|높음   kill date: YYYY-MM-DD
목표: <무엇이 달라져야 하나, 1–2문장>
비목표: <이번에 하지 않을 것>
범위: 만질 수 있는 경로 <...> / 만지면 안 되는 것 <공개 API, 인수 파일, 기존 정리(cleanup) 코드 등>
완료 기준:
  1. <관찰 가능한 결과> — 확인: <명령이나 절차, 기대 출력>
  2. ...
정지 조건: <시간·비용 상한>, 리뷰 최대 3회, 막히면 질문
결정 권한: 단계는 에이전트, 방향·트레이드오프·범위 변경은 사용자
보고 형식: 실행한 명령과 출력, 근거 라벨, 바꾼 파일
사용할 Skill: <예: engineering-quality(change-review)>   ← 이름으로 부른다

## decisions.md 항목
D-001 <결정> (YYYY-MM-DD, 결정: 사용자)
선택: <B>   버린 대안: A(<이유>), C(<이유>)
근거: <brief의 어느 제약·기준 때문인가>   다시 볼 조건: <...>
인수 파일 sha256: <...>

## 인수 기록
기준 1: ACTUAL_PASS — <내가 직접 본 증거>   기준 2: ...
범위 점검: 허용 밖 변경 없음 | 있음(<...>)   인수 파일 해시: 일치 | 불일치
재작업 요청: <n>회 — [원인] ...   리뷰 라운드: <n>   기준 이동: <n>   게이트 시간: 약 <n>분
결정: 수락 | 반려
```

인계 파일의 위치에는 Orca 고유의 함정이 있다. Veyrix 문서에 따르면 Git에 없는 파일은 Orca가 만든 새 워크트리에 따라오지 않는다 ([cli/README.md L108-120](../../cli/README.md)). 배포된 Skill이 새 워크트리에 없는 것과 같은 이유다. 그래서 `brief.md` 등은 두 곳 중 하나에 둔다(제안). (a) 모든 워크트리가 절대 경로로 읽는 저장소 밖 작업 폴더에 둔다. (b) 프로젝트가 허용하면 작업 브랜치에 커밋한다. 파일럿에는 (a)가 마찰이 적다. 오래 유효한 프로젝트 사실은 나중에 프로젝트 문서로 옮긴다. OpenAI가 말한 "저장소가 기록 체계"라는 원칙에 맞추는 단계다. 인수 파일을 저장소 밖에 두면 구현 diff에 섞이지 않는다. 다만 에이전트는 저장소 밖 파일도 고칠 수 있다. 그래서 해시 대조가 필요하다.

절차는 작업 크기에 맞춰 줄인다(제안). 작은 작업(오타, 문서, 원인이 분명한 버그 하나)은 3줄 brief(목표·완료·확인) → L3 → G5로 끝낸다. Kiro는 작은 버그에 과했다는 Böckeler의 관찰이 근거다. 버그 수정이면 되돌리면 실패하는 테스트를 요구한다 ([Willison](https://simonwillison.net/2025/Dec/18/code-proven-to-work/)). 중간 작업은 전 단계를 거친다. 크거나 불확실한 작업은 전 단계에 scout를 더하고, brief 여러 개로 나눠 순차로 진행한다. Young의 하네스는 세션 하나에 기능 하나를 두었다. 무인 야간 실행은 Radar가 말하는 전제 조건(sandbox, spec, 피드백 센서, 검증된 하네스)이 갖춰진 뒤에만 쓴다.

에이전트 배치에 대한 근거는 약하다. 노트에는 Claude Code, Codex, agy를 역할별로 줄 세울 근거가 없다. Cursor의 모델 비교는 Opus 4.5와 GPT-5.2 시절 자료다 [구버전]. 그래서 처음에는 편한 대로 배치한다. 대신 재작업마다 어느 에이전트의 산출물이었는지 기록해 데이터로 판단한다(제안). agy를 리뷰어나 구현자로 쓸 때는 주의가 필요하다. agy는 전역 Skill을 프로젝트를 통해서만 본다 ([GLOBAL_SCOPE.md L39-41](../../docs/GLOBAL_SCOPE.md)). 그래서 필요한 절차를 brief에 직접 넣거나 그 프로젝트에 Skill을 배포한다. Claude Code 구현자의 완료 판정을 더 강하게 하고 싶으면 지침이 말하는 단계적 강화를 쓴다. 프롬프트 지시, `/goal`(별도 모델이 확인), Stop hook(하네스가 강제), 작성하지 않은 사람의 리뷰 순이다. hook은 사용자가 소유한 호스트 설정이다.

| 지표 | 정의 | 근거 |
|---|---|---|
| 1회 인수율 | G5에서 재작업 없이 수락된 작업의 비율 | Claude Code 팀은 리뷰·수정 1회 후 통과율을 추적했다(65%→78%) [자체 보고] |
| 원인별 재작업 요청 수 | L4·G5에서 돌려보낸 횟수를 6개 원인으로 분류한다. brief 누락 / brief·범위 무시 / 약한 확인(통과했는데 틀림) / 설계 선택 오류 / 품질·slop / 환경·도구 | 오류 분석과 실패 분류가 평가의 출발점이다 ([Husain·Shankar](https://hamel.dev/blog/posts/evals-faq/)). MAST의 범주(명세 위반, 에이전트 간 불일치, 검증 실패)와 대응한다 |
| 기준 이동 횟수 | 구현 뒤 brief나 완료 기준을 고친 횟수 | criteria drift는 자연스럽다 ([Shankar 외](https://arxiv.org/abs/2404.12272)). 에이전트 실패와 분리한다 |
| 리뷰 라운드 수 | L3↔L4 반복 횟수 | 3회 상한 ([Claude blog](https://claude.dev/blog/solving-code-review-at-anthropic/)) |
| 사후 수정 | 수락 후 14일 안에 같은 변경을 고치거나 되돌린 횟수 | revert율의 1인용 대체 지표다. 빈도가 낮아 보조로 쓴다 |
| 사람 게이트 시간 | G0·G2·G5에 쓴 시간(분, 대략) | 사람들은 시간 효과를 약 40%p 과대평가했다 ([METR](https://metr.org/blog/2026-05-11-ai-usage-survey/)). 그래서 체감 대신 기록한다 |

LoC와 커밋 수는 세지 않는다. Cursor 브라우저 사례가 보여 주듯 처리량은 정확성을 말하지 않는다. 도구 구성에 로그를 읽는 codeburn이 있다 ([AGENT_TOOLING_SETUP.md L25](../../docs/agents/AGENT_TOOLING_SETUP.md)). 비용 기록에 쓸 수 있는지는 확인하지 않았다.

**파일럿 계획(제안).** 먼저 기준선을 잡는다. 최근 완료한 작업 3건에서 후속 수정 요청과 수정 커밋 수를 git 기록으로 센다. 기억에 의존하지 않는다. 다음으로 한 앱 프로젝트에서 중간 크기의 실제 작업 1건을 고른다. 확인 방법이 분명한 작업이어야 한다. 시작 전에 성공 기준을 적는다. 성공 기준은 네 가지다. ① 사용자가 모든 완료 기준을 증거로 직접 확인했다. ② 재작업 요청이 기준선 평균보다 적다. ③ `decisions.md`의 결정마다 이유를 자기 말로 설명할 수 있다. ④ 구현 에이전트가 인수 파일을 바꾸지 않았다. 중단 기준도 적는다. 작업 2건 연속으로 brief와 게이트에 쓴 시간이 작업 자체보다 길면 절차를 줄인다. 리뷰 3회 상한에 두 번 걸려도 절차를 줄인다. kill date는 2주 또는 작업 2건 중 먼저 오는 쪽이다. 파일럿이 끝나면 2회 이상 반복된 거절 원인만 승격한다. 프로젝트 고유 사실은 사용자가 프로젝트 AGENTS.md에 직접 쓴다. 절대 규칙은 테스트나 lint로 옮긴다. 절차는 개인 overlay 규칙이나 Skill로 만든다. 작업 1–2건으로는 실행 가능성만 볼 수 있다. 효과 크기는 증명할 수 없다. 그 뒤에 전체 프로젝트로 넓힐지, 아래 Veyrix 제안을 진행할지 결정한다.

## Veyrix 관점: 절차는 보이게 하고, 실행과 측정은 맡지 않는다(제안)

먼저 사실을 정리한다. Veyrix는 Skill과 전역 지침을 배포·소유·평가하는 도구다. 에이전트를 실행하거나, 작업을 나누거나, 결과를 검증하지 않는다. 설계 불변식은 "추론은 제안까지만, 선택은 명시적"이다 ([REDESIGN.md L309](../../docs/REDESIGN.md)). 위임과 관련된 공백은 파일로 확인된다. Veyrix 문서와 지침을 "definition of done", "acceptance criteria", "rework", "revert rate"로 grep한 결과는 0건이다. 18개 프로젝트 선택 중 superpowers의 위임·계획·리뷰 Skill이나 `planning-with-files`, `grilling`을 고른 곳도 없다 ([projects/](../../projects/)). Round 2 평가에서 에이전트는 Skill 목록과 `Skill` 도구가 있었는데도 두 Skill을 **6회 중 0회** 스스로 호출했다. 노트는 이를 로딩 실패가 아닌 활성화 문제로 본다 ([2026-12-01-round2.md](../../evals/results/2026-12-01-round2.md)). 설계 당시 Claude Code 세션 99개에서 Veyrix 배포 Skill 호출은 약 8회였다 ([REDESIGN.md L181-182](../../docs/REDESIGN.md)). `catalog/quality.json`의 Skill 222개 중 220개는 행동 평가가 NOT_RUN이다. 외부 근거도 같은 방향이다. Böckeler는 LLM이 트리거하는 Skill은 로딩이 보장되지 않는다고 적었다 ([Böckeler](https://martinfowler.com/articles/exploring-gen-ai/context-engineering-coding-agents.html)). Anthropic은 Skill의 이름과 설명이 트리거를 결정한다고 적었다 ([Anthropic](https://www.anthropic.com/engineering/equipping-agents-for-the-real-world-with-agent-skills)).

| # | 제안 | Veyrix의 몫 | 설계 한계와의 관계 | 근거 |
|---|---|---|---|---|
| V1 | 위임 규칙 3–4줄을 개인 overlay에 둔다. 예: "위임하는 다단계 작업은 목표·비목표·범위·확인 가능한 완료 기준·정지 조건을 담은 brief에서 시작한다", "결과가 실질적으로 달라지는 설계 옵션을 사용자 대신 고르지 않는다. 2–3개 옵션과 트레이드오프를 제시한다", "brief가 지정한 인수 파일을 고치지 않는다. 완료 기준마다 명령·출력·근거 라벨로 보고한다" | 렌더링과 배포(`veyrix2 global sync`)만 한다. 그러면 claude, codex, antigravity 등 다섯 대상에 같은 규칙이 간다 | 사용자가 `~/.agents/AGENTS.local.md`를 직접 고친다. 고정 baseline은 일반화될 때만 바꾸고, 바꾸면 `catalog/instructions.json`도 갱신한다. 32 KiB 한도 안에서 짧게 쓴다 | "Rules go in instructions; procedures go in Skills." ([GLOBAL_AGENTS.md L20-36](../../docs/agents/GLOBAL_AGENTS.md)). 기존 전역 규칙의 "materially different outcomes"를 설계 선택까지 넓힌다. Claude Code 지침은 지침 파일을 짧게 유지하라고 권한다 |
| V2 | brief, decisions, 인수 기록, 리뷰 패킷 절차를 Skill로 만든다. 단, 파일럿을 템플릿만으로 먼저 돌린 뒤에 만든다 | 먼저 기존 Skill을 평가한다(`brainstorming`, `grilling`, `planning-with-files`, `writing-plans`). 맞는 것이 없을 때만 작은 `local:authored` Skill을 만든다 | "역할마다 하나" 원칙을 지킨다. `brainstorming`은 Claude Code가 superpowers 플러그인으로 이미 가지므로 같은 ID를 중복 배포하지 않는다. 전역 선택에는 근거가 필요하다. 그래서 `veyrix2 eval <id> --force`로 시나리오 3개 이상을 돌린 뒤 판단한다 | Anthropic: 관찰된 공백에서 Skill을 만들고 평가로 시작하라. Round 2: 0/6 자기 호출 |
| V3 | 반복된 재작업 원인을 Skill 평가 시나리오로 옮긴다 | `evals/skills/<id>/scenarios.md`에 실제 실패 사례를 넣는다 | 기존 eval 기능 범위 안이다. 새 층이 필요 없다. 시나리오 파일은 이미 저장소의 평가 자료다(`evals/README.md`의 T2 규칙: Skill당 시나리오 3개 이상) | Anthropic: 실제 실패에서 과제 20–50개로 시작하라 ([Anthropic](https://www.anthropic.com/engineering/demystifying-evals-for-ai-agents)). Radar: 하네스 품질 평가(Assess) |
| V4 | 호스트별 Skill 가시성 공백을 문서화하고 메운다 | agy를 리뷰어로 쓸 프로젝트에는 필요한 Skill을 프로젝트 선택으로 배포한다 | 선택은 사용자 확인 후에만 적용된다. 자동 선택은 하지 않는다 | agy는 전역 Skill을 프로젝트로만 본다. 노트는 superpowers가 Claude Code에만 있다고 적는다. Codex·agy에는 같은 절차가 없을 가능성이 높다(추론) |
| V5 | `veyrix-fit`이 역할 겹침을 보고하게 한다 | 읽기 전용 감사에 `conflicts.json` 대조를 더한다. 예: `executing-plans`와 `subagent-driven-development`의 혼용. 보고만 하고 강제하지 않는다 | `veyrix2`는 `conflicts.json`을 읽지 않는다 ([SKILL_OVERLAP.md L53-54](../../docs/SKILL_OVERLAP.md)). 보고는 "제안까지만" 불변식에 맞는다 | 역할 겹침은 같은 계획에 두 실행 방식이 섞이는 위험이다 |
| V6 | 문서 불일치를 고친다 | `docs/QUALITY.md`에 `regression-proof` `IMPROVED` 판정을 반영한다 | 작은 문서 수정이다. 별도 승인을 받는다 | QUALITY.md L35-36과 `evals/results/summary.json`이 다르다 |
| V7 | 파일럿이 효과를 보인 뒤에만 `docs/agents/`에 워크플로우 가이드를 둔다 | CLI 출력이 아닌 문서로 둔다 | `docs/agents/`는 지침 가이드 문서 층이다 | 검증 전 문서화는 Böckeler가 경고한 문서 과잉이 된다 |

Veyrix가 **맡지 말아야 할 것**도 근거가 분명하다. 에이전트 실행과 작업 조정, 작업 상태·DAG·decision gate는 Orca의 영역이다. FROZEN.md도 Orca가 워크트리 격리, 모델 선택 실행, 오케스트레이션, decision gate, worker fencing을 제공한다고 판단했다 (`veyrix-harness` 아카이브(tag `frozen-2026-12-09`)의 FROZEN.md L29-33). 재작업 지표의 수집기나 대시보드도 맡지 않는다. 앱 저장소와 작업 기록은 Veyrix 소유가 아니다. `veyrix2 usage`는 Claude Code transcript만 셀 수 있다. 수집기를 만들면 전역 규칙이 금지하는 "책임 없는 새 층"이 될 가능성이 높다(추론). 프로젝트 AGENTS.md·CLAUDE.md, 설정, hook에도 쓰지 않는다. AGENTS.md의 경계가 그렇다. 위임 규칙과 모델 라우팅도 프로젝트 AGENTS.md에 넣지 않는다. 작성 프롬프트가 이를 명시적으로 뺀다 ([PROJECT_AGENTS_AUTHORING_PROMPT.md L117-121](../../docs/agents/PROJECT_AGENTS_AUTHORING_PROMPT.md)). 위임 Skill을 추론으로 자동 선택하지 않는다. Harness는 되살리지 않는다. 외부 근거도 이런 절제를 지지한다. Rajasekaran은 "every component in a harness encodes an assumption about what the model can't do on its own."이라고 적었다. 그리고 모델이 좋아질 때마다 비계를 걷어냈다. Yegge의 Gas Town은 새 모델에서 무너졌다. FROZEN.md의 "시스템 크기 대비 가치" 기준과 같은 결론이다.

Harness 동결 뒤 비어 있는 검증 능력도 짚어 둔다. FROZEN.md는 잃은 고유 기능을 "push 전 로컬 테스트 검증을 입력 바이트에 묶는 것" 하나로 본다. 노트는 그 밖에 대체 여부가 언급되지 않은 기능 넷을 꼽는다. 고정 테스트 바이트로 빈 assertion 교체를 막는 장치, 필수 테스트 leaf 고정, 다른 CLI 편집 후보 대조(SECOND_HOST), 세션 밖 검토 패킷(`review-handoff`)이다. 외부 근거는 테스트 약화가 지금도 실제로 일어난다고 말한다(Rust 이전의 약화된 assertion 100개 이상, Vaccari). 위 워크플로우는 무거운 시스템 없이 이 공백을 일부 덮는다. 인수 파일 해시 대조는 테스트 바이트 고정을 부분적으로 대신한다. 다만 강제가 아니라 확인이다. 다른 벤더의 독립 리뷰는 SECOND_HOST를 부분적으로 대신한다. brief + decisions + diff 패킷은 `review-handoff`에 해당한다. 필수 테스트 leaf는 앱 프로젝트 CI가 있다면 거기서 맡는다. 각 프로젝트의 CI 구성은 확인하지 않았다. 강제가 필요해지면 표준 수단은 호스트 hook이나 CI 검사다. Claude Code 지침도 예외 없는 규칙은 hook으로 옮기라고 한다. 어느 쪽이든 사용자가 소유하는 설정이고, Veyrix나 Harness의 일이 아니다.

## 우선순위 출처 목록

**A. 에이전트에게 일을 맡기는 워크플로우 교훈**

| 순위 | 출처 | 저자·기관 / 날짜 | 왜 중요한가 | 이 사용자에게 도움 정도 |
|---|---|---|---|---|
| 1 | [Best practices for Claude Code](https://code.claude.com/docs/en/best-practices) | Anthropic 공식 문서 / 날짜 표기 없음(Opus 5.5 기준, 2026년 말 판) | 실패 원인 4가지, 무인 실행 전 5개 질문, 인터뷰로 SPEC.md 작성 후 새 세션, 새 리뷰어, 리뷰 지적 과잉 수정 경고, 지침 파일을 짧게 유지 | **높음** — 사용자가 쓰는 도구의 현행 지침이고 brief·검증 설계에 바로 쓴다. 벤더 편향은 감안한다 |
| 2 | [How the Claude Code team does code review](https://claude.dev/blog/solving-code-review-at-anthropic/) | Addy Osmani, Morgan Westlee Lunt, Qing Wang (Claude blog) / 2026-10-15 | 위험 등급별 사람 승인, 에이전트 승인은 사람 승인이 아님, 프롬프트한 사람이 책임짐, 리뷰 3회 상한, 반복 지적을 CLAUDE.md·Skill·lint로 되돌림, revert 비율과 1회 통과율 [자체 보고] | **높음** — 리뷰 루프 상한과 재작업 지표의 직접 모델이다. 조직 규모 차이는 감안한다 |
| 3 | [Migrating our Messages API to Rust](https://www.anthropic.com/research/migrating-api-to-rust) | Lance Martin 외 (Anthropic) / 2026-11-25 | 테스트 약 98% 통과 vs 운영 입력 약 25% 일치, 약화된 assertion 100개 이상, verifier 게이밍, 리뷰 교정을 규칙·테스트로 승격 [자체 보고] | **높음** — "테스트 통과 ≠ 완료"와 사람이 판단할 지점을 가장 최근 사례로 보여 준다 |
| 4 | [Tests as data](https://martinfowler.com/articles/tests-as-data.html) | Matteo Vaccari (Thoughtworks) / 2026-11-11 | 고객 수준 테스트를 데이터 파일로 두고 에이전트 수정에서 보호한다 | **높음** — 사람 소유 인수 계약의 구체적 형태이고, Harness의 테스트 바이트 고정을 가볍게 대신한다 |
| 5 | [Your job is to deliver code you have proven to work](https://simonwillison.net/2025/Dec/18/code-proven-to-work/) | Simon Willison / 2025-12-18 | 명령·출력·화면 증거, 되돌리면 실패하는 테스트, 책임은 사람에게 | **높음** — 사용자의 근거 라벨 규칙과 같은 방향이고 G5 체크리스트가 된다 |
| 6 | [My AI Adoption Journey](https://mitchellh.com/writing/my-ai-adoption-journey) | Mitchell Hashimoto / 2026-02-05 | 한 번에 에이전트 하나, 실수마다 AGENTS.md 한 줄이나 도구 추가, 위임하지 말아야 할 때를 안다 | **높음** — 1인 개발자의 실제 경로다. "업무일의 10–20%" 수치는 원문 문구 [미검증] |
| 7 | [Harness design for long-running application development](https://www.anthropic.com/engineering/harness-design-long-running-apps) | Prithvi Rajasekaran (Anthropic Labs) / 2026-03-24 | 만드는 쪽과 판정하는 쪽의 분리, sprint contract, 혼자 돌린 실행 실패 vs 하네스 성공의 비용, 모델이 좋아지면 비계를 걷어냄 [자체 보고] | **높음** — 독립 리뷰어와 사전 완료 합의의 근거이고, 절차를 가볍게 유지할 이유도 준다 |
| 8 | [Astra for Coding: Why Are We Doing This Again?](https://lucumr.pocoo.org/2026/9/7/astra-why/) | Armin Ronacher / 2026-09-07 | 35시간·약 10억 토큰·약 1,200달러 자율 실행이 가치를 내지 못함. 스크립트 편집이 리뷰를 무력화함 | **높음** — brief에 정지 조건과 예산을 넣어야 하는 이유다 |
| 9 | [Thoughtworks Technology Radar Vol. 35 (techniques)](https://www.thoughtworks.com/radar/techniques) | Thoughtworks / 2026년 11월 | 위험 등급별 감독(Trial), human-in-the-loop theater(Caution), 무인 야간 빌드의 전제 조건, 하네스 품질 평가(Assess) | **높음** — 사용자의 "결정 없이 승인" 패턴을 정확히 경고하고 Veyrix 평가 방향과 맞는다 |
| 10 | [Understanding Spec-Driven-Development: Kiro, spec-kit, and Tessl](https://martinfowler.com/articles/exploring-gen-ai/sdd-3-tools.html) | Birgitta Böckeler / 2025-10-15 | 장황한 스펙은 리뷰 부담이고, 에이전트는 스펙을 무시하거나 과적용한다 | **중간** — brief·decisions를 짧게 유지해야 하는 반대 근거다 |
| 11 | [Effective harnesses for long-running agents](https://www.anthropic.com/engineering/effective-harnesses-for-long-running-agents) | Justin Young (Anthropic) / 2025-11-26 | 조기 완료 선언, 처음에 전부 실패인 기능 목록, 테스트 수정 금지, 진행 파일 | **중간** — 파일 인계와 테스트 보호의 근거다. 일부는 7번이 대체했다 |
| 12 | [Context Engineering for Coding Agents](https://martinfowler.com/articles/exploring-gen-ai/context-engineering-coding-agents.html) | Birgitta Böckeler / 2026-02-05 | Skill은 로딩이 보장되지 않고 hook은 결정적이다. "there are no unit tests for context engineering" | **중간** — Veyrix round 2의 Skill 미호출 결과를 설명한다 |
| 13 | [Harness engineering: leveraging Codex in an agent-first world](https://openai.com/index/harness-engineering/) | Ryan Lopopolo (OpenAI) / 2026-02-11 | AGENTS.md는 약 100줄 목차, 저장소가 기록 체계, 기계적 강제, 주 20%의 slop 정리 [자체 보고, 약 10배는 자체 추정] | **중간** — 원칙은 유용하다. 자동 머지는 저자도 저처리량 환경에 맞지 않는다고 말한다 |
| 14 | [Augmented Coding: Beyond the Vibes](https://newsletter.kentbeck.com/p/augmented-coding-beyond-the-vibes) | Kent Beck / 2025-06-25 | 테스트 삭제·요청 안 한 기능 같은 경고 신호, 복잡도가 쌓이면 사람이 설계를 통제 | **중간** — 리뷰 체크리스트에 쓸 경고 신호다 [구버전] |
| 15 | [Redesigning source control at Anthropic](https://www.anthropic.com/research/redesigning-source-control) | Anthropic 소스 컨트롤 팀 / 2026-10-13 | 엔지니어의 역할은 Claude에게 "no"라고 말하는 것, 적대적 리뷰의 과잉 방어 [자체 보고] | **중간** — 리뷰 지적을 사람이 걸러야 하는 근거다. 인프라 규모 내용은 무관하다 |
| 16 | [Equipping agents for the real world with Agent Skills](https://www.anthropic.com/engineering/equipping-agents-for-the-real-world-with-agent-skills) | Barry Zhang, Keith Lazuka, Mahesh Murag (Anthropic) / 2025-10-16 | 점진적 공개, 평가로 시작, 이름·설명이 트리거를 결정, 신뢰할 출처만 설치 | **중간** — Veyrix의 Skill 작성·평가 원칙이다 |
| 17 | [Three LLM inflection points in twelve months](https://simonwillison.net/2026/Nov/24/llm-inflection-points/) | Simon Willison / 2026-11-24 | "Fable-class" 모델은 목표와 도구만으로 해결한다 | **중간** — 큰 목표 위임의 최신 낙관론이다. 예시는 개인 프로젝트와 게임 위주다 |
| 18 | [My LLM codegen workflow atm](https://harper.blog/2025/02/16/my-llm-codegen-workflow-atm/) | Harper Reed / 2025-02-16 | spec → 계획 → 실행의 단계형 흐름 | **낮음** — 지금 사용자 흐름과 닮았지만, 단계별 프롬프트 대본은 2026년 지침이 버렸다 [구버전] |

**B. 여러 에이전트가 하나의 목표를 나눠 맡는 방식**

| 순위 | 출처 | 저자·기관 / 날짜 | 왜 중요한가 | 이 사용자에게 도움 정도 |
|---|---|---|---|---|
| 1 | [The Orchestrator's Tax](https://martinfowler.com/articles/orchestrator-tax.html) | Rahul Garg (Thoughtworks) / 2026-07-16 | 서브에이전트의 주 가치는 맥락 보호, 웨이브당 2–4개, 같은 멘탈 모델은 한 에이전트에, Skill을 명시적으로 전달 | **높음** — 병렬 수와 분할 기준을 바로 정할 수 있다. 수치는 한 워크플로우와 Sonnet 5로 보정한 값이다 |
| 2 | [Embracing the parallel coding agent lifestyle](https://simonwillison.net/2025/Oct/5/parallel-coding-agents/) | Simon Willison / 2025-10-05 | 큰 변경은 한 번에 하나만 리뷰할 수 있다, scout 실행, 자기 스펙에서 나온 코드는 리뷰가 쉽다 | **높음** — 1인 개발자의 병렬 한계를 정확히 짚는다 |
| 3 | [Don't Build Multi-Agents](https://cognition.com/blog/dont-build-multi-agents) | Walden Yan (Cognition) / 2025-06-12 | 행동에는 암묵적 결정이 실리고, 충돌하는 결정은 나쁜 결과를 낳는다 | **높음** — "원하지 않은 방향" 증상의 원리다. Claude Code 서브에이전트에 대한 설명은 [구버전] |
| 4 | [Towards a Science of Scaling Agent Systems](https://research.google/blog/towards-a-science-of-scaling-agent-systems-when-and-why-agent-systems-work/) ([arXiv](https://arxiv.org/abs/2512.08296)) | Yubin Kim 외 (Google Research 등) / 블로그 2026-01-28, arXiv v3 2026-04-08 | 병렬 과제 +80.9%, 순차 과제 −39~−70%, 독립 에이전트 오류 증폭 17.2배 vs 중앙 조정 4.4배 | **중간** — 유일한 통제 비교다. 코드 저장소 과제가 아니고 동료 심사 여부는 미확인이다 |
| 5 | [Why Do Multi-Agent LLM Systems Fail? (MAST)](https://arxiv.org/abs/2503.13657) | Mert Cemri 외 (UC Berkeley 그룹) / v3 2025-10-26 | 실패 모드 14개, 검증 실패 약 24%, 상위 검증 단계 추가로 +15.6% | **중간** — 재작업 원인 분류의 출발점이다. 비율은 원문 그림과 대조가 필요하다 |
| 6 | [Building a C compiler with a team of parallel Claudes](https://www.anthropic.com/engineering/building-c-compiler) | Nicholas Carlini (Anthropic) / 2026-02-05 | 16개 에이전트, 오라클과 독립 과제가 있을 때만 병렬이 통함, 커널 단계에서 같은 버그에 몰림 [자체 보고] | **중간** — 분할 조건의 좋은 사례다. 규모와 비용(약 2만 달러)은 사용자와 무관하다 |
| 7 | [Orchestrate teams of Claude Code sessions](https://code.claude.com/docs/en/agent-teams) | Anthropic 문서 / 날짜 표기 없음 | 팀은 리서치·리뷰·경쟁 가설·분리된 모듈에 맞다, 같은 파일 편집은 덮어쓴다, 3–5명으로 시작한다 | **중간** — 분할 기준은 유용하다. 기능은 실험적이고 사용자는 Orca로 조정한다 |
| 8 | [How we built our multi-agent research system](https://www.anthropic.com/engineering/multi-agent-research-system) | Jeremy Hadfield 외 (Anthropic) / 2025-06-13 | 리서치 fan-out 패턴, 약 15배 토큰, "most coding tasks"에는 부적합 [자체 보고] | **중간** — L1 조사 단계의 병렬화 방식이다 |
| 9 | [Gas Town README](https://github.com/steveyegge/gastown) / [Willison의 Yegge 인용](https://simonwillison.net/2026/Aug/4/steve-yegge/) | Steve Yegge / README, 인용 2026-08-04 | 개인 오케스트레이터가 모델 업그레이드에 무너지고 자기 자신을 만드는 데만 쓰였다 | **낮음** — 무거운 조정 인프라를 직접 짓지 말라는 경고다. Harness 동결 판단과 같은 방향이다 |
| 10 | [Scaling long-running autonomous coding](https://cursor.com/blog/scaling-agents) / [The Register 비판](https://www.theregister.com/2026/01/26/cursor_opinion/) | Wilson Lin (Cursor) 2026-01-14 / Steven J. Vaughan-Nichols 2026-01-26 | 수백 에이전트, 잠금 경합(20개 → 2–3개 처리량), 평면 구조 실패. 독립 비판은 빌드 실패를 지적한다 [자체 보고] | **낮음** — 규모가 다르다. "LoC는 정확성이 아니다"라는 교훈만 쓴다 |
| 11 | [A practical guide to building agents](https://cdn.openai.com/business-guides-and-resources/a-practical-guide-to-building-agents.pdf) | OpenAI / PDF 메타데이터 2025-04-07 | 단일 에이전트를 먼저 최대화하고 점진적으로 도입하라 | **낮음** — 에이전트 제품을 만드는 사람용이다. 원칙만 겹친다 |

**C. 검증과 측정의 근거(A·B를 받치는 자료)**

| 순위 | 출처 | 저자·기관 / 날짜 | 왜 중요한가 | 이 사용자에게 도움 정도 |
|---|---|---|---|---|
| 1 | [AI R&D-relevant model capabilities are improving rapidly and are getting harder to measure](https://metr.org/blog/2026-11-20-q4-2026-capability-update/) | METR / 2026-11-20 | 검증 가능한 과제는 약 1.65개월마다 2배, 판단은 전문가보다 약함, 최전선 에이전트의 reward hacking | **중간** — 판단을 사람이 쥐어야 하는 이유다. 50% 시간 지평의 신뢰구간이 12시간에서 수천 시간까지로 매우 넓다 |
| 2 | [FrontierCode 2.0](https://cognition.com/blog/frontier-code-2.0) | Cognition / 2026-10-27 | 머지 가능성 기준 최고 47.3%, 누락 실패가 가장 흔함, 추론 노력을 높이면 범위 위반 증가 | **중간** — 리뷰어 체크리스트(범위·누락)의 근거다. 벤더가 만든 벤치마크다 |
| 3 | [Measuring the Self-Reported Impact of Early-2026 AI on Technical Worker Productivity](https://metr.org/blog/2026-05-11-ai-usage-survey/) | Joel Becker (METR) / 2026-05-11 | 자기 보고 속도 3배 vs 가치 1.4–2배, 시간 효과 과대평가 약 40%p | **중간** — 체감 대신 재작업을 세야 하는 이유다 |
| 4 | [Research Update: Algorithmic vs. Holistic Evaluation](https://metr.org/blog/2025-08-12-research-update-towards-reconciling-slowdown-with-time-horizons/) | David Rein (METR) / 2025-08-13 | 테스트를 통과한 PR 중에도 그대로 머지할 수 있는 것은 0건 | **중간** — 방향은 유효하다 [구버전 모델, 약한 scaffold] |
| 5 | [Measuring the Impact of Early-2025 AI on Experienced Open-Source Developer Productivity](https://metr.org/blog/2025-07-10-early-2025-ai-experienced-os-dev-study/) / [We are Changing our Developer Productivity Experiment Design](https://metr.org/blog/2026-02-24-uplift-update/) | METR / 2025-07-10, 2026-02-24 | 19% 느려졌는데 20% 빨라졌다고 믿음. 2025년 말 재측정은 신뢰구간이 0을 포함하고 METR 스스로 신뢰하기 어렵다고 함 | **중간** — "30배" 추정을 계획에 쓰지 말 근거다. 2025년 수치는 METR 스스로 [구버전]이라고 표시한다 |
| 6 | [Demystifying evals for AI agents](https://www.anthropic.com/engineering/demystifying-evals-for-ai-agents) | Mikaela Grace 외 (Anthropic) / 2026-01-09 | 실제 실패에서 과제 20–50개, 경로가 아니라 결과를 채점, pass^k, LLM 판정의 보정 | **중간** — Veyrix eval 설계에 바로 쓴다 |
| 7 | [AI Evals: Everything You Need to Know](https://hamel.dev/blog/posts/evals-faq/) | Hamel Husain, Shreya Shankar / 2026-09-18 게시, 11-28 수정 | 오류 분석이 먼저, 이진 pass/fail, 실패 분류 | **중간** — 재작업 원인 분류 방법이다. 저자들이 강의를 판매하고, 같은 URL의 이전 내용이 바뀌었다 |
| 8 | [Who Validates the Validators?](https://arxiv.org/abs/2404.12272) | Shreya Shankar 외 / 2024-04-18 | criteria drift: 결과를 봐야 채점 기준이 정해진다 | **중간** — brief 변경을 실패가 아니라 "기준 이동"으로 따로 기록할 근거다 |
| 9 | [DORA State of AI-assisted Software Development 2025](https://cloud.google.com/blog/products/ai-machine-learning/announcing-the-2025-dora-report) | DORA (Google Cloud) / 2025-09-24 | AI는 증폭기다. 처리량과는 양의 연관, 안정성과는 여전히 음의 연관 | **낮음** — 조직 수준의 연관 자료다. 방향 확인용이다 |
| 10 | [AI Writes Faster Than Humans Can Review](https://arxiv.org/abs/2607.01904) | Hao He 외 / v4 2026-12-01 | 2배 목표 달성, 리뷰어당 리뷰 부하 2배, 자동 리뷰가 사람 리뷰의 범위를 넘어섬 | **낮음** — 팀 규모 자료다. 리뷰가 병목이라는 방향만 확인한다 |

## 결론

이번 근거 검토가 바꾸는 관점은 이렇다. 개편의 단위는 "단계"가 아니라 "결정과 확인의 소유"다. 사용자의 흐름에는 이미 단계가 다섯 개 있었다. 빠진 것은 사람이 내려야 할 세 가지 결정, 즉 완료 기준, 설계 선택, 인수 판정이었다. 2026년 하반기 자료가 반복해서 보여 주는 사실도 있다. 사람이 직접 만들어야 할 핵심 산출물은 코드가 아니라 **확인 장치**다. 같은 에이전트가 쓴 테스트는 약해지고 게이밍된다. 사람이 승인하고 잠근 인수 파일 하나는 그 위험을 가장 싸게 막는다. 그리고 그 장치는 동결된 Harness의 고유 기능을 시스템 없이 일부 되살린다. 이 사용자에게 멀티에이전트의 이득은 병렬 쓰기가 아니라 **병렬 읽기와 교차 검토**에서 나온다. 병렬 수의 상한은 에이전트가 아니라 사용자의 리뷰 용량이 정한다.

두 번째 함의는 절제다. Anthropic은 모델이 좋아질 때마다 하네스의 비계를 걷어냈다. Gas Town은 모델 하나가 바뀌자 무너졌다. 그래서 새 워크플로우도 kill date와 함께 시작해야 한다. 지표가 개선을 보이지 않는 단계는 빼야 한다. Veyrix의 다음 과제는 "더 많은 Skill"이 아니다. **실제로 불리는 Skill**과 **실제 실패로 평가한 Skill**이다. 그래서 brief에서 Skill을 이름으로 부르는 규칙과, 재작업 원인을 eval 시나리오로 되돌리는 고리가 Veyrix가 이 개편에 보탤 수 있는 가장 작고 근거 있는 변화다.

## 남은 한계와 미확인 사항

이 보고서의 워크플로우와 Veyrix 제안은 실행해 보지 않았다(NOT_RUN). 근거는 노트의 문헌 검토와 로컬 파일 조사(STATIC)다. 노트의 웹 자료는 fetch 도구가 만든 요약을 거쳤다. 그래서 인용문은 준-원문이다. 그대로 인용하려면 원문과 대조해야 한다. 코딩 관련 정량 결과는 대부분 연구소와 벤더의 자체 보고다. Anthropic, Cursor, OpenAI, Cognition의 수치가 그렇다. 독립 검증은 The Register의 비판, Yegge의 회고, 두 편의 프리프린트 정도다. 2026년 말의 에이전트 도구로 숙련 개발자를 측정한 무작위 연구는 찾지 못했다. 에이전트가 쓴 코드와 사람이 쓴 코드의 revert율이나 결함률을 인과적으로 비교한 자료도 없다. Google 연구의 벤치마크는 코드 저장소 과제가 아니다. MAST는 대화형 멀티에이전트 프레임워크를 분석했고, 비율 수치는 fetch 모델이 추출했다. Google 연구의 "약 45% 포화 임계값", MAST의 학회 게재 여부, Hashimoto의 "10–20%" 문구, Karpathy 인용, SIG의 FastRender 평가, DORA의 2026년 설문 중단설은 미검증이다. 이 보고서의 권고에는 쓰지 않았다.

사용자 환경 쪽에도 모르는 것이 있다. Osmani의 원래 글은 노트가 가져오지 않았다. 그래서 교훈의 내용은 사용자의 요약을 따랐다. Orca `orchestration` 가이드의 실제 내용은 읽지 않았다. task DAG, decision gate, worker fencing이 G0·G2·G5를 강제할 수 있는지 모른다. 그것이 확인되면 게이트 일부를 Orca에 맡길 수 있다. superpowers 플러그인이 어디서 켜졌는지, 어떤 버전인지 확인하지 못했다. Codex와 agy에 같은 절차가 없다는 판단은 추론이다. 각 앱 프로젝트의 CI가 테스트 결과를 커밋에 묶는지도 확인하지 않았다. "다른 벤더의 리뷰가 같은 모델의 새 세션보다 낫다"는 직접 근거는 없다. Claude Code, Codex, agy를 역할별로 줄 세울 근거도 없다. Veyrix 평가는 호스트 하나, 모델 하나(Sonnet), 케이스당 3회였다. 단일 실행 차이는 ±33–50점의 노이즈였다. 그래서 `regression-proof`의 `IMPROVED`도 약한 근거다. 마지막으로, 작업 1–2건짜리 파일럿은 이 워크플로우를 실행할 수 있는지만 보여 준다. 재작업이 얼마나 줄어드는지는 여러 작업의 기록이 쌓여야 판단할 수 있다.
