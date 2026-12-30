# syntax=docker/dockerfile:1

# The output is the same for every processor, so this stage always runs on the builder's own.
FROM --platform=$BUILDPLATFORM node:26-slim AS build
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
# The same pnpm as everywhere else, from the packageManager field.
RUN npm install --global "$(node -p "require('./package.json').packageManager")"
COPY apps/cli/package.json apps/cli/
COPY apps/server/package.json apps/server/
COPY apps/web/package.json apps/web/
COPY packages/protocol/package.json packages/protocol/
RUN --mount=type=cache,id=pnpm-store,target=/root/.local/share/pnpm/store \
    pnpm install --frozen-lockfile --ignore-scripts
COPY . .
RUN pnpm --filter @drop/server --filter @drop/web build && mkdir /data

# The server is one file with everything in it, so this image has no node_modules.
# This stage runs no commands, so an image for another processor needs no emulator.
FROM node:26-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production \
    PORT=3000 \
    SITE_PATH=/app/site \
    DATABASE_PATH=/data/drop.sqlite
COPY --from=build /app/apps/server/dist/server.js ./server.js
COPY --from=build /app/apps/web/dist ./site
# A new volume takes its owner from this folder, so the server can write to it.
COPY --from=build --chown=node:node /data /data
USER node
EXPOSE 3000
# Last, because these change with every build and would throw away the layers after them.
ARG GIT_SHA=dev
ARG BUILT_AT=
ENV GIT_SHA=$GIT_SHA \
    BUILT_AT=$BUILT_AT
HEALTHCHECK --interval=10s --timeout=5s --start-period=10s --retries=3 \
  CMD ["node", "-e", "fetch(`http://localhost:${process.env.PORT}/api/health`).then(response => process.exit(response.ok ? 0 : 1), () => process.exit(1))"]
CMD ["node", "server.js"]
