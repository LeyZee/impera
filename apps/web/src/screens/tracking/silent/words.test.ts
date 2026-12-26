import { CreatorIdSchema, SilentFanSchema, type SilentFan } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import { arrivedWords, gapWords, lineWords, readState, silentTitle, welcomedWords, whenWords } from './words';

/* Invented fans: no real data. Thursday 17 December 2026, noon in Paris. */
const NOW = new Date('2026-12-17T11:00:00Z');
const ZONE = 'Europe/Paris';
const LEA = '0192f3a0-0000-7000-8000-0000000000c1';
const NINA = '0192f3a0-0000-7000-8000-0000000000c2';

const fan = (more: Partial<SilentFan> = {}): SilentFan =>
  SilentFanSchema.parse({
    fanId: '0192f3a0-0000-7000-8000-0000000000f1',
    conversationId: '0192f3a0-0000-7000-8000-000000000001',
    creatorId: LEA,
    displayName: 'Fan 1',
    subscribedAt: '2026-12-13T11:00:00Z',
    contactedAt: null,
    heldBy: null,
    ...more,
  });

const words = (value: string): string => value.replaceAll('\u00a0', ' ');

describe('since when', () => {
  it.each([
    ['2026-12-17T01:00:00Z', 'Arrivé aujourd’hui'],
    // Still the 16th in UTC, already the 17th in Paris.
    ['2026-12-16T23:30:00Z', 'Arrivé aujourd’hui'],
    ['2026-12-16T11:00:00Z', 'Arrivé hier'],
    ['2026-12-13T11:00:00Z', 'Arrivé il y a 4 jours'],
    ['2026-11-26T11:00:00Z', 'Arrivé il y a 3 semaines'],
    ['2026-10-10T11:00:00Z', 'Arrivé il y a 2 mois'],
  ])('%s: %s', (at, said) => {
    expect(words(arrivedWords(at, NOW, false, ZONE))).toBe(said);
  });

  it('names a day of the last week, and no older one', () => {
    expect(whenWords('2026-12-14T11:00:00Z', NOW, ZONE)).toBe('lundi');
    expect(whenWords('2026-12-16T11:00:00Z', NOW, ZONE)).toBe('hier');
    expect(words(whenWords('2026-12-10T11:00:00Z', NOW, ZONE))).toBe('il y a 7 jours');
  });
});

describe('lineWords', () => {
  it('says who has him before anything else', () => {
    const since = '2026-12-17T10:00:00Z';
    expect(lineWords(fan({ heldBy: { you: true, name: 'Théo', since } }), NOW, ZONE)).toEqual({
      words: 'Tu t’en occupes',
      mine: true,
    });
    expect(lineWords(fan({ heldBy: { you: false, name: 'Théo', since } }), NOW, ZONE).words).toBe(
      'Théo s’en occupe',
    );
    expect(lineWords(fan({ heldBy: { you: false, name: null, since } }), NOW, ZONE).words).toBe(
      'Quelqu’un s’en occupe',
    );
  });

  it('says when somebody wrote to him', () => {
    expect(words(lineWords(fan({ contactedAt: '2026-12-14T11:00:00Z' }), NOW, ZONE).words)).toBe(
      'Arrivé il y a 4 jours, relancé lundi',
    );
  });
});

describe('what the list says', () => {
  it('counts the fans, one or many', () => {
    expect(silentTitle(1)).toBe('1 fan n’a jamais écrit');
    expect(silentTitle(6)).toBe('6 fans n’ont jamais écrit');
  });

  it('says what the platform sent him by itself', () => {
    expect(welcomedWords(0)).toBe('Personne ne lui a écrit.');
    expect(welcomedWords(1)).toBe('Il a reçu le message de bienvenue, personne ne lui a écrit.');
    expect(welcomedWords(3)).toBe('Il a reçu les trois messages, personne ne lui a écrit.');
  });

  it('knows as soon as one creator was read, and names the others', () => {
    const one = (creatorId: string, read: 'ok' | 'never' | 'stale', unknown = 0) => ({
      creatorId: CreatorIdSchema.parse(creatorId),
      read,
      unknown,
    });
    const names = (id: string) => (id === NINA ? 'Nina' : 'Léa');
    expect(readState([])).toBe('never');
    expect(readState([one(LEA, 'never'), one(NINA, 'stale')])).toBe('stale');
    expect(readState([one(LEA, 'ok'), one(NINA, 'stale')])).toBe('ok');
    expect(gapWords([one(LEA, 'ok'), one(NINA, 'stale')], names)).toEqual([
      'Pas de réponse de Reveal pour Nina.',
    ]);
    expect(gapWords([one(LEA, 'ok', 1)], names)[0]).toMatch(/^1 autre abonné est arrivé avant Impera/u);
    expect(gapWords([one(LEA, 'ok', 3), one(NINA, 'ok', 4)], names)[0]).toMatch(/^7 autres abonnés/u);
    expect(gapWords([one(LEA, 'ok')], names)).toEqual([]);
  });
});
