---
name: archunit
description: Write, fix and maintain ArchUnit architecture tests (JUnit 5/6) in Java Spring Boot Maven services - rule DSL, layered/onion/slice rules, GeneralCodingRules, excluding generated code, FreezingArchRule and archunit.properties. Use when an ArchUnit test fails, when adding or changing an architecture rule, when touching package structure, or when the violation store changes.
---

# ArchUnit

ArchUnit imports compiled bytecode and checks rules about packages, classes and their
dependencies. In these services, rules run as ordinary JUnit tests during `./mvnw test`.

## Ground rules (read first)

1. Read the existing setup before you change anything: the class with `@AnalyzeClasses`,
   any `archunit.properties` under `src/test/resources`, and the violation store folder.
   Mirror the existing package patterns and naming. Do not add a second, competing setup.
2. A failing rule is a finding about production code. Fix the code: move the class,
   invert the dependency, or route the call through the allowed layer.
3. Do not loosen a rule to make a build green. Do not add `ignoreDependency(..)`,
   widen a package pattern, add `allowEmptyShould(true)` or add `@ArchIgnore` unless the
   architecture decision itself changed.
4. If a rule must change, change it deliberately in its own commit or clearly separated
   diff. Update `.because(..)` so the reason stays true, and say in the change description
   which decision changed and why.
5. Never refreeze, delete store entries, or rename a frozen rule to hide new violations.
   See [references/freezing.md](references/freezing.md).
6. Keep the ArchUnit version that the project pins. Do not upgrade it as a side effect.

## Setup

Maven test dependency (pick the artifact that matches the JUnit major version the build
actually resolves; `archunit-junit6` exists since ArchUnit 1.5.0):

```xml
<dependency>
    <groupId>com.tngtech.archunit</groupId>
    <artifactId>archunit-junit5</artifactId> <!-- or archunit-junit6 for JUnit 6 -->
    <version>${archunit.version}</version>
    <scope>test</scope>
</dependency>
```

It brings the API and the test engine; JUnit picks up the engine without a runner.

```java
import com.tngtech.archunit.core.domain.JavaClasses;
import com.tngtech.archunit.core.importer.ImportOption;
import com.tngtech.archunit.junit.AnalyzeClasses;
import com.tngtech.archunit.junit.ArchTest;
import com.tngtech.archunit.lang.ArchRule;
import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.noClasses;

@AnalyzeClasses(packages = "com.example.bff",
        importOptions = ImportOption.DoNotIncludeTests.class)
public class ArchitectureTest {

    @ArchTest
    static final ArchRule domain_must_not_use_web =
            noClasses().that().resideInAPackage("..domain..")
                    .should().dependOnClassesThat().resideInAPackage("..web..")
                    .as("Domain code does not depend on web code")
                    .because("controllers adapt HTTP to the domain, not the reverse");

    @ArchTest
    public static void custom_check(JavaClasses classes) {
        // static method with one JavaClasses argument; reuses the cached import
    }
}
```

Facts to rely on:

- `@AnalyzeClasses` options: `packages`, `packagesOf`, `locations`, `wholeClasspath`,
  `importOptions`, `cacheMode` (and `classes` since 1.5.0). The import is the union of all
  options. With no option, the test class's own package is imported.
- `ImportOption.DoNotIncludeTests` excludes `../target/test-classes/..` (best effort).
  `ImportOption.DoNotIncludeJars` skips JAR files.
- Caching: the default `CacheMode.FOREVER` caches imported classes by location and reuses
  them across test classes (soft references). `cacheMode = CacheMode.PER_CLASS` drops them
  after the class finishes.
- Skip a rule with `@ArchIgnore`. JUnit's `@Disabled` has no effect on `@ArchTest` members.
- Group rule sets with `@ArchTest static final ArchTests x = ArchTests.in(ServiceRules.class);`.
  `@AnalyzeClasses` also works as a meta-annotation to share one import configuration.
