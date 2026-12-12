---
name: api-contract
description: 'Guides HTTP API contract work: wire shape, backward compatibility (including behavior clients can observe but no document promises), one error format, and retried state-changing requests that take effect once. Use when adding, changing, removing or reviewing an HTTP endpoint or OpenAPI document ("API 추가", "엔드포인트", "API 계약", "하위 호환", "breaking change", "멱등성", "중복 결제"). Writes reports in Korean. Module boundaries belong to architecture, auth and input to security-review, generated files to generated-code, code review to lean-code, tests to regression-proof.'
license: MIT
---

# api-contract

Keep an HTTP API's contract true to what clients see. Use the repository's own authority first; this Skill does not
introduce OpenAPI into a repository that does not already treat it as the contract.

- While implementing an API change the user asked for, follow the steps below and write only what that task changes
  (the contract document, the code, its tests).
- In a review, change nothing. Report with the skeleton at the end.
- Write reports in Korean. Keep identifiers, paths, commands and labels such as `ACTUAL_PASS` unchanged.

## When not to use

- Module and repository boundaries, shared libraries and consumers in other repositories: `architecture`. This Skill
  judges the HTTP wire contract; who else depends on it in other repositories is `architecture`'s impact map.
- Authentication, authorization and validation of untrusted input: `security-review`.
- Files a generator owns: `generated-code`. General code quality: `lean-code`. Whether tests prove the change:
  `regression-proof`.
- If one of those Skills is missing or not allowed, say so in "넘길 곳". Do not claim a review you did not do.

## 1. Find the contract owner

1. Read the project instructions and the maintained API or architecture documents.
2. Find the contract the repository declares authoritative (an OpenAPI file, a schema package, documented examples),
   the operation in it, and the code that implements it.
3. If two candidate contracts disagree, report the conflict. Do not pick one silently.
4. If there is no machine-readable contract, follow the repository's existing API documentation practice.

## 2. Model the wire contract

The contract is what a client can observe, not only the schema:

- method and path; path, query and header parameters; the request body with its required, optional and nullable
  fields; the response body inside its real envelope; success and error status codes; headers that clients use
  (`Location`, `ETag`, caching, pagination links); enum values.
