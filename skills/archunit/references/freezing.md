# FreezingArchRule, the violation store and archunit.properties

## What freezing does

`com.tngtech.archunit.library.freeze.FreezingArchRule` wraps an `ArchRule`:

```java
@ArchTest
static final ArchRule no_web_in_domain = FreezingArchRule.freeze(
        noClasses().that().resideInAPackage("..domain..")
                .should().dependOnClassesThat().resideInAPackage("..web..")
                .as("Domain code does not depend on web code"));
```

Behavior (user guide 8.6 and the `FreezingArchRule` javadoc and source):

- If the store has no entry for the rule, the rule records all current violations and
  **passes**.
- If the store has an entry, only violations that are not in the store fail the test.
- Violations that were fixed are removed from the store automatically. A fixed violation
  that comes back fails again.
- The default line matcher ignores line numbers and the generated numbers of anonymous
  classes and lambdas. Moving code within a class does not create a "new" violation.
- Customization: `persistIn(ViolationStore)` and
  `associateViolationLinesVia(ViolationLineMatcher)`, or the properties `freeze.store` and
  `freeze.lineMatcher`.

## Why the rule description must stay stable

The default `TextFileBasedViolationStore` keeps an index file `stored.rules` and one
violation file per rule. It looks rules up by `rule.getDescription()`.

- `.as("...")` sets the description. Without `.as(..)` the description is the generated
  rule text, so any edit to the predicate or condition changes it.
- `.because("...")` appends `, because ...` to the description, so editing the reason also
  changes it.
- A changed description is an unknown rule for the store. On the next run it freezes all
  current violations under the new key and passes. This can hide new violations.

Therefore: give every frozen rule a short, stable `.as(..)` text. Put `.as(..)` and
`.because(..)` on the rule you pass to `freeze(..)` (calling them on the
`FreezingArchRule` delegates to the inner rule, with the same effect on the key). If you
must rename a frozen rule, do it in a separate change, and confirm the violation file
content under the new key matches the old one.

## archunit.properties keys for the store

`archunit.properties` is read from the classpath root (for Maven: `src/test/resources`).
Any key can be overridden by a JVM system property `archunit.<key>`.

| Key | Default | Meaning |
|---|---|---|
| `freeze.store.default.path` | `archunit_store` | folder of the text store; keep it under version control |
| `freeze.store.default.allowStoreCreation` | `false` | must be `true` to create a new store (index file) |
| `freeze.store.default.allowStoreUpdate` | `true` | `false` forbids any write to the store |
| `freeze.refreeze` | `false` | `true` stores the current violations for every frozen rule and reports success |
| `freeze.store` | text store | fully qualified class name of a custom `ViolationStore` |
| `freeze.lineMatcher` | default matcher | fully qualified class name of a custom `ViolationLineMatcher` |

Consequences:

- With `allowStoreUpdate=false`, a run that would write to the store fails: a new or
  renamed frozen rule fails, and a fixed violation also fails until the reduced store is
  committed. The user guide recommends restricting creation in CI so CI never creates a
  new store.
- `freeze.refreeze=true` behaves as if the rules were never frozen for that run, and it
  accepts every current violation. Use it only for a conscious, reviewed decision (for
  example after a violation message format change). Never commit it, never set it in CI,
  never use it to get past a failing build.

## Agent workflow

When a frozen rule fails:

1. Read the reported violations. They are new by definition.
2. Fix the code that introduced them. Do not edit store files by hand to add them.
3. Run `./mvnw test` again. The store may shrink if your change also fixed older
   violations. Commit that shrink with the code change.

When you add a new rule to a code base that has existing violations:

1. Prefer fixing the violations and adding the rule unfrozen.
2. If that is not practical, freeze it with a stable `.as(..)` text, state in the change
   description that the rule starts frozen and how many violations were recorded, and
   commit the new store files with the rule.

When the store diff grows in a change that did not intend to freeze anything, stop and
find out why (renamed rule, edited `.because(..)`, refreeze flag) before you continue.

## Related: ignore patterns

`archunit_ignore_patterns.txt` at the classpath root holds one regular expression per
line; violations whose message matches are ignored, and lines starting with `#` are
comments. It applies to all rules and is not tracked per rule. Treat a new pattern as a
rule change that needs an explicit decision.

## Sources (checked 2026-12-01)

- User Guide 1.5.1, sections 7.8, 8.6, 10.1:
  https://www.archunit.org/userguide/html/000_Index.html
- Javadoc 1.5.1 `FreezingArchRule`, `TextFileBasedViolationStore`, `ViolationStore`,
  `TextFileBasedViolationStore.RuleViolationFileNameStrategy`:
  https://javadoc.io/doc/com.tngtech.archunit/archunit/1.5.1/
- Source (description-based lookup, freeze flow, `because` text):
  https://github.com/TNG/ArchUnit/blob/main/archunit/src/main/java/com/tngtech/archunit/library/freeze/FreezingArchRule.java,
  https://github.com/TNG/ArchUnit/blob/main/archunit/src/main/java/com/tngtech/archunit/library/freeze/TextFileBasedViolationStore.java,
  https://github.com/TNG/ArchUnit/blob/main/archunit/src/main/java/com/tngtech/archunit/lang/ArchRule.java
