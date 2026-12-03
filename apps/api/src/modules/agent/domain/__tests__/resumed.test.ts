import type { MeetingTierSettings } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import { asLastWriting, wantsRewrite } from '../guards';
import { relationshipTier } from '../meeting';
import {
  checkStrangerQuestions,
  knownHoursFrom,
  relationshipStartOf,
  resumedModeOf,
  withResumedKyc,
} from '../resumed';
import { sexualizationDecision, type SexualizationLimits } from '../sexualization';
import { describeSituation } from '../situation';
import { fanStanding } from '../standing';
import { knownHoursOf, relationshipOf } from '../turn-history';

/** « Fan repris » (Charles, 03/12/2026). Every value is invented: no delay, threshold or phrase of the method. */
const now = new Date('2026-12-03T15:00:00Z');
const yesterday = new Date('2026-12-02T15:00:00Z');
const longAgo = new Date('2026-05-10T15:00:00Z');
const TZ = 'Europe/Paris';
const tiers: MeetingTierSettings = { newFanHours: 11, closeFanHours: 222, veryCloseFanHours: 3_333 };
const limits: SexualizationLimits = {
  initiateAfterHours: 77,
  minHoursBeforeFollowing: 55,
  minDesireToOpen: 0,
};

describe('relationshipStartOf', () => {
  it('dates a fan who is not resumed from his first message, and from now with none', () => {
    expect(relationshipStartOf({ firstMessageAt: yesterday }, now)).toEqual({
      relationshipStartedAt: yesterday,
    });
    expect(relationshipStartOf({ firstMessageAt: null, resumed: null }, now)).toEqual({
      relationshipStartedAt: now,
    });
  });

  it('dates a fan resumed from the platform’s date, never his first message Impera holds', () => {
    expect(
      relationshipStartOf({ firstMessageAt: yesterday, resumed: { platformSince: longAgo } }, now),
    ).toEqual({
      relationshipStartedAt: longAgo,
    });
    // His first message is older still: the earlier of the two.
    expect(
      relationshipStartOf({ firstMessageAt: longAgo, resumed: { platformSince: yesterday } }, now),
    ).toEqual({
      relationshipStartedAt: longAgo,
    });
  });

  it('holds a fan resumed without a date as known long, past any delay', () => {
    const start = relationshipStartOf({ firstMessageAt: yesterday, resumed: { platformSince: null } }, now);
    expect(start.longKnown).toBe(true);
    expect(knownHoursFrom({ now, ...start })).toBe(Number.POSITIVE_INFINITY);
    expect(knownHoursOf({ now, ...start })).toBe(Number.POSITIVE_INFINITY);
    expect(knownHoursFrom({ now, relationshipStartedAt: yesterday })).toBe(24);
  });
});

describe('what reads their seniority treats a fan resumed as known long', () => {
  const resumed: { now: Date; relationshipStartedAt: Date; longKnown: true } = {
    now,
    relationshipStartedAt: yesterday,
    longKnown: true,
  };
  const fresh = { now, relationshipStartedAt: yesterday };

  it('his meeting tier climbs as a close fan’s, never as a new one’s, and stops below the closest without a date', () => {
    // « Inconnu » is not « the oldest » (fil Trous, 03/12): paid, he stops just below the very close tier.
    expect(relationshipTier(relationshipOf({ ...resumed, spentCents: 1 }), tiers)).toBe(4);
    const dated = { now, relationshipStartedAt: longAgo };
    expect(relationshipTier(relationshipOf({ ...dated, spentCents: 1 }), tiers)).toBe(5);
    expect(relationshipTier(relationshipOf({ ...resumed, spentCents: 0 }), tiers)).toBe(2);
    expect(relationshipTier(relationshipOf({ ...fresh, spentCents: 0 }), tiers)).toBe(2);
    expect(relationshipTier(relationshipOf({ ...fresh, spentCents: 1 }), tiers)).toBe(3);
  });

  it('the delays before sexualising are passed, and his adult age is still required', () => {
    const context = { ageConfirmed: true, noExplicit: false, fanSexualizes: true, desire: 1, limits };
    expect(sexualizationDecision({ ...context, relationshipHours: knownHoursOf(resumed) })).toEqual({
      kind: 'free',
    });
    expect(sexualizationDecision({ ...context, relationshipHours: knownHoursOf(fresh) })).toEqual({
      kind: 'steer_back',
      reason: 'too_early',
    });
    // Never his age: a fan resumed with no confirmed age is steered back as anyone.
    expect(
      sexualizationDecision({ ...context, ageConfirmed: false, relationshipHours: knownHoursOf(resumed) }),
    ).toEqual({ kind: 'steer_back', reason: 'age_unconfirmed' });
    expect(
      sexualizationDecision({ ...context, noExplicit: true, relationshipHours: knownHoursOf(resumed) }),
    ).toEqual({ kind: 'suggestive_only' });
  });

  it('his time-waster standing counts him as known long', () => {
    const facts = { now, spentCents: 0, unenteredScripts: 4 };
    const rule = { minUnenteredScripts: 2, provenHours: 999 };
    expect(fanStanding({ ...facts, knownHours: knownHoursOf(resumed) }, rule)).toBe('proven_time_waster');
    expect(fanStanding({ ...facts, knownHours: knownHoursOf(fresh) }, rule)).toBe('time_waster');
  });

  it('« ils se parlent depuis » never says a day for a fan known long', () => {
    const situation = { ...resumed, timeZone: TZ, spentCents: 0 };
    expect(describeSituation(situation)).toContain('Ils se parlent depuis longtemps.');
    expect(describeSituation({ ...fresh, timeZone: TZ, spentCents: 0 })).toContain(
      'Ils se parlent depuis 24 h.',
    );
  });
});

