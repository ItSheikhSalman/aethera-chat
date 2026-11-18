import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { configWithValues, inspectDatabaseState, storageSecretFor } from './connect-supabase.mjs';
import { requiredGrants, sameDatabaseTarget } from './supabase-permissions.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const domain = 'muvlk.vercel.app';
const safe = message => Object.assign(new Error(message), { safe: true });
const names = ['MUVLK_STATE_BACKEND', 'MUVLK_STATE_DATABASE_URL', 'MUVLK_STATE_DATABASE_MODE', 'MUVLK_STATE_POOL_MAX', 'MUVLK_STORAGE_SECRET', 'SESSION_SECRET', 'MUVLK_ADMIN_PASSWORD_HASH', 'MUVLK_STATE_DATABASE_CA_PEM_BASE64', 'MUVLK_INTEGRATION_ENABLED', 'MUVLK_INTEGRATION_CONTROL_ORIGIN', 'MUVLK_INTEGRATION_REGISTRY_SECRET'];
const databaseNames = ['MUVLK_STATE_DATABASE_URL', 'MUVLK_STATE_DATABASE_MODE', 'MUVLK_STATE_DATABASE_CA_PEM_BASE64'];

export async function retrieveProductionDatabase(envs, api) {
  const entries = envs.filter(entry => entry.target?.includes('production') && !entry.gitBranch && databaseNames.includes(entry.key));
  if (!entries.some(entry => entry.key === 'MUVLK_STATE_DATABASE_URL')) return {};
  const result = {};
  for (const entry of entries) {
    const item = await api(entry.id);
    if (item.key !== entry.key || typeof item.value !== 'string') throw safe('Vercel did not return the existing runtime configuration. No credentials were printed.');
    result[entry.key] = item.value;
  }
  return result;
}

export function existingRuntimeCandidate(local, deployed) {
  if (!deployed.MUVLK_STATE_DATABASE_URL || !sameDatabaseTarget(local.MUVLK_STATE_DATABASE_URL, deployed.MUVLK_STATE_DATABASE_URL)) return null;
  const candidate = { ...local, ...Object.fromEntries(databaseNames.filter(name => typeof deployed[name] === 'string').map(name => [name, deployed[name]])) };
  // Production may use a transaction endpoint even when the operator uses session mode.
  candidate.MUVLK_STATE_DATABASE_MODE = deployed.MUVLK_STATE_DATABASE_MODE || (new URL(deployed.MUVLK_STATE_DATABASE_URL).port === '6543' ? 'transaction' : 'direct');
  if (candidate.MUVLK_STATE_DATABASE_CA_PEM_BASE64) delete candidate.MUVLK_STATE_DATABASE_CA_FILE;
  return candidate;
}

export async function retrieveProductionSecrets(envs, api) {
  const deployed = {};
  for (const entry of envs) {
    if (!entry.target?.includes('production') || entry.gitBranch || !['MUVLK_STORAGE_SECRET', 'SESSION_SECRET'].includes(entry.key)) continue;
    // The list endpoint returns encrypted values even when decrypt=true is supplied.
    // Only the individual environment endpoint returns the decrypted secret.
    const item = await api(entry.id);
    if (typeof item.value !== 'string' || item.key !== entry.key) throw safe('Vercel did not return the decrypted server secret. No configuration was changed.');
    deployed[entry.key] = item.value;
  }
  return deployed;
}

export function verifiedStorageSecret(records, local, deployed) {
  const candidates = [...new Set([local.MUVLK_STORAGE_SECRET, deployed.MUVLK_STORAGE_SECRET, deployed.SESSION_SECRET, local.SESSION_SECRET].filter(value => typeof value === 'string' && value.length >= 32))];
  for (const value of candidates) {
    try { return storageSecretFor(records, value); } catch { /* Try only explicitly configured roots; never invent a key. */ }
  }
  throw safe('None of the decrypted production or local keys unlocks the existing records. Original keys are required; database and private configuration are unchanged.');
}

