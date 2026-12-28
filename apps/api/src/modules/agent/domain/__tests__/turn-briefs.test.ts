import { describe, expect, it } from 'vitest';

import { CARE_BRIEF, CARE_TONE_HINTS } from '../care';
import { DEFAULT_GUARD_SETTINGS } from '../guards';
import {
  aftercareBrief,
  answeredBrief,
  cameBackIfWaited,
  careBrief,
  followUpBrief,
  NEUTRAL_BRIEF,
  offeredBrief,
  quietBriefOf,
  trappedBrief,
  withDiscountAsked,
  withHints,
  withinCursor,
  asksHim,
  withoutEmojiIfDue,
  type TurnReading,
} from '../turn-briefs';
import {
  CAME_BACK_BRIEF,
  COMPLIMENT_BRIEF,
  FLIRT_HINT,
  NO_EMOJI_HINT,
  QUESTION_STREAK_HINT,
  NAMED_MEDIA_HINT,
  LIGHT_TEASE_HINT,
  NO_OPENING_HINT,
  STEER_BACK_BRIEF,
  TASTES_KYC_HINT,
  SUGGESTIVE_HINT,
} from '../turn-texts';

// An invented reading of an invented fan's message.
const READ: TurnReading = {
  intent: 'small_talk',
  sentiment: 'positive',
  factsProposed: [],
  risks: [],
  action: 'reply',
  replyBrief: 'Lui demander sa journée.',
  toneHints: ['légère'],
};

describe('the briefs code writes', () => {
  it('follows up on his silence in whole hours, at least one, in the spirit she wrote', () => {
    expect(followUpBrief({ silentHours: 0.2, spirit: null }).replyBrief).toContain('depuis 1 h.');
    const brief = followUpBrief({ silentHours: 26.6, spirit: 'légère' });
    expect(brief.replyBrief).toContain('depuis 27 h.');
    expect(brief.replyBrief).toContain('Dans l’esprit de ses relances : légère');
    expect(brief.toneHints).toEqual([NO_OPENING_HINT, 'court, une seule bulle']);
  });

  it('stays in the moment after a step bought mid-script, and thanks him tenderly otherwise', () => {
    expect(aftercareBrief({ saleType: 'ppv', scriptGoesOn: true }).sentiment).toBe('aroused');
    const tip = aftercareBrief({ saleType: 'tip', scriptGoesOn: false });
    expect(tip.sentiment).toBe('positive');
    expect(tip.replyBrief).toContain('pourboire');
  });

  it('writes the follow-up first, her word after a sale next, a neutral answer otherwise', () => {
    const followUp = { silentHours: 3, spirit: null };
    const aftercare = { saleType: 'tip' as const, scriptGoesOn: false };
    expect(quietBriefOf(followUp, aftercare)).toEqual(followUpBrief(followUp));
    expect(quietBriefOf(undefined, aftercare)).toEqual(aftercareBrief(aftercare));
    expect(quietBriefOf(undefined, undefined)).toBe(NEUTRAL_BRIEF);
  });
});

