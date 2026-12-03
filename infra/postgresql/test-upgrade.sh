#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
tmp=$(mktemp -d "${TMPDIR:-/tmp}/svpgtest-XXXXXXXXXXXX")
project=$(basename "$tmp" | tr A-Z a-z)
compose=(docker compose -p "$project" -f compose.yaml)
cat > "$tmp/isolated.yaml" <<'YAML'
services:
  postgres:
    ports: !reset []
YAML
cat > "$tmp/old.yaml" <<'YAML'
services:
  postgres:
    image: postgres:18.7-alpine
    volumes: !override
      - postgres-data:/var/lib/postgresql
volumes:
  postgres-data:
YAML
new=("${compose[@]}" -f "$tmp/isolated.yaml")
old=("${new[@]}" -f "$tmp/old.yaml")
cleanup() {
    "${old[@]}" down -v
    "${new[@]}" down -v
    rm -rf "$tmp"
}
trap cleanup EXIT
psql_args=(exec -T postgres psql -XAt -v ON_ERROR_STOP=1 -U stackverse -d stackverse)
check() {
    local major=$1
    shift
    test "$("$@" "${psql_args[@]}" -c 'select current_setting('\''server_version_num'\'')::int / 10000')" = "$major"
    test "$("$@" "${psql_args[@]}" -c 'select value from upgrade_probe where id=1')" = preserved
}
"${old[@]}" up -d --wait --no-deps postgres
"${old[@]}" "${psql_args[@]}" -c "create table upgrade_probe(id serial primary key, value text); insert into upgrade_probe(value) values ('preserved')"
check 18 "${old[@]}"
"${old[@]}" exec -T postgres pg_dump -U stackverse -d stackverse -Fc > "$tmp/stackverse.dump"
"${old[@]}" stop postgres
"${new[@]}" up -d --wait --no-deps postgres
"${new[@]}" exec -T postgres pg_restore --exit-on-error --single-transaction -U stackverse -d stackverse < "$tmp/stackverse.dump"
check 19 "${new[@]}"
test "$("${new[@]}" "${psql_args[@]}" -c "insert into upgrade_probe(value) values ('new') returning id" | head -n1)" = 2
"${new[@]}" stop postgres
"${old[@]}" up -d --wait --no-deps postgres
check 18 "${old[@]}"
test "$("${old[@]}" "${psql_args[@]}" -c 'select count(*) from upgrade_probe')" = 1
