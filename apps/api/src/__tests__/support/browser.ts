import { existsSync } from 'node:fs';

import { chromium, type Browser, type BrowserContext, type Page } from 'playwright-core';

import { DASHBOARD_ORIGIN } from './sign-in';

/** Where a Chrome is found: the one named by the environment, a cloud session's, then the CI runner's. */
const CHROMES = [
  process.env['IMPERA_TEST_CHROME'],
  '/opt/pw-browsers/chromium',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
];

/** A real browser in which `DASHBOARD_ORIGIN` is the site served on `port`: cookies and origins are production's. */
export async function openBrowser(port: number): Promise<Browser> {
  const executablePath = CHROMES.find((path) => path !== undefined && existsSync(path));
  if (executablePath === undefined) {
    throw new Error('no Chrome on this machine: install it, or give its path in IMPERA_TEST_CHROME');
  }
  return chromium.launch({
    executablePath,
    args: [`--host-resolver-rules=MAP ${new URL(DASHBOARD_ORIGIN).host} 127.0.0.1:${String(port)}`],
  });
}

export const PHONE = { width: 390, height: 844 } as const;
export const DESKTOP = { width: 1440, height: 900 } as const;

/** A window signed in with the `cookie` header a test's sign-in returned; nobody signed in without one. */
export async function openWindow(
  browser: Browser,
  cookie: string | null,
  viewport: { readonly width: number; readonly height: number } = DESKTOP,
): Promise<BrowserContext> {
  const context = await browser.newContext({
    baseURL: DASHBOARD_ORIGIN,
    viewport,
    locale: 'fr-FR',
    timezoneId: 'Europe/Paris',
    reducedMotion: 'reduce',
    serviceWorkers: 'block',
  });
  if (cookie !== null) {
    await context.addCookies(
      cookie.split('; ').map((pair) => {
        const at = pair.indexOf('=');
        return { name: pair.slice(0, at), value: pair.slice(at + 1), url: DASHBOARD_ORIGIN };
      }),
    );
  }
  return context;
}

/** What went wrong in a page, as a person at the console would read it: exceptions, errors, refused requests. */
export function watchFaults(page: Page): string[] {
  const faults: string[] = [];
  page.on('pageerror', (error) => faults.push(`exception: ${error.message}`));
  page.on('console', (message) => {
    // A refused request is told by `response` below, with its address.
    if (message.type() === 'error' && !message.text().startsWith('Failed to load resource')) {
      faults.push(`console: ${message.text()}`);
    }
  });
  page.on('response', (response) => {
    if (response.status() >= 400) {
      const { pathname } = new URL(response.url());
      faults.push(`${String(response.status())} ${response.request().method()} ${pathname}`);
    }
  });
  return faults;
}