- Import everything the rule needs. A class that is not imported only appears with
  limited information, so rules about it can pass silently.

## Core rule API

Rules read as `classes that <predicate> should <condition>`. Entry points are in
`com.tngtech.archunit.lang.syntax.ArchRuleDefinition`: `classes()`, `noClasses()`, and
member variants such as `methods()`, `fields()`, `noMethods()`.

```java
classes().that().resideInAPackage("..service..")
        .should().onlyBeAccessed().byAnyPackage("..controller..", "..service..");

noClasses().that().resideInAPackage("..service..")
        .or().resideInAPackage("..persistence..")
        .should().accessClassesThat().resideInAPackage("..controller..");

classes().that().haveSimpleNameEndingWith("Controller")
        .should().resideInAPackage("..web..");
```

Package identifiers match the package name, not the class name:

| Pattern | Meaning |
|---|---|
| `com.example.bff.*` | exactly one segment below `com.example.bff` |
| `com.example.bff..` | `com.example.bff` and every subpackage |
| `..service..` | any package with a `service` segment |
| `com.example.bff.(*)..` | capture the first segment below `com.example.bff` (slices) |
| `..[web\|api]..` | alternation inside brackets |

Rule text:

- `.because("...")` appends `, because ...` to the generated description. Use it to record
  why the rule exists.
- `.as("...")` replaces the description completely. Use a stable, human-written text for
  any rule that is frozen (the store keys rules by description).
- Failure output looks like
  `Architecture Violation [Priority: MEDIUM] - Rule '...' was violated (N times):` followed
  by one line per violation with class, member and `(File.java:line)`.

Empty should: by default a rule fails when its `that()` part selects no classes, so a
renamed package cannot turn a rule into a silent no-op. Keep that default. Override per
rule with `.allowEmptyShould(true)` or globally with `archRule.failOnEmptyShould=false`
only when an empty selection is expected, and explain why.

## Library rules

Details and full examples: [references/library-rules.md](references/library-rules.md).

- `Architectures.layeredArchitecture()` then a dependency setting:
  `consideringAllDependencies()`, `consideringOnlyDependenciesInLayers()`, or
  `consideringOnlyDependenciesInAnyPackage("com.example.bff..")`. Then
  `layer("Web").definedBy("..web..")` and
  `whereLayer("Service").mayOnlyBeAccessedByLayers("Web")`. Allow-list only.
- `Architectures.onionArchitecture()` with `domainModels(..)`, `domainServices(..)`,
  `applicationServices(..)`, `adapter(name, ..)`.
- `SlicesRuleDefinition.slices().matching("com.example.bff.(*)..")` then
  `.should().beFreeOfCycles()` or `.should().notDependOnEachOther()`.
- `com.tngtech.archunit.library.GeneralCodingRules` constants, e.g.
  `NO_CLASSES_SHOULD_USE_FIELD_INJECTION`, `NO_CLASSES_SHOULD_USE_JAVA_UTIL_LOGGING`,
  `NO_CLASSES_SHOULD_THROW_GENERIC_EXCEPTIONS`, `NO_CLASSES_SHOULD_ACCESS_STANDARD_STREAMS`.

## Generated code (MyBatis Generator output)

Generated mappers and models change on regeneration. Do not hand-edit them to satisfy a
rule. Exclude them in one of these ways, and follow the way the project already uses:

- From the whole import, with a custom `ImportOption` passed to `@AnalyzeClasses`:

  ```java
  // imports: com.tngtech.archunit.core.importer.ImportOption, ...importer.Location
  public final class DoNotIncludeMyBatisGenerated implements ImportOption {
      @Override
      public boolean includes(Location location) {
          return !location.contains("/com/example/bff/mybatis/generated/");
      }
  }
  // @AnalyzeClasses(packages = "com.example.bff",
  //     importOptions = {ImportOption.DoNotIncludeTests.class, DoNotIncludeMyBatisGenerated.class})
  ```

  `@AnalyzeClasses` instantiates the type, so keep a no-argument constructor. The result
  must be constant for a given `Location`, or the class cache gives wrong results.
  Excluded classes are no longer rule subjects. They can still appear as dependency
  targets, because by default ArchUnit resolves missing classes from the classpath.
