// @vitest-environment jsdom
import {
  CreatorIdSchema,
  ReleaseIdSchema,
  type HerReleaseReview,
  type ReleaseReview,
} from '@impera/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { JSX, ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@tanstack/react-router', () => ({
  Link: ({ children, to }: { children: ReactNode; to: string }) => <a href={to}>{children}</a>,
}));

import { HerReview, ReviewOfCreator, ReviewSection } from './ReviewSection';
import { LINA, NOW, reviewOf, ZONE } from './fixture';
import { figureOf, herWordsOf, linesOf, waitingWords } from './review';

const plain = (text: string): string => text.replaceAll(/[\u00a0\u202f]/gu, ' ');
const sentence = (extra: Partial<ReleaseReview>): string => {
  const { figure, strong, rest } = figureOf(reviewOf(extra));
  return plain(`${figure} | ${strong}${rest}`);
};
const lines = (extra: Partial<ReleaseReview>): string[] =>
  linesOf(reviewOf(extra)).map((line) =>
    plain([line.title, line.detail, line.result ?? ''].filter((one) => one !== '').join(' | ')),
  );
const waiting = (extra: Partial<ReleaseReview>): string => {
  const { title, detail } = waitingWords(reviewOf(extra), ZONE, NOW);
  return plain(`${title}. ${detail}`);
};

describe('what followed a release, in words', () => {
  it('says what they bought, among those who wrote', () => {
    expect(sentence({})).toBe('214 € | 7 fans ont acheté, sur 34 qui ont écrit');
    expect(sentence({ money: { buyers: 1, netMinor: 4000, refundedMinor: 3800 }, wrote: 1 })).toBe(
      '40 € | 1 fan a acheté, sur 1 qui a écrit. 38 € remboursés, déjà retirés',
    );
    const none = { buyers: 0, netMinor: 0, refundedMinor: 0 };
    expect(sentence({ money: none })).toBe('0 € | 34 fans ont écrit, aucun n’a acheté');
    expect(sentence({ money: none, wrote: 1 })).toBe('0 € | 1 fan a écrit et n’a rien acheté');
    expect(sentence({ money: none, wrote: 0 })).toBe('0 € | Personne n’a écrit');
  });

  it('gives no amount while her sales are not read', () => {
    expect(sentence({ money: null })).toBe(
      '34 fans | ont écrit. Ses ventes sur ces jours ne sont pas encore lues',
    );
  });

  it('says each part, those who did both, and who left', () => {
    expect(lines({})).toEqual([
      '9 fans | ont répondu à la story | 2 ont acheté',
      '31 fans | ont écrit après le Mass DM, dont 14 qui ne parlaient plus | 5 ont acheté',
      '6 ont fait les deux | ils comptent une seule fois',
      '2 désabonnés | en 3 jours, contre 3 d’habitude',
    ]);
    expect(
      lines({
        both: 1,
        unsubscribed: null,
        parts: [
          { kind: 'story', state: 'counted', wrote: 0, quiet: 0, bought: 0 },
          { kind: 'mass_dm', state: 'counted', wrote: 1, quiet: 1, bought: null },
        ],
      }),
    ).toEqual([
      'Aucun fan | n’a répondu à la story',
      '1 fan | a écrit après le Mass DM, dont 1 qui ne parlait plus',
      '1 a fait les deux | il compte une seule fois',
    ]);
  });

  it('says why a part counts nothing', () => {
    const of = (state: 'set_aside' | 'not_online' | 'unconfirmed') =>
      lines({
        both: 0,
        unsubscribed: null,
        parts: [{ kind: 'mass_dm', state, wrote: 0, quiet: null, bought: 0 }],
      });
    expect(of('set_aside')).toEqual(['Mass DM | écarté avant la sortie']);
    expect(of('not_online')).toEqual(['Mass DM | pas sorti']);
    expect(of('unconfirmed')).toEqual(['Mass DM | personne n’a dit s’il est en ligne']);
  });

  it('waits in one line, and says when Impera reads her messages no more', () => {
    const running = { state: 'running', money: null, endsAt: '2027-03-13T11:30:00.000Z' } as const;
    expect(waiting({ ...running, wrote: 18 })).toBe(
      '18 fans ont écrit depuis la robe rouge. Chez Lina. Le bilan arrive samedi',
    );
    expect(waiting({ ...running, wrote: 0, endsAt: '2027-03-11T11:30:00.000Z' })).toBe(
      'Personne n’a encore écrit depuis la robe rouge. Chez Lina. Le bilan arrive demain',
    );
    const stopped = { state: 'stopped', money: null, lastReadAt: '2027-03-05T11:30:00.000Z' } as const;
    expect(waiting({ ...stopped, title: 'le pull bleu' })).toBe(
      'Le bilan du pull bleu attend les messages de Reveal. Impera ne lit plus ceux de Lina depuis vendredi. Il se fera dès qu’ils reviennent',
    );
  });

  it('tells her who wrote to her', () => {
    const { eyebrow, figure, strong, rest } = herWordsOf({
      title: 'la robe rouge',
      days: 3,
      wrote: 34,
      quiet: 14,
    });
    expect([eyebrow, figure, `${strong}${rest}`]).toEqual([
      'La robe rouge, 3 jours après',
      '34 fans',
      't’ont écrit, dont 14 qui ne te parlaient plus',
    ]);
  });
});

