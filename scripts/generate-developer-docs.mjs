import fs from 'node:fs/promises';
import path from 'node:path';
import { pages } from '../src/lib/docs/navigation.mjs';
import { introductions, guideSources } from '../src/lib/docs/content.mjs';
import { endpoints, schemas, errors, openApi } from '../src/lib/docs/api-reference.mjs';

const root = path.resolve(import.meta.dirname, '..');
const read = async file => (await fs.readFile(path.join(root, file), 'utf8')).replace(/\r\n/g, '\n');
const guidesOnly = process.argv.includes('--guides-only');
const sourceRoutes = Object.fromEntries(Object.entries(guideSources).flatMap(([slug, files]) => files.map(file => [file, '/docs/' + slug])));
Object.assign(sourceRoutes, {
  'packages/sdk/README.md': '/docs/quickstart', 'packages/sdk/docs/PHASE4.md': '/docs/messaging',
  'packages/sdk/docs/DEVICE_IDENTITY.md': '/docs/recovery', 'packages/sdk/docs/ENCRYPTION.md': '/docs/security',
  'packages/sdk/docs/SECURITY_PRIVACY.md': '/docs/security', 'packages/sdk/docs/GHARWORK_EXAMPLE.md': '/docs/quickstart',
  'packages/sdk/docs/EXTERNAL_STORAGE_EXAMPLE.md': '/docs/storage', 'packages/isolated-interface/docs/API.md': '/docs/isolated-interface',
  'docs/INTEGRATION_PHASE1.md': '/docs/api',
});
function publicGuide(text, file) {
  return text.replace(/^\uFEFF?# .+\r?\n/, '').replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_all, label, href) => {
    if (/^(https?:|\/|#)/.test(href)) return `[${label}](${href})`;
    const target = path.posix.normalize(path.posix.join(path.posix.dirname(file), href.split('#')[0]));
    return sourceRoutes[target] ? `[${label}](${sourceRoutes[target]})` : label;
  }).trim();
}
const jsonCode = value => '```json\n' + JSON.stringify(value, null, 2) + '\n```';
let api = `## Backend-only control API

All paths below are relative to /api/v1/integration on the configured signaling service or Next forwarding origin. Every operation requires Authorization: Bearer APPLICATION_SECRET and X-Muvlk-Application: APP_ID. POST also requires Content-Type: application/json. Use an independent application secret or an integration-enabled console API key registered for the selected application. Ordinary unregistered room API keys do not authorize SDK control. No browser Origin or fetch-site/destination headers are accepted.

No query parameters are supported. GET/DELETE accept no body. All times are Unix milliseconds. Identifiers use 1-64 letters, digits, underscores or hyphens; session IDs are 43 base64url characters. Unknown fields, noncanonical keys, duplicate sensitive headers and invalid UTF-8 fail closed.

[Download OpenAPI 3.1](/docs/openapi.json). Its default server is https://muvlk.vercel.app; the existing signaling HTTP authority is https://muvlk.onrender.com. Configure MUVLK_CONTROL_ORIGIN on your backend to select the enabled authority paired with wss://muvlk.onrender.com/v1. A canonical URL does not enable integration or register an application. Examples below use synthetic schema values, not live credentials. Mutations require an explicit opt-in and an authorized application workflow; never run revocation examples against customer sessions as a test.

## Limits, expiry and errors

Bodies: 16 KiB. Body/forwarding deadline: ten seconds. Forwarded response limit: 64 KiB. Authority limits: global 1200, observed IP 120, app min(configured,240) requests per minute. Console-managed applications also share their account's SDK budget, capped at 240/minute. Public room API budgeting is separate. Next middleware adds a separate 120/minute budget. Shared proxy IPs share the authority IP budget. HTTP rate rejection returns 429, with Retry-After: 60 at the authority. These limits are process-local.

Sessions default to 3600 seconds (1-86400). Grants default to 300 seconds (1-600), capped by the session. No automatic refresh endpoint exists: authorize the same approved device again. Refresh closes the prior socket. Expired enrolled slots continue consuming capacity until revocation/session termination. Defaults: ten devices/session, 1024 total sessions, 128/app, 8192 tokens, 60-second terminal tombstones.

Application credentials last until configured expiry/revocation; sessions and token hashes exist only in RAM. Restart loses authority. A revoked application must also be disabled in the registry for restart persistence. The authenticated developer console registers SDK applications and integration-enabled keys; unauthenticated registration is not supported.

| HTTP status | Error code |
| --- | --- |
${Object.entries(errors).map(([s, c]) => `| ${s} | ${c} |`).join('\n')}

${jsonCode({ success: false, error: { code: 'invalid_credentials', message: 'Invalid application credentials.' } })}

502/503 are forwarding failures. 404 can mean disabled integration or a foreign session. 409 includes changed device keys, ended sessions and idempotency conflicts. Errors and responses are no-store. Never expose raw backend exceptions or log bearer tokens.
`;
const sessionExample = { appId: 'example-app', sessionId: 'A'.repeat(43), rendezvousId: 'muvlk-integration:v1:' + 'A'.repeat(43), state: 'active', createdAt: 2000000000000, expiresAt: 2000003600000, maxParticipants: 2, devices: [] };
const grantExample = { appId: 'example-app', sessionId: 'A'.repeat(43), participantId: 'customer', deviceId: 'browser', peerId: '0'.repeat(32), rendezvousId: sessionExample.rendezvousId, origin: 'https://app.example', token: 'B'.repeat(43), expiresAt: 2000000300000, sessionExpiresAt: sessionExample.expiresAt, operations: ['signaling:join', 'signaling:send'] };
for (const e of endpoints) {
  const pathParameters = [...e.path.matchAll(/\{(\w+)\}/g)].map(([, name]) => name);
  const pathSetup = pathParameters.map(name => `const ${name} = process.env.MUVLK_${name.replace(/([a-z])([A-Z])/g, '$1_$2').toUpperCase()};\nif (!${name}) throw new Error('Set ${name} from your authorized backend session mapping');\n`).join('');
  const requestPath = e.path.replace(/\{(\w+)\}/g, (_, name) => `' + encodeURIComponent(${name}) + '`);
  const response = e.response === 'Session' ? sessionExample : e.response === 'Grant' ? grantExample : e.response === 'Ended' ? { sessionId: sessionExample.sessionId, state: 'ended' } : { revoked: true };
  api += `\n## ${e.title}\n\n${e.method} /api/v1/integration${e.path}\n\nPermission: ${e.permission}. ${e.note}\n\nPath parameters: ${[...e.path.matchAll(/\{(\w+)\}/g)].map(x => x[1]).join(', ') || 'none'}. Query parameters: none.\n\n`;
  if (e.body) api += `Request schema (${e.body}):\n\n${jsonCode(schemas[e.body])}\n\nExample request body:\n\n${jsonCode(e.example)}\n\n`;
  const mutationGuard = e.method === 'GET' ? '' : "if (process.env.MUVLK_ALLOW_CONTROL_MUTATIONS !== '1') throw new Error('Explicitly authorize this operation in your selected environment first');\n";
  api += '```javascript\n' + `// Node.js backend only; credentials come from server-side configuration.\nconst origin = process.env.MUVLK_CONTROL_ORIGIN || 'https://muvlk.vercel.app';\nconst credential = process.env.MUVLK_API_KEY || process.env.MUVLK_APPLICATION_SECRET;\nif (!credential || !process.env.MUVLK_APP_ID) throw new Error('Registered application credentials required');\n${mutationGuard}${pathSetup}const response = await fetch(origin.replace(/\\/$/, '') + '/api/v1/integration${requestPath}', {\n  method: '${e.method}', redirect: 'error', signal: AbortSignal.timeout(10000),\n  headers: { Authorization: 'Bearer ' + credential,\n    'X-Muvlk-Application': process.env.MUVLK_APP_ID${e.body ? ", 'Content-Type': 'application/json'" : ''} },${e.body ? '\n  body: JSON.stringify(' + JSON.stringify(e.example) + '),' : ''}\n});\nconst result = await response.json();\nif (!response.ok || !result.success) throw new Error('Control request rejected');\n// Use result.data only inside your authorized backend response path.\n` + '```\n\n';
  api += `${e.status} response schema: {success:true,data:${e.response}}. All relevant common error responses above apply.\n\n${jsonCode({ success: true, data: response })}\n\n`;
}
api += '\n## Response schemas\n\n' + ['ApprovedDevice', 'Session', 'Grant', 'Revoked', 'Ended'].map(name => `### ${name}\n\n${jsonCode(schemas[name])}`).join('\n\n');

const content = {};
for (const page of pages) {
  let markdown = introductions[page.slug] || '';
  for (const file of guideSources[page.slug] || []) {
    const title = file === 'docs/DEVELOPER_QUICKSTART.md' ? 'Optional local SDK walkthrough' : file.includes('DEPLOYMENT') ? 'Deployment prerequisites' : file.includes('SECURITY') ? 'Detailed boundary requirements' : file.includes('storage-server') ? 'Reference database adapters' : null;
    markdown += '\n\n' + (title ? `## ${title}\n\n` : '') + publicGuide(await read(file), file) + '\n';
  }
  if (page.slug === 'api') markdown = api;
  if (['messaging', 'media', 'attachments'].includes(page.slug)) {
    const phase4 = await read('packages/sdk/docs/PHASE4.md');
    const title = { messaging: 'Live interactions and presence', media: 'Calls and screen sharing', attachments: 'Encrypted attachments' }[page.slug];
    const section = phase4.split('## ' + title)[1].split('\n## ')[0];
    markdown += '\n\n' + publicGuide(section, 'packages/sdk/docs/PHASE4.md');
  }
  content[page.slug] = { ...page, markdown: markdown.trim() };
}
for (const [title, file, language] of [
  ['Browser connection module', 'examples/developer-portal/client.ts', 'typescript'],
  ['Storage, media, attachment and recovery recipes', 'examples/developer-portal/features.ts', 'typescript'],
  ['React and Next.js client component', 'examples/developer-portal/BookingChat.tsx', 'tsx'],
]) {
  content.examples.markdown += `\n\n## ${title}\n\nSource: ${file}. Type-checked against the real SDK. Supply the documented authenticated backend callbacks.\n\n` + '```' + language + '\n' + (await read(file)).trim() + '\n```\n';
}
// Declarations come only from selected public modules, never arbitrary source.
const declarations = ['index', 'client', 'types', 'identity', 'vault', 'storageTypes', 'history', 'httpStorage', 'interactions', 'media', 'mediaTypes', 'attachments', 'attachmentTypes', 'recovery', 'validation'];
if (guidesOnly) {
  // Documentation-only edits preserve the existing built signatures, not rebuild them.
  const previous = JSON.parse(await read('src/lib/docs/generated.json')).sdk?.markdown || '';
  const start = previous.indexOf('\n\n## Generated signatures\n\n');
  const end = previous.indexOf('\n\n## Backend control client\n\n', start);
  if (start < 0 || end <= start) throw new Error('Existing generated SDK signatures are required for --guides-only.');
  const signatures = previous.slice(start, end);
  for (const name of declarations) {
    if (!signatures.includes(`\n### ${name} declarations\n`)) throw new Error('Incomplete existing SDK signatures: ' + name);
  }
  content.sdk.markdown += signatures;
} else {
  content.sdk.markdown += '\n\n## Generated signatures\n\nThese declarations are generated by the SDK TypeScript build. Import through @muvlk/sdk; internal hooks shown as type dependencies are not application entry points. Let MuvlkClient own its controllers and receive paths. Legacy V1 storage declarations do not implement the current V2 adapter.\n';
  for (const name of declarations) {
    const source = (await read(`packages/sdk/dist/types/${name}.d.ts`)).replace(/^\s*(?:#private;|private [^\n]+;)\r?\n/gm, '');
    content.sdk.markdown += `\n### ${name} declarations\n\n\`\`\`typescript\n${source.trim()}\n\`\`\`\n`;
  }
}
content.sdk.markdown += '\n\n## Backend control client\n\nImport MuvlkServer from @muvlk/sdk/server on your backend. Use the registered API key or an independent application secret; browser imports are rejected.\n\n```typescript\n' + (await read('packages/sdk/server/control.d.ts')).trim() + '\n```\n';
const outputs = {
  'src/lib/docs/generated.json': JSON.stringify(content, null, 2) + '\n',
  'public/docs/openapi.json': JSON.stringify(openApi(), null, 2) + '\n',
  'docs/DEVELOPER_API_REFERENCE.md': '# Developer API reference\n\nGenerated by scripts/generate-developer-docs.mjs from the endpoint model.\n\n' + api + '\n',
  'docs/DEVELOPER_SDK_REFERENCE.md': '# Developer SDK reference\n\nGenerated from the package guide and built declarations.\n\n' + content.sdk.markdown.trimEnd() + '\n',
};
for (const [file, body] of Object.entries(outputs)) {
  if (process.argv.includes('--check')) {
    if (await read(file) !== body) throw new Error('Stale generated documentation: ' + file);
  } else {
    await fs.mkdir(path.dirname(path.join(root, file)), { recursive: true });
    await fs.writeFile(path.join(root, file), body);
  }
}
console.log(`${process.argv.includes('--check') ? 'Verified' : 'Generated'} ${pages.length} public guides, ${guidesOnly ? 'preserved existing SDK declarations' : 'built SDK declarations'} and OpenAPI.`);
