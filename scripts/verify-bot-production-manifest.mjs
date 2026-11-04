import fs from 'node:fs';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import { productionInitializationSql } from './lib/bot-production-initialization.mjs';
const manifest=JSON.parse(fs.readFileSync('docs/manifests/private-bot-production-sql.json','utf8'));
const normalize=bytes=>bytes.toString('utf8').replace(/^\uFEFF/,'').replace(/\r\n/g,'\n');
for(const entry of [manifest.migration,manifest.readOnlyPreflight,manifest.readOnlyInitializationVerification]){
  const content=normalize(fs.readFileSync(entry.path));
  assert.equal(crypto.createHash('sha256').update(content).digest('hex'),entry.sha256_lf_utf8,'SQL differs from reviewed manifest');
}
const sql=normalize(fs.readFileSync(manifest.migration.path));
assert.equal(crypto.createHash('sha256').update(productionInitializationSql(sql)).digest('hex'),manifest.productionInitialization.sha256_lf_utf8,'Initialization review SQL differs from manifest');
assert.deepEqual([...sql.matchAll(/CREATE TABLE ([a-z_]+\.[a-z_]+)/g)].map(m=>m[1]).sort(),manifest.tables.slice().sort());
assert.deepEqual([...sql.matchAll(/CREATE ROLE ([a-z_]+)/g)].map(m=>m[1]).sort(),Object.keys(manifest.roles).sort());
assert.deepEqual([...sql.matchAll(/CREATE FUNCTION ([a-z_]+\.[a-z_]+)\(([^)]*)\)/g)].map(m=>m[1]+'('+m[2].split(',').filter(Boolean).map(p=>p.trim().split(/\s+/)[1]).join(',')+')').sort(),manifest.functions.map(f=>f.signature).sort());
assert.equal([...sql.matchAll(/CREATE SCHEMA ([a-z_]+)/g)].length,1);
assert(!/\bmuvlk_state\b|\bDROP\s+(?:SCHEMA|TABLE|ROLE)\b/i.test(sql));
assert(sql.includes('REVOKE ALL ON ALL FUNCTIONS IN SCHEMA muvlk_bot_state FROM PUBLIC'));
assert.equal((sql.match(/SECURITY DEFINER SET search_path=pg_catalog/g)||[]).length,8);
const readOnly=normalize(fs.readFileSync(manifest.readOnlyPreflight.path)).replace(/^--.*$/gm,'');
assert(readOnly.includes('REPEATABLE READ READ ONLY'));assert(/ROLLBACK;\s*$/.test(readOnly));
assert(!/\b(?:CREATE|ALTER|DROP|INSERT|UPDATE|DELETE|TRUNCATE|GRANT|REVOKE)\s+(?:ROLE|SCHEMA|TABLE|FUNCTION|INTO|ON)\b/i.test(readOnly));
const postVerification=normalize(fs.readFileSync(manifest.readOnlyInitializationVerification.path)).replace(/^--.*$/gm,'');
assert(postVerification.includes('REPEATABLE READ READ ONLY'));assert(/ROLLBACK;\s*$/.test(postVerification));
assert(!/\b(?:CREATE|ALTER|DROP|INSERT|UPDATE|DELETE|TRUNCATE|GRANT|REVOKE)\s+(?:ROLE|SCHEMA|TABLE|FUNCTION|INTO|ON)\b/i.test(postVerification));
assert.equal(manifest.targetProjectRef,'eurbslkwzxlluwgmwtjs');
assert.equal(manifest.productionApplicationApproval,'PENDING');
console.log(JSON.stringify({manifestVerified:true,schema:manifest.schema,tables:manifest.tables.length,functions:manifest.functions.length,roles:Object.keys(manifest.roles).length,productionSqlExecuted:false}));
