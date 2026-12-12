# English patterns

Each row: what to look for, a short example, what to do, and what not to break. Judge clusters, not single
words. The examples are illustrations written for this file.

## Words and claims

| Pattern | Example | Do | Keep |
|---|---|---|---|
| Stock grand vocabulary | `a pivotal milestone in a rapidly evolving landscape` | Name the action or result | Words used in their technical sense (`robust estimator`, `gate`) |
| Borrowed authority, vague links | `Experts say the patch is linked to better results.` | Name the source and what it measured if the text gives it; otherwise keep the claim with its vague attribution and say so in your report | Attribution that tells who claims it; association is not cause |
| Fancy stand-ins for simple verbs | `serves as a store`, `boasts three tiers` | `is a store`, `has three tiers` | A verb that names a real operation |
| Synonym churn | `dashboard` → `console` → `admin view` | One term per thing; match the UI | Different things with similar names |
| Maxims | `Ultimately, latency is the language of quality.` | Say what latency changes | A deliberate metaphor |

## Sentences

| Pattern | Example | Do | Keep |
|---|---|---|---|
| Staged contrast | `It's not just a patch; it's a statement.` | State the positive claim | A contrast that excludes something real |
| Participle tails that claim an effect | `The service retries, ensuring reliability.` | Keep the behavior; keep the claimed effect in the text as a plain separate statement; if it looks unsupported, say so in your report too | The author's claimed effect at its original strength |
| Passive that hides a known actor | `Results are retained.` | Name the actor when known and relevant | Passive when the object is the topic |
| Throat-clearing and stacked hedges | `It is important to note that this could potentially fail.` | `This can fail.` | Real uncertainty, safety and legal notices |
| False breadth | `From package signing to happier teams` | List the actual topics | Real ranges and scales |

## Rhythm and shape

| Pattern | Example | Do | Keep |
|---|---|---|---|
| Triads for rhythm | `faster, smarter, and future-ready` | Keep items that carry content | Three real items |
| Same opening, same shape | `It reads… It parses… It validates…` | Vary or combine | Purposeful parallel lists |
| Staged openers | `Let's dive in.` | Start with the point | A bridge the reader needs |
| Dramatic fragments and closers | `No delays. No exceptions. That's the real win.` | Merge; end on a fact or next step | A real limit or exception |
| Meta-narration | `Having established this, the chart below illustrates…` | Let the table speak | Caveats and methods a record must keep |
| Re-explaining what the reader knows | A reply that restates the whole ticket | Answer first; add only what the reader needs | Evidence in a standalone report or PR |

## Format

| Pattern | Example | Do | Keep |
|---|---|---|---|
| Dashes as glue | `It retries — twice — on failure` | Use the punctuation the relation needs | Dashes in commands, code, paths, URLs, ranges |
| Decoration | `🚀 **Key Takeaways:**`, title-cased headings everywhere | Plain labels, sentence-case headings unless the project differs | Real warnings, navigation, required sections |
| Placeholders and chat artifacts | `[insert date]`, `As of my last update` | Ask, or mark the gap plainly | Template fields that are meant to stay |

## Register

| Pattern | Example | Do | Keep |
|---|---|---|---|
| Chat wrapper in a document | `Great question! Let me know if…` | Delete it | Greetings in a real message |
| Sudden formality | `lmk` rewritten into a formal paragraph | Keep the author's tone | Contractions, fragments, the existing spelling variety |

## Before you finish

- Numbers, names, identifiers, dates, negations and hedges match the original.
- "may" did not become "will"; "expected" did not become "observed"; a correlation did not become a cause.
- The tone and spelling variety are the same as before.
