---
name: java-style
description: Java/Spring handwritten-code conventions covering formatting, naming, helper/library reuse, constants and protocol literals, immutability, Optional, generics/type safety, null handling, imports/member ordering, DTO/record and Lombok safety, conditions, streams, logging, and final changed-code style closure. Use when creating, reviewing, or cleaning up Java/Spring source without broad refactoring.
license: MIT
compatibility: opencode
metadata:
  source: "agent-reference java-style + selected java-coding-standards conventions"
  ownership: "veyrix-adapted"
---

# Java Style

Follow repository rules before this Skill. The project's formatter, linter, `AGENTS.md`, maintained local conventions, generated-code ownership, and explicit user instructions take precedence.

## Formatting is not refactoring

Formatting or lint cleanup must preserve behavior and contracts.

Unless explicitly in scope, do not:

- rename classes, methods, fields, parameters, or locals;
- move classes/packages;
- change API paths, signatures, DTO meaning, serialized names, exception flow, or logging semantics;
- convert loops to streams or streams to loops merely for style;
- introduce helpers or abstractions solely to satisfy formatting preferences;
- extract a simple helper used once when keeping the logic inline is clearer;
- convert an existing DTO class to a record;
- reorder a large established class only for cosmetic consistency;
- format unrelated files;
- modify generated source.

Keep the diff local and reviewable.

## Core Java conventions

Apply these only when the repository has no more specific rule. They guide handwritten
Java; they do not authorize unrelated renames, architecture changes, or broad cleanup.

### Naming

- Use PascalCase for classes, records, interfaces, and enums.
- Use camelCase for methods, fields, parameters, and local variables.
- Use UPPER_SNAKE_CASE for constants.
- Keep established domain terminology and public names stable unless renaming is in scope.

### Constants and protocol literals

- Use UPPER_SNAKE_CASE for constants.
- Extract a repeated or business/protocol-semantic value when naming it improves clarity
  or centralizes a value that must stay consistent.
- Do not introduce a constant solely to replace a single-use obvious wire key, JSON
  field name, form field name, or other contract literal at its point of use.
- Keep external contract keys literal when that makes the request shape easier to read;
  centralize them only when reuse or drift risk justifies it.
- Do not create a shared constants class merely to move literals out of a local class.

### Immutability

- Prefer immutable state and minimize shared mutable state.
- Prefer `final` fields for required dependencies and state that should not be reassigned.
- Do not introduce setters or other mutability merely for convenience.
- Apply the DTO/record guidance below before converting or introducing records.

### Optional

- Use `Optional` for return values that are intentionally absent/present according to
  the repository contract.
- Prefer `map`, `flatMap`, or `orElseThrow` over unchecked `Optional.get()`.
- Do not rewrite established APIs to `Optional` merely for style.

### Generics and type safety

- Do not introduce raw generic types.
- Declare meaningful generic parameters and preserve useful generic constraints.
- Prefer a bounded generic when the reusable operation genuinely requires that bound;
  do not cast around the type system to avoid expressing it.

### Null handling and validation

- Keep nullability intentional and consistent with repository annotations and contracts.
- Prefer the project's nullability annotations over inventing a parallel convention.
- Apply Bean Validation such as `@NotNull` or `@NotBlank` at input boundaries when
  the project already uses that validation model.
- Do not change an existing nullable/non-null wire or persistence contract as style cleanup.

### Common smells

When the project has no stronger rule, avoid deep nesting, magic literals that encode
business meaning, static mutable state, silent catch blocks, and needlessly long
parameter lists. Prefer early returns, named constants, explicit state ownership, and a
DTO/builder only when those choices improve the actual local design. Do not perform
these transformations outside the requested scope.

### Helper reuse and local idioms

Before adding or retaining a small helper in changed handwritten Java:

- Search the repository for an established project idiom, and check the standard or
  already-used library primitive when the helper expresses generic utility behavior.
