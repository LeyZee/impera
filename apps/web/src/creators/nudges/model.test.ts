import { ConversationIdSchema, OutreachSettingSchema, type OutreachSetting } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import {
  dayCostEuros,
  daysWords,
  decisionWords,
  draftOf,
  isChanged,
  missingOf,
  neverTo,
  problemOf,
  settingOf,
  stateWords,
  summaryOf,
  switched,
  typed,
  type Decision,
} from './model';

/** Invented values, none of them the agency's. */
const SET: OutreachSetting = OutreachSettingSchema.parse({
  waitingRound: { maxWaitDays: 6, maxPerRound: 11 },
  nudges: {
    enabled: true,
    quietHours: { whale: 13, very_good: 17, good: 19, payer: 59, new: null },
    maxPerDay: 2,
    secondAfterHours: 7,
    unansweredWaitHours: 31,
    unansweredBeforeSpacing: 3,
    spacedDays: [5, 9],
    afterMassMessageHours: 0,
    maxPerDayAllFans: 34,
    maxAwaiting: 12,
    validHours: 8,
  },
});
const NONE: OutreachSetting = { waitingRound: null, nudges: null };

describe('Relances, what is typed and what is saved', () => {
  it('shows the stored settings and gives them back the same', () => {
    const draft = draftOf(SET);
    expect(problemOf(draft)).toBeNull();
    expect(settingOf(draft, SET)).toEqual(SET);
    expect(isChanged(draft, SET)).toBe(false);
    expect(OutreachSettingSchema.safeParse(settingOf(draft, SET)).success).toBe(true);
  });

  it('asks for every number on the first setting, and suggests none', () => {
    const { draft, note } = switched(draftOf(NONE), 'nudges', true);
    expect(note).toBe('Elle repasse aussi chaque heure');
    expect(draft.values).toEqual({});
    expect(missingOf(draft)).toHaveLength(15);
    expect(problemOf(draft)).toEqual({ text: 'Il manque 15 nombres', field: 'whale' });
    // « Jamais » is an answer; two a day asks for one more.
    expect(missingOf(neverTo(draft, 'whale'))[0]).toBe('very_good');
    expect(missingOf({ ...draft, two: true })).toContain('second');
    // Switched off again: nothing to ask, nothing to save.
    const off = switched(draft, 'round', false);
    expect(off.note).toBe('Ses relances s’éteignent aussi');
    expect(isChanged(off.draft, NONE)).toBe(false);
  });

  it('keeps her numbers when her nudges are switched off, even with a field emptied', () => {
    const off = switched(typed(draftOf(SET), 'payer', null), 'nudges', false).draft;
    expect(problemOf(off)).toBeNull();
    expect(settingOf(off, SET)).toEqual({ ...SET, nudges: SET.nudges && { ...SET.nudges, enabled: false } });
  });

  it('holds back what the server would refuse', () => {
    const draft = draftOf(SET);
    expect(problemOf(typed(draft, 'last', 5))).toEqual({
      text: 'Le dernier essai doit venir après l’autre',
      field: 'last',
    });
    expect(problemOf(typed(draft, 'second', 24))).toEqual({
      text: 'Un nombre sort des limites : de 1 à 23',
      field: 'second',
    });
    expect(problemOf(typed(draft, 'afterMass', 0))).toBeNull();
  });

  it('gives a tier back once a number is typed for it', () => {
    const draft = typed(draftOf(SET), 'new', 21);
    expect(settingOf(draft, SET).nudges?.quietHours.new).toBe(21);
    expect(isChanged(draft, SET)).toBe(true);
  });

  it('reads a folded group as a sentence', () => {
    const draft = draftOf(SET);
    expect(summaryOf('wait', draft)).toBe('De 13 à 59 h sans se parler, jamais : nouveau');
    expect(summaryOf('fan', draft)).toBe('Deux par jour, puis 31 h s’il ne répond pas');
    expect(summaryOf('fine', draft)).toBe('S’espace après 3 sans réponse, 12 à valider au plus');
    expect(summaryOf('round', draft)).toBe('Messages de moins de 6 jours, 11 fans par passage');
    expect(summaryOf('round', typed(draft, 'maxDays', null))).toBe('Des nombres manquent');
    expect([daysWords(48), daysWords(50), daysWords(72)]).toEqual(['', '2 jours et 2 h', '3 jours']);
    expect([dayCostEuros(3), dayCostEuros(34)]).toEqual([1, 3]);
  });

  it('says where they stand in the list', () => {
    const read = (data: OutreachSetting | undefined, failed = false) => ({ data, failed });
    expect(stateWords(read(undefined), false)).toEqual({});
    expect(stateWords(read(undefined, true), false)).toEqual({ state: 'Réglages illisibles', warn: true });
    expect(stateWords(read(NONE), false).state).toBe('À régler');
    expect(stateWords(read(SET), false).state).toBe('Elle choisit le moment');
    expect(stateWords(read(SET), true).state).toBe('En pause');
    expect(
      stateWords(read({ ...SET, nudges: SET.nudges && { ...SET.nudges, enabled: false } }), false).state,
    ).toBe('Elle ne choisit pas le moment');
  });
});

describe('her decisions in words', () => {
  /** A Tuesday, 15 h in Paris. */
  const NOW = new Date('2026-11-10T14:00:00.000Z');
  const words = (change: Partial<Decision>) =>
    decisionWords(
      {
        conversationId: ConversationIdSchema.parse('0199f2a0-0000-7000-8000-0000000000c1'),
        fanDisplayName: 'fan_17',
        decision: 'wait',
        decidedAt: NOW.toISOString(),
        until: '2026-11-13T00:00:00.000Z',
        reason: 'Il rentre ce jour-là.',
        code: null,
        draftStatus: null,
        ...change,
      },
      'Europe/Paris',
      NOW,
    );

  it('names the day she waits for', () => {
    expect(words({})).toEqual({
      title: 'fan_17, elle attend vendredi',
      why: 'Il rentre ce jour-là.',
      icon: 'waiting',
    });
    expect(words({ until: '2026-11-11T14:00:00.000Z' }).title).toBe('fan_17, elle attend demain');
    expect(words({ until: '2026-11-26T00:00:00.000Z' }).title).toBe(
      'fan_17, elle attend le jeudi 26 novembre',
    );
  });

  it('says what became of her message, and never a raw code', () => {
    expect(words({ decision: 'write', draftStatus: 'pending' }).title).toBe('fan_17, message à valider');
    expect(words({ decision: 'write', draftStatus: 'sent', fanDisplayName: null }).title).toBe(
      'Un fan, message envoyé',
    );
    expect(words({ decision: 'refused', code: 'already_said' })).toMatchObject({
      title: 'fan_17, pas écrit',
      why: 'Elle allait redire un message déjà écrit.',
    });
    expect(words({ decision: 'refused', code: 'anything_else' }).why).toBe(
      'Son message n’a pas passé les contrôles.',
    );
  });
});
