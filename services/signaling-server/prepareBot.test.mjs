import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { prepareBot } from './prepareBot.mjs';

function fixture(statuses, stage = 'prestart') {
  const calls = [], directory = path.resolve('synthetic/services/signaling-server');
  return { calls, directory, options: { directory, env: { npm_execpath: '/synthetic/npm-cli.js', npm_lifecycle_event: stage },
    exists: () => true, log: () => {}, run: (command, args, options) => { calls.push({ command, args, options }); return { status: statuses.shift() }; } } };
}
test('Ready runtime starts without reinstalling or accessing the registry', () => {
  const f = fixture([0]);prepareBot(f.options);assert.equal(f.calls.length,1);
  assert.match(f.calls[0].args.at(-1),/checkRuntime\.mjs$/);assert.equal(f.calls[0].options.timeout,30000);
});
test('Missing bot packages are installed in the sibling folder from the lock, then rechecked', () => {
  const f = fixture([2,0,0]);prepareBot(f.options);assert.equal(f.calls.length,3);
  const install=f.calls[1];assert.equal(install.command,process.execPath);
  assert.deepEqual(install.args,['/synthetic/npm-cli.js','--prefix',path.resolve(f.directory,'../whatsapp-bot'),'ci','--omit=dev','--include=optional','--no-audit','--no-fund']);
  assert.equal(install.options.cwd,path.resolve(f.directory,'../whatsapp-bot'));assert.equal(install.options.windowsHide,true);
});
test('Normal signaling npm ci installs the bot even when parent website dependencies exist', () => {
  const f = fixture([0,0],'postinstall');prepareBot(f.options);assert.equal(f.calls.length,2);
  assert(f.calls[0].args.includes('ci'));assert.match(f.calls[1].args.at(-1),/checkRuntime\.mjs$/);
});
test('Install failure, invalid imports and a failed post-install check fail before server startup', () => {
  for(const statuses of [[1],[null],[2,1],[2,0,1]]) {
    const f=fixture([...statuses]);assert.throws(()=>prepareBot(f.options));assert.equal(f.calls.length,statuses.length);
  }
});
test('Source-only signaling images install without a bot, while combined startup requires it', () => {
  const f=fixture([],'postinstall');f.options.exists=()=>false;prepareBot(f.options);assert.equal(f.calls.length,0);
  f.options.env.npm_lifecycle_event='prestart';assert.throws(()=>prepareBot(f.options),/source is missing/);
});