- Prefer the established primitive when its behavior is equivalent.
- Do not keep a wrapper that merely renames one library call unless it expresses real
  domain semantics, centralizes policy that may change independently, or materially
  simplifies repeated non-trivial logic.
- Prefer inlining a single-use helper when the resulting expression remains clear.
- Preserve trimming, case folding, null handling, normalization, and exception
  semantics when replacing or inlining a helper.
- Do not search broadly for every helper; perform the repository/library comparison
  when the changed helper is generic enough that a shared primitive is plausible.

## JavaDoc for handwritten source

For handwritten Java/Spring source, use the repository's established language
for concise JavaDoc focused on business and wire semantics. Document meaningful
parameters with `@param`, non-void public methods with `@return`, and
contract-significant exceptions with `@throws`.

- DTO records explain business meaning, wire meaning, and relevant nullability.
- Controllers explain endpoint purpose, authentication/context requirements,
  and request parameters.
- Services explain the business action and meaningful actor or state rules.
- Keep existing comments that describe what the code does; do not delete them only because
  they restate the code.
- Do not modify or add application-level JavaDoc to generated/tool-owned source.

## Line wrapping

Treat line length as a readability boundary, not a target.

When the repository has no stricter configured rule, approximately 180 characters is a practical upper boundary for a simple Java declaration or invocation.

- Keep a short, structurally simple declaration or call on one line when easy to scan.
- Wrap earlier for complex nested types, annotations, lambdas, conditions, or multiple logical stages.
- When wrapping a method declaration, put one parameter per continuation line and keep its annotations with it.
- When wrapping fluent code, prefer one meaningful chain step per line.
- Do not create temporary variables solely to avoid wrapping; introduce one when it names a real business concept, supports reuse/debugging, or separates processing stages.

## Imports

Use the project's configured import order when one exists. Otherwise use:

1. static imports;
2. `java.*`;
3. `jakarta.*`;
4. third-party libraries;
5. project packages.

Use one blank line between groups and alphabetical order inside each group.

- No wildcard imports.
- Remove unused imports in changed handwritten source.
- Keep project packages distinct from external packages.
- Do not reorganize generated imports manually.

## Member ordering

When consistent with the repository, prefer:

1. `static final` constants;
2. other static fields;
3. dependency fields;
4. other instance fields;
5. constructors;
6. public methods;
7. protected/package-private methods;
8. private helpers;
9. nested classes, records, or enums.

Preserve established interface order or business-flow order when that is clearer. Do not create a broad diff solely to reorder members.

### Controllers

Prefer dependency fields, constructor/Lombok constructor annotation, endpoint methods, then private helpers. Keep controllers focused on transport/orchestration according to the repository's architecture.

### Services

Prefer constants, dependencies, constructor, primary public entry points, supporting public methods, then private validation/lookup/mapping helpers. Preserve an established business-flow order over mechanical sorting.

## Annotations

Keep project annotation order. A reasonable fallback for classes is:

1. framework stereotype;
2. Lombok annotation;
3. mapping/configuration annotation;
4. documentation/security/custom annotations.

Do not add, remove, or semantically change annotations as formatting-only work.

## JavaDoc

For handwritten Java/Spring source where the repository or project language requires documentation:

- Begin the JavaDoc with a concise summary in the repository or project's language; when the repository has no established comment language, write Korean.
- Document meaningful parameters with `@param`, non-void public methods with `@return`, and contract-significant exceptions with `@throws`.
- Document DTO records in terms of business meaning, wire representation, and nullability; controllers in terms of endpoint, authentication, and request meaning; and services in terms of business action, actor, and state semantics.
- Explain business or wire contracts where they exist; an obvious method still gets its short summary. Exclude generated and other tool-owned source.

## Constructor and Lombok safety

Prefer Lombok `@RequiredArgsConstructor` with required `final` dependencies for straightforward dependency injection. Replace an explicit constructor with it only when the constructor merely assigns those dependencies and generated-constructor behavior is equivalent.

