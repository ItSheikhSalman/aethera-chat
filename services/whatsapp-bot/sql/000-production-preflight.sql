-- READ ONLY. Run in the SQL editor for project eurbslkwzxlluwgmwtjs.
-- The project identity must be confirmed in the dashboard; SQL's database name
-- alone cannot authenticate a Supabase project. No records/keys/passwords read.
BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL statement_timeout = '15s';
SET LOCAL lock_timeout = '3s';
WITH bot_schema AS (
  SELECT oid,nspname,nspacl,nspowner FROM pg_namespace WHERE nspname='muvlk_bot_state'
), bot_tables AS (
  SELECT c.* FROM pg_class c JOIN bot_schema n ON n.oid=c.relnamespace WHERE c.relkind IN ('r','p')
), bot_functions AS (
  SELECT p.* FROM pg_proc p JOIN bot_schema n ON n.oid=p.pronamespace
), checked_roles AS (
  SELECT oid,rolname,rolsuper,rolbypassrls,rolcanlogin,rolinherit,rolcreaterole,rolcreatedb,rolreplication,rolconnlimit
  FROM pg_roles WHERE rolname IN ('anon','authenticated','authenticator','service_role') OR rolname LIKE 'muvlk\_%' ESCAPE '\'
), public_grants AS (
  SELECT 'schema' AS kind,n.nspname::text AS object_name,a.privilege_type FROM bot_schema n,
    LATERAL aclexplode(coalesce(n.nspacl,acldefault('n',n.nspowner))) a WHERE a.grantee=0
  UNION ALL SELECT 'table',t.relname::text,a.privilege_type FROM bot_tables t,
    LATERAL aclexplode(coalesce(t.relacl,acldefault('r',t.relowner))) a WHERE a.grantee=0
  UNION ALL SELECT 'function',p.proname::text,a.privilege_type FROM bot_functions p,
    LATERAL aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a WHERE a.grantee=0
), application_catalog AS (
  SELECT c.relkind,c.relname,c.relrowsecurity,c.relforcerowsecurity FROM pg_class c
  JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='muvlk_state'
), app_tables AS (
  SELECT c.oid FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
  WHERE n.nspname='muvlk_state' AND c.relkind IN ('r','p')
)
SELECT jsonb_build_object(
  'expected_project_ref','eurbslkwzxlluwgmwtjs',
  'project_identity','REQUIRES_DASHBOARD_CONFIRMATION',
  'read_only',current_setting('transaction_read_only'),
  'checked_at_utc',to_char(clock_timestamp() AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"'),
  'database',current_database(),
  'server_version',current_setting('server_version'),
  'capacity',jsonb_build_object(
    'database_bytes',pg_database_size(current_database()),
    'configured_max_connections',current_setting('max_connections')::integer,
    'reserved_superuser_connections',current_setting('superuser_reserved_connections')::integer,
    'reserved_connections',current_setting('reserved_connections',true),
    'observed_connections', (SELECT count(*) FROM pg_stat_activity),
    'observed_database_connections',(SELECT count(*) FROM pg_stat_activity WHERE datname=current_database()),
    'free_plan_quota_and_pooler_limits','REQUIRES_DASHBOARD_CONFIRMATION'
  ),
  'application_schema',jsonb_build_object(
    'muvlk_state_exists',EXISTS(SELECT 1 FROM pg_namespace WHERE nspname='muvlk_state'),
    'catalog_fingerprint_md5',(SELECT md5(coalesce(string_agg(concat_ws(':',relkind::text,relname::text,relrowsecurity::text,relforcerowsecurity::text),',' ORDER BY relname),'')) FROM application_catalog),
    'records_and_encryption_roots_read',false
  ),
  'new_resource_conflicts',jsonb_build_object(
    'schema_exists',EXISTS(SELECT 1 FROM bot_schema),
    'existing_role_names',coalesce((SELECT jsonb_agg(rolname ORDER BY rolname) FROM checked_roles WHERE rolname IN ('muvlk_bot_owner','muvlk_bot_runtime','muvlk_bot_import')),'[]'::jsonb)
  ),
  'bot_schema_owners',coalesce((SELECT jsonb_agg(pg_get_userbyid(nspowner)) FROM bot_schema),'[]'::jsonb),
  'bot_tables',coalesce((SELECT jsonb_agg(jsonb_build_object('name',relname,'owner',pg_get_userbyid(relowner),'rls',relrowsecurity,'forced_rls',relforcerowsecurity) ORDER BY relname) FROM bot_tables),'[]'::jsonb),
  'bot_functions',coalesce((SELECT jsonb_agg(jsonb_build_object('name',proname,'argument_types',oidvectortypes(proargtypes),'owner',pg_get_userbyid(proowner),'security_definer',prosecdef,'settings',proconfig) ORDER BY proname) FROM bot_functions),'[]'::jsonb),
  'public_grants',coalesce((SELECT jsonb_agg(jsonb_build_object('kind',kind,'object',object_name,'privilege',privilege_type)) FROM public_grants),'[]'::jsonb),
  'role_access',coalesce((SELECT jsonb_agg(jsonb_build_object(
    'role',r.rolname,'login',r.rolcanlogin,'inherit',r.rolinherit,'superuser',r.rolsuper,'bypass_rls',r.rolbypassrls,
    'create_role',r.rolcreaterole,'create_database',r.rolcreatedb,'replication',r.rolreplication,'connection_limit',r.rolconnlimit,
    'bot_schema_usage',EXISTS(SELECT 1 FROM bot_schema n WHERE has_schema_privilege(r.oid,n.oid,'USAGE')),
    'bot_schema_create',EXISTS(SELECT 1 FROM bot_schema n WHERE has_schema_privilege(r.oid,n.oid,'CREATE')),
    'bot_table_privileges',coalesce((SELECT jsonb_agg(t.relname) FROM bot_tables t WHERE has_table_privilege(r.oid,t.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')),'[]'::jsonb),
    'bot_executable_functions',coalesce((SELECT jsonb_agg(p.proname ORDER BY p.proname) FROM bot_functions p WHERE has_function_privilege(r.oid,p.oid,'EXECUTE')),'[]'::jsonb),
    'bot_role_memberships',coalesce((SELECT jsonb_agg(b.rolname) FROM checked_roles b WHERE b.rolname IN ('muvlk_bot_owner','muvlk_bot_runtime','muvlk_bot_import') AND b.oid<>r.oid AND pg_has_role(r.oid,b.oid,'MEMBER')),'[]'::jsonb),
    'application_table_access',EXISTS(SELECT 1 FROM app_tables t WHERE has_table_privilege(r.oid,t.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER'))
  ) ORDER BY r.rolname) FROM checked_roles r),'[]'::jsonb),
  'bot_publication_memberships',coalesce((SELECT jsonb_agg(jsonb_build_object('publication',pubname,'table',tablename)) FROM pg_publication_tables WHERE schemaname='muvlk_bot_state'),'[]'::jsonb),
  'api_exposed_schemas','REQUIRES_DASHBOARD_CONFIRMATION',
  'pairing_key_authority','NOT_INSPECTED',
  'independent_backup','REQUIRES_OWNER_RECEIPT',
  'schema_application_authorized',false
) AS sanitized_preflight;
ROLLBACK;
