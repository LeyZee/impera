import {
  CreatorDecisionSchema,
  type ContentStock,
  type CreatorDecision,
  type DayLine,
  type TrophyCase,
} from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import { pushedFar } from './SwipeLine';
import { barAt, barsAround, endAround } from './gains/scale';
import { aheadWords, streakWords } from './me/words';
import { herParentOf, herTitleOf } from './pages';
import { shareSent } from './sending';
import { letsGo } from './sheet-drag';
import { answersOnCard, cardsOf, litOf } from './today/cards';
import { changeOf } from './transition';
import { welcomeSteps } from './welcome/steps';

import { requestOf } from '@/screens/content/fixtures';
import type { LiveSend } from '@/screens/content/model';
import type { TodoLine } from '@/screens/today/day/todo';

describe('how her phone goes from a page to another', () => {
  it.each([
    ['/aujourdhui', 0, '/semaine', 1, 'tab-next'],
    ['/moi', 0, '/chiffres', 1, 'tab-back'],
    ['/moi', 0, '/moi/liens', 1, 'push'],
    ['/moi/liens', 1, '/moi', 2, 'pop'],
    ['/moi', 0, '/contenu', 1, 'push'],
    ['/contenu', 1, '/contenu/coffre', 2, 'push'],
    // By a button rather than the history: a parent is always a way back.
    ['/contenu/coffre', 2, '/contenu', 3, 'pop'],
    ['/aide', 3, '/notifications', 1, 'pop'],
    ['/semaine', 0, '/semaine/', 1, null],
  ])('%s (%i) to %s (%i): %s', (from, a, to, b, change) => {
    expect(changeOf({ path: from, index: a }, { path: to, index: b })).toBe(change);
  });

  it('names a page and knows where « Retour » leads when she came by a link', () => {
    expect(herTitleOf('/moi/profil/')).toBe('Ce que l’agence sait de moi');
    expect(herTitleOf('/agenda/commandes')).toBeNull();
    expect(herParentOf('/contenu/script/x')).toBe('/contenu');
    expect(herParentOf('/contenu')).toBe('/moi');
    expect(herParentOf('/agenda/commandes')).toBe('/aujourdhui');
  });
});

describe('her gestures', () => {
  it('closes a sheet pulled far, or flicked, never one barely moved', () => {
    expect(letsGo(120, 900)).toBe(true);
    expect(letsGo(40, 40)).toBe(true);
    expect(letsGo(40, 400)).toBe(false);
    expect(letsGo(10, 1)).toBe(false);
  });

  it('ticks a line pushed far enough only', () => {
    expect(pushedFar(60)).toBe(false);
    expect(pushedFar(120)).toBe(true);
  });
});

describe('what has left her phone', () => {
  const send = (over: Partial<LiveSend>): LiveSend => ({
    phase: 'sending',
    sent: 0,
    total: 100,
    rate: null,
    ...over,
  });
  const of = (...sends: LiveSend[]) =>
    shareSent(
      sends.map((_, index) => String(index)),
      new Map(sends.map((one, index) => [String(index), one])),
    );

  it('counts by weight, and says done only once every file has gone', () => {
    expect(of(send({ phase: 'done', sent: 100 }), send({ total: 300, sent: 100 }))).toEqual({
      share: 0.5,
      state: 'sending',
    });
    expect(of(send({ phase: 'done', sent: 100 })).state).toBe('done');
  });

  it('says a send that waits for the network, or was cut', () => {
    expect(of(send({ phase: 'waiting' })).state).toBe('waiting');
    expect(of(send({ phase: 'done', sent: 100 }), send({ phase: 'failed' })).state).toBe('cut');
  });
});

