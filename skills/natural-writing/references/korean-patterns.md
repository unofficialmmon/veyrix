# Korean patterns

Each row: what to look for, a short example, what to do, and what not to break. Judge clusters, not single
words. The examples are illustrations written for this file.

## Words and claims

| Pattern | Example | Do | Keep |
|---|---|---|---|
| Praise words stacked with `-적` | `전략적이고 체계적인 개선으로 획기적인 성과` | Say the action and its result | A technical term that happens to end in `-적` |
| Inflated importance | `획기적인 전환점을 마련했습니다` | State what happened; a claim the author makes stays in the text, and an intensifier goes only when the claim's strength stays the same | A real first or a measured effect the text supports |
| Authority without a name | `업계에서는 성공 사례로 꼽습니다` | Name the source if the text gives it; otherwise keep the claim with its vague attribution and say so in your report | Attribution that tells the reader who claims it; never invent a source |
| One thing, several names | `사용자` → `유저` → `이용자` | Use one term for one role, following the project or the UI | Different roles that only look alike (`관리자`, `운영자`) |
| Maxims and borrowed depth | `속도는 신뢰의 언어다` | Say the concrete point | A metaphor the author chose on purpose |

## Sentences

| Pattern | Example | Do | Keep |
|---|---|---|---|
| Light verbs and padded predicates | `검토를 수행합니다`, `역할을 하고 있습니다` | `검토합니다`, `입니다` | A predicate that means more than identity (`평가받고 있다` is a judgment) |
| Double passive and needless passive | `설정되어져 있습니다` | `설정되어 있습니다` or an active sentence with a known actor | An unknown actor stays unknown; ongoing stays ongoing |
| Translated pronouns and plurals | `관리자들은 그들의 계정들을 확인합니다` | Drop pronouns and `-들` that Korean does not need | Ownership or plurality that changes behavior |
| Calques and particle chains | `만약 연결이 끊어진다면`, `서버에서의 처리`, `~에 의해` | `연결이 끊기면`, a direct clause (`서버에서 처리한다`); name an actor only when the text gives one | Real conditions, comparisons and titles |
| Tacked-on significance | `캐시를 추가하며 안정성에 기여합니다` | Keep the change; keep the claimed effect in the text as a plain separate statement; if it looks unsupported, say so in your report too | The author's claimed effect, with its original strength |
| Things that "prove" | `결과가 성공을 증명한다` | Keep the claim that the result proves the judgment; if you cannot reword it without weakening that, leave it as written; name the measurement only if the text gives it; if it looks unsupported, say so in your report | The difference between observed and inferred |
| Staged contrast | `단순한 수정이 아니라 새로운 출발입니다` | Say what changed | A contrast that excludes something real |
| Stacked hedges | `지연이 생길 수도 있을 것으로 예상됩니다` | Keep one hedge at the right strength | A true unknown, a negation, a legal or safety qualifier |

## Rhythm and shape

| Pattern | Example | Do | Keep |
|---|---|---|---|
| Lists of three for rhythm | `혁신, 영감, 통찰` | Keep the items that carry content | Three real requirements or failure modes |
| A connective on every sentence | `이를 통해 … 나아가 … 아울러 …` | Let order and repeated terms carry the link | A connective that marks a real contrast, cause or sequence |
| Announcing instead of saying | `지금부터 살펴보겠습니다` | Start with the claim | Orientation the reader needs, a required roadmap |
| Heading echo, or a heading that claims more | `## 오류 원인` over observations only | Cut the echo, or rename the heading to match the content | Never write a cause to make a heading true |
| Dramatic bursts | `문제가 생겼다. 또 멈췄다. 끝이었다.` | Join what belongs together | One short sentence that earns it |
| Stock closing | `결론적으로, 앞으로의 행보가 기대됩니다` | End on a fact, decision or next step | A real plan, risk or required conclusion section |
| Change history in lasting text | `기존 방식을 대체하기 위해 추가했습니다` (in a comment) | Describe the current behavior and its reason | History in changelogs, commit messages, PRs, migration notes |

## Format

| Pattern | Example | Do | Keep |
|---|---|---|---|
| Dashes and arrows as glue | `재시도합니다 — 횟수는 세 번입니다` | A sentence break, comma or colon | Ranges, code, diagrams, template notation |
| Decorative bold and emoji | `✨ **주요 변경:**` | Plain text or a real heading | Labels that help scanning, real warnings, required forms |
| A comma after every connective ending | `낮아지면서, 사라졌고, …` | Remove the extra commas or split the sentence | A comma that prevents a misreading |

## Register

| Pattern | Example | Do | Keep |
|---|---|---|---|
| Endings that switch without reason | `백업합니다. 바꿀 수 있어요. 보관됨.` | Return to the text's register | List endings (`-함`, `-예정`) in bullet reports, quoted forms |
| Chat wrapper pasted into a document | `좋은 질문입니다! 더 설명해 드릴까요?` | Delete it | Greetings in a real message |
| Spoken `-죠`, `-거든요` added to written prose | `이 설정이 중요하죠.` in a manual | Return to the written register | Scripts and talks that are spoken |

## Before you finish

- The numbers, names, identifiers, dates, negations and hedges match the original.
- `확인 중` did not become `확인됨`; `가능` did not become `필요`; a correlation did not become a cause.
- The ending style is the same as before.