- Behavior that no document promises but clients can see and come to depend on (Hyrum's law): error codes and
  messages, the order of items in a list and the default sort, default values and page sizes, `null` versus a
  missing field, redirects, rate limits and timing that callers wait on.

Document the real envelope, not only the inner payload.

## 3. Compatibility

- In Git, the accepted baseline is normally the tracked `HEAD` version of the contract and the candidate is the
  working tree. A new or untracked contract has no baseline: it can be validated, but backward compatibility is
  not established and must not be reported as `PASS`.
- Use the repository's validator. Where `oasdiff` is already part of the workflow or chosen by the user:
  `oasdiff validate --fail-on ERR <candidate>` and `oasdiff breaking --fail-on ERR <baseline> <candidate>`.
- Breaking for clients: removing an endpoint, method or path; adding a required input; removing a response field;
  an incompatible type; a change of required or nullable meaning; narrowing an enum; removing a success response;
  changing the response envelope.
- A schema tool does not see observable behavior. A change to an error code or message, list order, a default, or
  `null` versus a missing field is a compatibility risk even when the schema diff is clean. Report it with the client
  evidence you found (a consumer that parses the message, documentation, examples) or say that none was found.
- Prefer addition: a new optional field or a new endpoint instead of changing what an existing one means.
- A confirmed break of a public contract is a product decision. Do not ship it silently: name the path (keep the
  old behavior, add a new version or field, or deprecate with a date) and ask under "정해야 할 것".

## 4. One error format

- New and changed endpoints use the error format the repository already uses (its envelope, its status code for a
  validation error, its machine-readable code field). A new endpoint that invents another shape is a defect.
- If the repository already has two formats, follow the one its area uses and report the inconsistency. Do not
  migrate the other endpoints as part of this change.

## 5. Retries take effect once

Apply this to every operation that changes state and that a client, proxy or queue may send again: charges,
orders, refunds, messages, webhook handlers. Duplicates arrive in bursts, because clients retry when a dependency
slows down.

- First decide whether the operation is idempotent by its actual effects, not by its method: a full `PUT` of a known
  resource or a `DELETE` by id usually is, but not if it also sends a notification or a charge each time. If it is
  not, it either honours an idempotency key or its contract says that retrying it is unsafe. The rest of this
  section is for operations that take a key.
- A retry must carry the same key as the first attempt, and two different requests must never share one. Good keys:
  a value the client creates once per intent and resends (an `Idempotency-Key` header), or one built from an
  immutable id of the initiating event when that event has exactly one intent (an order id for its one payment, not
  for several partial refunds). Wrong keys: a random id or a timestamp made per call, or content that two real
  requests can share (user and amount). Scope the key to the caller and the operation.
- Claim the key so that exactly one request wins across every worker that can receive the retry: one insert that a
  unique constraint protects, or another atomic operation the store already has, such as a conditional create. Only
  the winner performs the effect. A lookup before the claim is fine; acting on the lookup alone, or on a lock inside
  one process, lets two concurrent retries both pass.
- Store what identifies the request next to the key: the target resource and every path, query, header and body
  value that changes the effect, not the body alone (`POST /orders/1/cancel` and `POST /orders/2/cancel` have the
  same empty body). Decide how equivalent forms compare, such as JSON field order. A later request with the same key
  and a different request is rejected with an error; replaying the stored response to it would hide a client bug.
- Choose what a duplicate receives while the first attempt is still running: a conflict response, a bounded wait for
  the result, or an accepted response with a status location. Do not start the work again for it, even when the first
  attempt seems stalled.
- Commit the claim, the reference you will send outside and an in-progress state before every call out, the first
  and each later one, so that a crash after a call does not free the key for another attempt. A timeout from an
  outside system does not tell you whether the effect happened. Call again only when the outside system confirms that
  no earlier attempt took or can still take effect, or when it still removes duplicates by the same reference you
  send; even then, only the one worker that wins an atomic claim on that retry calls out. A lookup that finds nothing
  is not that confirmation when the outside system may record the effect late. Otherwise keep the attempts as unknown
  and reconcile them.
- Keep a completed key and its outcome for the retry and redelivery window the contract supports, and write that
  window down. If the contract promises protection beyond it, keep what lets you recognise and reject a late
  duplicate. Keep an attempt with an unknown outcome until it is reconciled, whatever its age. A restart must lose
  none of this. Use the store the project already has; if it cannot keep these promises, report that retries are not
  safe instead of adding a new database on your own.
- Queue consumers see the same message more than once. Make the handler skip a message id it has already processed.

## 6. Generated artifacts

- Do not patch generator-owned files to match the contract. Change the contract, schema or generator settings the
  repository uses, and use `generated-code` for that work.
- A generator may own the mechanical shapes while business rules, authorization and integration stay hand-written.
  Generation finished is not the feature finished. Removing an operation may retire generated files; it does not by
  itself authorize deleting hand-written code. Check callers and ownership first.

## 7. Verification layers

Keep evidence separate. A pass at one layer does not prove another:

1. contract syntax and schema validity;
2. backward-compatibility comparison against the baseline;
3. generated code consistent with the contract;
4. compile or type check;
5. focused application tests, by the choice made in step 5. An operation that takes a key: the same request sent
   twice and sent by several concurrent requests on the real connection and transaction setup (one effect; the
   response the contract promises for a retry), a retry after the effect happened but saving its result failed
   (still one effect), a retry after a first attempt that did not take effect and a second that did but lost its
   result (still one effect), and the same key with a different request (rejected). An operation idempotent by its
   effects: a repeated request adds no effect. An operation whose contract says retrying is unsafe: the contract
   and the API documentation say so;
6. integration or runtime behavior.

Label each claim `ACTUAL_PASS`, `ACTUAL_FAIL`, `STATIC`, `NOT_RUN` or `BLOCKED`. Run only checks that have no side
effects outside the working copy; never call a live or partner service to check.

## Report

Write every label and sentence in Korean:

```text
바뀐 API: (메서드와 경로, 한 줄씩)
호환성: 호환 | 깨짐 | 판정 못 함 — 근거 (기준선, 도구 결과)
관찰 가능한 동작 변화: (오류 코드·문구, 순서, 기본값, null과 필드 없음 등. 없으면 "없음")
재시도와 멱등성: (상태를 바꾸는 연산마다 원래 멱등 | 키 — 원자적 확보, 요청 비교, 진행 중 중복, 결과를 모를 때, 보관 기간 | 재시도 불안전을 계약에 적음. 없으면 "해당 없음")
오류 형식: 저장소(또는 그 영역)의 형식과 같음 | 다름 (무엇이)
검증: (층마다 ACTUAL_PASS | ACTUAL_FAIL | STATIC | NOT_RUN | BLOCKED)
정해야 할 것: (깨지는 변경의 결정과 물을 것. 없으면 뺀다)
넘길 곳: (필요할 때만 architecture, security-review, generated-code, lean-code, regression-proof)
```

When the change touches no HTTP contract, write only "이 변경은 HTTP API 계약을 바꾸지 않는다." and the areas you checked.

## Common rationalizations

| Thought | Answer |
|---|---|
| "The schema diff is clean, so nothing breaks." | Clients also read messages, order and defaults. Report observable changes. |
| "The client already sends a key, so retries are safe." | Only if the server claims it atomically, commits the claim before calling out and compares the request. Otherwise the client is misled. |
| "Duplicates almost never happen." | They cluster when a dependency is slow, which is when a second charge hurts most. |
| "This endpoint is new, so any error shape is fine." | Clients already handle the repository's format. Use it. |
| "No one parses that message." | If a client can see it, assume someone depends on it until evidence says otherwise. |

## Red flags

- An effect that runs because a lookup found no key, without winning an atomic claim; a key made fresh on every attempt.
- A second request with the same key and a different request that succeeds.
- A breaking change shipped without a decision, or reported as `PASS` without a baseline.
- An error shape that differs from what the repository, or the area of it, already uses.
- Generated files edited by hand to match the contract.
