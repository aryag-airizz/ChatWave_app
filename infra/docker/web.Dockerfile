# Build from the repository root: docker build -f infra/docker/web.Dockerfile --build-arg API_URL=http://api:4000 .
FROM node:24-bookworm-slim
# Corepack reads the pnpm version from package.json; never stop to ask before downloading it.
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0
RUN corepack enable
WORKDIR /repo

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages/contracts/package.json packages/contracts/
COPY apps/web/package.json apps/web/
RUN pnpm install --frozen-lockfile --filter "@chatwave/web..."

COPY packages/contracts packages/contracts
COPY apps/web apps/web

# The /api proxy target is fixed when the app is built, so it is a build argument.
ARG API_URL=http://api:4000
ENV API_URL=$API_URL NEXT_TELEMETRY_DISABLED=1
RUN pnpm --filter @chatwave/contracts build && pnpm --filter @chatwave/web build

ENV NODE_ENV=production
WORKDIR /repo/apps/web
EXPOSE 3000
USER node
CMD ["node_modules/.bin/next", "start", "-p", "3000"]