describe('« Pour toi », one card at a time', () => {
  const now = new Date('2026-11-05T12:00:00Z');
  const line = (key: string, late: boolean): TodoLine => ({
    key,
    title: 'Séance',
    detail: null,
    late,
    go: { to: 'content', request: null },
    task: null,
  });
  const decision = (question: string, answers: number): CreatorDecision =>
    CreatorDecisionSchema.parse({
      id: crypto.randomUUID(),
      kind: 'publish_time',
      category: 'post',
      question,
      context: 'Une phrase.',
      layout: 'buttons',
      answers: Array.from({ length: answers }, (_, index) => ({
        key: `a${String(index)}`,
        label: `Réponse ${String(index)}`,
        text: null,
        noted: 'C’est noté.',
      })),
      otherIdeasLeft: 0,
      expiresAt: '2026-11-06T12:00:00.000Z',
    });
  const none = { lines: [], requests: [], decisions: [], orders: [], redone: [], essential: undefined, now };

  it('puts what is late first, then who waits for her, then today', () => {
    const asked = decision('Tu préfères quoi ?', 2);
    const cards = cardsOf({
      ...none,
      lines: [line('late', true), line('today', false)],
      decisions: [asked],
      requests: [requestOf({})],
    });
    expect(cards.map((card) => card.key)).toEqual(['late', asked.id, 'today']);
  });

  it('lights one button, never a question’s own answers', () => {
    expect(answersOnCard(decision('Oui ?', 2))).toBe(true);
    expect(answersOnCard(decision('Oui ?', 3))).toBe(false);
    expect(litOf(cardsOf({ ...none, decisions: [decision('Oui ?', 2)] }))).toBeNull();
    expect(
      litOf(cardsOf({ ...none, decisions: [decision('Oui ?', 2)], lines: [line('today', false)] })),
    ).toBe('today');
  });

  it('shows the day’s first essential only when nothing else waits', () => {
    const essential: DayLine = {
      item: 'reveal_story',
      platform: 'reveal',
      label: 'Une story',
      sheet: 'Un moment de ta journée.',
      target: 1,
      done: 0,
      essential: true,
      source: 'tick',
    };
    expect(cardsOf({ ...none, essential }).map((card) => card.key)).toEqual(['reveal_story']);
    expect(cardsOf({ ...none, essential, lines: [line('today', false)] })).toHaveLength(1);
    expect(cardsOf(none)).toEqual([]);
  });
});

describe('the bars of Gains', () => {
  it('stands a day among the week around it, ending today while it is near', () => {
    expect(endAround('2026-11-03', '2026-11-05')).toBe('2026-11-05');
    expect(endAround('2026-10-01', '2026-11-05')).toBe('2026-10-01');
    expect(barsAround([], '2026-11-05').map((bar) => bar.day)).toEqual([
      '2026-10-29',
      '2026-10-30',
      '2026-10-31',
      '2026-11-01',
      '2026-11-02',
      '2026-11-03',
      '2026-11-04',
      '2026-11-05',
    ]);
  });

  it('finds the bar under her finger, past either end too', () => {
    expect([-1, 0, 0.5, 1, 2, Number.NaN].map((share) => barAt(share, 8))).toEqual([0, 0, 4, 7, 7, 0]);
  });
});

describe('Moi', () => {
  const streak = (current: number) =>
    ({ items: [], streaks: [{ kind: 'day', current, best: 9 }], level: null }) satisfies TrophyCase;
  it('says a streak from its second day, and what she has most of ahead', () => {
    expect(streakWords(streak(1))).toBeNull();
    expect(streakWords(undefined)).toBeNull();
    expect(streakWords(streak(5))).toBe('5 jours de suite');
    const empty: ContentStock = { asOf: '2026-11-05T12:00:00.000Z', categories: [], media: [] };
    expect(aheadWords(empty)).toBe('Rien d’avance pour l’instant');
  });
});

describe('her first launch', () => {
  it('starts with the icon in the browser, and asks only what is not done', () => {
    const fresh = { standalone: false, installed: false, hasKey: false, push: 'needs_install' } as const;
    expect(welcomeSteps(fresh)).toEqual(['install', 'key']);
    expect(welcomeSteps({ ...fresh, standalone: true, push: 'off' })).toEqual(['key', 'push']);
    expect(welcomeSteps({ standalone: true, installed: true, hasKey: true, push: 'on' })).toEqual([]);
    // Refused in the phone's settings: asking again would do nothing.
    expect(welcomeSteps({ standalone: true, installed: true, hasKey: true, push: 'denied' })).toEqual([]);
  });
});
