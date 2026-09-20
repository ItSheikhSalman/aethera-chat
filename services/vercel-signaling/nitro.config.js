import { defineNitroConfig } from 'nitropack/config';

export default defineNitroConfig({
  compatibilityDate: '2026-09-20',
  experimental: {
    websocket: true,
  },
  features: {
    websocket: true,
  },
});
