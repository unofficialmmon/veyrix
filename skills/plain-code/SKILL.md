---
name: plain-code
description: Choose the framework's standard implementation path before adding structure. Use when implementing or changing application code such as an endpoint, handler, service, client call, component or module, including new features. Not a refactoring pass, response style or session mode.
---

# Plain Code

Write the version that a maintainer who knows the framework, but not this
repository, can follow without reconstructing hidden rules. Repository
contracts, `AGENTS.md`, and security, API and data requirements take precedence.

## Before writing

1. Find the reference the project names for this kind of change. Use it to learn
   the contract it demonstrates, such as binding, validation or error mapping.
   Do not copy its unrelated special handling.
2. Use the framework's standard mechanism for that contract unless a stated
   requirement rules it out.
3. Do not model an ordinary feature on special-purpose code such as a relay,
   signature check, security filter or generated code.

## Add structure for a responsibility it holds today

A layer, type, file or helper earns its place when it owns something now:
authorization, a transaction, coordination of several operations, a public
contract, or a real variation between implementations. Forwarding a call or
copying fields is not a responsibility. Possible future reuse is not a reason.

Keep infrastructure values, such as tokens, raw requests and transport headers,
inside the code that needs them. Business methods receive business inputs.

Share a cross-cutting policy only across code that has the same policy. Do not
force different cache, error or size rules into one global setting.

## Similar shape, opposite conclusion

| Situation | Standard path | Keep the special handling when |
| --- | --- | --- |
| JSON request body | Framework binding and validation | Raw bytes are part of the contract, for example webhook signature verification |
| Service method that calls one client | Call the client from its caller | The service owns a transaction, an authorization decision or coordinated writes |
| Two types with the same fields | One type | The public response contract must change independently of the internal or upstream model |
| Literal value | Leave a one-off value inline | The value has its own meaning or reason to change, or is shared policy |
| Validation | Check input format where input enters | Domain invariants, permissions and database constraints stay where they can be guaranteed |
| Several parameters | Keep them while callers cannot confuse them | Arguments are easily swapped or passed as positional `null`; use a named type |

Spring Boot example: an ordinary JSON endpoint uses `@Valid @RequestBody` and a
shared `@RestControllerAdvice`. Read the request body manually only when the
exact bytes matter. If a manual reader enforces a contract, such as a size limit
or trailing-token rejection, fix that behavior with a test before you change it.

## When you deviate

If the reason for a non-standard choice is not visible in the code, add a short
comment or link the contract or ADR. Do not comment what the code already says.

## Before finishing

For each class, method, file or type that you added, name the responsibility it
owns today. If you cannot, inline or remove it. Then confirm that behavior, error
and authorization contracts still hold.
