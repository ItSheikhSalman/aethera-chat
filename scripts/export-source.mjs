import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const git = args => execFileSync('git', args, { cwd: root, encoding: 'utf8', windowsHide: true });
const commit = git(['rev-parse', 'HEAD']).trim();
const folder = path.join(root, 'exports'); fs.mkdirSync(folder, { recursive: true });
const archive = path.join(folder, 'Muvlk-source-' + commit.slice(0, 7) + '.zip');
git(['archive', '--worktree-attributes', '--format=zip', '--prefix=Muvlk/', '--output=' + archive, commit]);
const sha256 = crypto.createHash('sha256');
for await (const bytes of fs.createReadStream(archive)) sha256.update(bytes);
const result = { commit, archive: path.basename(archive), sha256: sha256.digest('hex'), bytes: fs.statSync(archive).size,
  entryFolder: 'Muvlk', start: 'npm run dev', node: '22 or 24 LTS', firstInstallNeedsInternet: true,
  source: 'Committed source only; private settings, existing sessions, dependencies and local uncommitted changes are excluded.' };
fs.writeFileSync(archive + '.json', JSON.stringify(result, null, 2) + '\n');
console.log(JSON.stringify(result, null, 2));
