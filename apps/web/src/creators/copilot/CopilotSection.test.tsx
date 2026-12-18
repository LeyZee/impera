// @vitest-environment jsdom
import { SetCopilotSwitchesBodySchema, type CopilotSwitches } from '@impera/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { CopilotSection } from './CopilotSection';

/* An invented creator: no real person. */
const CREATOR = '0192f3a0-0000-7000-8000-0000000000c1';

/** A fake `/v1/creators/:id/copilot` that keeps the switch and answers with it; `fail` refuses every PUT. */
function serve(start: CopilotSwitches, { fail = false } = {}): unknown[] {
  let switches = start;
  const puts: unknown[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init?: RequestInit) => {
      expect(url).toBe(`/v1/creators/${CREATOR}/copilot`);
      if (init?.method === 'PUT') {
        const body = SetCopilotSwitchesBodySchema.parse(
          JSON.parse(typeof init.body === 'string' ? init.body : 'null'),
        );
        puts.push(body);
        if (fail) return Promise.resolve(new Response(null, { status: 500 }));
        switches = { ...switches, ...body };
      }
      return Promise.resolve(new Response(JSON.stringify(switches), { status: 200 }));
    }),
  );
  return puts;
}

/** Whether a switch is on: the element is the checkbox the role names. */
const checked = (element: HTMLElement): boolean => element instanceof HTMLInputElement && element.checked;

function show(): void {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <CopilotSection creatorId={CREATOR} creatorName="Lune" />
    </QueryClientProvider>,
  );
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('Créatrices › IA › Copilote dans l’extension (trous béants, 21/11)', () => {
  it('says first what the chatters get, the drafts always there, with the card switch alone (avenant 10/12)', async () => {
    serve({ fanCard: true });
    show();
    const line = await screen.findByText(
      'Les chatteurs de Lune ont la fiche du fan et les brouillons de Lyah.',
    );
    expect(line.dataset['tone']).toBe('on');
    expect(screen.getAllByRole('switch')).toHaveLength(1);
    expect(checked(screen.getByRole('switch', { name: 'Fiche du fan : allumée' }))).toBe(true);
  });

  it('turns the card off at once and says what the chatters now get', async () => {
    const puts = serve({ fanCard: true });
    show();
    fireEvent.click(await screen.findByRole('switch', { name: 'Fiche du fan : allumée' }));
    await screen.findByText('Les chatteurs de Lune ont les brouillons de Lyah, sans la fiche du fan.');
    expect(puts).toEqual([{ fanCard: false }]);
    expect(checked(screen.getByRole('switch', { name: 'Fiche du fan : éteinte' }))).toBe(false);
  });

  it('keeps the switch as it was and says why when the server refuses', async () => {
    serve({ fanCard: false }, { fail: true });
    show();
    fireEvent.click(await screen.findByRole('switch', { name: 'Fiche du fan : éteinte' }));
    expect((await screen.findByRole('alert')).textContent).toBe(
      'Rien n’a changé. Le serveur ne répond pas. Réessaie dans un instant.',
    );
    await waitFor(() => {
      expect(checked(screen.getByRole('switch', { name: 'Fiche du fan : éteinte' }))).toBe(false);
    });
    expect(screen.getByText(/sans la fiche du fan/u).dataset['tone']).toBe('off');
  });
});
