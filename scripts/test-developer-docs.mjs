import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import { randomBytes, createHash, generateKeyPairSync } from 'node:crypto';
import http from 'node:http';
import { pages, legacyAnchors, docsVersion } from '../src/lib/docs/navigation.mjs';
import { parseMarkdown } from '../src/lib/docs/markdown.mjs';
import { endpoints, schemas, openApi } from '../src/lib/docs/api-reference.mjs';
import SwaggerParser from '@apidevtools/swagger-parser';
import { transform } from '../packages/sdk/node_modules/esbuild/lib/main.js';
const require = createRequire(import.meta.url);
const { IntegrationAuthority, controlPath } = require('../services/signaling-server/integration.js');
const { createIntegrationHttp } = require('../services/signaling-server/integrationHttp.js');
const content = JSON.parse(await fs.readFile('src/lib/docs/generated.json', 'utf8'));
let checks = 0;
const check = (condition, message) => { assert.ok(condition, message); checks++; };
function run(script, args) {
  const result = spawnSync(process.execPath, [script, ...args], { encoding: 'utf8', timeout: 120000 });
  assert.equal(result.status, 0, result.stdout + result.stderr); checks++;
}
run('scripts/generate-developer-docs.mjs', ['--check']);
run('packages/sdk/node_modules/typescript/bin/tsc', ['-p', 'examples/developer-portal/tsconfig.json']);
const spec = await SwaggerParser.validate(openApi());
check(spec.openapi === '3.1.0', 'OpenAPI validation');
const hrefs = new Set(pages.map(page => page.href));
const sdkPackage = JSON.parse(await fs.readFile('packages/sdk/package.json', 'utf8'));
check(docsVersion.includes(sdkPackage.version), 'Documentation release label matches SDK');
for (const page of pages) {
  const blocks = parseMarkdown(content[page.slug].markdown);
  const headings = blocks.filter(b => b.type === 'heading');
  check(headings.length > 0, page.slug + ': sections');
  check(new Set(headings.map(h => h.id)).size === headings.length, page.slug + ': unique anchors');
  for (const block of blocks.filter(b => b.type === 'code')) {
    if (['ts', 'tsx', 'js', 'javascript', 'typescript'].includes(block.language)) {
      await transform(block.text, { loader: block.language === 'tsx' ? 'tsx' : ['ts', 'typescript'].includes(block.language) ? 'ts' : 'js' }); checks++;
    }
  }
  for (const [, href] of content[page.slug].markdown.matchAll(/\[[^\]]+\]\(([^)]+)\)/g)) {
    if (href.startsWith('/docs')) {
      const [route, anchor] = href.split('#');
      check(hrefs.has(route) || route === '/docs/openapi.json', 'Known link: ' + href);
      if (anchor) {
        const destination = Object.values(content).find(p => p.href === route);
        check(parseMarkdown(destination.markdown).some(b => b.id === anchor), 'Known heading: ' + href);
      }
    }
  }
}
for (const href of Object.values(legacyAnchors)) check(hrefs.has(href.split('#')[0]), 'Preserved legacy anchor ' + href);
const quickstart = (await fs.readFile('docs/DEVELOPER_QUICKSTART.md', 'utf8')).replace(/\r\n/g, '\n');
assert.equal((await fs.readFile('examples/developer-portal/client.ts', 'utf8')).replace(/\r\n/g, '\n'), quickstart.match(/```ts\n([\s\S]*?)\n```/)[1] + '\n'); checks++;
for (const name of ['MuvlkClient', 'DeviceIdentity', 'DeviceVault', 'MediaCalls', 'AttachmentTransfers', 'MessageInteractions']) check(content.sdk.markdown.includes(name), name + ': generated reference');
check(content.security.markdown.includes('no forward secrecy or post-compromise security'), 'Static SDK security boundary');
check(content.attachments.markdown.includes('8 MiB') && content.attachments.markdown.includes('resume after'), 'Attachment limits');
check(content['isolated-interface'].markdown.includes('independent') && content['isolated-interface'].markdown.includes('ephemeral/local'), 'Isolated support boundary');