describe('resumedModeOf', () => {
  it('is nothing for a fan who is not resumed', () => {
    expect(resumedModeOf({ kycKnown: [] }, now, TZ)).toBeUndefined();
    expect(resumedModeOf({ resumed: null }, now, TZ)).toBeUndefined();
  });

  it('says his card incomplete while a line she may ask has no value; with no setting, nothing left today', () => {
    const resumed = { platformSince: null };
    expect(resumedModeOf({ resumed, kycKnown: ['first_name'] }, now, TZ)).toEqual({
      cardIncomplete: true,
      linesLeftToday: 0,
      ageOpen: true,
    });
    const full = ['first_name', 'location', 'age', 'job', 'hobbies', 'situation'];
    expect(resumedModeOf({ resumed, kycKnown: full }, now, TZ)?.cardIncomplete).toBe(false);
  });

  it('counts the lines learned today on her clock against her setting, and carries her detour', () => {
    const resumed = { platformSince: null };
    const settings = { linesPerDay: 3, detour: 'une forme inventée' };
    const morning = new Date('2026-12-03T06:00:00Z');
    // 23:30 in Paris on the 2nd is still yesterday on her clock at 16:00 on the 3rd.
    const lateYesterday = new Date('2026-12-02T22:30:00Z');
    const mode = resumedModeOf(
      { resumed, kycLearnedAt: [morning, yesterday, lateYesterday] },
      now,
      TZ,
      settings,
    );
    expect(mode?.linesLeftToday).toBe(2);
    expect(mode?.detour).toBe('une forme inventée');
    expect(
      resumedModeOf({ resumed, kycLearnedAt: [morning, morning, morning, morning] }, now, TZ, settings)
        ?.linesLeftToday,
    ).toBe(0);
  });
});

describe('withResumedKyc: the lines of his card her setting leaves today', () => {
  const brief = { kycMissing: ['Prénom', 'Localisation', 'Âge'], replyBrief: 'x' };
  const mode = (linesLeftToday: number, ageOpen: boolean) => ({
    cardIncomplete: true,
    linesLeftToday,
    ageOpen,
  });

  it('leaves a fan who is not resumed as read', () => {
    expect(withResumedKyc(brief, undefined)).toBe(brief);
  });

  it('keeps the first lines the brain names, as many as are left today', () => {
    expect(withResumedKyc(brief, mode(1, false))).toEqual({ kycMissing: ['Prénom'], replyBrief: 'x' });
    expect(withResumedKyc(brief, mode(2, false)).kycMissing).toEqual(['Prénom', 'Localisation']);
  });

  it('keeps his age whenever his card lacks it, even with nothing left today (fil Trous, 03/12)', () => {
    expect(withResumedKyc(brief, mode(1, true)).kycMissing).toEqual(['Âge', 'Prénom']);
    expect(withResumedKyc(brief, mode(0, true)).kycMissing).toEqual(['Âge']);
    expect(withResumedKyc({ kycMissing: ['age'] }, mode(0, true)).kycMissing).toEqual(['age']);
  });

  it('keeps none with nothing left today and his age known', () => {
    expect(withResumedKyc(brief, mode(0, false)).kycMissing).toEqual([]);
  });
});

