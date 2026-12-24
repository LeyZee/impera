// @vitest-environment jsdom
import { NewArrivalTextBodySchema, type FanArrival, type NewArrivalTextBody } from '@impera/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ArrivalPage } from './ArrivalPage';
import { arrivalOf, NORA, rateOf, textOf } from './fixture';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function show(first: FanArrival, after: FanArrival | null = first): NewArrivalTextBody[] {
  const sent: NewArrivalTextBody[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((_url: string, init?: { method?: string; body?: string }) => {
      if (init?.method !== 'POST') return Promise.resolve(new Response(JSON.stringify(first)));
      sent.push(NewArrivalTextBodySchema.parse(JSON.parse(init.body ?? '')));
      return Promise.resolve(
        after === null ? new Response('{}', { status: 500 }) : new Response(JSON.stringify(after)),
      );
    }),
  );
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ArrivalPage creatorId={NORA} />
    </QueryClientProvider>,
  );
  return sent;
}

const seen = { texts: ['Bienvenue toi'], delaySeconds: 90, at: '2026-12-20T10:00:00.000Z' };

describe('« L’arrivée d’un fan »', () => {
  it('opens on the share who write, then what each new subscriber receives', async () => {
    show(arrivalOf({ welcome_1: { seen } }));
    expect(await screen.findByText('30 %')).toBeDefined();
    expect(screen.getByText('60 sur 200, du 30 novembre au 13 décembre')).toBeDefined();
    expect(screen.getByText(/On a répondu à 30 des 40/u)).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: /Premier message/u }));
    expect(within(screen.getByRole('dialog')).getByText('Vu dans Reveal')).toBeDefined();
  });

  it('says a second message pasted, which starts the trial', async () => {
    const voice = textOf('welcome_2', { texts: ['Encore là ?'], media: 'voice' });
    const sent = show(
      arrivalOf({ welcome_1: { seen } }),
      arrivalOf(
        { welcome_1: { seen }, welcome_2: { inPlace: voice } },
        {
          trial: {
            changed: 'welcome_2',
            mediaBefore: ['none'],
            mediaAfter: ['none', 'voice'],
            before: rateOf(),
            after: null,
            lastDay: '2026-12-28',
            answerOn: '2026-12-31',
            verdict: null,
          },
        },
      ),
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Le préparer' }));
    // Nothing to say pasted, nor to keep, until there are words and a delay.
    const off = (): boolean[] =>
      ['Coller plus tard', 'C’est collé'].map(
        (name) => screen.getByRole<HTMLButtonElement>('button', { name }).disabled,
      );
    expect(off()).toEqual([true, true]);
    fireEvent.change(screen.getByLabelText('Son texte'), { target: { value: 'Encore là ?' } });
    fireEvent.click(screen.getByRole('radio', { name: 'Vocal' }));
    expect(off()).toEqual([true, true]);
    expect(screen.getByText('Il manque son délai.')).toBeDefined();
    fireEvent.change(screen.getByLabelText('Part après'), { target: { value: '4' } });
    expect(off()).toEqual([false, false]);
    expect(screen.queryByText('Il manque son délai.')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'C’est collé' }));
    expect(await screen.findByText('Trop tôt pour le dire')).toBeDefined();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(sent).toMatchObject([
      { slot: 'welcome_2', texts: ['Encore là ?'], media: 'voice', delaySeconds: 14_400, pasted: true },
    ]);
  });

  it('keeps a text to paste later, and says a refusal without closing', async () => {
    const sent = show(arrivalOf({ welcome_1: { seen } }), null);
    fireEvent.click(await screen.findByRole('button', { name: /Premier message/u }));
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Coller plus tard' }).disabled).toBe(true);
    // Read on Reveal and unchanged: nothing to say.
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'C’est collé' }).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Son texte'), { target: { value: 'Autre chose' } });
    fireEvent.click(screen.getByRole('button', { name: 'Coller plus tard' }));
    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toContain('Rien n’est enregistré');
    });
    expect(sent).toMatchObject([{ texts: ['Autre chose'], pasted: false }]);
  });

  it('asks to check a text Reveal sends otherwise before anything else, and takes Reveal’s word', async () => {
    const inPlace = textOf('welcome_1', {
      texts: ['Coucou'],
      media: 'video',
      mediaSeconds: 12,
      at: '2026-12-01T10:00:00.000Z',
    });
    const sent = show(arrivalOf({ welcome_1: { inPlace, seen } }));
    fireEvent.click(await screen.findByRole('button', { name: 'Vérifier' }));
    expect(screen.queryByRole('button', { name: 'Le préparer' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'C’est collé' }));
    await waitFor(() => {
      expect(sent).toMatchObject([
        {
          slot: 'welcome_1',
          texts: ['Bienvenue toi'],
          media: 'video',
          mediaSeconds: 12,
          delaySeconds: 90,
          pasted: true,
        },
      ]);
    });
  });

  it('gives back the text told when Reveal sends nothing any more, to say pasted as it is', async () => {
    const gone = { texts: [], delaySeconds: null, at: '2026-12-20T10:00:00.000Z' };
    const first = arrivalOf({
      openers: { inPlace: textOf('openers', { texts: ['Salut toi', 'Hello'] }), seen: gone },
      welcome_1: { inPlace: textOf('welcome_1', { delaySeconds: 90 }), seen: gone },
    });
    const sent = show(first);
    expect(await screen.findByText('Reveal n’envoie plus rien ici')).toBeDefined();
    expect(screen.getAllByText('À vérifier')).toHaveLength(2);
    for (const [name, known, label, value] of [
      [/phrases au choix/u, /plus rien, voici les phrases notées le 14 décembre/u, 'Phrase 1', 'Salut toi'],
      [
        /^90.*Premier message/u,
        /plus rien, voici le texte noté le 14 décembre/u,
        'Son texte',
        'Bienvenue toi',
      ],
    ] as const) {
      fireEvent.click(await screen.findByRole('button', { name }));
      const dialog = within(screen.getByRole('dialog'));
      expect(dialog.getByText(known)).toBeDefined();
      expect(dialog.getByLabelText<HTMLTextAreaElement>(label).value).toBe(value);
      expect(dialog.getByRole('link', { name: /Ouvrir Reveal/u }).getAttribute('target')).toBe('_blank');
      fireEvent.click(dialog.getByRole('button', { name: 'C’est collé' }));
      await waitFor(() => {
        expect(screen.queryByRole('dialog')).toBeNull();
      });
    }
    expect(sent).toMatchObject([
      { slot: 'openers', texts: ['Salut toi', 'Hello'], pasted: true },
      { slot: 'welcome_1', texts: ['Bienvenue toi'], delaySeconds: 90, pasted: true },
    ]);
  });

  it('says plainly when there is no figure yet', async () => {
    show(arrivalOf({}, { rate: null }));
    expect(await screen.findByText('Pas encore de chiffre')).toBeDefined();
    expect(screen.queryByText('Le préparer')).toBeNull();
  });
});