const apiExamples = parseMarkdown(content.api.markdown).filter(block => block.type === 'code' && block.language === 'javascript');
assert.equal(apiExamples.length, endpoints.length);
for (const [index, block] of apiExamples.entries()) {
  const endpoint = endpoints[index];
  const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
  let request;
  await new AsyncFunction('process', 'fetch', block.text)({ env: {
    MUVLK_CONTROL_ORIGIN: 'http://127.0.0.1:3000', MUVLK_ALLOW_CONTROL_MUTATIONS: '1', MUVLK_SESSION_ID: 'A'.repeat(43),
    MUVLK_PARTICIPANT_ID: 'customer', MUVLK_DEVICE_ID: 'browser',
    MUVLK_APPLICATION_SECRET: 'test-fixture', MUVLK_APP_ID: 'docs-test',
  } }, async (url, options) => { request = { url, options }; return { ok: true, json: async () => ({ success: true }) }; });
  const expectedPath = endpoint.path.replace('{sessionId}', 'A'.repeat(43)).replace('{participantId}', 'customer').replace('{deviceId}', 'browser');
  check(request.url === 'http://127.0.0.1:3000/api/v1/integration' + expectedPath && request.options.method === endpoint.method, 'Executable API example ' + endpoint.id);
}

function validate(value, schema) {
  if (schema.$ref) return validate(value, schemas[schema.$ref.split('/').at(-1)]);
  if (schema.enum) assert.ok(schema.enum.includes(value));
  if (schema.type === 'object') {
    assert.equal(typeof value, 'object'); assert.ok(value && !Array.isArray(value));
    for (const key of schema.required || []) assert.ok(Object.hasOwn(value, key), key);
    if (schema.additionalProperties === false) for (const key of Object.keys(value)) assert.ok(Object.hasOwn(schema.properties, key), key);
    for (const [key, item] of Object.entries(value)) if (schema.properties[key]) validate(item, schema.properties[key]);
  } else if (schema.type === 'array') { assert.ok(Array.isArray(value)); for (const item of value) validate(item, schema.items); }
  else { assert.equal(typeof value, schema.type === 'integer' ? 'number' : schema.type); if (schema.pattern) assert.match(value, new RegExp(schema.pattern)); if (schema.type === 'integer') assert.ok(Number.isInteger(value)); }
  if (schema.minimum !== undefined) assert.ok(value >= schema.minimum);
  if (schema.maximum !== undefined) assert.ok(value <= schema.maximum);
}
const secret = randomBytes(32).toString('base64url');
const authority = new IntegrationAuthority({ applications: [{ appId: 'docs-test', secretHash: createHash('sha256').update(secret).digest('hex'), origins: ['https://app.example'], permissions: [...new Set(endpoints.map(e => e.permission))] }] });
const handler = createIntegrationHttp(authority);
const server = http.createServer((req, res) => { void handler(req, res); });
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
try {
  let sessionId;
  for (const endpoint of endpoints) {
    const suffix = endpoint.path.replace('{sessionId}', sessionId || 'A'.repeat(43)).replace('{participantId}', 'customer').replace('{deviceId}', 'browser');
    check(Boolean(controlPath('/api/v1/integration' + suffix)), 'Actual control path ' + suffix);
    let body = endpoint.example;
    if (endpoint.id === 'authorizeDevice') {
      const { publicKey } = generateKeyPairSync('ed25519');
      body = { ...body, authenticationPublicKey: publicKey.export({ format: 'jwk' }).x, encryptionPublicKey: randomBytes(32).toString('base64url') };
    }
    if (body) validate(body, schemas[endpoint.body]);
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/v1/integration${suffix}`, { method: endpoint.method, headers: { Authorization: 'Bearer ' + secret, 'X-Muvlk-Application': 'docs-test', 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    assert.equal(response.status, endpoint.status, endpoint.id);
    const result = await response.json(); check(result.success === true, endpoint.id + ': response');
    validate(result.data, schemas[endpoint.response]); checks++;
    if (endpoint.id === 'createSession') sessionId = result.data.sessionId;
  }
} finally { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
await fs.mkdir('artifacts', { recursive: true });
await fs.writeFile('artifacts/phase5-docs-tests.json', JSON.stringify({ passed: true, checks, pages: pages.length, controlOperations: endpoints.length, exampleTypes: true, openapi: true, timestamp: new Date().toISOString() }, null, 2));
console.log(`PASS: ${checks} documentation checks; ${pages.length} guides, OpenAPI, compiled examples and ${endpoints.length} real HTTP control operations.`);