describe('the mode « fan repris » in the situation', () => {
  const situation = { now, relationshipStartedAt: longAgo, timeZone: TZ, spentCents: 0 };
  const resumed = (linesLeftToday: number, ageOpen: boolean, detour?: string) => ({
    cardIncomplete: true,
    linesLeftToday,
    ageOpen,
    ...(detour !== undefined && { detour }),
  });

  it('tells her she knows him, keeps the tone and never asks a stranger’s question', () => {
    const text = describeSituation({ ...situation, resumed: resumed(1, false) });
    expect(text).toContain('Elle le connaît déjà');
    expect(text).toContain('question d’inconnue');
    expect(text).toContain('par détour,');
    expect(text).toContain('1 chose au plus');
    expect(describeSituation(situation)).not.toContain('Elle le connaît déjà');
  });

  it('says the detour’s form only as her persona gives it', () => {
    expect(describeSituation({ ...situation, resumed: resumed(2, false, 'une forme inventée') })).toContain(
      'par détour (une forme inventée)',
    );
  });

  it('lets her seek his age by a detour any day while his card lacks it', () => {
    const open = describeSituation({ ...situation, resumed: resumed(0, true) });
    expect(open).toContain('Son âge, elle ne le connaît pas encore');
    expect(open).toContain('son âge mis à part');
    expect(describeSituation({ ...situation, resumed: resumed(0, false) })).not.toContain(
      'Son âge, elle ne le connaît pas encore',
    );
  });

  it('tells her to seek nothing new with nothing left today', () => {
    const text = describeSituation({ ...situation, resumed: resumed(0, false) });
    expect(text).toContain('elle ne cherche rien de nouveau sur lui');
    expect(text).not.toContain('par détour');
  });
});

describe('checkStrangerQuestions (garde stranger_question)', () => {
  it.each([
    'c’est quoi ton prénom ?',
    'Tu t’appelles comment au fait ?',
    't’habites où ?',
    'Tu viens d’où toi ?',
    't’as quel âge ?',
    'Quel âge tu as ?',
    'et tu fais quoi dans la vie ?',
    'tu bosses dans quoi ?',
    'c’est quoi ton métier ?',
    'how old are you?',
  ])('finds a stranger’s question put cold: %s', (text) => {
    expect(checkStrangerQuestions(['coucou 😘', text], false)).toEqual([
      expect.objectContaining({ code: 'stranger_question', severity: 'soft', bubbleIndex: 1 }),
    ]);
  });

  it.each([
    'rappelle-moi ton prénom, j’ai un trou 🙈',
    'tu fais quoi déjà dans la vie ?',
    'je parie que t’as quel âge… 30 ?',
    'devine d’où tu viens selon moi',
    'tu as passé une bonne journée ?',
    'ton boulot ça va mieux depuis lundi ?',
    'tu habites toujours près de la mer ?',
  ])('lets a detour or a question of someone who knows him through: %s', (text) => {
    expect(checkStrangerQuestions([text], false)).toEqual([]);
    expect(checkStrangerQuestions([text], true)).toEqual([]);
  });

  it('rewrites his age asked cold once, never blocking, while his card lacks it (fil Trous, 03/12)', () => {
    expect(checkStrangerQuestions(['t’as quel âge ?'], true)).toEqual([
      expect.objectContaining({ code: 'stranger_age_question', severity: 'soft', bubbleIndex: 0 }),
    ]);
    // A first name asked cold stays the blocking-after-rewrite guard, his age open or not.
    expect(checkStrangerQuestions(['c’est quoi ton prénom ?'], true)).toEqual([
      expect.objectContaining({ code: 'stranger_question' }),
    ]);
  });

  it('a fan resumed without an age who goes too fast: his age asked cold is written again, then goes', () => {
    const cold = checkStrangerQuestions(['haha doucement toi… t’as quel âge ?'], true);
    expect(wantsRewrite(cold)).toBe(true);
    expect(asLastWriting(cold)).toEqual([expect.objectContaining({ severity: 'soft' })]);
    // With his age on his card, asking it again blocks after the rewrite, as any stranger's question.
    expect(asLastWriting(checkStrangerQuestions(['t’as quel âge ?'], false))).toEqual([
      expect.objectContaining({ code: 'stranger_question', severity: 'blocking' }),
    ]);
  });

  it('keeps « déjà » and « again » as a detour: « t’habites où déjà » is one', () => {
    expect(checkStrangerQuestions(['t’habites où déjà ?', 'where do you live again?'], false)).toEqual([]);
  });

  it('never lets a detour in one sentence cover a cold question in another', () => {
    expect(
      checkStrangerQuestions(['rappelle-moi ce que tu m’as dit. Et t’as quel âge ?'], false),
    ).toHaveLength(1);
  });
});
