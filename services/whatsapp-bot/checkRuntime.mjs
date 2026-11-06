// Import checks only: no socket, database connection or session is opened.
try {
  await import('./ownerController.mjs');
  await import('./connection.mjs');
  await import('./runtime.mjs');
  console.log('[Muvlk build] WhatsApp runtime imports verified.');
} catch (error) {
  const code = ['ERR_MODULE_NOT_FOUND', 'MODULE_NOT_FOUND', 'ERR_DLOPEN_FAILED'].includes(error.code) ? error.code : 'RUNTIME_IMPORT_FAILED';
  const packages = ['@whiskeysockets/baileys', 'pg', 'pino', 'qrcode', 'sharp', 'whatsapp-rust-bridge'];
  const dependency = packages.find(name => String(error.message).includes(name)) || 'runtime';
  console.error('[Muvlk build] ' + code + ': ' + dependency);
  process.exitCode = ['ERR_MODULE_NOT_FOUND', 'MODULE_NOT_FOUND'].includes(code) ? 2 : 1;
}