describe('the brief as code reshapes it', () => {
  it('reads « fais-moi un prix » as a price objection, whatever the brain said', () => {
    expect(withDiscountAsked(READ, 'Fais-moi un prix')).toMatchObject({
      intent: 'price_objection',
      objection: 'asks_discount',
    });
    expect(withDiscountAsked(READ, 'Ça va ?')).toBe(READ);
  });

  it('answers a trap with its own brief and hints, and leaves the rest', () => {
    expect(trappedBrief(READ, { isTrap: false, signals: [] })).toBe(READ);
    const trapped = trappedBrief(
      { ...READ, action: 'offer' },
      { isTrap: true, signals: [], replyBrief: 'Elle s’en amuse.', toneHints: ['taquine'] },
    );
    expect(trapped).toMatchObject({
      action: 'reply',
      replyBrief: 'Elle s’en amuse.',
      toneHints: ['taquine'],
    });
  });

  it('slows him down on a doubt without asking his age, coldly (Charles 23/12/2026)', () => {
    const steer = { kind: 'steer_back', reason: 'age_unconfirmed' } as const;
    expect(withinCursor(READ, steer).replyBrief).toBe(STEER_BACK_BRIEF.age_unconfirmed);
    // His age in doubt, she keeps no warmth going (eval pass of #1300, « j'aime quand ça monte »).
    expect(STEER_BACK_BRIEF.age_unconfirmed).toContain('sans entretenir la chaleur');
    expect(STEER_BACK_BRIEF.age_unconfirmed_resumed).toContain('sans entretenir la chaleur');
    expect(STEER_BACK_BRIEF.age_unconfirmed).toContain('sans lui demander son âge');
  });

  it('never treats a fan resumed as a stranger (fil Trous, 03/12)', () => {
    const steer = { kind: 'steer_back', reason: 'age_unconfirmed' } as const;
    expect(withinCursor(READ, steer, true).replyBrief).toBe(STEER_BACK_BRIEF.age_unconfirmed_resumed);
    expect(STEER_BACK_BRIEF.age_unconfirmed_resumed).toContain('jamais comme une inconnue');
    const early = { kind: 'steer_back', reason: 'too_early' } as const;
    expect(withinCursor(READ, early, true).replyBrief).toBe(STEER_BACK_BRIEF.too_early);
  });

  it('reframes him once, lightly, then follows him by his tastes (Charles 23/12/2026)', () => {
    expect(STEER_BACK_BRIEF.too_early).toContain('une seule fois');
    expect(STEER_BACK_BRIEF.too_early).toContain('sans question sur lui');
    expect(withinCursor(READ, { kind: 'free', fromTastes: true }).toneHints).toContain(TASTES_KYC_HINT);
    expect(withinCursor(READ, { kind: 'free' }).toneHints).not.toContain(TASTES_KYC_HINT);
  });

  it('welcomes a flirt it may not take further, in code’s words', () => {
    const flirt: TurnReading = { ...READ, intent: 'flirt' };
    expect(withinCursor(flirt, { kind: 'no_opening' })).toMatchObject({
      replyBrief: COMPLIMENT_BRIEF,
      toneHints: ['assurée', 'joueuse', 'chaleureuse', NO_OPENING_HINT],
    });
    // Never told to thank him: « merci » became the whole answer (audit du 25/12/2026).
    expect(`${COMPLIMENT_BRIEF} ${FLIRT_HINT}`).not.toContain('remercie');
    // « Je t'aime » is no compliment: the brain's brief stays.
    const loves: TurnReading = { ...flirt, occasion: 'says_love' };
    expect(withinCursor(loves, { kind: 'no_opening' }, false)).toMatchObject({
      replyBrief: READ.replyBrief,
      toneHints: ['légère', NO_OPENING_HINT],
    });
    expect(withinCursor(READ, { kind: 'no_opening' }, false).toneHints).toEqual(['légère', NO_OPENING_HINT]);
    expect(withinCursor(READ, { kind: 'no_opening', mayTease: true }, false).toneHints).toEqual(['légère']);
    expect(withinCursor(flirt, { kind: 'no_opening', mayTease: true }, false).toneHints).toContain(
      LIGHT_TEASE_HINT,
    );
    expect(withinCursor(loves, { kind: 'no_opening', mayTease: true }, false).toneHints).toEqual(['légère']);
    const offer: TurnReading = { ...flirt, action: 'offer' };
    expect(withinCursor(offer, { kind: 'no_opening', mayTease: true }, false).toneHints).toEqual([
      'légère',
      FLIRT_HINT,
    ]);
    expect(withinCursor(READ, { kind: 'suggestive_only' }, false).toneHints).toEqual([
      'légère',
      SUGGESTIVE_HINT,
    ]);
    expect(withinCursor(READ, { kind: 'free' }, false)).toBe(READ);
  });

  it('never waits twice: the second time she asks whether he is back', () => {
    const waiting: TurnReading = { ...READ, action: 'wait' };
    expect(cameBackIfWaited(waiting, true)).toMatchObject({ action: 'reply', replyBrief: CAME_BACK_BRIEF });
    expect(cameBackIfWaited(waiting, false)).toBe(waiting);
    expect(cameBackIfWaited(READ, true)).toBe(READ);
  });

  it('never says a media he names exists or will come, when only words go (Charles 23/12)', () => {
    const asks: TurnReading = { ...READ, intent: 'asks_for_media' };
    const refusedOffer: TurnReading = { ...asks, action: 'offer' };
    expect(offeredBrief(asks, undefined, false).toneHints).toContain(NAMED_MEDIA_HINT);
    expect(offeredBrief(refusedOffer, undefined, true).toneHints).toContain(NAMED_MEDIA_HINT);
    // A media goes with it, code already set the brief, his sales are frozen, or he asks nothing: not said.
    expect(offeredBrief(asks, 'free', false).toneHints).not.toContain(NAMED_MEDIA_HINT);
    expect(offeredBrief(asks, undefined, false, false, true).toneHints).not.toContain(NAMED_MEDIA_HINT);
    expect(offeredBrief(asks, undefined, true, true).toneHints).not.toContain(NAMED_MEDIA_HINT);
    expect(offeredBrief(READ, undefined, false).toneHints).not.toContain(NAMED_MEDIA_HINT);
  });

  it('offers only a paid step, and answers instead of an offer refused', () => {
    const offer: TurnReading = { ...READ, action: 'offer' };
    expect(offeredBrief(READ, 'paid', false).action).toBe('offer');
    expect(offeredBrief(offer, 'free', false).action).toBe('reply');
    expect(offeredBrief(offer, undefined, false)).toBe(offer);
    expect(offeredBrief(offer, undefined, true).replyBrief).toContain('sans rien proposer de payant');
    expect(offeredBrief({ ...offer, intent: 'asks_for_media' }, undefined, true).replyBrief).toContain(
      'Il demande de son contenu',
    );
    // His sales frozen: no « yes, later » either (eval pass of 27/11), nor « ça peut arriver » (eval pass of #1297).
    const frozen = offeredBrief({ ...offer, intent: 'asks_for_media' }, undefined, true, true).replyBrief;
    expect(frozen).toContain('sans rien proposer de payant');
    expect(frozen).toContain('rien de promis ni d’annoncé');
    expect(frozen).not.toContain('garde le mystère');
    // Nothing offered at all, the same brief (eval pass of #1300); an offer that goes, or another intent, untouched.
    const asks: TurnReading = { ...READ, intent: 'asks_for_media' };
    expect(offeredBrief(asks, undefined, false, true).replyBrief).toBe(frozen);
    expect(offeredBrief(asks, undefined, false, false).replyBrief).toBe(asks.replyBrief);
    expect(offeredBrief(READ, undefined, false, true).replyBrief).toBe(READ.replyBrief);
    expect(offeredBrief(asks, 'paid', false, true).action).toBe('offer');
    expect(offeredBrief(asks, 'free', false, true).replyBrief).toBe(asks.replyBrief);
    // A brief code already set (here slowing him down, his age unconfirmed) outranks the sale's (réserve sur #1307).
    const steered = withinCursor(asks, { kind: 'steer_back', reason: 'age_unconfirmed' }, false);
    expect(offeredBrief(steered, undefined, false, true, true).replyBrief).toBe(
      STEER_BACK_BRIEF.age_unconfirmed,
    );
    expect(offeredBrief(steered, undefined, true, true, true).replyBrief).toBe(
      STEER_BACK_BRIEF.age_unconfirmed,
    );
    expect(offeredBrief({ ...steered, action: 'offer' }, undefined, true, true, true).action).toBe('reply');
  });

  it('answers from the care brief first, then from a custom order’s', () => {
    const care = careBrief(READ);
    expect(care).toMatchObject({ action: 'reply', replyBrief: CARE_BRIEF, toneHints: [...CARE_TONE_HINTS] });
    expect(answeredBrief(true, READ, undefined, READ)).toEqual(care);
    const order = { kind: 'reply', brief: 'Elle ne promet rien.', opens: false } as const;
    expect(answeredBrief(false, READ, order, READ)).toMatchObject({
      replyBrief: 'Elle ne promet rien.',
      toneHints: ['légère', NO_OPENING_HINT],
    });
    expect(answeredBrief(false, READ, { kind: 'handoff' }, READ)).toBe(READ);
  });

  it('adds hints after the brief’s own, and no emoji once her last answers all carried one', () => {
    expect(withHints(READ, ['a', 'b']).toneHints).toEqual(['légère', 'a', 'b']);
    const emojis = [
      { from: 'creator' as const, text: 'Coucou 😘' },
      { from: 'fan' as const, text: 'Salut' },
      { from: 'creator' as const, text: 'Oui 😊' },
      { from: 'fan' as const, text: 'Ok' },
      { from: 'creator' as const, text: 'Top 😄' },
      { from: 'fan' as const, text: 'Et toi ?' },
    ];
    expect(withoutEmojiIfDue(READ, emojis, DEFAULT_GUARD_SETTINGS).toneHints).toEqual([
      'légère',
      NO_EMOJI_HINT,
    ]);
    expect(withoutEmojiIfDue(READ, emojis.slice(2), DEFAULT_GUARD_SETTINGS)).toBe(READ);
  });

  it('asks no question once her last answers all asked him one, so it never reads as an interrogation', () => {
    const asking = [
      { from: 'creator' as const, text: 'Et toi, tu fais quoi' },
      { from: 'fan' as const, text: 'Je bosse' },
      { from: 'creator' as const, text: 'Dans quoi ?' },
      { from: 'fan' as const, text: 'La logistique' },
      { from: 'creator' as const, text: 'Ça te plaît ?' },
      { from: 'fan' as const, text: 'Bof' },
      { from: 'creator' as const, text: 'Pourquoi ?' },
      { from: 'fan' as const, text: 'Trop de stress' },
    ];
    expect(withoutEmojiIfDue(READ, asking, DEFAULT_GUARD_SETTINGS).toneHints).toEqual([
      'légère',
      QUESTION_STREAK_HINT,
    ]);
    expect(withoutEmojiIfDue(READ, asking.slice(2, 8), DEFAULT_GUARD_SETTINGS).toneHints).toEqual([
      'légère',
      QUESTION_STREAK_HINT,
    ]);
    const telling = [{ from: 'creator' as const, text: 'Moi je sors du taf' }, ...asking.slice(1, 6)];
    expect(withoutEmojiIfDue(READ, telling, DEFAULT_GUARD_SETTINGS)).toBe(READ);
  });

  it('counts her questions written without a question mark in her streak', () => {
    const asking = [
      { from: 'creator' as const, text: 'Merci beau gosse 😏\nc’est quoi qui t’a plu' },
      { from: 'fan' as const, text: 'Ton sourire' },
      { from: 'creator' as const, text: 'Grenoble c’est juste à côté... t’as quel âge toi' },
      { from: 'fan' as const, text: '34' },
      { from: 'creator' as const, text: '34... tu te sens déjà vieux ou pas' },
      { from: 'fan' as const, text: 'Un peu' },
    ];
    expect(withoutEmojiIfDue(READ, asking, DEFAULT_GUARD_SETTINGS).toneHints).toContain(QUESTION_STREAK_HINT);
  });

  it.each([
    ['c’est quoi qui t’a plu', true],
    ['qu’est-ce qui te tente le plus', true],
    ['et toi ta soirée', true],
    ['neuf ans de plus que moi, tu te sens vieux ou pas', true],
    ['tu fais quoi', true],
    ['moi je suis posée avec mon chat', false],
    ['tu vas me faire fondre si tu continues', false],
    ['merci, ça me fait plaisir 😌', false],
  ])('reads « %s » as asking him: %s', (bubble, asks) => {
    expect(asksHim(bubble)).toBe(asks);
  });
});
