# Multi-stage: `runner` serves Next.js, `worker` runs pg-boss. One dependency
# tree, two entrypoints — the worker shares lib/ with the app by construction,
# so a job and a request handler can never drift apart on an invariant.

FROM node:22-bookworm-slim AS base
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH
RUN corepack enable
WORKDIR /app

FROM base AS deps
COPY package.json pnpm-lock.yaml ./
RUN --mount=type=cache,id=pnpm,target=/pnpm/store pnpm install --frozen-lockfile

FROM base AS build
COPY --from=deps /app/node_modules ./node_modules
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
# The build must not need a database. Any env read at module scope would break
# this line, which is the point of keeping env() lazy.
RUN pnpm build

FROM base AS runner
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1
RUN groupadd -r sakshya && useradd -r -g sakshya sakshya \
 && mkdir -p /app/.sakshya && chown -R sakshya:sakshya /app
COPY --from=build --chown=sakshya:sakshya /app/.next/standalone ./
COPY --from=build --chown=sakshya:sakshya /app/.next/static ./.next/static
COPY --from=build --chown=sakshya:sakshya /app/public ./public
USER sakshya
EXPOSE 3000
ENV PORT=3000 HOSTNAME=0.0.0.0
CMD ["node", "server.js"]

FROM base AS worker
ENV NODE_ENV=production
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN mkdir -p /app/.sakshya
EXPOSE 8080
# node directly, not `pnpm exec`: corepack resolves pnpm from the network on
# first use, and this container has none. tsx is already in node_modules and
# honours the tsconfig path aliases.
CMD ["node", "--import", "tsx", "worker/index.ts"]
