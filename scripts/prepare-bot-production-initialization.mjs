// Offline generation only. No database, credentials, environment changes or DDL.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { productionInitializationSql, normalizeSql } from './lib/bot-production-initialization.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'docs/manifests/private-bot-production-sql.json'), 'utf8'));
const hash = text => crypto.createHash('sha256').update(text).digest('hex');
const source = normalizeSql(fs.readFileSync(path.join(root, manifest.migration.path), 'utf8'));
assert.equal(hash(source), manifest.migration.sha256_lf_utf8);
const sql = productionInitializationSql(source);
assert.equal(hash(sql), manifest.productionInitialization.sha256_lf_utf8);
const target = path.join(root, manifest.productionInitialization.reviewFile);
fs.mkdirSync(path.dirname(target), { recursive: true });
// Never replace a changed review file silently.
if (fs.existsSync(target)) assert.equal(fs.readFileSync(target, 'utf8'), sql);
else fs.writeFileSync(target, sql, { flag: 'wx' });
console.log(JSON.stringify({ prepared: true, file: manifest.productionInitialization.reviewFile,
  sha256_lf_utf8: hash(sql), productionSqlExecuted: false, approval: manifest.productionApplicationApproval }));