export function productionValues(local, deployed = {}) {
  const values = Object.fromEntries(names.filter(name => local[name]).map(name => [name, local[name]]));
  // The existing deployment owns the encryption key; never invent a replacement.
  values.MUVLK_STORAGE_SECRET = local.MUVLK_STORAGE_SECRET || deployed.MUVLK_STORAGE_SECRET || deployed.SESSION_SECRET;
  values.SESSION_SECRET = local.SESSION_SECRET || deployed.SESSION_SECRET || values.MUVLK_STORAGE_SECRET;
  if (!values.MUVLK_STORAGE_SECRET || values.MUVLK_STORAGE_SECRET.length < 32) throw safe('The original storage secret is missing from local and Vercel production configuration. Existing data is unchanged.');
  if (!/^scrypt[:$][a-f0-9]{32}[:$][a-f0-9]{128}$/.test(values.MUVLK_ADMIN_PASSWORD_HASH || '')) throw safe('Run npm.cmd run setup:admin to save the private administrator hash first.');
  if (!values.MUVLK_STATE_DATABASE_URL) throw safe('The private Supabase connection is missing.');
  values.MUVLK_STATE_BACKEND = 'postgres';
  values.MUVLK_STATE_POOL_MAX = '1';
  return values;
}

async function main() {
  process.chdir(root);
  if (spawnSync('git', ['check-ignore', '--quiet', '--no-index', '--', '.env.local'], { cwd: root, windowsHide: true }).status !== 0) throw safe('Private configuration must be Git-ignored.');
  process.loadEnvFile('.env.local');
  if (process.argv.includes('--check-config')) {
    console.log(JSON.stringify({ productionTarget: 'https://' + domain, vercelTokenAvailable: Boolean(process.env.VERCEL_TOKEN), storageKeyCandidatePresent: Boolean(process.env.MUVLK_STORAGE_SECRET), storageKeyVerified: false, administratorHashConfigured: /^scrypt[:$][a-f0-9]{32}[:$][a-f0-9]{128}$/.test(process.env.MUVLK_ADMIN_PASSWORD_HASH || ''), databaseConnectionConfigured: Boolean(process.env.MUVLK_STATE_DATABASE_URL), networkUsed: false }, null, 2));
    return;
  }
  const token = process.env.VERCEL_TOKEN;
  if (!token) throw safe('Vercel access is required. Add VERCEL_TOKEN privately to ignored .env.local, then rerun npm.cmd run finalize:production. Do not paste the token in chat.');
  const releaseStatus = spawnSync('git', ['status', '--porcelain', '--untracked-files=normal'], { cwd: root, windowsHide: true, encoding: 'utf8' });
  if (releaseStatus.status !== 0 || releaseStatus.stdout.trim()) throw safe('The release must contain committed, reviewed changes before finalization. Uncommitted work would not be included in the deployed Git revision. No provider setting was changed.');
  let team = process.env.VERCEL_TEAM_ID;
  try { const linked = JSON.parse(await fs.readFile('.vercel/project.json', 'utf8')); if (!team && linked.orgId?.startsWith('team_')) team = linked.orgId; } catch (error) { if (error.code !== 'ENOENT') throw safe('Existing Vercel project metadata could not be read.'); }
  const api = async (endpoint, options = {}) => {
    const url = new URL(endpoint, 'https://api.vercel.com');
    if (url.origin !== 'https://api.vercel.com') throw safe('Unexpected deployment API origin.');
    if (team) url.searchParams.set('teamId', team);
    let response;
    try { response = await fetch(url, { ...options, headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, redirect: 'error', signal: AbortSignal.timeout(30000) }); }
    catch { throw safe('Vercel networking is unavailable in this terminal. No deployment completion is claimed.'); }
    if (!response.ok) throw safe('Vercel rejected the configuration request (HTTP ' + response.status + '). Check token access to the existing MUVLK project.');
    return response.json();
  };
  console.log('Resolving the existing production project for ' + domain + '...');
  const alias = await api('/v4/aliases/' + domain);
  if (alias.alias !== domain) throw safe('The returned alias does not match the authorized production website.');
  if (!team && (alias.teamId || alias.team?.id)) team = alias.teamId || alias.team.id;
  let projectId = alias.projectId;
  if (!projectId && alias.deployment?.id) projectId = (await api('/v13/deployments/' + alias.deployment.id)).projectId;
  if (!projectId) throw safe('The production project could not be identified. No settings changed.');
  const project = await api('/v9/projects/' + projectId);
  if (!project.link || project.link.type !== 'github' || project.link.repo !== 'aethera-chat' || project.link.org?.toLowerCase() !== 'itsheikhsalman') throw safe('The production project is not linked to the authorized GitHub repository. No settings changed.');
  const envs = (await api('/v9/projects/' + projectId + '/env')).envs || [];
  const deployed = await retrieveProductionSecrets(envs, id => api('/v1/projects/' + projectId + '/env/' + encodeURIComponent(id) + '?decrypt=true'));
  console.log('Production key candidates retrieved privately. Verifying existing Supabase records before saving...');
  let { selected, records, access } = await inspectDatabaseState(process.env, host => console.log(`Checking ${host} with verified TLS...`));
  const secret = verifiedStorageSecret(records, process.env, deployed);
  if (access?.records_oid && access.checkpoint_oid && requiredGrants(access).length) {
    const deployedDatabase = await retrieveProductionDatabase(envs, id => api('/v1/projects/' + projectId + '/env/' + encodeURIComponent(id) + '?decrypt=true'));
    const candidate = existingRuntimeCandidate(selected, deployedDatabase);
    if (candidate) {
      let existing;
      try { existing = await inspectDatabaseState(candidate); }
      catch (error) {
        if (['EACCES', 'EPERM'].includes(error.code)) throw error;
        console.log('The existing production runtime connection is not ready. Continuing scoped permission checks for the configured login.');
      }
      if (existing?.access?.records_oid && existing.access.checkpoint_oid && !existing.access.row_security && !requiredGrants(existing.access).length) {
        storageSecretFor(existing.records, secret);
        ({ selected, records, access } = existing);
        console.log('Using verified existing production runtime permissions for the same Supabase project. Credentials remain private.');
      }
    }
  }
  const values = productionValues({ ...selected, MUVLK_STORAGE_SECRET: secret, SESSION_SECRET: deployed.SESSION_SECRET || selected.SESSION_SECRET || secret }, deployed);
  if (selected.MUVLK_STATE_DATABASE_CA_FILE && !values.MUVLK_STATE_DATABASE_CA_PEM_BASE64) values.MUVLK_STATE_DATABASE_CA_PEM_BASE64 = (await fs.readFile(selected.MUVLK_STATE_DATABASE_CA_FILE)).toString('base64');
  const target = path.join(root, '.env.local');
  const stat = await fs.lstat(target);
  if (!stat.isFile() || stat.isSymbolicLink()) throw safe('The private environment must be a regular file.');
  // Save only a key that has successfully opened every existing encrypted record.
  const localValues = { ...values };
  if (selected.MUVLK_STATE_DATABASE_CA_FILE) delete localValues.MUVLK_STATE_DATABASE_CA_PEM_BASE64;
  else if (localValues.MUVLK_STATE_DATABASE_CA_PEM_BASE64) localValues.MUVLK_STATE_DATABASE_CA_FILE = '';
  const temporary = path.join(root, '.env.production-recovery-' + crypto.randomUUID() + '.local');
  try {
    await fs.writeFile(temporary, configWithValues(await fs.readFile(target, 'utf8'), localValues), { flag: 'wx', mode: 0o600 });
    await fs.rename(temporary, target);
  } finally { await fs.unlink(temporary).catch(error => { if (error.code !== 'ENOENT') throw error; }); }
  console.log('Existing record encryption verified. Completing Supabase and administrator setup...');
  const run = (args, message, command = process.execPath) => {
    const result = spawnSync(command, args, { cwd: root, windowsHide: true, stdio: 'inherit' });
    if (result.status !== 0) throw safe(message);
  };
  // Strip stale inherited values so the verified environment file is authoritative.
  const verifiedEnv = { ...process.env, ...localValues };
  const setup = spawnSync(process.execPath, ['--env-file=.env.local', 'scripts/connect-supabase.mjs'], { cwd: root, env: verifiedEnv, windowsHide: true, stdio: 'inherit' });
  if (setup.status !== 0) throw safe('Supabase setup failed. Production settings, Git push and deployment were stopped.');
  // Connection setup may select the verified session pooler; publish that endpoint.
  const verifiedConfig = await fs.readFile(target, 'utf8');
  for (const name of names) {
    const match = new RegExp('^' + name + "='([^'\\r\\n]*)'$", 'm').exec(verifiedConfig);
    if (match) values[name] = match[1];
  }
  run(['fetch', '--no-tags', 'origin', 'main'], 'Git fetch failed. Publication stopped.', 'git');
  run(['merge-base', '--is-ancestor', 'origin/main', 'HEAD'], 'Main contains changes not in this branch. Publication stopped; no force push was attempted.', 'git');
  const revision = spawnSync('git', ['rev-parse', 'HEAD'], { cwd: root, windowsHide: true, encoding: 'utf8' });
  if (revision.status !== 0 || !/^[a-f0-9]{40}$/.test(revision.stdout.trim())) throw safe('The release commit could not be verified. Publication stopped.');
  const commit = revision.stdout.trim();
  console.log('Applying verified server-only production configuration...');
  const entries = Object.entries(values).map(([key, value]) => ({ key, value, type: 'encrypted', target: ['production'] }));
  // A local certificate path cannot be used by Vercel, and must not conflict with PEM.
  if (values.MUVLK_STATE_DATABASE_CA_PEM_BASE64 && envs.some(entry => entry.key === 'MUVLK_STATE_DATABASE_CA_FILE' && entry.target?.includes('production'))) entries.push({ key: 'MUVLK_STATE_DATABASE_CA_FILE', value: '', type: 'plain', target: ['production'] });
  const applied = await api('/v10/projects/' + projectId + '/env?upsert=true', { method: 'POST', body: JSON.stringify(entries) });
  if (applied.error || applied.errors?.length) throw safe('Vercel could not save every production setting. Git push and deployment stopped.');
  run(['push', 'origin', 'HEAD:main'], 'Main push failed. Production configuration was saved, but deployment has not completed.', 'git');
  console.log('Main published. Starting the production deployment...');
  const deployment = await api('/v13/deployments', { method: 'POST', body: JSON.stringify({ name: project.name, project: projectId, target: 'production', gitSource: { type: 'github', repoId: project.link.repoId, ref: commit } }) });
  if (!deployment.id) throw safe('Production deployment did not return an identifier. Check the Vercel dashboard.');
  for (let attempt = 0; attempt < 120; attempt++) {
    const state = await api('/v13/deployments/' + deployment.id);
    if (state.readyState === 'READY') {
      const live = await api('/v4/aliases/' + domain);
      if ((live.deployment?.id || live.deploymentId) !== deployment.id) {
        await new Promise(resolve => setTimeout(resolve, 3000));
        continue;
      }
      console.log('Supabase and admin setup completed; production deployment is READY: https://' + domain);
      console.log('Open /admin and sign in with the configured administrator password.');
      return;
    }
    if (['ERROR', 'CANCELED'].includes(state.readyState)) throw safe('Vercel production deployment did not complete. Check its build log; no successful deployment is claimed.');
    await new Promise(resolve => setTimeout(resolve, 3000));
  }
  throw safe('Deployment is still pending. Check the Vercel dashboard before testing.');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => { console.error(error.safe ? error.message : 'Production setup stopped. Private configuration and existing data were preserved; no credentials were printed.'); process.exitCode = 1; });
}
