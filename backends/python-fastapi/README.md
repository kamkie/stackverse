# Backend · Python FastAPI

The Stackverse backend, tested locally and in unit CI with Python 3.14:
**FastAPI** with plain `psycopg`
queries against PostgreSQL, JWT bearer authentication with PyJWT against
Keycloak's JWKS, and structured stdout logging. Shared behavior, endpoints,
and environment variables are documented once in [backends/README.md](../README.md)
and the contract documents it points to — this file covers only what is
specific to this stack.

## Run it locally

Prerequisites: Python 3.14, the compose infra (`docker compose up -d` at the
repo root).

```sh
cd backends/python-fastapi
python -m venv .venv
. .venv/bin/activate
python -m pip install -e ".[test]"
python -m stackverse_backend
```

PowerShell activation uses `.venv\Scripts\Activate.ps1`. Defaults match the
compose infra (PostgreSQL on 5432, Keycloak on 8180); the message seed resolves
to the repo's `spec/messages` automatically. Migrations apply on startup — the
database must be one this backend owns (when switching from another backend:
`docker compose down -v` first, see [docs/RUNNING.md](../../docs/RUNNING.md)).

Tests include focused helper units and multiple in-process `TestClient` route,
schema, error, and response-model tests. They use no containers and there is no
database integration suite:

```sh
python -m compileall stackverse_backend tests
python -m ruff check .
python -m ruff format --check .
python -m pytest
```

Conformance (the acceptance gate), with the backend running:

```sh
../../scripts/conformance.ps1        # or conformance.sh
```

Container image (repo root as context — the image ships the message seed),
from the repo root:

```sh
docker build -t stackverse/backend-python-fastapi:local -f backends/python-fastapi/Dockerfile .
```

The image build uses four parallel gRPC compiler jobs. On low-memory hosts,
pass `--build-arg GRPC_PYTHON_BUILD_EXT_COMPILER_JOBS=1` to reduce memory use.

The container uses the Python 3.16 alpha and is exercised by the conformance
suite. Since `psycopg-binary` wheels are not yet available for 3.16, it uses
the pure Python implementation with system `libpq` instead. The container
installs native build tools for dependencies without 3.16 wheels. Native
compilation uses `-O1 -g0` to reduce build time and image size.

CFFI 2.1.1 fails to build on 3.16 because CPython removed
`Py_FileSystemDefaultEncoding`. The image temporarily pins an
[upstream snapshot](https://github.com/python-cffi/cffi/commit/809c8648bdc540a5312e70e9b3364961ac802938)
by commit and SHA-256. A PyPI release containing the
[3.16 fix](https://github.com/python-cffi/cffi/pull/287) will allow normal
dependency resolution again. Local Python 3.14 installs use PyPI as before.

The image installs the Linux runtime packages from `requirements-316.txt`
before copying the app, so edits to Python sources reuse the compiled wheels.
To refresh the image dependencies, run the command in the lockfile header
from this directory. Add `--upgrade` to refresh existing pins. The inputs are
`pyproject.toml` and the temporary CFFI pin in `cffi-316.in`. The distinct
basename matters because Dependabot pairs `requirements-316.in` with
`requirements-316.txt` and can regenerate the entire lock from just CFFI.
The build checks installed package requirements with `pip check`.

Response models construct UUIDs with Python's public constructor before
Pydantic validation. On 3.16 the UUID attributes are read-only, and the
string conversion in pydantic-core 2.50.5 attempts to assign them. The API
still exposes UUID-formatted strings.

## What this implementation demonstrates

- **FastAPI with typed Pydantic boundaries** — handlers live in resource-oriented
  `APIRouter` modules, use `Depends` for caller/role injection, bind request bodies
  to Pydantic models, and declare response models. Focused domain validation stays
  separate so RFC 9457 problem documents retain the localized `validation.*` keys
  asserted by the shared suite; unknown JSON fields remain ignored by contract and
  response-model exclusion omits absent optional fields.
- **Plain SQL with psycopg** — feature logic stays close to PostgreSQL:
  arrays for tags, partial unique indexes for one open report per reporter,
  row locks for the moderation state machine, and keyset pagination over
  `(created_at, id)`.
- **Hand-rolled startup migrations** — SQL files under `migrations/` are
  applied under a PostgreSQL advisory lock and recorded in
  `schema_migrations`, logging `db_migration_applied` for each new file.
- **Stateless body-hash ETags** — message reads and stats hash the serialized
  response body, so any write invalidates old validators without in-process
  cache state.
- **OIDC/JWKS validation at the backend** — `OIDC_JWKS_URI` is honored for
  compose's internal Keycloak address while the `iss` claim is still checked
  against `OIDC_ISSUER_URI`.
- **OpenTelemetry opt-in** — when `OTEL_SDK_DISABLED=false`, FastAPI and
  psycopg instrumentation export traces/metrics/logs over the standard
  `OTEL_*` variables; console logs include trace ids when a span is active.

## Deliberate deviations worth comparing

- The migration runner is intentionally small instead of Alembic. Stackverse
  uses one owned schema per backend and automatic startup migrations, so a
  lock-protected SQL runner keeps the operational behavior explicit while
  still demonstrating Python's database tooling surface.
- Sync `psycopg` calls are used from FastAPI's worker threadpool. The code is
  easier to read for a contract-first comparison, while authentication
  dependencies move blocking verification/account provisioning off the event
  loop.
## Logging conformance

Status against the template in [docs/LOGGING.md](../../docs/LOGGING.md) §10;
`❌` rows are this implementation's agreed, visible backlog.

| Requirement | Status |
|---|---|
| stdout-only logging | ✅ |
| OTLP log export behind `OTEL_SDK_DISABLED` | ✅ (OpenTelemetry logging instrumentation) |
| lifecycle events at `INFO` | ✅ |
| expected 4xx not logged as errors | ✅ |
| secrets kept out of logs | ✅ |
| `LOG_LEVEL` honored | ✅ |
| trace id on console lines when tracing on | ✅ |
| stable `event` names (§5: lifecycle, session, security, moderation) | ✅ |
| dependency events (§5: `dependency_call_failed`, `retry_exhausted`) | ✅¹ |
| JSON console by default (`LOG_FORMAT`) | ✅ |
| dev-only console forwarding, sanitized | n/a |
| dev-only user-action log (§9: `[action]`/`[nav]`/`[api]`, no field values) | n/a |

¹ `dependency_call_failed` is emitted for PostgreSQL readiness/request failures
and Keycloak discovery/JWKS failures. There are no retry loops, so
`retry_exhausted` has no occurrence to log.
