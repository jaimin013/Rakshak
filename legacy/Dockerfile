# syntax=docker/dockerfile:1

# RAKSHAK production image.
#
# The optional storage drivers (pg, minio) are installed HERE rather than being
# declared in package.json. That keeps a plain `npm install` lean and lets the
# application run on its local vault tier with no services at all, while this
# image — which ships alongside Postgres and MinIO — gets the real drivers.

FROM node:20-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
# Optional primary-tier drivers, present only in this image.
RUN npm install --no-save pg@^8.13.0 minio@^8.0.0

FROM node:20-alpine AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run build

FROM node:20-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1

RUN addgroup --system --gid 1001 nodejs \
 && adduser --system --uid 1001 rakshak

COPY --from=builder /app/public ./public
COPY --from=builder /app/.next ./.next
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/package.json ./package.json

# The signing key and local vault live here; mount a volume to persist them.
RUN mkdir -p /app/.rakshak && chown -R rakshak:nodejs /app/.rakshak

USER rakshak
EXPOSE 3000
ENV PORT=3000 HOSTNAME=0.0.0.0

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/api/status').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["npm", "run", "start"]
