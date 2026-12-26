// Impera's service worker (CR-01, ADR 0042 § 8): the app opens without a network, and nothing else.
//
// What it keeps: the page itself (index.html, under '/') and Vite's hashed files under /assets/, nothing more.
// What it never keeps: anything under /v1/ (conversations, fans, sales, money, the session), which goes to the
// network untouched; no IndexedDB either. Since it only holds the app's own files, its cache carries nothing of an
// account, and the page empties it at every sign-out and on any 401 (src/pwa/device.ts).
//
// Screens are downloaded on demand (src/router.tsx), so a new version also copies every file of its build, a few at a
// time: the app opens any screen without a network, and a page left open across a deployment still finds its own
// screens, which the server no longer has. The files of the version before are kept for a page still running it.
//
// Updates: a new version installs in the background and waits. The page offers « Mettre à jour » and only then asks
// it to take over (message 'apply-update'): never a reload forced on someone in the middle of a shift.
//
// Served from the root with `Cache-Control: no-cache` (nginx.conf.template, `location /`), never under /assets/,
// so the browser always sees a new version. The build stamps VERSION with a digest of the bundle (vite.config.ts),
// so each deployment that changes the code brings a new worker; bump the base when this file changes.

const VERSION = 'v7';
/** Every script and stylesheet of this build, written by it (vite.config.ts): empty in the source. */
const FILES = [];
const SHELL = `impera-shell-${VERSION}`;
const ASSETS = `impera-assets-${VERSION}`;
/** Hashed files kept beside the build's own (fonts, images): the oldest go first. */
const MAX_OTHER_ASSETS = 120;
/** Files of the build fetched at once: the screen being opened keeps the rest of the connection. */
const FETCHED_AT_ONCE = 4;
/** The prefixes of this app's copies: before the rename they were `nirvana-*`, still dropped (ADR 0062). */
const PREFIXES = ['impera-', 'nirvana-']; // ADR 0062
const SHELL_FILES = [
  '/',
  '/appearance.js',
  '/favicon.svg',
  '/impera-mark.svg',
  '/manifest.webmanifest',
  '/icons/icon-192.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(SHELL);
      await cache.addAll(SHELL_FILES);
      await keepFiles();
    })(),
  );
});

/** Copies the build's files not kept yet. */
const keepFiles = async () => fill(await caches.open(ASSETS), FILES);

/** Copies the files a cache lacks. One that fails is left to the next request: it never stops the install. */
async function fill(cache, paths) {
  const waiting = [...paths];
  const next = async () => {
    for (let path = waiting.shift(); path !== undefined; path = waiting.shift()) {
      try {
        if (!(await cache.match(path))) await cache.add(path);
      } catch {
        // Offline, or storage full: the fetch handler keeps the file when it is asked for.
      }
    }
  };
  await Promise.all(Array.from({ length: FETCHED_AT_ONCE }, next));
}

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      // The last files copy before this one stays: another window may still be running that version.
      const previous = keys.filter((key) => key.startsWith('impera-assets-') && key !== ASSETS).pop();
      await Promise.all(
        keys
          .filter((key) => PREFIXES.some((prefix) => key.startsWith(prefix)))
          .filter((key) => key !== SHELL && key !== ASSETS && key !== previous)
          .map((key) => caches.delete(key)),
      );
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'apply-update') self.skipWaiting();
  // The page empties every copy at sign-out (src/pwa/device.ts): signed in again, it asks for the files back.
  if (event.data && event.data.type === 'keep-files') event.waitUntil(keepAll());
});

/** The page first: without it the app does not open without a network, whatever else is kept. */
async function keepAll() {
  await fill(await caches.open(SHELL), SHELL_FILES);
  await keepFiles();
}

// Web Push (CR-01 lot b). The server sends `{ title, body, url, tag, silent, badge }` and never a fan's name nor a message
// (ADR 0020): what rings on a locked screen is read by anyone near the phone.
self.addEventListener('push', (event) => {
  const message = readPush(event.data);
  event.waitUntil(
    Promise.all([
      self.registration.showNotification(message.title, {
        body: message.body,
        tag: message.tag,
        silent: message.silent,
        // One that rings rings again over the banner it replaces; a silent one updates it without a sound.
        renotify: message.tag !== undefined && !message.silent,
        icon: '/icons/icon-192.png',
        badge: '/icons/badge-96.png',
        lang: 'fr',
        data: { url: message.url },
      }),
      countOnIcon(message.count),
    ]),
  );
});

