import next from 'next';
import http from 'node:http';
const port = Number(process.env.TEST_PAYMENT_PORT || 3035);
const app = next({ dev: true, hostname: '127.0.0.1', port });
await app.prepare();
const server = http.createServer(app.getRequestHandler());
server.listen(port, '127.0.0.1', () => console.log('Isolated payment test server ready.'));
process.on('SIGTERM', () => server.close(() => app.close().then(() => process.exit(0))));
