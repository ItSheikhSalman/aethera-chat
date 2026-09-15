import http from 'http';
import fs from 'fs';
import path from 'path';

const PORT = 8092;
const DIR = path.resolve('src/lib/crypto/production');

const MIME = {
  '.html': 'text/html',
  '.js': 'application/javascript',
  '.css': 'text/css',
};

const server = http.createServer((req, res) => {
  const safePath = req.url.split('?')[0];
  const filePath = path.join(DIR, safePath === '/' ? 'browser_test.html' : safePath);
  if (!fs.existsSync(filePath)) {
    res.writeHead(404);
    res.end('Not found');
    return;
  }
  const ext = path.extname(filePath);
  res.writeHead(200, {
    'Content-Type': MIME[ext] || 'application/octet-stream',
    'Access-Control-Allow-Origin': '*',
  });
  fs.createReadStream(filePath).pipe(res);
});

server.listen(PORT, () => {
  console.log(`Test server running at http://localhost:${PORT}/browser_test.html`);
});
