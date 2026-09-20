import { e as defineEventHandler } from '../_/nitro.mjs';
import 'node:crypto';
import 'node:http';
import 'node:https';
import 'node:events';
import 'node:buffer';
import 'node:fs';
import 'node:url';
import 'node:path';

const health = defineEventHandler(() => {
  return {
    status: "ok",
    service: "muvlk-nitro-signaling",
    version: "1.0.0",
    deployment: process.env.VERCEL_DEPLOYMENT_ID || "local",
    timestamp: Date.now()
  };
});

export { health as default };
//# sourceMappingURL=health.mjs.map
