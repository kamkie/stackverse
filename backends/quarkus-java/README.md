# Backend · Quarkus Java (Maven)

The Stackverse backend in Java 21 with Quarkus 4.0 with Jackson 3, Maven, RESTEasy Reactive,
JDBC against PostgreSQL, Flyway migrations, SmallRye JWT bearer authentication,
structured JSON logging, OpenTelemetry export, and container packaging.

Shared behavior, endpoints, and environment variables are documented once in
[backends/README.md](../README.md) and the contract documents it points to; this
file covers only what is specific to this stack.

## Run it locally

Prerequisites: Java 21+ and the compose infra (`docker compose up -d` at the
repo root). The Maven wrapper pins Maven 3.9.16, so no system Maven install is
required.

```sh
cd backends/quarkus-java
./mvnw quarkus:dev
```

Defaults match the compose infra (PostgreSQL on 5432, Keycloak on 8180). The
message seed resolves to the repo's `spec/messages` relative to this directory;
override with `SEED_MESSAGES_DIR` when running from anywhere else. Migrations
apply on startup, so wipe the compose database volume when switching from
another backend implementation.

Tests and style checks:

```sh
./mvnw verify
```

`verify` includes the Spotless/google-java-format gate and starts PostgreSQL
18 through Testcontainers for the real Flyway/JDBC service suites. Docker must
be available; no separately managed test database is required. The same run
keeps Quarkus/RestAssured HTTP boundary tests and writes JaCoCo XML to
`target/site/jacoco/jacoco.xml`. To reformat locally:

```sh
./mvnw spotless:apply
```

Conformance (the acceptance gate), with the backend running:

```sh
../../scripts/conformance.ps1        # or conformance.sh
```

Container image (repo root as context because the image ships the message seed),
from the repo root:

```sh
docker build -t stackverse/backend-quarkus-java:local -f backends/quarkus-java/Dockerfile .
```

The same image definition also lives at Quarkus' conventional generated-project
location, `src/main/docker/Dockerfile.jvm`, for developers who expect the
standard Quarkus layout.

## What this implementation demonstrates

- **Quarkus build-time wiring with explicit JDBC** — REST resources and CDI are
  Quarkus-native, while SQL remains visible and contract-shaped.
- **Feature-focused application services** — thin REST resources delegate to
  bookmark, report, message, identity, admin, and health services; no
  full-contract service owns unrelated use cases.
- **Typed REST boundaries** — request and response records are serialized by
  RESTEasy/Jackson. `@Valid` Bean Validation constraints use the contract's
  localized `validation.*` message keys, with focused custom constraints for
  HTTP URLs and cross-field account-status rules.
- **Declarative security** — `@Authenticated` and `@RolesAllowed` express the
  endpoint policy. Focused Quarkus exception mappers retain Stackverse's RFC
  9457 problem documents for authentication and authorization failures.
- **Quarkus-native tests** — `@QuarkusTest` and RestAssured exercise the live
  HTTP/security boundary; Testcontainers PostgreSQL suites run the production
  Flyway schema through bookmark, message, moderation, account, audit, and
  stats services; focused JUnit tests cover normalization, validation,
  localization, serialization, and contract helpers.
- **JWT validation by configuration** — SmallRye JWT validates issuer, audience,
  signature, and expiry from `OIDC_ISSUER_URI` / `OIDC_JWKS_URI`; the code derives
  identity from `preferred_username` and roles from `realm_access.roles`.
- **Flyway-owned schema** — migrations run at startup and log applied migrations
  with the contract event name.
- **Stateless body-hash ETags** — message reads and stats hash the JSON response
  body, so any write changes the tag without in-process coordination.
- **Runtime-managed seed import** — `spec/messages/*.json` is imported
  idempotently on startup; existing runtime edits are never overwritten.

## Deliberate deviations worth comparing

- The implementation deliberately uses plain JDBC rather than Hibernate/Panache.
  SQL and row-locking remain explicit inside feature services. Narrow CDI
  collaborators own transactions, authorization, request parameters, HTTP
  caching, and audit writes; REST resources never handle connections or SQL
  directly.
- Enum wire values are stored lowercase in PostgreSQL, matching the API contract
  directly.
- `LOG_FORMAT=text` is mapped to Quarkus' JSON-console switch through a small
  MicroProfile `ConfigSource` so the repo-standard env var remains the only
  logging format control.

## Logging conformance

Status against the template in [docs/LOGGING.md](../../docs/LOGGING.md) §10;
`❌` rows are this implementation's agreed, visible backlog.

| Requirement | Status |
|---|---|
| stdout-only logging | ✅ |
| OTLP log export behind `OTEL_SDK_DISABLED` | ✅ (Quarkus OpenTelemetry) |
| lifecycle events at `INFO` | ✅ |
| expected 4xx not logged as errors | ✅ |
| secrets kept out of logs | ✅ |
| `LOG_LEVEL` honored | ✅ |
| trace id on console lines when tracing on | ✅ |
| stable `event` names (§5: lifecycle, session, security, moderation) | ✅ |
| dependency events (§5: `dependency_call_failed`, `retry_exhausted`) | ❌ gap — database and Keycloak dependency failures rely on framework errors today |
| JSON console by default (`LOG_FORMAT`) | ✅ |
| dev-only console forwarding, sanitized | n/a |
| dev-only user-action log (§9: `[action]`/`[nav]`/`[api]`, no field values) | n/a |