- Per rule: `classes().that().resideOutsideOfPackage("..mybatis.generated..").should()...`
  (`resideOutsideOfPackages(..)` takes several patterns).
- For layered or onion rules that call `ensureAllClassesAreContainedInArchitecture()`, use
  `ensureAllClassesAreContainedInArchitectureIgnoring("..mybatis.generated..")`. For slices,
  choose a pattern or a `SliceAssignment` that does not create a slice for the generated
  package.

## Freezing existing violations

`FreezingArchRule.freeze(rule)` records current violations in a `ViolationStore` and fails
only on new ones. Fixed violations leave the store automatically. The store keys rules by
their full description, so a renamed rule freezes all its current violations again. Keys:
`freeze.store.default.path`, `freeze.store.default.allowStoreCreation`,
`freeze.store.default.allowStoreUpdate`, `freeze.refreeze`. Read
[references/freezing.md](references/freezing.md) before you touch a frozen rule or the store.

## Running

- `./mvnw test` runs ArchUnit with all other tests through Maven Surefire. Name the class
  so Surefire includes it (default patterns include `*Test`, `*Tests`, `Test*`, `*TestCase`).
- One class: `./mvnw test -Dtest=ArchitectureTest`.
- One rule field or method: `-Darchunit.junit.testFilter=domain_must_not_use_web`
  (property `junit.testFilter`; names can be joined with `,`).

## Checklist before you finish

- The failing rule passes because the code changed, not because the rule changed.
- If a rule changed: the diff shows the old and new rule, `.because(..)` is accurate, and
  the reason is stated in the change description.
- No new `@ArchIgnore`, `ignoreDependency`, `allowEmptyShould(true)` or
  `archunit_ignore_patterns.txt` entry without an explicit decision.
- The violation store diff only removes entries, unless a deliberate freeze was approved.
- `./mvnw test` was run and its actual result is reported (compiling is not passing).

## Sources

Checked on 2026-12-01. Current release at that date: ArchUnit 1.5.1 (the 1.4.x line ends
at 1.4.2). The APIs used here exist in both lines, except `archunit-junit6` (1.5.0+).

- ArchUnit User Guide, version 1.5.1: https://www.archunit.org/userguide/html/000_Index.html
- ArchUnit README: https://github.com/TNG/ArchUnit/blob/main/README.md
- ArchUnit 1.5.0 and 1.5.1 release notes: https://github.com/TNG/ArchUnit/releases
- Javadoc `archunit` 1.5.1: https://javadoc.io/doc/com.tngtech.archunit/archunit/1.5.1/
  (`GeneralCodingRules`, `Architectures.*`, `SliceRule`, `FreezingArchRule`,
  `TextFileBasedViolationStore`, `ImportOption`, `Location`, `ArchRule`)
- Javadoc `archunit-junit6-api` 1.5.1 (`AnalyzeClasses`, `CacheMode`, `ArchTest`,
  `ArchIgnore`, `ArchTests`): https://javadoc.io/doc/com.tngtech.archunit/archunit-junit6-api/1.5.1/
- ArchUnit source (store keying, freeze flow): https://github.com/TNG/ArchUnit/tree/main/archunit/src/main/java/com/tngtech/archunit/library/freeze
- Maven Central artifact versions: https://repo1.maven.org/maven2/com/tngtech/archunit/
- Maven Surefire inclusion and single test:
  https://maven.apache.org/surefire/maven-surefire-plugin/examples/inclusion-exclusion.html,
  https://maven.apache.org/surefire/maven-surefire-plugin/examples/single-test.html
