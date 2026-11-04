// The public signaling listener never mounts a bot control server. Keep the
// established /health alias generic; /healthz and /v1 belong to signaling.
export function createBotRoutes() {
  return async (req, res) => {
    if (req.url === '/health' && req.method === 'GET') {
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
      res.end(JSON.stringify({ status: 'ok' })); return true;
    }
    return false;
  };
}
