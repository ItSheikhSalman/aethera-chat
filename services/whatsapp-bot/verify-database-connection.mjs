// Operator-only metadata probe. No schema application, lease, import or auth read.
import pg from 'pg';
import assert from 'node:assert/strict';
import {botDatabaseOptions} from './remoteStore.mjs';

export async function verifyBotDatabaseConnection(env, importer, Client = pg.Client) {
  const expected = importer ? 'muvlk_bot_import' : 'muvlk_bot_runtime';
  const config = botDatabaseOptions(env,{importer});
  assert.equal(config.ssl.rejectUnauthorized,true);
  const client = new Client(config);
  try {
    await client.connect();
    assert.equal(client.connection.stream.encrypted,true);
    assert.equal(client.connection.stream.authorized,true);
    await client.query('BEGIN READ ONLY');
    await client.query("SET LOCAL statement_timeout='10s'");
    const identity = (await client.query("SELECT session_user::text AS session_role,current_user::text AS effective_role,current_database() AS database,current_setting('transaction_read_only') AS read_only")).rows[0];
    assert.deepEqual(identity,{session_role:expected,effective_role:expected,database:'postgres',read_only:'on'});
    const role = (await client.query("SELECT rolcanlogin,rolinherit,rolsuper,rolcreaterole,rolcreatedb,rolreplication,rolbypassrls,rolconnlimit,EXISTS(SELECT 1 FROM pg_auth_members WHERE member=r.oid) AS memberships FROM pg_roles r WHERE rolname=current_user")).rows[0];
    assert.deepEqual(role,{rolcanlogin:true,rolinherit:false,rolsuper:false,rolcreaterole:false,rolcreatedb:false,rolreplication:false,rolbypassrls:false,rolconnlimit:importer?1:2,memberships:false});
    const expectedFunctions = importer ? ['begin_import()','finish_import(integer)','import_record(text, text)']
      : ['claim(uuid)','probe(uuid)','put(uuid, text, bigint, text)','read_page(uuid, text)','release(uuid)'];
    const functions = (await client.query("SELECT p.proname || '(' || oidvectortypes(p.proargtypes) || ')' AS signature FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='muvlk_bot_state' AND has_function_privilege(current_user,p.oid,'EXECUTE') ORDER BY 1")).rows.map(r=>r.signature);
    assert.deepEqual(functions,expectedFunctions);
    const access = (await client.query("SELECT has_schema_privilege(current_user,'muvlk_bot_state','USAGE') AS usage,has_schema_privilege(current_user,'muvlk_bot_state','CREATE') AS create,EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname IN ('muvlk_bot_state','muvlk_state') AND c.relkind IN ('r','p') AND has_table_privilege(current_user,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')) AS table_access")).rows[0];
    assert.deepEqual(access,{usage:true,create:false,table_access:false});
    await client.query('ROLLBACK');
    return {verified:true,readOnly:true,role:expected,project:env.MUVLK_BOT_SUPABASE_PROJECT_REF,tlsVerified:true,hostnameVerified:true,expectedGrants:true,leaseClaimed:false,whatsappConnected:false};
  } finally {await client.end();}
}

if (process.argv[1]?.replaceAll('\\','/').endsWith('/verify-database-connection.mjs')) {
  try {
    const arg=process.argv[2];
    if (!['runtime','import'].includes(arg) || process.argv.length!==3) throw new Error();
    console.log(JSON.stringify(await verifyBotDatabaseConnection(process.env,arg==='import')));
  } catch(error) {
    const allowed=['28P01','28000','42501','53300','EACCES','ENOTFOUND','ECONNREFUSED','ETIMEDOUT','ERR_TLS_CERT_ALTNAME_INVALID','SELF_SIGNED_CERT_IN_CHAIN','UNABLE_TO_VERIFY_LEAF_SIGNATURE'];
    console.error(JSON.stringify({verified:false,category:allowed.includes(error.code)?error.code:'CONFIGURATION_OR_PRIVILEGE_CHECK_FAILED',privateValuesLogged:false}));process.exitCode=1;
  }
}
