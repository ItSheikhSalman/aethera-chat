# Base image uses a version tag for build convenience. BEFORE PRODUCTION DEPLOY,
# pin by digest: resolve with `docker buildx imagetools inspect coturn/coturn:4.6.2-alpine`
# and replace with coturn/coturn:4.6.2-alpine@sha256:<digest>.
# See MUVLK_SUPPLY_CHAIN_SECURITY.md §5.2.
FROM coturn/coturn:4.6.2-alpine

# Set non-root coturn user
USER coturn

EXPOSE 3478/tcp 3478/udp 5349/tcp 5349/udp
EXPOSE 49152-65535/udp

ENTRYPOINT ["turnserver"]
CMD ["-c", "/etc/coturn/turnserver.conf"]
