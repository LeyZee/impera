# syntax=docker/dockerfile:1.7
# API and worker image (ADR 0027, docs/runbooks/deploy.md): one image, two commands.
#   API:    node dist/index.js   (default)
#   Worker: node dist/worker.js
# Build from the repository root: docker build -f apps/api/Dockerfile .
# Same Node as .nvmrc. Pinned by digest (security.md §5): the tag names it, the digest is what is pulled. Written in
# the FROM itself, never through an ARG, which Dependabot does not read (`scripts/check-repo.mjs` checks both).
FROM node:22.24.0-alpine3.24@sha256:c61d3350ca158f233d0089b94230c2225bbad04cf25d7c7b9f7dd1a113ff8a75 AS node

FROM node AS build
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH CI=1
RUN corepack enable
WORKDIR /repo
# Dependencies first, from the lockfile alone: this layer survives source changes.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc ./
# The pnpm store cache is shared by the api and web images, which compose builds at the same time: `locked` keeps
# one build at a time on it, and `--prefer-offline` fetches a tarball the store still lacks instead of failing.
RUN --mount=type=cache,id=pnpm,target=/pnpm/store,sharing=locked pnpm fetch
COPY . .
RUN --mount=type=cache,id=pnpm,target=/pnpm/store,sharing=locked \
    pnpm install --prefer-offline --frozen-lockfile --filter impera --filter "@impera/api..."
RUN pnpm turbo run build --filter=@impera/api
# Then the API's production dependencies alone, from the same lockfile: the workspace packages are bundled in dist
# (tsup.config.ts), so they are dev dependencies and stay out, with the build tools.
RUN --mount=type=cache,id=pnpm,target=/pnpm/store,sharing=locked \
    rm -rf node_modules apps/*/node_modules packages/*/node_modules \
    && pnpm install --prefer-offline --frozen-lockfile --prod --ignore-scripts --filter @impera/api

FROM node AS runtime
# ffmpeg/ffprobe read the fans' videos and voice notes (module media); tini forwards SIGTERM and reaps them.
# The script cards' PNGs are drawn by rsvg-convert (SC-01 lot b): Alpine's ffmpeg has no librsvg decoder. The build
# draws one SVG here, so it fails rather than production.
RUN apk add --no-cache ffmpeg rsvg-convert tini \
  && echo '<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"><rect width="8" height="8"/></svg>' \
    | rsvg-convert --format png > /dev/null \
  && mkdir -p /data/training && chown node:node /data/training
# HOST: the container's own interface, which only the deployment's private network reaches (no published port).
ENV NODE_ENV=production PORT=3000 HOST=0.0.0.0 IMPERA_TRAINING_DIR=/data/training
# The layout mirrors the repository: the bundled code reads `../migrations` (packages/db), `../prompts`
# (packages/llm), `../src/modules/invoicing/infra/fonts` (the invoices' fonts, EQ-06 lot 4), `../src/modules/scripts/infra/fonts`
# (the script cards' fonts, SC-01 lot b) and `../../../personas`
# relative to dist.
WORKDIR /app/apps/api
COPY --from=build /repo/node_modules /app/node_modules
COPY --from=build /repo/apps/api/package.json ./package.json
COPY --from=build /repo/apps/api/node_modules ./node_modules
COPY --from=build /repo/apps/api/dist ./dist
COPY --from=build /repo/packages/db/migrations ./migrations
COPY --from=build /repo/packages/llm/prompts ./prompts
COPY --from=build /repo/apps/api/src/modules/invoicing/infra/fonts ./src/modules/invoicing/infra/fonts
COPY --from=build /repo/apps/api/src/modules/scripts/infra/fonts ./src/modules/scripts/infra/fonts
COPY --from=build /repo/personas/demo /app/personas/demo
USER node
VOLUME /data/training
EXPOSE 3000
# Liveness only: /ready also checks the migrations and the worker, Coolify reads it separately.
HEALTHCHECK --interval=15s --timeout=3s --start-period=20s --retries=3 \
  CMD wget -q -O /dev/null "http://127.0.0.1:${PORT}/health" || exit 1
ENTRYPOINT ["/sbin/tini", "--"]
CMD ["node", "dist/index.js"]
