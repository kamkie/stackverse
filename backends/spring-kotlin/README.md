# Backend — Spring Boot (Kotlin)

Spring Boot 4.2 · Kotlin 2.4 · Java 25 · Spring Web MVC · Spring Security (OAuth2
resource server) · Spring Data JPA · Flyway · PostgreSQL.

Shared behavior (endpoints, env vars, rules) is documented in
[backends/README.md](../README.md) and [docs/SPEC.md](../../docs/SPEC.md) — this file
covers only what is specific to this stack.

The [CodeQL workflow](../../.github/workflows/codeql.yml) compiles this backend
for Java/Kotlin analysis. CodeQL CLI 2.27.7 supports Kotlin versions below
2.4.30, so the JVM, Spring and JPA plugins stay together on 2.4.21 until
the extractor supports Kotlin 2.5.

## Run locally (without Docker)

Infrastructure first, from the repo root: `docker compose up -d` (PostgreSQL :5432,
Keycloak :8180). Then:

```sh
./gradlew bootRun
```

Configuration is environment variables only (see the table in
[backends/README.md](../README.md)); the defaults match the compose infra. The message
seed is read from `../../spec/messages` relative to the working directory — override
with `SEED_MESSAGES_DIR` when running from anywhere else.

Kotlin style check, build, and tests (the integration tests need Docker so
Testcontainers can start PostgreSQL; no Keycloak is needed — authentication is
injected as pre-built JWTs):

```sh
./gradlew ktlintCheck build
```

Container image (repo root as context — the image ships the message seed):

```sh
docker build -t stackverse/backend-spring-kotlin:local -f backends/spring-kotlin/Dockerfile .
```

The wrapper retries the Gradle distribution download up to twice after a
connection failure. The Docker build caches the distribution in its own
layer and uses a BuildKit module cache for `bootJar`. This avoids fetching
test dependencies during each frontend's end-to-end image build.

## Idioms this implementation demonstrates

- **Package by feature, not by layer** — `bookmark/`, `message/`, `moderation/`,
  `account/`, `audit/`, `stats/`; each slice owns its entity, repository, service,
  and controller.
- **One service behind two API versions** — `BookmarkService` exposes `listOffset`
  (v1) and `listKeyset` (v2) over the same specification; the controllers are thin
  representations of the same logic, which is the point of the v1 → v2 exhibit.
- **Keyset pagination with Spring Data specifications** — the cursor is the
  `(createdAt, id)` of the last row, compared with a `(a < x) or (a = x and b < y)`
  predicate; `Instant.now()` is truncated to microseconds so in-memory values always
  round-trip through PostgreSQL's `timestamptz` unchanged.
- **Stateless ETags via `ShallowEtagHeaderFilter`** — the ETag is a hash of the
  response body, so any write changes it and two instances never need to coordinate.
- **Security as configuration, roles as method annotations** — the resource server
  validates issuer/audience/signature via JWKS from properties alone;
  `@PreAuthorize("hasRole('moderator')")` on controllers names the single role each
  endpoint needs (the admin ⊃ moderator hierarchy stays in Keycloak).
- **A custom filter inside the security chain** — `UserAccountFilter` sits right
  after bearer-token authentication to upsert the account row (lazy provisioning)
  and reject blocked users before any controller runs.
- **Programmatic validation instead of Bean Validation** — field rules live in the
  services because the contract demands normalization *before* validation (tags are
  trimmed/lowercased first) and error messages localized from the database, which
  annotation-driven validation cannot express cleanly.
- **Build-enforced Kotlin style** — ktlint checks Kotlin sources and Gradle scripts in
  the same Gradle build used locally and in CI. Spring dependency management would
  otherwise align ktlint's embedded Kotlin compiler to the Kotlin plugin version, which
  breaks ktlint's parser ("KtLint failed to parse file") on newer Kotlin releases;
  `build.gradle.kts` restores the compiler version ktlint itself requests for the
  `ktlint` configuration.

## Deliberate deviations & notes

- Enum request parameters (`visibility=public`) bind through explicit converters in
  `WebConfig` because the wire values are lowercase while Kotlin enum constants are not.
- `/healthz` and `/readyz` are plain controllers (readiness = `select 1`) rather than
  Actuator endpoints — the contract's paths and semantics are simpler than what
  Actuator's health groups provide.
- The audit `detail` column is `jsonb` mapped as a JSON string; the API renders it
  back as an object.
- Observability (docs/RUNNING.md): the OpenTelemetry Java agent is baked into
  the container image and auto-instruments Spring MVC, JDBC, and logging —
  no SDK code in the application; active only when `OTEL_SDK_DISABLED=false`.
- Logging (docs/LOGGING.md) uses Spring Boot's built-in structured console
  logging in its **ECS flavor** — UTC timestamps, and both the MDC (where the
  OTel Java agent puts `trace_id`/`span_id`) and SLF4J key-value pairs (how the
  contract's `event`/`outcome` fields are attached) land as JSON fields. The
  `LOG_FORMAT` mapping lives in an `EnvironmentPostProcessor` so configuration
  stays env-only — no `logback.xml`.
- "Unresolvable cursor → 400" is interpreted as *undecodable*: a well-formed but
  never-issued cursor is indistinguishable, on a stateless service, from a legitimate
  cursor whose boundary row was deleted between pages — and that one must keep
  working. Only cursors that fail to decode into a `(createdAt, id)` position are
  rejected.

## Logging conformance

Status against the template in [docs/LOGGING.md](../../docs/LOGGING.md) §10;
`❌` rows are this implementation's agreed, visible backlog.

| Requirement | Status |
|---|---|
| stdout-only logging | ✅ |
| OTLP log export behind `OTEL_SDK_DISABLED` | ✅ (Java agent) |
| lifecycle events at `INFO` | ✅ |
| expected 4xx not logged as errors | ✅ |
| secrets kept out of logs | ✅ |
| `LOG_LEVEL` honored | ✅ |
| trace id on console lines when tracing on | ✅ |
| stable `event` names (§5: lifecycle, session, security, moderation) | ✅ |
| dependency events (§5: `dependency_call_failed`, `retry_exhausted`) | ❌ gap — not emitted yet |
| JSON console by default (`LOG_FORMAT`) | ✅ |
| dev-only console forwarding, sanitized | n/a |
| dev-only user-action log (§9: `[action]`/`[nav]`/`[api]`, no field values) | n/a |
