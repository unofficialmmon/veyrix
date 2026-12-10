# Comments

Portions of this file are adapted from `comment-analyzer.md` in anthropics/claude-plugins-official (Apache-2.0).
They were shortened and changed on 2026-12-10 (first translated to Korean, then rewritten in English the same
day). The sources and license are in `NOTICE` and `LICENSE.apache-2.0.txt`.

A comment check only reports. Fix comments only when asked to fix them, as in "주석 고쳐 줘" or "주석 정리해 줘".
In a review, look at comments that the diff added or changed, and comments that directly touch changed code.

## What to report

- **Comments that disagree with the code.** These are the most valuable findings. Check the comment's claims against the code:
  - signatures, parameters, return values
  - described behavior
  - whether the referenced types, functions and variables exist
  - whether the stated edge values are actually handled
  - complexity claims
  - changed numbers and constants, deleted functions
  - doc comments attached to the wrong place
  - references to removed files or issues, examples that no longer fit
  Ask to rewrite a wrong explanatory comment, not to delete it. Do not rewrite it with content you have not verified.
- **Change-history and chat-context comments.** Examples: "used X before", "changed per PR #1234", "as discussed",
  "AI: generated", "as you requested". If one contains a fact, keep only that fact, as a comment that gives a reason.
- **Commented-out code.** Version control keeps it. If a reason for keeping an inactive alternative is written, keep only that reason, in one line.
- **Missing doc comments on public methods.** Only when there is no convention. Look at new or changed public methods. The format
  per language is in [default 10](defaults.md). Exclude getters/setters, record accessors, methods that implement `@Override` (`override`),
  test methods and generated code.
- **The same fact stated twice.** If the file header and a definition say the same thing, keep only the one at the definition.

## What not to report

- Comments that say what the code does (default 9). Do not ask to delete them, even if they look obvious.
- TODO/FIXME. If one looks stale, only flag it, with evidence: the reference points to nothing, the ticket is closed,
  or the condition it waited for is gone from the code.
- Comment directives that do something: SPDX and license headers, shebangs, `/// <reference>`, source-map markers.
- Suppression directives (`eslint-disable`, `@ts-expect-error`, `noqa` and so on). Report one only when you prove that the tool is really not used.
- Docstrings visible at runtime (CLI help, generated API docs, schema descriptions). Do not change them before you check their consumers.
- The style of English comments (dashes, quotes, spelling variants). That is taste.

## What a definition comment contains

- Functions: a one- or two-sentence summary, `@param` for each meaningful parameter, and the meaning (not the type) of a meaningful return value.
  Where relevant: side effects, preconditions, what failure and null mean, ordering guarantees, fallbacks.
- Classes: role, lifecycle, ownership boundary, collaborators.
- Types and fields: for each field whose meaning is not clear from its name and type, its unit, format, default behavior when omitted,
  and external coupling. For serialized, API payload and persistent types, include nested fields.
- Constants and configuration objects that hold policies, thresholds, feature gates or business categories.
- For Java tags (`@return`, `@throws`) and what to write for DTOs, Controllers and Services, follow `java-style`.

## Step guides and local notes

- For complex multi-step logic (normalization, validation, branching policy, fallbacks, retries, order-sensitive transformations, state transitions),
  add numbered step guide comments such as `1.`, `1.1`, `2.` when there is no convention. Put each comment right before
  the block it describes. Do not add them to simple functions or CRUD.
- Add local notes where mistakes happen: surprising conditions, invariants, regular expressions, workarounds, concurrency constraints,
  integration quirks. These notes hold the reason, a warning about effects elsewhere, and links to context that cannot be recovered from the repository.

## How to write

- Follow the current file for the comments' language, format and density, then nearby files in the same area. If a file mixes languages,
  follow its dominant style. If there is no convention, write in Korean and use the programming language's standard doc comment (default 10).
- Do not invent business meaning that the code and context do not support.
- Write intent and contract rather than implementation details, so the comment stays true after small refactorings. Do not repeat type information.
- Do not cover details that differ in constraints, defaults or failure modes with one broad comment.
- Fix the existing comment first instead of stacking a new comment under a bad one.
- Write for the least experienced future maintainer.
