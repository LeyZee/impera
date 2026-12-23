import { existsSync, readFileSync, statSync } from 'node:fs';
import { createServer, request, type Server as HttpServer } from 'node:http';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

/** The dashboard as it is built for production (`apps/web/dist`). */
const DIST = fileURLToPath(new URL('../../../../web/dist', import.meta.url));
const NGINX = fileURLToPath(new URL('../../../../web/nginx.conf.template', import.meta.url));

const TYPES: Readonly<Record<string, string>> = {
  '.css': 'text/css',
  '.html': 'text/html; charset=utf-8',
  '.ico': 'image/x-icon',
  '.js': 'text/javascript',
  '.json': 'application/json',
  '.mp3': 'audio/mpeg',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.webmanifest': 'application/manifest+json',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
};

/** The policy production's nginx serves the pages with, so that a script or a font it would block fails here too. */
function contentSecurityPolicy(): string {
  const found = /add_header Content-Security-Policy "(?<policy>[^"]+)"/u.exec(readFileSync(NGINX, 'utf8'));
  const policy = found?.groups?.['policy'];
  if (policy === undefined) throw new Error('nginx.conf.template serves no Content-Security-Policy');
  return policy.replace('${MEDIA_ORIGIN}', '');
}

export interface DashboardSite {
  readonly port: number;
  close(): Promise<void>;
}

/** What nginx does in production: the built pages, any other address the app's page, and `/v1` forwarded to the API. */
export async function serveDashboard(apiUrl: string): Promise<DashboardSite> {
  if (!existsSync(join(DIST, 'index.html'))) {
    throw new Error('apps/web/dist is missing: `pnpm test:e2e` builds it, or run `pnpm build` first');
  }
  const policy = contentSecurityPolicy();
  const site: HttpServer = createServer((incoming, outgoing) => {
    const url = incoming.url ?? '/';
    if (url.startsWith('/v1/')) {
      const forwarded = request(
        new URL(url, apiUrl),
        { method: incoming.method, headers: incoming.headers },
        (answer) => {
          outgoing.writeHead(answer.statusCode ?? 502, answer.headers);
          answer.pipe(outgoing);
        },
      );
      forwarded.on('error', () => outgoing.writeHead(502).end());
      incoming.pipe(forwarded);
      return;
    }
    const asked = join(DIST, normalize(decodeURIComponent(new URL(url, 'http://site').pathname)));
    const file =
      asked.startsWith(DIST) && existsSync(asked) && statSync(asked).isFile()
        ? asked
        : join(DIST, 'index.html');
    outgoing.writeHead(200, {
      'content-type': TYPES[extname(file)] ?? 'application/octet-stream',
      'content-security-policy': policy,
    });
    outgoing.end(readFileSync(file));
  });
  await new Promise<void>((resolve) => site.listen(0, '127.0.0.1', resolve));
  const address = site.address();
  if (address === null || typeof address === 'string') throw new Error('the site has no port');
  return {
    port: address.port,
    close: () =>
      new Promise((resolve) => {
        site.closeAllConnections();
        site.close(() => {
          resolve();
        });
      }),
  };
}
