// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ArchiveLink } from './ArchiveLink';

const HREF = '/v1/creators/demo/drops/demo/export';
let confirmedUntil: string | null;
let downloads: string[];

beforeEach(() => {
  confirmedUntil = null;
  downloads = [];
  vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) => {
    const url = input instanceof Request ? input.url : String(input);
    if (url === '/v1/auth/reauthenticate' && init?.method === 'POST')
      return Promise.resolve(new Response(null, { status: 204 }));
    if (url === '/v1/auth/reauthenticate') return Promise.resolve(Response.json({ confirmedUntil }));
    return Promise.resolve(Response.json({ passkeys: [] }));
  });
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    downloads.push(this.getAttribute('href') ?? '');
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('ArchiveLink', () => {
  it('downloads at once while the confirmation still holds', async () => {
    confirmedUntil = new Date(Date.now() + 9 * 60_000).toISOString();
    render(<ArchiveLink href={HREF} isAgain={false} />);
    fireEvent.click(screen.getByRole('link', { name: 'Télécharger l’archive' }));
    await waitFor(() => {
      expect(downloads).toEqual([HREF]);
    });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('asks for the password and the code first, and downloads nothing when given up', async () => {
    render(<ArchiveLink href={HREF} isAgain />);
    fireEvent.click(screen.getByRole('link', { name: 'Télécharger à nouveau' }));
    await screen.findByRole('dialog', { name: 'Télécharger ses médias' });
    fireEvent.click(screen.getByRole('button', { name: 'Annuler' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(downloads).toEqual([]);
  });

  it('downloads once they are confirmed', async () => {
    render(<ArchiveLink href={HREF} isAgain={false} />);
    fireEvent.click(screen.getByRole('link', { name: 'Télécharger l’archive' }));
    await screen.findByRole('dialog', { name: 'Télécharger ses médias' });
    fireEvent.change(screen.getByLabelText('Mot de passe'), { target: { value: 'phrase inventée' } });
    fireEvent.change(screen.getByLabelText(/code/iu), { target: { value: '123456' } });
    const submit = screen.queryByRole('button', { name: /Confirmer/u });
    if (submit !== null) fireEvent.click(submit);
    await waitFor(() => {
      expect(downloads).toEqual([HREF]);
    });
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
