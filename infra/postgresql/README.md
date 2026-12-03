# Upgrading the Compose PostgreSQL database from 18 to 19

The PostgreSQL 19 service uses a new Compose volume, `postgres19-data`.
An existing PostgreSQL 18 installation keeps its `postgres-data` volume.
Complete the transfer before starting application services on the new version.
These steps cover the standard Stackverse cluster with its stackverse database
and role. For installations with additional databases, roles, extensions or
tablespaces, inventory and back them up separately before upgrading.

1. On the PostgreSQL 18 checkout, stop application traffic and every database
   writer, including Keycloak. Keep only PostgreSQL running. Keep writers
   stopped until verification is complete.
2. From the repository root, use Bash to create a restricted backup. Keep the
   file outside the checkout and retain an independent backup.

   ```bash
   umask 077
   backup_dir=$(mktemp -d)
   docker compose exec -T postgres pg_dump -U stackverse -d stackverse -Fc > "$backup_dir/stackverse.dump"
   docker compose exec -T postgres pg_restore -l < "$backup_dir/stackverse.dump"
   ```

3. Record application-specific row counts and representative values. Stop
   PostgreSQL with `docker compose stop postgres`. Switch to the
   PostgreSQL 19 checkout, keeping the same Compose project name. Verify that
   its new volume has never been used. Start only PostgreSQL:

   ```bash
   docker compose up -d --wait --no-deps postgres
   docker compose exec -T postgres pg_restore --exit-on-error --single-transaction -U stackverse -d stackverse < "$backup_dir/stackverse.dump"
   ```

4. Compare the recorded counts and values on 19 and verify ownership and
   application reads. Resume writers only after accepting the result.
5. To roll back **before resuming writes**, run `docker compose stop postgres`, switch back to the
   PostgreSQL 18 checkout, and run `docker compose up -d --wait --no-deps postgres`
   with the original project name. Verify the same data before restarting
   the other services. Writes accepted on 19 require explicit reconciliation
   before a rollback. Retain the old volume and backup.

Run `bash infra/postgresql/test-upgrade.sh` to exercise the dump, restore and
rollback with a disposable Compose project.
