import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import crypto from 'node:crypto';
import pg from 'pg';
import {postgresBackend,openRemoteStore,botDatabaseOptions} from './remoteStore.mjs';
import {acquireRemoteBotState} from './remoteState.mjs';
import {fixture} from './remoteFixtures.mjs';
import {productionInitializationSql} from '../../scripts/lib/bot-production-initialization.mjs';

test('Isolated PostgreSQL: private schema, least privileges, transactional import, leases and filesystem-free recovery',
  {skip:!process.env.MUVLK_BOT_TEST_ADMIN_URL},async t=>{
  const url=new URL(process.env.MUVLK_BOT_TEST_ADMIN_URL);
  assert(!process.env.RENDER && !process.env.VERCEL);assert(['127.0.0.1','[::1]'].includes(url.hostname));assert(/^\/muvlk_bot_test_[a-z0-9_]+$/.test(url.pathname));
  const admin=new pg.Client({connectionString:url.href});await admin.connect();
  const password=crypto.randomBytes(32).toString('hex');let active;
  const options=role=>{const value=new URL(url);value.username=role;value.password=password;return {connectionString:value.href};};
  const backend=()=>postgresBackend(new pg.Pool(options('muvlk_bot_runtime')));
  try {
    await admin.query('CREATE SCHEMA preserved_website; CREATE TABLE preserved_website.records(id int PRIMARY KEY, value text); INSERT INTO preserved_website.records VALUES(1,\'unchanged-synthetic\'); REVOKE ALL ON SCHEMA preserved_website FROM PUBLIC;');
    await admin.query("CREATE ROLE anon LOGIN; CREATE ROLE authenticated LOGIN; CREATE ROLE muvlk_runtime LOGIN; CREATE ROLE muvlk_migrator LOGIN; CREATE ROLE authenticator LOGIN NOINHERIT; CREATE ROLE service_role LOGIN BYPASSRLS; CREATE ROLE public_only_probe LOGIN; GRANT anon,authenticated TO authenticator; CREATE SCHEMA muvlk_state; REVOKE ALL ON SCHEMA muvlk_state FROM PUBLIC; CREATE TABLE muvlk_state.records(id int PRIMARY KEY,envelope text); INSERT INTO muvlk_state.records VALUES(1,'preserved-encrypted-canary'); GRANT USAGE ON SCHEMA muvlk_state TO muvlk_runtime; GRANT SELECT ON muvlk_state.records TO muvlk_runtime;");
    const deniedRoles=['public_only_probe','anon','authenticated','muvlk_runtime','muvlk_migrator','authenticator','service_role'];
    for(const role of deniedRoles)await admin.query("ALTER ROLE "+role+" PASSWORD '"+password+"'");
    const preflightSql=await fs.readFile(new URL('./sql/000-production-preflight.sql',import.meta.url),'utf8');
    const inspect=async()=>{const result=await admin.query(preflightSql);return result.find(r=>r.rows?.[0]?.sanitized_preflight)?.rows[0].sanitized_preflight;};
    const before=await inspect();assert.equal(before.read_only,'on');assert.equal(before.new_resource_conflicts.schema_exists,false);assert.deepEqual(before.new_resource_conflicts.existing_role_names,[]);
    const migrationSql=await fs.readFile(new URL('./sql/001-private-state.sql',import.meta.url),'utf8');
    await t.test('Nonsuperuser provisioning requires owner-role authority and a failed transaction creates nothing',async()=>{
      await admin.query("CREATE ROLE provision_probe LOGIN CREATEROLE INHERIT NOSUPERUSER; ALTER ROLE provision_probe PASSWORD '"+password+"'");
      await admin.query('GRANT CREATE ON DATABASE '+url.pathname.slice(1)+' TO provision_probe');
      const provisioner=new pg.Client(options('provision_probe'));await provisioner.connect();
      try{
        await provisioner.query("SET createrole_self_grant = ''");
        await assert.rejects(provisioner.query(migrationSql),{code:'42501'});
        await provisioner.query('ROLLBACK');
        assert.equal((await admin.query("SELECT count(*)::int AS n FROM pg_roles WHERE rolname LIKE 'muvlk_bot_%'")).rows[0].n,0);
        // PostgreSQL 16+ grants only the provisioning session's login access to
        // roles it creates; no bot role inherits the provisioning authority.
        await provisioner.query(productionInitializationSql(migrationSql));
        assert.equal((await provisioner.query('SHOW createrole_self_grant')).rows[0].createrole_self_grant,'');
      }finally{await provisioner.end();}
    });
    await t.test('Read-only preflight lists the exact manifest and muvlk_state remains unchanged',async()=>{
      const after=await inspect();assert.equal(after.read_only,'on');assert.equal(after.application_schema.catalog_fingerprint_md5,before.application_schema.catalog_fingerprint_md5);
      assert.deepEqual(after.bot_tables.map(t=>t.name).sort(),['namespace','records']);assert.equal(after.bot_functions.length,8);
      assert(after.bot_functions.every(f=>f.owner==='muvlk_bot_owner'&&f.security_definer&&f.settings.includes('search_path=pg_catalog')));
      assert.deepEqual(after.public_grants,[]);assert.deepEqual(after.bot_publication_memberships,[]);
      for(const name of deniedRoles.filter(r=>r!=='public_only_probe')){const role=after.role_access.find(r=>r.role===name);assert(!role.bot_schema_usage&&!role.bot_schema_create);assert.deepEqual(role.bot_table_privileges,[]);assert.deepEqual(role.bot_executable_functions,[]);assert.deepEqual(role.bot_role_memberships,[]);}
      assert.equal(after.role_access.find(r=>r.role==='muvlk_bot_runtime').application_table_access,false);
      assert.deepEqual((await admin.query('SELECT * FROM muvlk_state.records')).rows,[{id:1,envelope:'preserved-encrypted-canary'}]);
    });
    const verificationSql=await fs.readFile(new URL('./sql/002-production-initialization-verify.sql',import.meta.url),'utf8');
    const verifyInitialization=async()=>{
      const results=await admin.query(verificationSql);
      return results.find(r=>r.rows?.[0]?.sanitized_initialization_verification)?.rows[0].sanitized_initialization_verification;
    };
    await t.test('Initialization verifier accepts only the empty restricted namespace and leaves application data unchanged',async()=>{
      const result=await verifyInitialization();
      assert.equal(result.stage,'EMPTY_SCHEMA_ONLY_BEFORE_IMPORT');assert.equal(result.all_checks_pass,true);
      assert(Object.values(result.checks).every(v=>v===true));assert.equal(result.passwords_pairing_envelopes_read,false);
      assert.equal((await inspect()).application_schema.catalog_fingerprint_md5,before.application_schema.catalog_fingerprint_md5);
      assert.deepEqual((await admin.query('SELECT * FROM muvlk_state.records')).rows,[{id:1,envelope:'preserved-encrypted-canary'}]);
    });
    await t.test('Initialization verifier catches exposed grants, role escalation, missing grants and already initialized state',async()=>{
      const mutations=[
        ['GRANT USAGE ON SCHEMA muvlk_bot_state TO PUBLIC','REVOKE USAGE ON SCHEMA muvlk_bot_state FROM PUBLIC','schema_grants'],
        ['GRANT muvlk_bot_owner TO muvlk_bot_runtime','REVOKE muvlk_bot_owner FROM muvlk_bot_runtime','bot_roles_have_no_memberships'],
        ['REVOKE EXECUTE ON FUNCTION muvlk_bot_state.claim(uuid) FROM muvlk_bot_runtime','GRANT EXECUTE ON FUNCTION muvlk_bot_state.claim(uuid) TO muvlk_bot_runtime','function_grants'],
        ['UPDATE muvlk_bot_state.namespace SET initialized=true','UPDATE muvlk_bot_state.namespace SET initialized=false','empty_uninitialized_namespace'],
      ];
      for(const [change,restore,check] of mutations){
        await admin.query(change);
        try{const result=await verifyInitialization();assert.equal(result.all_checks_pass,false);assert.equal(result.checks[check],false);}
        finally{await admin.query(restore);}
      }
      assert.equal((await verifyInitialization()).all_checks_pass,true);
    });
    for(const role of ['muvlk_bot_runtime','muvlk_bot_import'])await admin.query("ALTER ROLE "+role+" PASSWORD '"+password+"'");
    await t.test('PUBLIC-only, anon, authenticated, website roles, authenticator and service_role cannot access any bot object or role',async()=>{
      const calls=["claim('00000000-0000-0000-0000-000000000001')","probe('00000000-0000-0000-0000-000000000001')","read_page('00000000-0000-0000-0000-000000000001','')","put('00000000-0000-0000-0000-000000000001','id',0,'data')","release('00000000-0000-0000-0000-000000000001')",'begin_import()',"import_record('id','data')",'finish_import(4)'];
      for(const role of deniedRoles){
        const client=new pg.Client(options(role));await client.connect();
        try{for(const sql of ['SELECT * FROM muvlk_bot_state.namespace','SELECT * FROM muvlk_bot_state.records',...calls.map(call=>'SELECT * FROM muvlk_bot_state.'+call),'SET ROLE muvlk_bot_owner','SET ROLE muvlk_bot_runtime','SET ROLE muvlk_bot_import'])await assert.rejects(client.query(sql),{code:'42501'});}
        finally{await client.end();}
      }
    });
    const f=fixture(),importer=postgresBackend(new pg.Pool(options('muvlk_bot_import')));
    await t.test('Import is atomic and refuses partial initialization',async()=>{
      await assert.rejects(importer.seed(f.records.slice(0,3)));
      assert.equal((await admin.query('SELECT count(*)::int AS n FROM muvlk_bot_state.records')).rows[0].n,0);
      await importer.seed(f.records);await assert.rejects(importer.seed(f.records));
    });await importer.close();
    await t.test('Runtime cannot read raw tables, import, use unrelated website tables or change schema',async()=>{
      const client=new pg.Client(options('muvlk_bot_runtime'));await client.connect();
      try {for(const sql of ['SELECT * FROM muvlk_bot_state.records','SELECT * FROM muvlk_bot_state.namespace','SELECT muvlk_bot_state.begin_import()','SELECT * FROM preserved_website.records','CREATE TABLE muvlk_bot_state.attack(id int)'])await assert.rejects(client.query(sql));}
      finally {await client.end();}
      const rows=(await admin.query("SELECT rolname,rolsuper,rolcreaterole,rolcreatedb,rolbypassrls FROM pg_roles WHERE rolname LIKE 'muvlk_bot_%'")).rows;
      assert.equal(rows.length,3);for(const role of rows)assert(!role.rolsuper&&!role.rolcreaterole&&!role.rolcreatedb&&!role.rolbypassrls);
      assert.equal((await admin.query("SELECT has_function_privilege('muvlk_bot_import','muvlk_bot_state.claim(uuid)','EXECUTE') AS claim")).rows[0].claim,false);
      // PUBLIC is a pseudo-role; inspect ACL expansion directly.
      assert.equal((await admin.query("SELECT count(*)::int AS n FROM pg_proc p JOIN pg_namespace n ON p.pronamespace=n.oid, LATERAL aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a WHERE n.nspname='muvlk_bot_state' AND a.grantee=0")).rows[0].n,0);
      assert.equal((await admin.query("SELECT count(*)::int AS n FROM pg_namespace n, LATERAL aclexplode(n.nspacl) a WHERE n.nspname='muvlk_bot_state' AND a.grantee=0")).rows[0].n,0);
    });
    await t.test('Concurrent clients cannot acquire a second lease or write with the wrong token',async()=>{
      active=await openRemoteStore({backend:backend(),secret:f.secret});
      await assert.rejects(openRemoteStore({backend:backend(),secret:f.secret}));
      const other=backend();await assert.rejects(other.probe(crypto.randomUUID()));await other.close();
      await active.document('event-inbox.json').write({[crypto.createHash('sha256').update('synthetic').digest('hex')]:{state:'uncertain'}});
      await active.release();active=null;
    });
    await t.test('Fresh runtime recovers registered keys and durable inbox with no local paths',async()=>{
      active=await acquireRemoteBotState(f.env,{backend:backend()});
      const auth=await active.remoteState.loadAuth();assert.equal(auth.state.creds.registered,true);await auth.saveCreds();await auth.drain();
      assert.equal(Object.values(await active.remoteState.inbox.read())[0].state,'uncertain');
      await active.release();active=null;
    });
    await t.test('CAS conflict rolls back quota counters and poisons the uncertain writer',async()=>{
      active=await openRemoteStore({backend:backend(),secret:f.secret});
      const before=(await admin.query('SELECT total_bytes FROM muvlk_bot_state.namespace')).rows[0].total_bytes;
      await admin.query('UPDATE muvlk_bot_state.records SET revision=revision+1');
      await assert.rejects(active.document('event-inbox.json').write({}));await active.release();active=null;
      assert.equal((await admin.query('SELECT total_bytes FROM muvlk_bot_state.namespace')).rows[0].total_bytes,before);
      assert((await admin.query('SELECT lease FROM muvlk_bot_state.namespace')).rows[0].lease);
      // Explicit TEST-ONLY operator reconciliation. Product runtime has no steal API.
      await admin.query('UPDATE muvlk_bot_state.records SET revision=revision-1; UPDATE muvlk_bot_state.namespace SET lease=NULL');
    });
    await t.test('Database holds ciphertext only and crash lease survives a lost pool/process',async()=>{
      const rows=(await admin.query('SELECT * FROM muvlk_bot_state.records')).rows;
      const serialized=JSON.stringify(rows);for(const sensitive of ['settings.json','12025550101','synthetic','registered','uncertain'])assert(!serialized.includes(sensitive));
      active=await openRemoteStore({backend:backend(),secret:f.secret});await active.abandon();active=null;
      await assert.rejects(openRemoteStore({backend:backend(),secret:f.secret}));
    });
    await t.test('Unrelated application data remains byte-for-byte unchanged',async()=>{
      assert.deepEqual((await admin.query('SELECT * FROM preserved_website.records')).rows,[{id:1,value:'unchanged-synthetic'}]);
    });
  } finally {await active?.abandon();await admin.end();}
});
