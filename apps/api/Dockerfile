# FreelanceOS API: one image for AWS App Runner / ECS, Render, Railway, Fly.io or any Docker host.
# Build from the repository root:   docker build -f apps/api/Dockerfile -t freelanceos-api .
FROM node:22-bookworm-slim AS build
RUN corepack enable
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages/shared/package.json packages/shared/
COPY apps/api/package.json apps/api/
RUN pnpm install --frozen-lockfile --filter @freelanceos/api... --config.ignore-scripts=false
COPY packages/shared packages/shared
COPY apps/api apps/api
RUN pnpm --filter @freelanceos/shared build \
 && pnpm --filter @freelanceos/api exec prisma generate \
 && pnpm --filter @freelanceos/api build

FROM node:22-bookworm-slim
# Chromium renders invoice, proposal and agreement PDFs; Noto covers ₹ and Indian scripts.
RUN apt-get update \
 && apt-get install -y --no-install-recommends chromium fonts-noto-core fonts-liberation ca-certificates tini \
 && rm -rf /var/lib/apt/lists/*
ENV NODE_ENV=production CHROMIUM_PATH=/usr/bin/chromium PORT=4000
WORKDIR /app
COPY --from=build --chown=node:node /app /app
USER node
WORKDIR /app/apps/api
EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||4000)+'/health/live').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
# RUN_MIGRATIONS=1 applies pending database migrations before starting (use it on one instance, or as a release step).
ENTRYPOINT ["/usr/bin/tini", "--"]
CMD ["sh", "-c", "if [ \"$RUN_MIGRATIONS\" = 1 ]; then node_modules/.bin/prisma migrate deploy; fi && exec node dist/main.js"]
