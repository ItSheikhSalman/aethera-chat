-- READ ONLY; run immediately after the approved 001 transaction, BEFORE import.
-- Also run 000 and compare its muvlk_state catalog fingerprint with the saved
-- pre-application result. Project identity/API exposure require the dashboard.
-- SET LOCAL ROLE is transaction-scoped and reads only empty bot bookkeeping.
BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL statement_timeout = '15s';
SET LOCAL lock_timeout = '3s';
SET LOCAL ROLE muvlk_bot_owner;
WITH bot_schema AS (
  SELECT * FROM pg_namespace WHERE nspname='muvlk_bot_state'
), bot_tables AS (
  SELECT c.* FROM pg_class c JOIN bot_schema n ON c.relnamespace=n.oid WHERE c.relkind IN ('r','p')
), bot_functions AS (
  SELECT p.* FROM pg_proc p JOIN bot_schema n ON p.pronamespace=n.oid
), expected_functions(signature,login) AS (
  VALUES ('muvlk_bot_state.claim(uuid)','muvlk_bot_runtime'),
    ('muvlk_bot_state.probe(uuid)','muvlk_bot_runtime'),
    ('muvlk_bot_state.read_page(uuid,text)','muvlk_bot_runtime'),
    ('muvlk_bot_state.put(uuid,text,bigint,text)','muvlk_bot_runtime'),
    ('muvlk_bot_state.release(uuid)','muvlk_bot_runtime'),
    ('muvlk_bot_state.begin_import()','muvlk_bot_import'),
    ('muvlk_bot_state.import_record(text,text)','muvlk_bot_import'),
    ('muvlk_bot_state.finish_import(integer)','muvlk_bot_import')
), bot_roles AS (
  SELECT * FROM pg_roles WHERE rolname IN ('muvlk_bot_owner','muvlk_bot_runtime','muvlk_bot_import')
), denied_roles AS (
  SELECT * FROM pg_roles WHERE rolname IN ('anon','authenticated','authenticator','service_role')
    OR (rolname LIKE 'muvlk\_%' ESCAPE '\' AND rolname NOT IN ('muvlk_bot_owner','muvlk_bot_runtime','muvlk_bot_import'))
), schema_acl AS (
  SELECT a.* FROM bot_schema n, LATERAL aclexplode(coalesce(n.nspacl,acldefault('n',n.nspowner))) a
), table_acl AS (
  SELECT a.* FROM bot_tables t, LATERAL aclexplode(coalesce(t.relacl,acldefault('r',t.relowner))) a
), function_acl AS (
  SELECT p.oid AS function_oid,a.* FROM bot_functions p,
    LATERAL aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a
), checks AS (
  SELECT jsonb_build_object(
    'read_only',current_setting('transaction_read_only')='on',
    'schema_owner', (SELECT count(*)=1 AND bool_and(nspowner='muvlk_bot_owner'::regrole) FROM bot_schema),
    'exact_tables_rls', (SELECT array_agg(relname::text ORDER BY relname)=ARRAY['namespace','records']
      AND bool_and(relowner='muvlk_bot_owner'::regrole AND relrowsecurity AND NOT relforcerowsecurity) FROM bot_tables),
    'no_rls_policies',NOT EXISTS(SELECT 1 FROM pg_policy p JOIN bot_tables t ON p.polrelid=t.oid),
    'exact_functions', (SELECT count(*)=8 AND bool_and(p.proowner='muvlk_bot_owner'::regrole AND p.prosecdef
      AND p.proconfig=ARRAY['search_path=pg_catalog'] AND e.signature IS NOT NULL)
      FROM bot_functions p LEFT JOIN expected_functions e ON p.oid=to_regprocedure(e.signature)),
    'restricted_roles', (SELECT count(*)=3 AND bool_and(NOT rolsuper AND NOT rolcreatedb AND NOT rolcreaterole
      AND NOT rolreplication AND NOT rolbypassrls AND CASE rolname
        WHEN 'muvlk_bot_owner' THEN NOT rolcanlogin
        WHEN 'muvlk_bot_runtime' THEN rolcanlogin AND NOT rolinherit AND rolconnlimit=2
        ELSE rolcanlogin AND NOT rolinherit AND rolconnlimit=1 END) FROM bot_roles),
    'bot_roles_have_no_memberships',NOT EXISTS(SELECT 1 FROM pg_auth_members m JOIN bot_roles r ON m.member=r.oid),
    'schema_grants',NOT EXISTS(SELECT 1 FROM schema_acl a WHERE
      a.grantee<>'muvlk_bot_owner'::regrole AND NOT
      (a.grantee IN ('muvlk_bot_runtime'::regrole,'muvlk_bot_import'::regrole) AND a.privilege_type='USAGE' AND NOT a.is_grantable))
      AND has_schema_privilege('muvlk_bot_runtime','muvlk_bot_state','USAGE')
      AND has_schema_privilege('muvlk_bot_import','muvlk_bot_state','USAGE'),
    'table_grants_owner_only',NOT EXISTS(SELECT 1 FROM table_acl WHERE grantee<>'muvlk_bot_owner'::regrole),
    'no_column_grants',NOT EXISTS(SELECT 1 FROM pg_attribute a JOIN bot_tables t ON t.oid=a.attrelid
      WHERE a.attacl IS NOT NULL),
    'function_grants',NOT EXISTS(SELECT 1 FROM function_acl a LEFT JOIN expected_functions e ON a.function_oid=to_regprocedure(e.signature)
      WHERE a.grantee<>'muvlk_bot_owner'::regrole AND NOT
      (a.grantee=to_regrole(e.login) AND a.privilege_type='EXECUTE' AND NOT a.is_grantable))
      AND (SELECT bool_and(has_function_privilege(e.login,to_regprocedure(e.signature),'EXECUTE')) FROM expected_functions e),
    'owner_defaults_no_public',NOT EXISTS(SELECT 1 FROM pg_default_acl d,LATERAL aclexplode(d.defaclacl) a
      WHERE d.defaclrole='muvlk_bot_owner'::regrole AND a.grantee=0)
      AND EXISTS(SELECT 1 FROM pg_default_acl WHERE defaclrole='muvlk_bot_owner'::regrole AND defaclobjtype='f' AND defaclnamespace=0),
    'denied_roles_no_access',NOT EXISTS(SELECT 1 FROM denied_roles r WHERE
      has_schema_privilege(r.oid,'muvlk_bot_state','USAGE,CREATE')
      OR EXISTS(SELECT 1 FROM bot_tables t WHERE has_table_privilege(r.oid,t.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER'))
      OR EXISTS(SELECT 1 FROM bot_functions p WHERE has_function_privilege(r.oid,p.oid,'EXECUTE'))
      OR EXISTS(SELECT 1 FROM bot_roles b WHERE pg_has_role(r.oid,b.oid,'MEMBER'))),
    'bot_roles_no_application_access',NOT EXISTS(SELECT 1 FROM bot_roles r JOIN pg_namespace n ON n.nspname='muvlk_state' WHERE
      has_schema_privilege(r.oid,n.oid,'USAGE,CREATE')
      OR EXISTS(SELECT 1 FROM pg_class c WHERE c.relnamespace=n.oid AND c.relkind IN ('r','p')
        AND has_table_privilege(r.oid,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER'))),
    'no_publication',NOT EXISTS(SELECT 1 FROM pg_publication_tables WHERE schemaname='muvlk_bot_state'),
    'empty_uninitialized_namespace',(SELECT count(*)=1 AND bool_and(id=1 AND namespace='muvlk-private-admin-v1'
      AND NOT initialized AND lease IS NULL AND claimed_at IS NULL AND import_xid IS NULL AND record_count=0 AND total_bytes=0)
      FROM muvlk_bot_state.namespace),
    'no_records',NOT EXISTS(SELECT 1 FROM muvlk_bot_state.records)
  ) AS values
)
SELECT jsonb_build_object(
  'expected_project_ref','eurbslkwzxlluwgmwtjs',
  'stage','EMPTY_SCHEMA_ONLY_BEFORE_IMPORT',
  'checked_at_utc',to_char(clock_timestamp() AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"'),
  'checks',values,
  'all_checks_pass',(SELECT bool_and(value='true'::jsonb) FROM jsonb_each(values)),
  'application_fingerprint','COMPARE_BEFORE_AND_AFTER_000_RESULTS',
  'api_exposure_and_free_limits','REQUIRES_DASHBOARD_CONFIRMATION',
  'passwords_pairing_envelopes_read',false,
  'whatsapp_connected',false
) AS sanitized_initialization_verification FROM checks;
ROLLBACK;
