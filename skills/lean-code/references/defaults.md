# The owner's defaults

Use these only when the project instructions and the surrounding code have no convention. If there is a convention, the convention wins.
Do not report a difference that follows a convention. Write only one line for it under "참고".

## Defaults table

| # | Situation | Default | In review |
|---|---|---|---|
| 1 | A service with only one implementation | One class. Do not create an interface + `Impl` | Report an interface or abstraction with only one implementation |
| 2 | The same 3 lines in two places | Extract a helper. This includes near-identical code that must change together. Test code is excluded | Report the duplication. Test code is excluded |
| 3 | Java calculations such as a sum | Use a `stream` chain (`filter`, `map`, `reduce`) | Do not ask to change a `for` loop into a `stream`. Changing form is taste |
| 4 | Numbers with business meaning (retry limit, fee rate, maximum count, waiting days) | A named constant, even if used only once | Report unnamed business numbers. Do not report obvious values such as `0`, `1`, indexes, empty values, or a `/ 100` that turns a percentage into a ratio |
| 5 | A service that only passes a lookup through | Keep Controller → Service → Repository | Do not report a Service that only forwards. Report a Controller that calls a Repository directly |
| 6 | API responses | A response DTO and a separate mapper class | Report an Entity returned directly as the response. A static factory on the DTO (`from()`) does not count as a mapper |
| 7 | Data logic used in only one place in React | Keep it inside the component | Report a custom hook that has only one caller |
| 8 | Exception handling | Handle once in a global handler | Report a per-method `try/catch` that only logs without recovering. Do not report a catch that really recovers (fallback sending, retry, compensation) |
| 9 | Comments that say what the code does | Keep them | Do not ask to delete them |
| 10 | Public method comments | The language's standard doc comment on every public method: Javadoc for Java, JSDoc for JS/TS, KDoc for Kotlin, `///` for Swift and Dart, a docstring for Python. In Python, a public method is one whose name does not start with `_` | Report missing ones on new or changed public methods. Exclude getters/setters, record accessors, methods that implement `@Override` (`override`) and test methods |
| 11 | Comment language | Korean | Inside Korean comments, keep English identifiers and technical terms as they are |

## Which group a default violation goes in

- Put a default violation in "고치면 좋은 것".
- If it has real risk, put it in "꼭 고칠 것". Examples: an Entity response exposes sensitive fields, or lazy-loading
  serialization makes a request fail.
- The case for such a finding is "the default number, the location, and what changes if fixed". Example: "기본값 4: `payout(...)`의 `0.035`는
  수수료율이다. 상수로 두면 요율이 바뀔 때 한 곳만 고친다." (Default 4: `0.035` in `payout(...)` is a fee rate. As a constant, a rate change touches one place.)

## Legitimate forms not to report

- Names that use the terms domain experts actually use.
- A `switch` over an external protocol or a closed enum.
- Data-only DTOs, persistence models and API payload types.
- A composition root that wires concrete implementations together.
- Temporary duplication during an ongoing migration.
- A test seam with two or more real adapters. With only one adapter, it is a hypothetical seam (default 1).
