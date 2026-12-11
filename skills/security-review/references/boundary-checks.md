# Boundary checks

Questions to ask for each kind of trust boundary. Open only the sections the change touches. They are prompts for
investigation, not findings: a question becomes a finding only when the code shows a reachable path (SKILL.md,
section 3). Confirm the framework and its resolved version before you rely on a default.

Contents: Identity and access · Injection and interpreters · Files, paths and uploads · Outbound requests ·
Webhooks and callbacks · Sessions and browsers · Secrets, logs and errors · Defaults and failure paths ·
Dependencies, build and CI · Language-model features · Resource limits

## Identity and access

- Is authorization checked per object, per field and per action, not only "signed in"? A route that loads by id
  needs the owner or tenant in the query or a comparison after it.
- Can the caller set fields they should not (role, owner, price, status) by sending them in the body (mass
  assignment)? Does the response return fields the caller should not see?
- Where does a role, tenant or user id come from: the session, or the request? Headers, query values and body fields
  are attacker data unless a trusted component sets them and the documentation says so.
- Does a comparison pass when both sides are empty or null, or through loose type conversion?
- When one service calls another, whose authority does the call carry: the original user's or the service's own?
- Do role changes, logouts and revoked tokens take effect at once, or does a cache or long-lived token keep the old
  rights?
- Is an IP address used for a security decision taken only from a proxy header the deployment trusts?

## Injection and interpreters

- Follow each untrusted value to the interpreter it reaches: SQL, shell, template, expression language, regular
  expression, LDAP, XPath, HTML, the log line. Encoding or escaping must fit that context.
- In SQL, placeholders cover values. Identifiers, sort columns and directions cannot be bound: they need a fixed
  mapping or an exact allowlist. An `IN` list needs one placeholder per element (or an array parameter); `LIMIT` and
  `OFFSET` need a bound parameter or an integer conversion.
- A subprocess is safest as an argument list without a shell. With a shell, an untrusted fragment that is not quoted
  for that shell (for example with `shlex.quote`) is injection. An argument that starts with `-` can still be read as
  an option unless the program is told where options end.
- Deserializers that build arbitrary objects (pickle, unsafe YAML loaders, Java serialization, some XML parsers)
  must not see untrusted data.
- Validation and normalization order: decoding or normalizing after the check reopens what the check closed.

## Files, paths and uploads

- Is the final path resolved (absolute paths, `..`, symbolic links) and checked to stay under the allowed root? A
  join with an absolute second argument drops the root in several languages.
- Does the path or name come from the caller? A server-generated name, or a lookup by id, removes the question.
- Uploads: size limits, where the file is stored, whether it can be served back as active content, what processes
  it afterwards (image tools, archive extraction, parsers). An extension or content type sent by the client proves
  nothing.
- Archives: entry names may contain paths that escape the target folder; decompressed size may be far larger than
  the upload.
- Delete, move or overwrite: is the target the one the caller owns, and can it change between check and use?

## Outbound requests

- Can the caller influence the host, scheme, port or path of a request the server makes? Check redirects, the
  resolved address (internal ranges, metadata endpoints) and parsers that disagree about where the host ends.
- Are credentials or internal headers forwarded to a destination the caller chose?
- Are timeouts and response-size limits set?

## Webhooks and callbacks

- Is the signature verified on every request, over the raw body, with a constant-time comparison, and is a missing
  signature rejected?
- Is there a timestamp tolerance and a record of processed event ids to stop replays?
- Is the payload trusted for more than it should be (for example, an amount or account id that the server should
  look up itself)?

## Sessions and browsers

- A request that changes state and is authenticated by a cookie needs CSRF protection that fits the framework and
  its version.
- CORS: which origins are allowed with credentials? A reflected origin with credentials allowed is open.
- Missing TLS-only cookies or HSTS in development, or behind a proxy that handles them, is not a finding unless the
  deployment notes show it matters.

## Secrets, logs and errors

- Do secrets, session tokens, passwords or personal data reach logs, error messages, responses, caches, analytics or
  third-party services? Who can read those destinations (deployment notes)?
- Can a caller write line breaks or control characters into a log line?
- Do error responses expose stack traces, queries, paths or internal identifiers?
- Is a secret given a fallback value in code, or committed in a file that ships?

## Defaults and failure paths

- What does an empty, zero or missing setting mean: no limit, no verification, allow all? A security setting should
  fail closed when it is absent.
- Does an exception, a timeout or an unavailable dependency skip validation or authorization?
- Is a debug mode, permissive CORS or sample credential on by default?

## Dependencies, build and CI

- New or changed dependencies: the resolved version (lockfile, not only a range), its source registry, name
  confusion with an internal package, install scripts.
- Match an advisory to the resolved version and to a reachable call path. An unread advisory is "확인 안 됨"; an
  unmeasured dependency is not a clean one.
- CI: workflows triggered by untrusted events (pull requests from forks, comments) that pass attacker text into
  scripts or agents; token permissions; artifacts whose origin is not checked.

## Language-model features

- Text that reaches the prompt (user input, documents, web pages, tool results) can steer the model. Treat the model's
  output as attacker-influenced.
- Tools the model can call must run with the requesting user's own permissions and validate their arguments in code
  (owner checks, allowlists, path limits). High-impact actions need confirmation by a person or a code-level policy.
- Rendering model output: links and images that load automatically can carry data out; terminal output can carry
  escape sequences; output used as code, a query or a path is an injection sink.
- Secrets or other users' data placed in system prompts or hidden context can be extracted.

## Resource limits

- Can a caller make the server do unbounded work: unbounded lists or page sizes, deep or large payloads, expensive
  regular expressions, repeated calls to paid APIs, uncapped model tokens?
