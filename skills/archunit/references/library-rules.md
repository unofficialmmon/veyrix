# ArchUnit Library API: architectures, slices, general coding rules

Package names below (`com.example.bff`, `web`, `service`, `client`, `persistence`,
`fleet`, `tracking`, `geofence`, `mybatis.generated`) are placeholders. Use the packages
that the project's existing rules and source tree actually use.

## Layered architecture

Entry point: `com.tngtech.archunit.library.Architectures.layeredArchitecture()`. It returns
`DependencySettings`; choose one setting first.

| Setting | What it checks | Trade-off |
|---|---|---|
| `consideringAllDependencies()` | every dependency, even to `Object` | Works well when rules are written on incoming access (`mayOnlyBeAccessedByLayers`). Catches detours through classes outside the layers. |
| `consideringOnlyDependenciesInLayers()` | only dependencies whose origin and target are both in a layer | Fewest false positives. Misses detours such as `service -> utils -> web` because `utils` is in no layer. |
| `consideringOnlyDependenciesInAnyPackage("com.example.bff..")` | only dependencies inside the given packages | The javadoc describes this as a good balance when set to the application root. |

```java
import static com.tngtech.archunit.library.Architectures.layeredArchitecture;

@ArchTest
static final ArchRule layers = layeredArchitecture()
        .consideringOnlyDependenciesInAnyPackage("com.example.bff..")
        .layer("Web").definedBy("..web..")
        .layer("Service").definedBy("..service..")
        .layer("Client").definedBy("..client..")
        .layer("Persistence").definedBy("..persistence..")
        .whereLayer("Web").mayNotBeAccessedByAnyLayer()
        .whereLayer("Service").mayOnlyBeAccessedByLayers("Web")
        .whereLayer("Client").mayOnlyBeAccessedByLayers("Service")
        .whereLayer("Persistence").mayOnlyBeAccessedByLayers("Service")
        .as("BFF layers are accessed top-down only")
        .because("controllers adapt HTTP, services orchestrate, clients and persistence are details");
```

Other verified members of `LayeredArchitecture`:

- `layer(name).definedBy(String... packageIdentifiers)` or `definedBy(DescribedPredicate<? super JavaClass>)`.
- `optionalLayer(name)` and `withOptionalLayers(boolean)`. By default a layer defined with
  `layer(..)` must not be empty.
- `whereLayer(name)` then `mayNotBeAccessedByAnyLayer()`, `mayOnlyBeAccessedByLayers(..)`,
  `mayNotAccessAnyLayer()`, `mayOnlyAccessLayers(..)`.
- `ensureAllClassesAreContainedInArchitecture()` and
  `ensureAllClassesAreContainedInArchitectureIgnoring(String...)` /
  `(DescribedPredicate)`.
- `ignoreDependency(Class, Class)`, `ignoreDependency(String, String)`,
  `ignoreDependency(DescribedPredicate, DescribedPredicate)`.

The layered rule supports only the allow-list style ("may only be accessed by"). The
javadoc explains why: it prevents detours outside the architecture.

Order note: `as(..)` returns `LayeredArchitecture`, `because(..)` returns `ArchRule`. Call
them after all layer definitions.

## Onion architecture

```java
import static com.tngtech.archunit.library.Architectures.onionArchitecture;

@ArchTest
static final ArchRule onion = onionArchitecture()
        .domainModels("com.example.bff.domain.model..")
        .domainServices("com.example.bff.domain.service..")
        .applicationServices("com.example.bff.application..")
        .adapter("web", "com.example.bff.adapter.web..")
        .adapter("persistence", "com.example.bff.adapter.persistence..");
```

Semantics from the user guide: the domain does not depend on application services or
adapters; application services may use the domain; adapters may use domain and
application but no adapter depends on another adapter. Each method also accepts a
`DescribedPredicate<? super JavaClass>`. `withOptionalLayers(..)`,
`ensureAllClassesAreContainedInArchitecture..()` and `ignoreDependency(..)` exist here too.

## Slices: cycles and independence between domain packages

Entry point: `com.tngtech.archunit.library.dependencies.SlicesRuleDefinition.slices()`.
`matching(..)` takes a package identifier with capture groups. Classes with the same
captured value form one slice.

```java
import static com.tngtech.archunit.library.dependencies.SlicesRuleDefinition.slices;

// one slice per first-level package under com.example.bff
@ArchTest
static final ArchRule no_cycles = slices().matching("com.example.bff.(*)..")
        .should().beFreeOfCycles()
        .as("Top-level packages are free of cycles");

// domain packages under a common parent must not depend on each other at all
@ArchTest
static final ArchRule domains_independent = slices().matching("com.example.bff.domain.(*)..")
        .should().notDependOnEachOther()
        .as("Domain packages are independent");
```

