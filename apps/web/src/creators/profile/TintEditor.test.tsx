// @vitest-environment jsdom
import { REAUTHENTICATION_ERROR_CODE, type CreatorTint } from '@impera/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { TintEditor } from './TintEditor';

const confirmIdentity = vi.fn<(password: string, code: string) => Promise<string>>();
vi.mock('@/settings/services/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/settings/services/api')>()),
  confirmIdentity: (password: string, code: string) => confirmIdentity(password, code),
}));

/* An invented creator: no real person. */
const NORA = { id: '0192f3a0-0000-7000-8000-0000000000c1', displayName: 'Nora', timezone: 'Europe/Paris' };

const apiError = (code: string): unknown => ({
  error: { code, message: code, details: {}, requestId: 'r1' },
});

/** A fake `PATCH /v1/creators/:creatorId`: each call answered by the next reply, its body kept. */
function serve(tint: CreatorTint | null, ...replies: { status: number; body?: unknown }[]) {
  const sent: unknown[] = [];
  const fetch = vi.fn((url: string, init?: RequestInit) => {
    expect(url).toBe(`/v1/creators/${NORA.id}`);
    expect(init?.method).toBe('PATCH');
    sent.push(JSON.parse(typeof init?.body === 'string' ? init.body : 'null'));
    const reply = replies.shift() ?? { status: 500 };
    return Promise.resolve(
      new Response(reply.body === undefined ? null : JSON.stringify(reply.body), { status: reply.status }),
    );
  });
  vi.stubGlobal('fetch', fetch);
  render(
    <QueryClientProvider client={new QueryClient()}>
      <TintEditor creatorId={NORA.id} creatorName={NORA.displayName} tint={tint} />
    </QueryClientProvider>,
  );
  return { sent };
}

const checked = (): string | null =>
  screen
    .getAllByRole('radio')
    .find((radio) => radio.getAttribute('aria-checked') === 'true')
    ?.getAttribute('aria-label') ?? null;

describe('TintEditor', () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    confirmIdentity.mockReset();
  });

  it('offers the eight tints and none, hers checked, and saves the one picked at once', async () => {
    const { sent } = serve(null, { status: 200, body: { ...NORA, tint: 4 } });
    expect(screen.getAllByRole('radio').map((radio) => radio.getAttribute('aria-label'))).toEqual([
      'Rose',
      'Pêche',
      'Sable',
      'Orchidée',
      'Sauge',
      'Turquoise',
      'Bleuet',
      'Prune',
      'Neutre',
    ]);
    expect(checked()).toBe('Neutre');
    fireEvent.click(screen.getByRole('radio', { name: 'Orchidée' }));
    expect(checked()).toBe('Orchidée');
    await waitFor(() => {
      expect(sent).toEqual([{ tint: 4 }]);
    });
    expect(screen.getByText(/Teinte : Orchidée\./u)).toBeDefined();
  });

  it('gives her back the neutral one, and sends nothing for the tint she has', async () => {
    const { sent } = serve(2, { status: 200, body: NORA });
    fireEvent.click(screen.getByRole('radio', { name: 'Pêche' }));
    expect(sent).toEqual([]);
    fireEvent.click(screen.getByRole('radio', { name: 'Neutre' }));
    await waitFor(() => {
      expect(sent).toEqual([{ tint: null }]);
    });
    expect(checked()).toBe('Neutre');
  });

  it('moves with the arrows inside the group', async () => {
    const { sent } = serve(8, { status: 200, body: { ...NORA, tint: null } });
    fireEvent.keyDown(screen.getByRole('radiogroup'), { key: 'ArrowRight' });
    await waitFor(() => {
      expect(sent).toEqual([{ tint: null }]);
    });
  });

  it('says it did not change and shows hers again when Impera refuses', async () => {
    serve(3, { status: 403, body: apiError('role_forbidden') });
    fireEvent.click(screen.getByRole('radio', { name: 'Sauge' }));
    expect(await screen.findByRole('alert')).toHaveProperty(
      'textContent',
      'Seul le compte propriétaire choisit la teinte d’une créatrice.',
    );
    expect(checked()).toBe('Sable');
  });

  it('asks for the password after 10 minutes, then saves the tint picked', async () => {
    const { sent } = serve(
      null,
      { status: 403, body: apiError(REAUTHENTICATION_ERROR_CODE) },
      { status: 200, body: { ...NORA, tint: 6 } },
    );
    confirmIdentity.mockResolvedValue('ok');
    fireEvent.click(screen.getByRole('radio', { name: 'Turquoise' }));
    expect(
      await screen.findByText('Pour changer sa teinte, confirme ton mot de passe et ton code.'),
    ).toBeDefined();
    fireEvent.change(screen.getByLabelText('Mot de passe'), { target: { value: 'staple battery horse' } });
    fireEvent.change(screen.getByLabelText('Code à 6 chiffres ou de secours'), {
      target: { value: '123456' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Confirmer' }));
    await waitFor(() => {
      expect(sent).toEqual([{ tint: 6 }, { tint: 6 }]);
    });
    await waitFor(() => {
      expect(screen.queryByText('Pour changer sa teinte, confirme ton mot de passe et ton code.')).toBeNull();
    });
    expect(checked()).toBe('Turquoise');
  });
});