Keep an explicit constructor when it contains or depends on:

- `@Qualifier`, `@Lazy`, or custom injection annotations;
- multiple same-typed beans requiring explicit selection;
- argument transformation or validation;
- collection-to-map/registry construction;
- any behavior beyond direct assignment.

Do not assume constructor-parameter annotations are copied by Lombok unless project configuration guarantees it.

Avoid nullable compatibility constructors unless an actual caller contract requires them.

Avoid broad class-level Lombok mutability such as `@Data` or `@Setter` unless that mutability is intentionally part of the design.

## DTOs and records

For new immutable request/response DTOs, records are a reasonable default only when framework compatibility and repository convention support them and the type does not require inheritance, mutable setters, or JavaBean-specific behavior.

Do not convert an existing DTO class to a record during formatting-only work. Such conversion can alter serialization, validation placement, reflection, getter conventions, fixtures, inheritance, and framework binding.

## Enums

When repository convention does not say otherwise, order enum content as:

1. constants;
2. fields;
3. constructor/Lombok constructor annotation;
4. methods.

Do not reorder constants when order has semantic, serialization, test, or external-contract meaning.

For simple string/DB-code enums, prefer a `code` field with `getCode()` and `fromCode(String)`;

## Conditions

- Always use braces.
- Keep simple guard clauses compact.
- For multiline complex conditions, keep operator placement consistent with the project; when no rule exists, leading continuation operators are preferred for scanability.
- Avoid nested ternaries.
- Do not rewrite conditions merely to make them shorter during formatting cleanup.

## Streams and lambdas

A short obvious pipeline may remain on one line. Use one operation per line when there are several stages or a lambda body.

Do not convert loops and streams into each other as formatting-only work.

## Logging and exceptions

- Prefer parameterized logging over string concatenation.
- Do not leave `System.out`, `System.err`, or `printStackTrace` in production code unless explicitly intentional.
- No empty catch blocks or silently swallowed exceptions.
- Avoid broad exception catches/declarations unless the boundary genuinely requires them.
- If an exception is intentionally ignored, document why and keep the ignored scope narrow.
- Do not change exception type or error payload merely for cleanup.

## MyBatis Generator boundary

Do not manually modify MyBatis Generator output unless explicitly requested with overwrite risk understood.

Typical generated areas include generated `model`, `mapper`, `support`, and files marked `@Generated`. Apply handwritten formatting rules to domain/service/controller/adapter/DTO code instead.

Use the `generated-code` Skill when generation ownership or regeneration is part of the task.

## Changed-code style closure

When this Skill is used for a code-modifying task, perform this closure on the final
integrated handwritten-Java change before claiming Java style is complete:

1. Re-read every changed handwritten Java hunk after implementation is integrated.
2. Check newly added or retained private helpers for duplicate project/library
   utilities, single-use wrappers, unnecessary abstraction, and local-idiom mismatch.
3. Check relevant naming, constants/literals, imports, nullability, Optional usage,
   logging/exceptions, DTO/record/Lombok safety, and generated-code ownership.
4. Search the repository when local convention is material to one of those decisions.
5. If implementation was delegated, the final integrator must perform this closure on
   the integrated diff; a subagent's earlier review is not final evidence.
6. Do not claim Java style completion while a known changed-code convention issue
   remains unresolved or unreported.

Formatter, compile, and tests do not substitute for this closure review. They provide
different evidence and should still run when required by the change.

## Validation

Use the repository's actual formatter/linter commands first.

For formatting/import-only changes, run the formatter/linter and compile when appropriate. For source-level changes such as constructor conversion, run compilation and the closest relevant tests. DTO/framework-boundary changes require focused serialization/controller/injection/contract validation rather than being treated as formatting-only.

Report exactly what ran. A formatter PASS does not prove behavior, and failed/not-run/blocked validation must remain visible.
