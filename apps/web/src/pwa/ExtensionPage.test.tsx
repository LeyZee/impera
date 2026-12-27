// @vitest-environment jsdom
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router';
import { cleanup, render, screen } from '@testing-library/react';
import type { JSX } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ExtensionPage } from './ExtensionPage';
import { browserOf, EXTENSION_ZIP, servesZip } from './extension';

const CHROME =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36';
const EDGE = `${CHROME} Edg/142.0.0.0`;
const IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 Version/19.0 Mobile/15E148 Safari/604.1';

/** The CRM's answer for the extension's file: the zip, or the page a server answers for what it does not have. */
function serves(zip: boolean): void {
  vi.stubGlobal(
    'fetch',
    vi.fn(() =>
      Promise.resolve(
        new Response(null, {
          status: 200,
          headers: { 'content-type': zip ? 'application/zip' : 'text/html' },
        }),
      ),
    ),
  );
}

beforeEach(() => {
  vi.stubGlobal('scrollTo', vi.fn());
  serves(true);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('browserOf', () => {
  it.each([
    [CHROME, 'chrome'],
    [EDGE, 'edge'],
    [IPHONE, 'other'],
    ['Mozilla/5.0 (Linux; Android 16) AppleWebKit/537.36 Chrome/142.0 Mobile Safari/537.36', 'other'],
  ])('reads the browser', (agent, browser) => {
    expect(browserOf(agent)).toBe(browser);
  });
});

describe('servesZip', () => {
  it.each([
    ['application/zip', true],
    ['application/x-zip-compressed', true],
    // Some servers serve a .zip as bytes.
    ['application/octet-stream', true],
    ['Application/Zip; charset=binary', true],
    // A server's own page for a file it does not have, or an API's answer: never the file.
    ['text/html', false],
    ['text/html; charset=utf-8', false],
    ['application/json', false],
    [null, false],
  ])('reads %s', (type, served) => {
    expect(servesZip(type)).toBe(served);
  });
});

/** The page in a router, as the app draws it: its way back is a link. */
async function renderPage(page: JSX.Element): Promise<void> {
  const root = createRootRoute();
  const route = createRoute({ getParentRoute: () => root, path: '/aide/extension', component: () => page });
  const router = createRouter({
    routeTree: root.addChildren([route]),
    history: createMemoryHistory({ initialEntries: ['/aide/extension'] }),
  });
  render(<RouterProvider router={router} />);
  await screen.findByRole('heading', { name: 'Installer l’extension' });
}

async function renderAs(userAgent: string, watches = true): Promise<void> {
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(userAgent);
  await renderPage(<ExtensionPage watches={watches} security="/moi/compte" />);
}

describe('ExtensionPage', () => {
  it('offers the file of the extension', async () => {
    await renderAs(CHROME);
    expect((await screen.findByRole('link', { name: 'Télécharger l’extension' })).getAttribute('href')).toBe(
      EXTENSION_ZIP,
    );
  });

  // V-CHA, recette du 16/11: a link to a file that is not served downloads an error page.
  it('offers no download when this CRM does not serve the file', async () => {
    serves(false);
    await renderAs(CHROME);
    expect(await screen.findByText(/le fichier n’est pas servi/u)).toBeDefined();
    expect(screen.queryByRole('link', { name: 'Télécharger l’extension' })).toBeNull();
  });

  it('puts the steps of the browser that opens the page first', async () => {
    await renderAs(EDGE);
    expect(screen.getByRole('heading', { name: 'Dans Edge' })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Dans Chrome' })).toBeNull();
    // The other browser's wait folded.
    expect(screen.getByText('Dans Chrome').closest('details')?.open).toBe(false);
    expect(screen.getByText(/edge:\/\/extensions/u)).toBeTruthy();
  });

  it('sends a phone to the computer', async () => {
    await renderAs(IPHONE);
    expect(screen.getByText(/marche sur ordinateur/u)).toBeTruthy();
  });

  // Recette du 16/11, EXT-06: the copilot exists, nothing is announced as coming.
  it('says what the extension does today, the copilot on Reveal included', async () => {
    await renderAs(CHROME);
    expect(screen.queryByText(/Bientôt/u)).toBeNull();
    const offers = screen.getAllByRole('listitem').map((item) => item.querySelector('strong')?.textContent);
    expect(offers).toContain('Tes raccourcis');
    expect(offers).toContain('Le copilote sur Reveal');
    expect(offers).toContain('La veille Instagram');
    expect(screen.getByText('Ouvrir le copilote sur Reveal')).toBeDefined();
    expect(screen.getByText(/Trois touches : A copie le brouillon pour Reveal/u)).toBeDefined();
  });

  it('keeps the trend watch for those who do it', async () => {
    await renderAs(CHROME, false);
    expect(screen.queryByText(/veille Instagram/u)).toBeNull();
    expect(screen.getAllByText('Le copilote sur Reveal').length).toBeGreaterThan(0);
  });

  // Recette navigation du 27/11, CH-01: one « Relier l’extension », its parts in the order he makes them, the same word
  // as the welcome's and Sécurité's; the copilot no longer explains it a second time.
  it('links the extension in one step: this CRM, then his account, nothing to type', async () => {
    await renderAs(CHROME);
    const steps = screen.getByRole('heading', { name: 'Relier l’extension' }).closest('section');
    expect(steps).not.toBeNull();
    const crm = screen.getByRole('link', { name: 'Relier l’extension à ce CRM' });
    expect(crm.getAttribute('href')).toBe('/extension/lier');
    expect(screen.getByRole('link', { name: 'Ouvrir Compte' }).getAttribute('href')).toBe('/moi/compte');
    expect(screen.getByText(/dans Compte, « Relier l’extension », puis « Copier le code »/u)).toBeDefined();
    expect(screen.getByText(/colle le code dans la carte « Copilote »/u)).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Copier l’adresse' })).toBeNull();
    // Once, not inside each browser's steps nor again under the copilot.
    expect(screen.getAllByRole('link', { name: 'Relier l’extension à ce CRM' })).toHaveLength(1);
    expect(screen.queryByText(/Relie l’extension une fois/u)).toBeNull();
  });

  // ADR 0067, second amendement: the extension this CRM built knows its address; only his account is left to link.
  it('drops the CRM part when the served extension was built for this CRM', async () => {
    vi.stubEnv('VITE_EXTENSION_CRM_ORIGIN', window.location.origin);
    await renderAs(CHROME);
    expect(screen.queryByRole('link', { name: 'Relier l’extension à ce CRM' })).toBeNull();
    expect(screen.getAllByText('Clique sur l’icône Impera : elle affiche ton nom.')).toHaveLength(2);
    expect(screen.getByRole('link', { name: 'Ouvrir Compte' })).toBeDefined();
  });

  it('keeps the CRM part when the extension was built for another address', async () => {
    vi.stubEnv('VITE_EXTENSION_CRM_ORIGIN', 'https://autre.exemple.fr');
    await renderAs(CHROME);
    expect(screen.getAllByRole('link', { name: 'Relier l’extension à ce CRM' })).toHaveLength(1);
    expect(screen.queryByText('Clique sur l’icône Impera : elle affiche ton nom.')).toBeNull();
  });

  // The extension of the version deployed off main (28/11) still reads an old address: this one, to carry over.
  it('gives this CRM’s address to copy for an extension that reads an old one, in the popup’s words', async () => {
    await renderAs(CHROME);
    const panel = screen.getByText('Elle dit « Le CRM ne répond pas »').closest('details');
    expect(panel?.textContent).toContain(window.location.origin);
    expect(panel?.textContent).toMatch(
      /«\s*Changer l’adresse\s*».*«\s*Adresse du CRM\s*».*«\s*Enregistrer\s*»/su,
    );
    expect(screen.getByRole('button', { name: 'Copier l’adresse d’Impera', hidden: true })).toBeDefined();
  });

  it('says « Adresse copiée » for a moment once the address is copied', async () => {
    const writeText = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    await renderAs(CHROME);
    screen.getByRole('button', { name: 'Copier l’adresse d’Impera', hidden: true }).click();
    expect(await screen.findByRole('button', { name: 'Adresse copiée', hidden: true })).toBeDefined();
    expect(writeText).toHaveBeenCalledWith(window.location.origin);
  });

  it('anchors the download and the copilot for the pages that link to them', async () => {
    await renderAs(CHROME);
    expect(document.getElementById('telecharger-extension')).not.toBeNull();
    expect(document.getElementById('activer-copilote')?.textContent).toContain('Ouvrir le copilote');
  });

  it('opens the folded part an address leads to: the popup’s « Nouvelle version »', async () => {
    window.location.hash = '#nouvelle-version';
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    await renderAs(CHROME);
    expect(document.getElementById('nouvelle-version')?.closest('details')?.open).toBe(true);
    expect(document.getElementById('activer-copilote')?.closest('details')?.open).toBe(false);
    expect(scroll).toHaveBeenCalled();
    window.location.hash = '';
  });

  it('sends the owner to his own Sécurité', async () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(CHROME);
    await renderPage(<ExtensionPage watches security="/reglages/securite" />);
    expect(screen.getByRole('link', { name: 'Ouvrir Sécurité' }).getAttribute('href')).toBe(
      '/reglages/securite',
    );
  });
});
