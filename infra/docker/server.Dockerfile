# One image for both server runtimes. The command picks the runtime:
#   node apps/server/dist/main.api.js      REST API and webhook ingress
# Build from the repository root: docker build -f infra/docker/server.Dockerfile .
FROM node:24-bookworm-slim
# Corepack reads the pnpm version from package.json; never stop to ask before downloading it.
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0
RUN corepack enable
WORKDIR /repo

# Dependencies first, so this layer is reused until a package.json or the lockfile changes.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages/contracts/package.json packages/contracts/
COPY apps/server/package.json apps/server/
RUN pnpm install --frozen-lockfile --filter "@chatwave/server..."

COPY packages/contracts packages/contracts
COPY apps/server apps/server
RUN pnpm --filter @chatwave/contracts build && pnpm --filter @chatwave/server build

ENV NODE_ENV=production
WORKDIR /repo/apps/server
EXPOSE 4000
USER node
CMD ["node", "dist/main.api.js"]
