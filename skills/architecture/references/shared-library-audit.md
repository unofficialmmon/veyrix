# Shared-library audit

Check every public surface item of a shared library against its consumer repositories. Change nothing.
The target set, evidence rules and handoffs are in SKILL.md. The report format is in `references/output-format.md`.

## 1. List the public surface

- List everything the library exposes: exported symbols, public types and functions, endpoints, events,
  configuration keys, published schemas, and clients generated from those schemas.
- Do not sample. Classify every item.

## 2. Collect use per consumer

- For each consumer, collect references with compiler- or language-server-backed reference search where it is
  available.
- Add text search for what reference search misses: strings, configuration, reflection and dependency-injection
  registration.
- Record the library's own internal use and its test-only use separately from consumer use.
- Count use through a re-export, through another shared module or through a generated client as use.
- A generated client that calls a shared surface (for example one generated from the library's published schema)
  counts as use of that surface.
- A generated or vendored copy of the library itself is not a consumer: build output, mirrors, copied sources.
  Do not count matches inside such a copy.
- Read each consumer's use against the library version it actually builds with, not against the library head.
  Record it per consumer: the pinned package version, or, for a consumer that builds the library from source (same
  repository, workspace, git submodule or source dependency), the revision it builds from.
  - When every consumer is fixed to a version or a revision, an item added after the newest of them is unused by all
    of them. Note in the open-question column that it is in no consumer's version yet.
  - An item removed at the library head is a current break for a consumer that builds from the head, and a pending
    break at the next upgrade for a consumer fixed to an older version or revision.

## 3. Compare look-alikes

- When consumer code resembles a shared item by name, signature or behavior, read both.
- Compare inputs, outputs, errors and edge cases. A matching name is not the same meaning.

## 4. Classify

Label each local re-implementation first. Then label the shared item by its use. Count a consumer marked
`ADOPT_SHARED` as a user of the shared item, so the table never recommends deleting what it asks a consumer to adopt.
When a shared version exists, the consumer adopts it: a shared item whose only user is one consumer marked
`ADOPT_SHARED` is `KEEP`, not `MOVE_TO_CONSUMER`.

| Situation | Label | Recommendation |
|---|---|---|
| Use cannot be decided: reflection, dependency injection, string configuration, unknown consumers | `UNVERIFIED` | Give the reason and the check that would decide it. Never turn it into a delete recommendation |
| A consumer re-implements the item with the same meaning, the code is technical or cross-cutting, and no counter-signal in section 5 applies | `ADOPT_SHARED` (on the re-implementation) | The consumer uses the shared item and deletes its own version |
| A consumer re-implements it with a different meaning, the code is domain logic of another boundary, or a counter-signal applies | `KEEP_LOCAL` (on the re-implementation) | The consumer keeps its version |
| The shared item is used as-is by two or more consumers, or by one consumer and the library's own code | `KEEP` | Keep it. This holds for domain code too |
| The shared item is used by exactly one consumer and not by the library's own code | `MOVE_TO_CONSUMER` | A low-weight candidate to move into that consumer. Not a must-fix item |
| Only the library's own tests or internals use it | `test-only-export` | If the library's own code uses it, stop exporting it. If only its tests use it, delete it together with the tests that only cover it |
| Nothing uses it, and dynamic use is ruled out | `dead-code` | Delete it. Name the residual risk from unknown consumers and the runtime check that would settle it |

- When consumers re-implement a shared item with a different meaning, the shared item may be the wrong abstraction.
  Say so in the recommendation. Its label still follows its use.
- A `KEEP` item stays `KEEP` even when it is domain code. Note its coupling cost separately only when the shared code
  holds a consumer name, a consumer-specific flag or branch, or a consumer domain type.

## 5. Counter-signals against `ADOPT_SHARED`

Label the re-implementation `KEEP_LOCAL` when adopting the shared item would do any of these:

- add parameters, flags or branches to the shared module for this one consumer;
- pull new transitive dependencies into the consumer;
- tie the consumer to the library's release cycle where it was not tied before.

## 6. Technical or domain

- Code is technical or cross-cutting when it holds no business rule of one service. Examples: serialization, HTTP
  and retry plumbing, logging, date and text utilities, error envelopes.
- Code is domain code when it encodes a business rule, a state machine, a validation or a calculation that the owner
  of one service could decide to change.
- If you cannot tell, write why in the open-question column.

## 7. Ongoing cost

- When the user says migration cost does not matter, that removes one-time migration work only.
- Ongoing costs remain: shared release cycles and lockstep upgrades, coupling between services, and a wrong
  abstraction that keeps growing. Weigh them in every adopt and keep decision.

## 8. Report table

Report one row per surface item, with these columns in this order:

1. surface item;
2. kind (code export, endpoint, event, configuration key, schema, generated client);
3. the library's internal and test use;
4. use per consumer, with the pinned version or source revision;
5. local re-implementations: consumer and path, same meaning or not, and the label;
6. classification of the shared item;
7. recommendation;
8. consumers the recommendation touches;
9. evidence, marked "관찰" (observed) or "추론" (inferred);
10. open question.

After the table, give the count per classification, the top recommendations, each `UNVERIFIED` row with the check
that would decide it, the coupling costs of `KEEP` rows, and the repositories and commits read.
When the public surface is large, list every row that is not `KEEP` and summarize the `KEEP` rows by count.
