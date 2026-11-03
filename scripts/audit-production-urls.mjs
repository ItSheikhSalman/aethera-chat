import fs from 'node:fs/promises';
import { execFileSync } from 'node:child_process';

// Tracked text only: never inspect .env files, private runtime state or credentials.
const refIndex = process.argv.indexOf('--ref');
const ref = refIndex === -1 ? null : process.argv[refIndex + 1];
if (refIndex !== -1 && (!ref || !/^[a-zA-Z0-9_./-]+$/.test(ref))) throw new Error('Supply an explicit Git revision');
const files = execFileSync('git', ref ? ['ls-tree', '-rz', '--name-only', ref] : ['ls-files', '-z'], { encoding: 'utf8' }).split('\0').filter(Boolean);
const occurrences = [], excluded = [];
const pattern = /(?:https?|wss?):\/\/[^\s<>"'`\\)\]}]+|\b(?:localhost|127\.0\.0\.1|0\.0\.0\.0)(?::\d+)?|\b[\w.-]+\.(?:vercel\.app|onrender\.com|supabase\.co)\b/g;
for (const file of files) {
  if (!/\.(?:[cm]?js|jsx|tsx?|md|json|ya?ml|html|css|txt|toml|ps1|sh)$|(?:^|\/)(?:Dockerfile|\.env\.example)$/.test(file)) continue;
  if (/lock\.json$|(?:^|\/)\.env(?!\.example$)|^(?:data|backups|artifacts)\//.test(file)) { excluded.push(file); continue; }
  const contents = ref ? execFileSync('git', ['show', `${ref}:${file}`], { encoding: 'utf8', maxBuffer: 20 * 1024 * 1024 }) : await fs.readFile(file, 'utf8');
  const headings = [];
  for (const [index, line] of contents.split('\n').entries()) {
    const heading = line.match(/^(#{1,6})\s+(.+)/);
    if (heading) { headings.length = heading[1].length; headings[heading[1].length - 1] = heading[2]; }
    for (const match of line.matchAll(pattern)) {
      const local = /localhost|127\.0\.0\.1|0\.0\.0\.0/.test(match[0]);
      let category = 'production-facing', reason = 'Public endpoint, navigation, protocol namespace or external reference';
      if (/CONTINUE_HERE|FINAL_DELIVERY|(?:REPORT|AUDIT|HANDOFF|CHECKPOINT|RESULT|PREFLIGHT|INVENTORY|WORKFLOW_ATTEMPT|FINAL_|RELEASE_BLOCKERS|NITRO_RETIREMENT)/.test(file) || /archiv(?:al|ed)/i.test(contents.slice(0, 800))) {
        category = 'historical'; reason = 'Retained dated evidence; not a current endpoint recommendation';
      } else if (/(?:^|\/)(?:tests?|fixtures)(?:\/|[-_.])|(?:^|\/)(?:test|diagnose|audit)[-_]|\.test\.|test\.html$|^\.github\/workflows\/|(?:run_e2e|final_ui_acceptance|run_browser_test|serve_test)|SYNTHETIC_TEST_PLAN/.test(file)) {
        category = 'tests-fixtures'; reason = 'Controlled test/CI or audit data; not a product URL';
      } else if (local && /0\.0\.0\.0|Dockerfile/.test(match[0] + file)) {
        category = 'internal-binding'; reason = 'Wildcard listen address or container-local health probe, never a public navigation target';
      } else if (local && (/examples\/|scripts\/(?:dev-|serve-)|Local Development|local development|Build locally|Local run/i.test(file + headings.join(' ')))) {
        category = 'local-development'; reason = 'Explicit development workflow or sample server';
      } else if (local && /\.(?:[cm]?js|tsx?)$/.test(file)) {
        category = 'internal-binding'; reason = 'Reviewed binding, loopback validation, local fallback or request parsing; investigate public-link defaults separately';
      } else if (local) { category = 'local-development'; reason = 'Documented local endpoint or environment template; retain with context'; }
      let url = match[0];
      if (/supabase\.co/.test(url) || /:\/\/[^/]*@/.test(url)) url = '[private endpoint redacted]';
      occurrences.push({ file, line: index + 1, url, local, category, reason });
    }
  }
}
const totals = occurrences.reduce((counts, item) => { counts[item.category] = (counts[item.category] || 0) + 1; return counts; }, {});
const report = { trackedTextScope: true, revision: ref || 'working-tree', occurrences: occurrences.length, intentionalLocalCandidates: occurrences.filter(item => item.local).length, categories: totals, excluded, entries: occurrences };
const output = process.argv[2] || 'artifacts/url-release/url-audit.json';
await fs.mkdir('artifacts/url-release', { recursive: true });
await fs.writeFile(output, JSON.stringify(report, null, 2));
console.log(JSON.stringify({ ...report, entries: undefined }));
