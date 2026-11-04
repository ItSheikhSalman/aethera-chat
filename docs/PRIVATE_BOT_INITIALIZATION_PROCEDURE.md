# Private bot empty-schema initialization: completed owner checkpoint

The owner has now verified completion and all 17 post-checks. **Do not rerun
this procedure.** The remaining procedure is preserved as the historical
review/approval record. Use the [current activation handoff](PRIVATE_BOT_ACTIVATION.md) for next steps.

Target: existing Supabase project `eurbslkwzxlluwgmwtjs` (`muvlk-production`).
Source checkpoint: `1bb5398ccd8d5b2add443ca01dffeca035991e5e`; read-only owner
results were provided on 2026-11-04. No production DDL/roles have been executed
by this preparation. This procedure is not itself approval.

## Exact review package

From `D:\MuvlkSecrets\muvlk-call-ui`:

```powershell
node scripts/verify-bot-production-manifest.mjs
node scripts/prepare-bot-production-initialization.mjs
```

Both commands are offline. The generator refuses a changed migration or an
existing review file with unexpected contents. The manifest uses SHA-256 over
UTF-8 with LF/no BOM. `INITIALIZE_REVIEWED.sql` is generated with those bytes;
its Windows `Get-FileHash -Algorithm SHA256` must therefore also match.

| Item | SHA-256 |
| --- | --- |
| Original `001-private-state.sql`, unchanged | `793e7ead8b941ec5ca9daf136c8b7def34872b1e932f436d14e6392cf18f723d` |
| Original read-only `000-production-preflight.sql`, unchanged | `d4bcc43359e3a1432594840822e46b48c3db3e7c54817408a73af0f57808fb09` |
| `artifacts/bot-production-initialization/INITIALIZE_REVIEWED.sql` | `b31ec1febd649f04d7721c6bd440d8a6107a35afe47c3c21ea598e97639e750e` |

The generated file inserts one statement immediately after the original BEGIN:
`SET LOCAL createrole_self_grant = 'inherit,set';`. PostgreSQL 16+ CREATEROLE
alone does not allow the caller to SET ROLE to the newly created owner and then
grant through that owner. Local PostgreSQL 17.6 tests reproduce SQLSTATE 42501
without this setting and verify successful restricted creation with it. The
setting is transaction-local, resets on commit/rollback, and only grants the
provisioning operator access to the roles it creates. It does not grant bot
roles any existing membership. The original migration and object list are intact.

The transaction creates exactly:

- Schema `muvlk_bot_state`, namespace `muvlk-private-admin-v1`.
- Tables `namespace` and `records`; RLS enabled, no client policies.
- Roles `muvlk_bot_owner` (NOLOGIN), `muvlk_bot_runtime` (NOINHERIT LOGIN,
  connection limit 2), `muvlk_bot_import` (NOINHERIT LOGIN, limit 1), all without
  superuser/CREATEROLE/CREATEDB/replication/BYPASSRLS.
- Five runtime functions: `claim(uuid)`, `probe(uuid)`, `read_page(uuid,text)`,
  `put(uuid,text,bigint,text)`, `release(uuid)`.
- Three import functions: `begin_import()`, `import_record(text,text)`,
  `finish_import(integer)`.
- One bookkeeping row: `initialized=false`, no lease, no import transaction,
  zero records and bytes. No passwords, auth files or application rows.

## Read-only guard immediately before approved application

Use an owner-authenticated SQL editor already attached to the exact project.
Do not copy its administrator/migrator URL/password into a file, Render or chat.
If the agent still cannot reach the database, the owner runs this same package;
there is no reason to change TLS, firewall/ACL policy or credentials to bypass it.

1. Confirm the dashboard project ID and existing `muvlk_state`. Save the complete
   sanitized `000` output locally; the owner summary alone lacks its fingerprint.
   Rerun `000` once immediately before DDL to catch changes since the passed audit.
   Require no bot schema/roles. Unexpected names mean stop, never drop or reuse.
2. Confirm the existing SQL editor actor with this read-only query:

   ```sql
   BEGIN TRANSACTION READ ONLY;
   SELECT session_user, current_user,
          current_setting('server_version_num')::integer AS server_version_num,
          current_setting('createrole_self_grant', true) AS createrole_self_grant,
          r.rolsuper, r.rolcreaterole, r.rolinherit,
          has_database_privilege(current_user,current_database(),'CREATE') AS can_create_schema
   FROM pg_roles r WHERE r.rolname=current_user;
   ROLLBACK;
   ```

   Require PostgreSQL >= 160000, a known authorized provisioning actor with
   CREATEROLE (or superuser) and database CREATE. Require `session_user` and
   `current_user` to identify the same reviewed operator; no unexplained role
   switching. Provider-specific restrictions remain possible. If DDL receives
   permission denied, stop and preserve the error code; do not broaden grants.
   New roles inherit PUBLIC rights, so also require zero rows from this query
   before creation. A result requires a scoped review, not automatic revocation:

   ```sql
   BEGIN TRANSACTION READ ONLY;
   SELECT 'schema' AS kind,n.nspname::text AS name,a.privilege_type
   FROM pg_namespace n,
        LATERAL aclexplode(coalesce(n.nspacl,acldefault('n',n.nspowner))) a
   WHERE n.nspname='muvlk_state' AND a.grantee=0
   UNION ALL
   SELECT 'table',c.relname::text,a.privilege_type
   FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace,
        LATERAL aclexplode(coalesce(c.relacl,acldefault('r',c.relowner))) a
   WHERE n.nspname='muvlk_state' AND c.relkind IN ('r','p') AND a.grantee=0;
   ROLLBACK;
   ```
