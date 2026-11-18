export const docsVersion = 'SDK 0.2.0 / Control API v1';
export const navigation = [
  { group: 'Start building', pages: [
    ['overview', 'Overview', 'Choose the right Muvlk integration.'],
    ['getting-started', 'Getting started', 'Architecture, prerequisites and trust boundaries.'],
    ['quickstart', 'Quickstart', 'Register your website and connect an authorized encrypted conversation.'],
    ['authentication', 'Authentication', 'Accounts, application secrets and scoped device grants.'],
  ] },
  { group: 'Reference', pages: [
    ['api', 'REST API', 'Integration control endpoints, schemas and error responses.'],
    ['rooms', 'Rooms & embeds', 'The separate standard room API and legacy embed.'],
    ['sdk', 'TypeScript SDK', 'Actual exports, lifecycle, events and generated signatures.'],
    ['messaging', 'Messaging', 'Delivery, typing, presence, reactions and live edits.'],
    ['storage', 'Encrypted storage', 'Ephemeral, Local, External and Hybrid history.'],
    ['media', 'Voice, video & screens', 'Encrypted calls, controls, worker and browser requirements.'],
    ['attachments', 'Attachments', 'Approved live file transfers, progress and cancellation.'],
    ['recovery', 'Device recovery', 'Vaults, encrypted backups, key pinning and replacement.'],
  ] },
  { group: 'Trust & operation', pages: [
    ['isolated-interface', 'Isolated interface', 'Independently authenticated cross-origin text UI.'],
    ['security', 'Security & privacy', 'Three distinct security models and their limits.'],
    ['examples', 'Examples', 'Runnable local examples and checked TypeScript recipes.'],
    ['playground', 'Request builder', 'Prepare a backend request without sending credentials.'],
    ['deployment', 'Deployment', 'Configuration and operational release gates.'],
    ['troubleshooting', 'Troubleshooting & FAQ', 'Diagnose authorization, connectivity and history failures.'],
    ['changelog', 'Changelog', 'Local implementation versions and verification boundaries.'],
  ] },
];
export const pages = navigation.flatMap(group => group.pages.map(([slug, title, description]) => ({ slug, title, description, group: group.group, href: slug === 'overview' ? '/docs' : `/docs/${slug}` })));
export const legacyAnchors = { 'get-started': '/docs/getting-started', rooms: '/docs/rooms', api: '/docs/rooms', overview: '/docs/getting-started', authentication: '/docs/authentication', 'room-api': '/docs/rooms', embedding: '/docs/rooms#embedding', persistence: '/docs/rooms#archives', payments: '/docs/authentication#accounts-and-billing', 'live-tester': '/docs/playground', deployment: '/docs/deployment' };
