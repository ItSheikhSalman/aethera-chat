FROM node:24-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY . .
ENV NODE_ENV=production WHATSAPP_HOST=0.0.0.0 WHATSAPP_PORT=3001 MUVLK_BOT_STATE_DIR=/state MUVLK_BOT_SETTINGS_FILE=/state/settings.json WHATSAPP_AUTH_DIR=/state/auth_session
EXPOSE 3001
CMD ["node", "server.mjs"]
