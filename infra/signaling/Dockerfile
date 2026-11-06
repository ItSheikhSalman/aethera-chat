# Base image uses a version tag for build convenience. BEFORE PRODUCTION DEPLOY,
# pin by digest: resolve with `docker buildx imagetools inspect node:24.16.0-alpine`
# and replace both FROM lines with node:24.16.0-alpine@sha256:<digest>.
# See MUVLK_SUPPLY_CHAIN_SECURITY.md §5.2.
FROM node:24.16.0-alpine AS build
WORKDIR /app
COPY package.json package-lock.json* prepareBot.mjs ./
RUN npm ci --production
COPY . .

FROM node:24.16.0-alpine
WORKDIR /app
RUN addgroup -g 1001 -S muvlk && adduser -S muvlk -u 1001 -G muvlk
COPY --from=build --chown=muvlk:muvlk /app /app
USER muvlk
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget --no-verbose --tries=1 --spider http://localhost:8080/healthz || exit 1
CMD ["node", "server.js"]
