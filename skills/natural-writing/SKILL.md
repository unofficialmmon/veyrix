---
name: natural-writing
description: 'Writes and revises prose so it reads as written by a careful person rather than generated: documents, code comments, commit and PR descriptions, reports and messages, in Korean and English. Removes the patterns that make text read as AI-written while keeping every fact, number, identifier, level of certainty and the text''s own register, and leaves text that already reads naturally alone. Use when writing or revising text people will read, and for requests such as "AI 티 안 나게", "자연스럽게 다듬어 줘", "윤문해 줘", "문장 다듬어 줘", "사람이 쓴 것처럼", "번역투 고쳐 줘", "make this sound less AI", "polish this". Document structure and what each document contains belong to tech-docs; whether a code comment should exist belongs to lean-code; Korean spelling and spacing to grammar-checker; terminology consistency across a whole document set to style-guide; marketing copy to copywriting.'
---

# natural-writing

Make text read as if a careful person who knows the subject wrote it. The fix is almost always to say the
concrete thing plainly; it is never to add facts, change what is claimed or decorate the text.

- Write the result in the language and register of the text or of its surroundings. Write notes to the user in
  Korean unless they use another language.
- Change only the text you were asked to write or revise. In a file, touch its prose; leave code, data and
  everything outside the named text as it is.

## When not to use

- What a document contains, its sections and their order: `tech-docs`. This Skill works on sentences.
- Whether a code comment should exist, be deleted or be rewritten for accuracy: `lean-code`. This Skill words a
  comment that stays.
- Korean spelling, spacing and particles: `grammar-checker`. Terms and notation across a whole document set:
  `style-guide`. Marketing copy: `copywriting` or `copy-editing`.
- If one of those Skills is missing or not allowed, still work only on the wording; say in your report what you
  left for it (for example, a comment that may be stale).

## Process

1. **Read the whole text before changing anything.** Note the genre (README, design document, report,
   comment, commit message, PR description, chat message), the reader, the language and the register
   (`-습니다`, `-해요`, `-다`, list endings such as `-함`; formal or casual English). Look for the project's own
   conventions: a style guide, a template, a glossary, nearby comments, earlier commits. They win over this
   Skill.
2. **Mark what must survive.** Numbers and units, names, identifiers, paths, commands, code, links, quotes,
   dates and versions; negation and scope ("only", "except", "not yet"); certainty and modality ("확인됨",
   "추정", "검토 중", "may", "expected"); who claims what; required headings, labels and evidence labels such
   as `ACTUAL_PASS`. None of these change unless the user asks.
3. **Find the patterns in clusters.** Read [Korean patterns](references/korean-patterns.md) for Korean text
   and [English patterns](references/english-patterns.md) for English text. One instance is weak evidence; a
   pattern that repeats or several patterns together are what make text read as generated. Fix the few that
   dominate.
4. **Rewrite toward the concrete.** Say who does what and what happens. Replace a vague or grand phrase with
   the specific fact the text already holds. When the sentence needs a fact that is not there, make the
   sentence simpler or ask; never invent the fact, the cause or the source. A claim the author made without
   support ("안정성이 향상됐다") is still the author's claim: keep it in the text with its attribution and
   certainty, drop an intensifier only when the claim's strength stays the same, and name it in your report if
   it looks unsupported. Do not delete it, weaken it or turn it into a goal.
5. **Leave natural text alone.** If a sentence is plain, accurate and in the right register, keep it, even if
   you would have written it differently. A small diff is a good result. Do not trade one uniform style for
   another (every sentence short, every dash turned into a period).
6. **Check the result against the original.** Every item from step 2 is still there with the same meaning.
   No new claim, cause, number, example or source. The register is the same. Read it once more as a reader
   and look for patterns your rewrite introduced.

## By kind of text

- **Documents and reports.** Keep the structure the document or its template requires; this Skill does not
  move sections. In a report, keep evidence, labels, limits and what was not done; brevity never removes them.
- **Code comments.** Word only comments that stay. Keep the comment's language and the density of nearby
  comments, identifiers spelled exactly, conditions, units and the reason the comment gives. Do not touch
  directives and machine-read text: lint or type suppressions, license headers, shebangs, docstrings that
  tools or users read at runtime, generated comments. Remove chat residue ("as discussed", "이번 수정으로")
  only when the comment would still say the same thing without it.
- **Commit messages and PR descriptions.** Follow the project's format first (subject style, trailers,
  template). Say what changed and why in the project's words; keep the checks that were run and their results
  exactly as they were. History belongs here; it does not belong in a comment.
- **Messages and replies.** Lead with the answer or the request. Drop greetings, praise and offers of more help
  unless the text is a real message where they belong.

## Pressure

"빨리", "대충", "AI 티만 빼 줘" narrow how much you change, not what you keep. Under time pressure, fix fewer
patterns and still check step 6. If you cannot check, say what you did not check.

## Output

- When editing a file, change it in place and report in Korean, briefly: what kind of patterns you changed and
  what you deliberately left. When asked for text, give the text first.
- When asked only to review, change nothing and use [the review format](references/output-format.md).

## Common rationalizations

| Thought | Answer |
|---|---|
| "A stronger verb makes it more human." | Only if it is true. "확인했다" for "확인 중" changes the fact. |
| "This line is bland; add a concrete example." | Only an example the text or the user already gave. |
| "Every dash and every `-적` has to go." | One is not a pattern. Fix clusters. |
| "Short sentences sound natural." | A page of them is its own pattern. Vary as a person would. |
| "The register is stiff; switch to `-해요`." | The register is the author's choice. Keep it. |
| "The comment is clumsy; shorten it." | Wording, yes. Its reason, conditions and units stay. |

## Red flags

- A number, name, identifier, date, negation or hedge differs from the original.
- A new cause, effect, source, example or guarantee appears.
- The register or the text's language changed without a request.
- Code, quoted text, a command or a template label changed.
- Natural sentences rewritten for no pattern you can name.

## Verification

- [ ] Every protected item from step 2 is present with the same meaning.
- [ ] Nothing was added that the original or the user did not give.
- [ ] Only the named text changed; code and data are byte-identical.
- [ ] The register and the project's conventions are kept.
- [ ] The rewrite reads naturally and did not introduce a new uniform pattern.