/** The number on the app's icon, where the phone has one; without a count, the icon keeps its own. */
async function countOnIcon(count) {
  if (count === undefined || !navigator.setAppBadge) return;
  try {
    await (count === 0 ? navigator.clearAppBadge() : navigator.setAppBadge(count));
  } catch {
    // The notification matters, not its number.
  }
}

/** A message as the server sends it; anything else still rings, as plain « Impera ». */
function readPush(data) {
  let value = {};
  try {
    value = data ? data.json() : {};
  } catch {
    value = {};
  }
  const text = (field, max) => (typeof value[field] === 'string' ? value[field].slice(0, max) : undefined);
  return {
    title: text('title', 80) || 'Impera',
    body: text('body', 180),
    tag: text('tag', 64),
    url: safePath(value.url),
    silent: value.silent === true,
    count: Number.isInteger(value.badge) && value.badge >= 0 ? value.badge : undefined,
  };
}

/** Only a path of this app opens: never another site, whatever the message says. */
function safePath(url) {
  if (typeof url !== 'string' || !url.startsWith('/') || url.startsWith('//') || url.includes('\\'))
    return '/';
  return url;
}

// A touch on the notification brings the app forward on its page, or opens it. An open app moves there itself
// (src/pwa/notificationOpen.ts): no reload, so a message being written is not lost. Loading the page is only the
// fallback, when no window answers within a moment (sign-in screen, an older version of the page).
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const path = safePath(event.notification.data && event.notification.data.url);
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const open = windows.find((client) => new URL(client.url).origin === self.location.origin);
      if (!open) {
        await self.clients.openWindow(path);
        return;
      }
      await open.focus().catch(() => undefined);
      if (await movedItself(open, path)) return;
      // Refused on a window this worker does not control: it stays where it is, brought forward.
      if ('navigate' in open) await open.navigate(path).catch(() => undefined);
    })(),
  );
});

/** Whether the window moved to `path` itself: it answers on the port within ANSWER_MS. */
const ANSWER_MS = 1500;
function movedItself(client, path) {
  return new Promise((resolve) => {
    const channel = new MessageChannel();
    const settle = (moved) => {
      clearTimeout(timer);
      channel.port1.close();
      resolve(moved);
    };
    const timer = setTimeout(() => settle(false), ANSWER_MS);
    channel.port1.onmessage = () => settle(true);
    client.postMessage({ type: 'open', path }, [channel.port2]);
  });
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  // The API is never cached, never answered from here: the network or nothing.
  if (url.pathname === '/v1' || url.pathname.startsWith('/v1/')) return;
  // A text file, not a page of the app: kept as the page, it would open in its place offline.
  if (url.pathname === '/licences.txt') return;
  if (request.mode === 'navigate') {
    event.respondWith(page(request));
    return;
  }
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(asset(request));
    return;
  }
  if (SHELL_FILES.includes(url.pathname)) event.respondWith(shellFile(request, url.pathname));
});

/** The page: the network first (a deployment shows at once), the last copy when the network is gone. */
async function page(request) {
  try {
    const response = await fetch(request);
    // Every path of the app answers the same index.html (nginx `try_files … /index.html`).
    if (response.ok && response.type === 'basic') {
      const cache = await caches.open(SHELL);
      await cache.put('/', response.clone());
    }
    return response;
  } catch (error) {
    const cached = await caches.match('/', { cacheName: SHELL });
    if (cached) return cached;
    throw error;
  }
}

/** A hashed file never changes: the copy first, else the network, kept for next time. */
async function asset(request) {
  const cache = await caches.open(ASSETS);
  // The version before may hold it: its files are gone from the server.
  const cached = (await cache.match(request)) ?? (await caches.match(request));
  if (cached) return cached;
  const response = await fetch(request);
  if (response.ok && response.type === 'basic') {
    await cache.put(request, response.clone());
    const others = (await cache.keys()).filter((key) => !FILES.includes(new URL(key.url).pathname));
    const extra = others.slice(0, Math.max(0, others.length - MAX_OTHER_ASSETS));
    await Promise.all(extra.map((key) => cache.delete(key)));
  }
  return response;
}

/** The few unhashed files of the shell: the network first, the copy offline. */
async function shellFile(request, path) {
  try {
    const response = await fetch(request);
    if (response.ok && response.type === 'basic') {
      const cache = await caches.open(SHELL);
      await cache.put(path, response.clone());
    }
    return response;
  } catch (error) {
    const cached = await caches.match(path, { cacheName: SHELL });
    if (cached) return cached;
    throw error;
  }
}