function show(page: JSX.Element, reviews: ReleaseReview[], her: HerReleaseReview | null = null): void {
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) =>
      Promise.resolve(
        url === '/v1/release-reviews'
          ? new Response(JSON.stringify({ reviews }), { status: 200 })
          : url === '/v1/creator-space/release-review'
            ? new Response(JSON.stringify({ review: her }), { status: 200 })
            : new Response(null, { status: 404 }),
      ),
    ),
  );
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      {page}
    </QueryClientProvider>,
  );
}

const MAYA = reviewOf({
  releaseId: ReleaseIdSchema.parse('0199f2a0-0000-7000-8000-0000000000a2'),
  creatorId: CreatorIdSchema.parse('0199f2a0-0000-7000-8000-000000000002'),
  creatorName: 'Maya',
  title: 'le gilet vert',
  history: null,
});

describe('its card', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: NOW });
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('opens another creator’s in place of the first, the keyboard going on from its title', async () => {
    show(<ReviewSection />, [reviewOf(), MAYA]);
    expect(await screen.findByRole('heading', { name: 'La robe rouge' })).toBeTruthy();
    expect(screen.getAllByRole('button', { name: /décembre|février|mars/u })).toHaveLength(6);
    fireEvent.click(screen.getByRole('button', { name: /Le gilet vert/u }));
    const heading = await screen.findByRole('heading', { name: 'Le gilet vert' });
    await waitFor(() => {
      expect(document.activeElement).toBe(heading);
    });
    expect(screen.queryByRole('heading', { name: 'La robe rouge' })).toBeNull();
    // Without enough releases before it, no chart.
    expect(screen.queryByRole('group', { name: /dernières sorties/u })).toBeNull();
  });

  it('says how it is counted, and what nobody can know', async () => {
    show(<ReviewSection />, [reviewOf()]);
    fireEvent.focus(await screen.findByRole('button', { name: 'Comment c’est compté' }));
    expect(screen.getByRole('tooltip').textContent).toContain('Certains auraient acheté sans elle');
  });

  it('offers the owner alone to reconnect Reveal', async () => {
    const stopped = reviewOf({ state: 'stopped', money: null });
    show(<ReviewSection />, [stopped]);
    expect((await screen.findByRole('link', { name: 'Reconnecter Reveal' })).getAttribute('href')).toBe(
      '/aide/reveal',
    );
    cleanup();
    show(<ReviewOfCreator creatorId={CreatorIdSchema.parse(LINA)} />, [stopped]);
    expect(await screen.findByText(/attend les messages/u)).toBeTruthy();
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('shows her fans to her, never an amount, and nothing when there is nothing to say', async () => {
    show(<HerReview />, [], { title: 'la robe rouge', days: 3, wrote: 34, quiet: null });
    expect(await screen.findByText('34 fans')).toBeTruthy();
    expect(document.body.textContent).not.toContain('€');
    cleanup();
    show(<HerReview />, []);
    await waitFor(() => {
      expect(fetch).toHaveBeenCalled();
    });
    expect(document.body.textContent).toBe('');
  });
});