- `(*)` captures one segment. `(**)` captures several. `(..)` is not a valid group.
- `com.example.bff.(*)..` also makes slices from non-domain packages such as `config`,
  `common` or the MyBatis generated package. Check the actual package tree before you
  add or widen a slice rule.
- `notDependOnEachOther()` is strict: any dependency between two slices fails. Use it only
  when the domains (for example `fleet`, `tracking`, `geofence`) really must not know each
  other. `beFreeOfCycles()` allows one-way dependencies.
- `SliceRule` also offers `ignoreDependency(..)` and `allowEmptyShould(..)`.

When domain packages do not share a parent, assign slices explicitly and ignore the rest:

```java
SliceAssignment bffDomains = new SliceAssignment() {
    @Override
    public SliceIdentifier getIdentifierOf(JavaClass javaClass) {
        String pkg = javaClass.getPackageName();
        for (String domain : List.of("fleet", "tracking", "geofence")) {
            if (pkg.equals("com.example.bff." + domain) || pkg.startsWith("com.example.bff." + domain + ".")) {
                return SliceIdentifier.of(domain);
            }
        }
        return SliceIdentifier.ignore();
    }

    @Override
    public String getDescription() {
        return "BFF domain packages";
    }
};

@ArchTest
static final ArchRule domain_cycles = slices().assignedFrom(bffDomains).should().beFreeOfCycles();
```

Cycle detection limits, set in `archunit.properties`:

- `cycles.maxNumberToDetect` (default 100)
- `cycles.maxNumberOfDependenciesPerEdge` (default 20; affects only how many
  dependencies are reported per edge)

## GeneralCodingRules

Class: `com.tngtech.archunit.library.GeneralCodingRules`. Use the constants directly as
`@ArchTest` fields:

```java
import static com.tngtech.archunit.library.GeneralCodingRules.NO_CLASSES_SHOULD_USE_FIELD_INJECTION;

@ArchTest
static final ArchRule no_field_injection = NO_CLASSES_SHOULD_USE_FIELD_INJECTION;
```

Rules (`ArchRule`) in the 1.5.1 javadoc:

| Constant | Checks |
|---|---|
| `NO_CLASSES_SHOULD_ACCESS_STANDARD_STREAMS` | no `System.out`, `System.err`, `Throwable.printStackTrace()`; since 1.5.1 also `java.lang.IO` (JDK 25+) |
| `NO_CLASSES_SHOULD_THROW_GENERIC_EXCEPTIONS` | no construction of `Exception`, `RuntimeException`, `Throwable` (a `super(..)` call in a subclass constructor is allowed) |
| `NO_CLASSES_SHOULD_USE_JAVA_UTIL_LOGGING` | no `java.util.logging` access |
| `NO_CLASSES_SHOULD_USE_JODATIME` | no JodaTime access |
| `NO_CLASSES_SHOULD_USE_FIELD_INJECTION` | no fields annotated for injection (examples: `@Autowired`, `@Inject`, `@Resource`) |
| `ASSERTIONS_SHOULD_HAVE_DETAIL_MESSAGE` | every `AssertionError` has a detail message |
| `DEPRECATED_API_SHOULD_NOT_BE_USED` | no access to `@Deprecated` members or classes |
| `OLD_DATE_AND_TIME_CLASSES_SHOULD_NOT_BE_USED` | no old date and time classes; use `java.time` |

Methods: `testClassesShouldResideInTheSamePackageAsImplementation()` and
`testClassesShouldResideInTheSamePackageAsImplementation(String testClassSuffix)`.
These look at test classes, so they need an import that includes tests.

The matching conditions (`ACCESS_STANDARD_STREAMS`, `THROW_GENERIC_EXCEPTIONS`,
`USE_JAVA_UTIL_LOGGING`, `USE_JODATIME`, `BE_ANNOTATED_WITH_AN_INJECTION_ANNOTATION`) can be
combined in your own rules, for example
`noClasses().that().resideOutsideOfPackage("..mybatis.generated..").should(THROW_GENERIC_EXCEPTIONS)`.

Related library classes named in the user guide: `DependencyRules` (no dependencies on
upper packages) and `ProxyRules` (no direct self-calls of proxied methods).

## Sources (checked 2026-12-01)

- User Guide 1.5.1, sections 4.6, 4.7, 6.2.2, 8.1, 8.2, 8.4:
  https://www.archunit.org/userguide/html/000_Index.html
- Javadoc 1.5.1: `Architectures`, `Architectures.LayeredArchitecture` and its
  `DependencySettings`, `LayerDefinition`, `LayerDependencySpecification`;
  `Architectures.OnionArchitecture`; `SlicesRuleDefinition`, `SliceRule`, `SlicesShould`;
  `GeneralCodingRules`: https://javadoc.io/doc/com.tngtech.archunit/archunit/1.5.1/
- Release notes 1.5.1 (`java.lang.IO` in standard streams rule):
  https://github.com/TNG/ArchUnit/releases/tag/v1.5.1
