# syntax=docker/dockerfile:1.7
# Dashboard image (ADR 0027, docs/runbooks/deploy.md): the built SPA served by nginx, which also forwards /v1 to
# the API so that the session cookie stays first-party (same origin, as the Vite proxy does in development).
# Build from the repository root: docker build -f apps/web/Dockerfile .
# Same Node as .nvmrc. Pinned by digest (security.md §5): the tag names it, the digest is what is pulled. Written in
# the FROM itself, never through an ARG, which Dependabot does not read (`scripts/check-repo.mjs` checks both).
FROM node:22.24.0-alpine3.24@sha256:c61d3350ca158f233d0089b94230c2225bbad04cf25d7c7b9f7dd1a113ff8a75 AS build
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH CI=1
RUN corepack enable
WORKDIR /repo
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc ./
# The pnpm store cache is shared by the api and web images, which compose builds at the same time: `locked` keeps
# one build at a time on it, and `--prefer-offline` fetches a tarball the store still lacks instead of failing.
RUN --mount=type=cache,id=pnpm,target=/pnpm/store,sharing=locked pnpm fetch
COPY . .
RUN --mount=type=cache,id=pnpm,target=/pnpm/store,sharing=locked \
    pnpm install --prefer-offline --frozen-lockfile --filter impera --filter "@impera/web..." --filter "@impera/extension..."
# The CRM's official address, from the deployment's configuration (ADR 0067, second amendement): the extension is built
# with it and granted that site alone, and the guide then drops its link step. Never written here nor in any file of the
# repository; empty, nothing changes. The extension's build refuses anything but https://<name>.
ARG EXTENSION_CRM_ORIGIN=""
# The CRM's own address: when both are given, the extension's build checks they name the same site.
ARG WEB_ORIGIN=""
# The commit the bundle is built from (OPS-18): the release its error reports carry, the API's own. `dev` when empty.
ARG RELEASE=""
RUN VITE_EXTENSION_CRM_ORIGIN="$EXTENSION_CRM_ORIGIN" VITE_RELEASE="$RELEASE" pnpm turbo run build --filter=@impera/web
# The extension the team downloads from the guide (/aide/extension, ADR 0067): built with the CRM, so both ship together.
# Its version beside it: the popup compares it with its own and says when a newer one is served (recette du 04/12, L11-02).
RUN EXTENSION_CRM_ORIGIN="$EXTENSION_CRM_ORIGIN" WEB_ORIGIN="$WEB_ORIGIN" pnpm --filter @impera/extension zip \
 && mkdir -p apps/web/dist/extension \
 && cp apps/extension/.output/impera.zip apps/web/dist/extension/impera.zip \
 && node -e "process.stdout.write(JSON.stringify({version: require('./apps/extension/package.json').version}))" \
    > apps/web/dist/extension/version.json

# nginx's own image, its stable branch: the unprivileged variant follows its security releases weeks late. The lines
# below are what that variant does: the pid and the temporary files under /tmp, and a config its user may render.
FROM nginx:1.31.0-alpine@sha256:2f07d83bf561b506400dc183b1b2003803e39efbd22451f848adaba14d28c7c7 AS runtime
RUN sed -i -e '/^user /d' -e 's,^pid .*,pid /tmp/nginx.pid;,' \
      -e '/^http {/a \    client_body_temp_path /tmp/client_temp;\n    proxy_temp_path /tmp/proxy_temp;\n    fastcgi_temp_path /tmp/fastcgi_temp;\n    uwsgi_temp_path /tmp/uwsgi_temp;\n    scgi_temp_path /tmp/scgi_temp;' \
      /etc/nginx/nginx.conf \
  && rm /etc/nginx/conf.d/default.conf \
  && chown -R nginx:nginx /etc/nginx/conf.d
# Where nginx forwards /v1: the API service on the deployment's private network.
ENV API_UPSTREAM=api:3000
# The media bucket's origin (S3_ENDPOINT), the only other one her phone talks to (CR-06 b); empty without a bucket.
ENV MEDIA_ORIGIN=""
COPY apps/web/nginx.conf.template /etc/nginx/templates/default.conf.template
COPY --from=build /repo/apps/web/dist /usr/share/nginx/html
USER nginx
EXPOSE 8080
HEALTHCHECK --interval=15s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:8080/healthz || exit 1
