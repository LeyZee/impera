// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { HerWelcome } from './HerWelcome';

const phone = vi.hoisted((): { standalone: boolean; push: string; keys: unknown[] } => ({
  standalone: false,
  push: 'needs_install',
  keys: [],
}));
const addPasskey = vi.hoisted(() => vi.fn());
const turnOnPush = vi.hoisted(() => vi.fn());

vi.mock('@/pwa/install', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/pwa/install')>()),
  isStandalone: () => phone.standalone,
  isInstalled: () => phone.standalone,
}));
vi.mock('@/pwa/push', () => ({
  PUSH_KEY_URL: '/key',
  pushState: () => Promise.resolve(phone.push),
  readServerKey: () => Promise.resolve(new Uint8Array(1)),
  turnOnPush,
}));
vi.mock('@/auth/passkeys', () => ({
  addPasskey,
  canUsePasskeys: () => true,
  gestureName: () => 'Face ID',
}));
vi.mock('@/security/api', () => ({ fetchOwnPasskeys: () => Promise.resolve(phone.keys) }));

const onDone = vi.fn();

function show(): void {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <HerWelcome name="Nora" onDone={onDone} />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  Object.assign(phone, { standalone: false, push: 'needs_install', keys: [] });
  onDone.mockClear();
  addPasskey.mockReset();
  turnOnPush.mockReset();
});
afterEach(cleanup);

describe('her first launch', () => {
  it('shows in the browser how to put Impera on her phone, and never says she is done', async () => {
    show();
    await screen.findByRole('heading', { name: 'Mets Impera sur ton téléphone' });
    expect(screen.getByText('Ouvre Impera depuis son icône')).toBeTruthy();
    expect(document.querySelectorAll('.nv-btn--neon')).toHaveLength(0);
    expect(onDone).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Android' }));
    expect(screen.getByText('Dans Chrome, ouvre le menu')).toBeTruthy();
  });

  it('from its icon, turns on Face ID then her notifications, one thing a screen', async () => {
    Object.assign(phone, { standalone: true, push: 'off' });
    addPasskey.mockResolvedValue({ kind: 'ok' });
    turnOnPush.mockResolvedValueOnce('failed').mockResolvedValueOnce('on');
    show();
    await screen.findByRole('heading', { name: 'Bienvenue, Nora' });
    fireEvent.click(screen.getByRole('button', { name: 'Activer' }));
    await screen.findByRole('heading', { name: 'Active tes notifications' });
    fireEvent.click(screen.getByRole('button', { name: 'Activer' }));
    expect((await screen.findByRole('alert')).textContent).toContain('réessaie');
    expect(onDone).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Activer' }));
    await vi.waitFor(() => {
      expect(onDone).toHaveBeenCalledOnce();
    });
  });

  it('lets her put each one off, and welcomes her when all is done already', async () => {
    Object.assign(phone, { standalone: true, push: 'on' });
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Plus tard' }));
    expect(onDone).toHaveBeenCalledOnce();
    cleanup();
    phone.keys = [{}];
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Voir ma journée' }));
    expect(onDone).toHaveBeenCalledTimes(2);
  });
});
