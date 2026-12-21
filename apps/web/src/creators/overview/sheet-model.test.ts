import type { CreatorOverview } from '@impera/contracts';
import { CreatorIdSchema } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import { apercuLyahRows, apercuTodos, ideasSum, requestsSum, shootSum } from './sheet-model';

/* An invented creator: no real data. */
const creatorId = CreatorIdSchema.parse('0192f3a0-0000-7000-8000-0000000000a1');
const card = (over: Partial<CreatorOverview> = {}): CreatorOverview => ({
  creatorId,
  mode: 'copilot',
  pausedUntil: null,
  globalStop: false,
  hoursNow: null,
  resumesAs: 'copilot',
  hasActivePersona: true,
  expiredSessions: [],
  revealSession: 'valid',
  agentStatus: null,
  sales: null,
  onShift: [],
  requests: { open: 0, next: null },
  ...over,
});

describe('« À traiter » on her Aperçu', () => {
  it('says nothing when nothing waits, so the card is not drawn', () => {
    expect(apercuTodos({ card: card(), count: undefined, readyToCopy: 0, today: '2026-12-12' })).toEqual([]);
  });

  it('puts what stops her fans’ answers first, in red, then what is late, then what is to copy', () => {
    const lines = apercuTodos({
      card: card({
        expiredSessions: ['reveal'],
        requests: { open: 2, next: { category: 'feed_video', dueOn: '2026-12-01', late: true } },
      }),
      count: { creatorId, name: 'Anna', todos: 2, grave: 0 },
      readyToCopy: 1,
      today: '2026-12-12',
    });
    expect(lines.map((line) => [line.key, line.tone, line.sheet])).toEqual([
      ['session', 'danger', null],
      ['fans', 'warn', 'fans'],
      ['requests', 'warn', 'requests'],
      ['copy', 'neutral', 'copy'],
    ]);
    expect(lines[1]?.title).toBe('2 conversations à traiter');
    expect(lines[3]?.title).toBe('1 script à copier dans Reveal');
  });

  it('turns the fans’ line red when one is urgent, and leaves a request on time alone', () => {
    const lines = apercuTodos({
      card: card({
        requests: { open: 1, next: { category: 'feed_video', dueOn: '2026-12-20', late: false } },
      }),
      count: { creatorId, name: 'Anna', todos: 3, grave: 1 },
      readyToCopy: 0,
      today: '2026-12-12',
    });
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({ tone: 'danger', title: '3 conversations à traiter, dont 1 urgente' });
  });
});

describe('« Lyah pour elle » on her Aperçu', () => {
  it('says her mode, her persona and her session, a tone only on what is wrong', () => {
    expect(apercuLyahRows(card(), true).map((row) => [row.value, row.tone])).toEqual([
      ['Copilote', null],
      ['Active', null],
      ['Session à jour', null],
    ]);
    expect(
      apercuLyahRows(card({ globalStop: true, expiredSessions: ['reveal'] }), false).map((row) => [
        row.value,
        row.tone,
      ]),
    ).toEqual([
      ['Arrêt pour toutes', null],
      ['Aucune active', 'warn'],
      ['Session expirée', 'bad'],
    ]);
  });

  it('never says a session never linked is up to date, and claims nothing an older server does not say', () => {
    const reveal = (over: Partial<CreatorOverview>) =>
      apercuLyahRows(card(over), true)
        .filter((row) => row.key === 'reveal')
        .map((row) => [row.value, row.tone]);
    expect(reveal({ revealSession: 'none' })).toEqual([['Jamais reliée', 'warn']]);
    expect(reveal({ revealSession: 'warning' })).toEqual([['Session bientôt expirée', 'warn']]);
    expect(reveal({ revealSession: null })).toEqual([['Inconnue', null]]);
    expect(reveal({ revealSession: null, expiredSessions: ['reveal'] })).toEqual([
      ['Session expirée', 'bad'],
    ]);
  });
});

describe('the summaries of Semaine’s folded parts', () => {
  it('says what waits in each, nothing while it is read', () => {
    expect(requestsSum(undefined, '2026-12-12')).toBeNull();
    expect(requestsSum({ open: 0, next: null }, '2026-12-12')).toBe('Rien d’ouvert');
    expect(
      requestsSum(
        { open: 2, next: { category: 'feed_video', dueOn: '2026-12-10', late: true } },
        '2026-12-12',
      ),
    ).toBe('2 ouvertes, la première en retard');
    expect(ideasSum(undefined)).toBeNull();
    expect(ideasSum({ day: '2026-12-12', items: [] })).toBe('Aucune à valider');
    expect(shootSum(undefined)).toBeNull();
    expect(shootSum(null)).toBe('Rythme pas encore réglé');
  });
});