3. In project Data API settings, confirm exposed schemas exclude
   `muvlk_bot_state` and that no wildcard/automatic exposure is configured.
   Check existing Realtime publication definitions for ALL TABLES/schema-wide
   inclusion that could automatically add the new tables. The post-check must
   still show no bot publication members. Do not change API/publication settings
   under the initialization approval; an unexpected exposure requires review.
   Read-only publication inspection (require `puballtables=false` and no
   `muvlk_bot_state` schema membership):

   ```sql
   BEGIN TRANSACTION READ ONLY;
   SELECT pubname,puballtables FROM pg_publication;
   SELECT p.pubname,n.nspname FROM pg_publication_namespace pn
   JOIN pg_publication p ON p.oid=pn.pnpubid
   JOIN pg_namespace n ON n.oid=pn.pnnspid;
   ROLLBACK;
   ```
4. Confirm the project is active on Free and has available database space.
   Owner observed 11,015,859 bytes and 16/60 connections. Record current quota,
   reserved slots and project Usage. Supavisor pool/client limits, egress and
   verified-TLS custom-role connectivity are later import/activation checks;
   empty initialization does not consume a permanent worker connection.
5. Preserve the before/after catalog evidence. This migration does not access
   `muvlk_state` records or encryption roots. Do not export unrelated production
   data as part of this operation. Keep all legacy bot archives and keys intact.

## Execute only after the one scoped approval

1. Reverify the hashes and review the generated SQL file. In a dedicated SQL
   editor query, submit its complete contents once. Do not run both `001` and
   the generated file; do not run fragments or add passwords/import commands.
2. Capture completion status and timestamp. On any error, issue ROLLBACK if the
   client is still in an aborted transaction, then inspect with `000`. An
   ambiguous COMMIT is inspected, never automatically retried. Existing resources
   cause a clean stop rather than replacement.
3. Run the unchanged `000-production-preflight.sql` again. Compare the saved
   `application_schema.catalog_fingerprint_md5`; it must be identical. This is
   a catalog check, not a claim that unrelated live application records never
   change. The migration has no application-record or encryption-root operations.
4. Run all of `002-production-initialization-verify.sql`. Require
   `all_checks_pass=true` and every `checks` value true. It temporarily SET ROLEs
   to the dedicated owner within a READ ONLY transaction solely to inspect empty
   bookkeeping; it reads no passwords, auth envelopes or application records.
   Missing schema/permissions are errors, not successful verification.
5. Review `000`'s exact two tables/eight signatures, owners, RLS, fixed function
   search paths, empty PUBLIC grants and publications. Runtime/import get only
   their listed EXECUTE grants and schema USAGE, no table access. PUBLIC, anon,
   authenticated, authenticator, service_role and normal Muvlk roles must not
   access bot objects or inherit/become bot roles. Bot roles must not gain
   application-schema/table access. Ordinary database administrators necessarily
   remain privileged. The creating operator's memberships in the NEW roles are
   intentional; no bot role may be a member of the operator or another role.
6. Recheck Data API exposed schemas in the dashboard. SQL catalog grants alone
   do not prove the configured PostgREST schema list. No public API probe that
   could mutate data is needed. Leave existing production API settings untouched.
7. Save a sanitized receipt: project ID, actor role, timestamps, source commit,
   migration/generated-file hashes, SQL completion status, both fingerprints,
   `000`/`002` output and exposure/quota observations. Include no passwords or
   auth data. Keep `MUVLK_BOT_ENABLED=0`; leave new roles password-unset.

Stop on any failed check. Leave the empty namespace for review; do not DROP it,
enable the bot, create passwords, import state or clear a lease. The read-only
post-check is specifically for the empty stage and is expected to fail after a
future approved import. Use the existing remote `verify` tool for that later stage.

## Later gates, outside this approval

Fresh pairing preparation is in [PRIVATE_BOT_FRESH_PAIRING.md](PRIVATE_BOT_FRESH_PAIRING.md).
Require independently protected complete encrypted backup and restore evidence,
matching new session root, registered identity, real inbox/delivery history,
one-writer proof and uncertain-send reconciliation before import. Provision only
dedicated runtime/import passwords through separately approved private handling.
Use the real project connection strings and verified TLS; never use administrator
or website migrator credentials for the bot. Disable import login after verified
import. Render deployment/settings, real messages and bot activation need their
own explicit approval. Nothing in this package authorizes pushing main.
