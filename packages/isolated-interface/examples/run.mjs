import { startDemo } from './server.mjs';
const demo = await startDemo();
console.log(`Loopback-only mock application: ${demo.parentOrigin}`);
console.log(`Independent mock Muvlk login: ${demo.isolatedOrigin}/demo-auth`);
const close = () => demo.close().then(() => process.exit(0)); process.on('SIGINT', close); process.on('SIGTERM', close);
