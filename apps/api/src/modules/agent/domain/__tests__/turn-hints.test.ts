import { describe, expect, it } from 'vitest';

import { asksHerToTellIt } from '../fantasy-told';
import { NO_QUESTION_HINT } from '../pace';
import type { TurnReading } from '../turn-briefs';
import {
  asksAvailabilityNow,
  farewellNow,
  occasionHintsOf,
  pacedHints,
  teaseSaid,
  toneHintsOfTurn,
  type AnswerLeads,
  type TurnHintFacts,
} from '../turn-hints';
import type { SextingMoment } from '../turn-sexting';
import {
  DOUBT_HINTS,
  HAGGLE_HINTS,
  REFUSAL_HINTS,
  ABANDON_HINTS,
  AFTERGLOW_HINTS,
  AFTERGLOW_HIS_GOODNIGHT_HINT,
  ANNOYED_HINT,
  COMPLIMENT_HINT,
  ASK_AVAILABILITY_HINT,
  ASKS_IF_BOT_AGAIN_HINT,
  ASKS_IF_BOT_HINT,
  BOT_PROOF_HINT,
  BOT_PROOF_REASSURE_HINT,
  CUSTOM_INSTEAD_HINT,
  CUSTOM_MID_SCRIPT_HINT,
  EXPLICIT_PHOTO_HINTS,
  FAREWELL_HINTS,
  HE_CAME_EARLY_HINT,
  HE_CAME_HINT,
  HER_PROJECTION_HINT,
  INSULT_HINT,
  KEEP_WARM_HINT,
  NO_MOANS_HINT,
  NOT_SHOWN_YET_HINT,
  ONE_NOTCH_HINT,
  OPENING_ALONE_HINT,
  OPENING_NOTCH_HINTS,
  leverHint,
  PROOF_HINTS,
  TELLS_FANTASY_HINT,
  REGISTER_HINTS,
  SPENDER_REGISTER_HINTS,
  TIME_WASTER_HINTS,
  AGE_GAME_GUESSED_HINT,
  AGE_GAME_HINT,
} from '../turn-texts';

const READ: TurnReading = {
  intent: 'small_talk',
  sentiment: 'positive',
  factsProposed: [],
  risks: [],
  action: 'reply',
  replyBrief: 'Lui répondre.',
  toneHints: [],
};

const NO_LEADS: AnswerLeads = {
  care: false,
  hasScriptStep: false,
  customOrder: false,
  objectionReply: false,
  trapped: false,
  steersBack: false,
};

const CALM: SextingMoment = {
  heCameUnpaid: false,
  inTension: false,
  limitReached: false,
  opensItHerself: false,
  opening: null,
  register: null,
  running: null,
  playOn: [],
  noScript: [],
  holdsBack: false,
  gauge: false,
  currentStepSheet: undefined,
  sexualTurn: false,
  projection: false,
  inAction: false,
  justBought: false,
  compliment: false,
  suggestsCustom: false,
  customMidScript: false,
  cameEarly: false,
  inPlay: false,
  haggling: false,
  hagglesBefore: 0,
  murmur: false,
  otherManWanted: false,
  degradedByHim: false,
  boughtMediaSheet: undefined,
  offScript: false,
  noFreeFinish: false,
  preparesSale: false,
};

const PLAIN: TurnHintFacts = {
  fanText: 'Ça va ?',
  care: false,
  heCame: false,
  farewell: null,
  asking: false,
  paced: [],
  reminds: false,
  meeting: undefined,
  insulted: false,
  afterInsult: false,
  annoyed: false,
  tellsFantasy: false,
  echo: null,
  memory: null,
  playsJealous: false,
  suspectsRival: false,
  workPhase: undefined,
  noSale: false,
  backToSale: false,
  warm: false,
  moreTonight: false,
  dayAnswered: false,
  occasionHints: [],
  sexting: CALM,
  timeWaster: undefined,
  spenderRegister: undefined,
  hasWaitingStep: false,
  complaint: false,
  refusal: null,
  teases: null,
};

describe('the hints of a turn', () => {
  it('says nothing on an ordinary answer', () => {
    expect(toneHintsOfTurn(PLAIN)).toEqual([]);
  });

  it('meets his haggling playful first, then firm, then weary (Charles 23/12)', () => {
    for (const [hagglesBefore, hint] of [
      [0, HAGGLE_HINTS[0]],
      [1, HAGGLE_HINTS[1]],
      [2, HAGGLE_HINTS[2]],
      [5, HAGGLE_HINTS[2]],
    ] as const) {
      const said = toneHintsOfTurn({
        ...PLAIN,
        sexting: { ...PLAIN.sexting, haggling: true, hagglesBefore },
      });
      expect(said).toContain(hint);
      expect(said.filter((one) => one.startsWith('il marchande'))).toHaveLength(1);
    }
  });

  it('says a doubt of hers in the place of insisting, never in the place of another move', () => {
    expect(toneHintsOfTurn({ ...PLAIN, refusal: 'insist', doubt: 'body' })).toEqual([DOUBT_HINTS.body]);
    expect(toneHintsOfTurn({ ...PLAIN, refusal: 'insist', doubt: null })).toEqual([REFUSAL_HINTS.insist]);
    expect(toneHintsOfTurn({ ...PLAIN, refusal: 'sulk', doubt: 'body' })).toEqual([REFUSAL_HINTS.sulk]);
  });

  it('names the custom mid-script once, never beside the custom-instead hint (Charles 27/11)', () => {
    const both = { ...CALM, suggestsCustom: true, customMidScript: true };
    expect(toneHintsOfTurn({ ...PLAIN, sexting: both })).toEqual([CUSTOM_MID_SCRIPT_HINT]);
    expect(toneHintsOfTurn({ ...PLAIN, sexting: { ...CALM, suggestsCustom: true } })).toEqual([
      CUSTOM_INSTEAD_HINT,
    ]);
  });

  it('lets his coming, a goodbye, or her question on his availability lead alone', () => {
    expect(
      toneHintsOfTurn({
        ...PLAIN,
        heCame: true,
        sexting: { ...CALM, cameEarly: true },
        farewell: 'away',
        warm: true,
      }),
    ).toEqual([HE_CAME_HINT, HE_CAME_EARLY_HINT, FAREWELL_HINTS.away]);
    expect(toneHintsOfTurn({ ...PLAIN, farewell: 'says_goodnight', warm: true })).toEqual([
      FAREWELL_HINTS.says_goodnight,
    ]);
    expect(toneHintsOfTurn({ ...PLAIN, asking: true, insulted: true })).toEqual([ASK_AVAILABILITY_HINT]);
  });

  it('keeps every other move in its order', () => {
    expect(
      toneHintsOfTurn({
        ...PLAIN,
        paced: ['pace'],
        insulted: true,
        warm: true,
        occasionHints: ['occasion'],
        sexting: { ...CALM, register: 'sensual', running: null, sexualTurn: true },
        timeWaster: 'slowed',
        spenderRegister: 'close',
        teases: 'first',
      }),
    ).toEqual([
      'pace',
      INSULT_HINT,
      NO_MOANS_HINT,
      KEEP_WARM_HINT,
      'occasion',
      REGISTER_HINTS.sensual,
      TIME_WASTER_HINTS.slowed,
      SPENDER_REGISTER_HINTS.close,
      ABANDON_HINTS.first,
    ]);
  });

  it('lets her worry, then reproach tenderly, a known fan back after a long absence (audit des règles, 25/12/2026)', () => {
    for (const hint of Object.values(SPENDER_REGISTER_HINTS)) {
      expect(hint).toContain('puis un reproche tendre');
      expect(hint).not.toContain('jamais un reproche sur une absence');
    }
  });

  it('says what her media did not show yet only while her script runs', () => {
    const running = {
      scriptRef: 'script-a',
      status: 'open' as const,
      steps: [],
      ignoredMessages: 0,
      startedAt: new Date('2026-11-20T20:00:00Z'),
      endedAt: null,
    };
    expect(
      toneHintsOfTurn({ ...PLAIN, sexting: { ...CALM, register: 'explicit', running, sexualTurn: true } }),
    ).toContain(NOT_SHOWN_YET_HINT);
  });

  it('projects her on him once the action is frank, never before (Charles 04/12)', () => {
    const at = (register: 'suggestive' | 'sensual' | 'explicit' | 'very_explicit') =>
      toneHintsOfTurn({ ...PLAIN, sexting: { ...CALM, register, running: null, sexualTurn: true } });
    expect(at('explicit')).toContain(HER_PROJECTION_HINT);
    expect(at('very_explicit')).toContain(HER_PROJECTION_HINT);
    expect(at('sensual')).not.toContain(HER_PROJECTION_HINT);
    expect(at('suggestive')).not.toContain(HER_PROJECTION_HINT);
  });

  it('keeps her goodbye in its order after an evening he took to its end (avenants du 04/12)', () => {
    expect(toneHintsOfTurn({ ...PLAIN, afterglow: 'debrief', warm: true })).toEqual([
      AFTERGLOW_HINTS.debrief,
    ]);
    expect(toneHintsOfTurn({ ...PLAIN, afterglow: 'rendezvous' })).toEqual([AFTERGLOW_HINTS.rendezvous]);
    expect(toneHintsOfTurn({ ...PLAIN, afterglow: 'goodnight' })).toEqual([AFTERGLOW_HINTS.goodnight]);
    // He says goodnight first: she thanks him and goes to bed too; once asleep, one sleepy line whatever he says.
    expect(toneHintsOfTurn({ ...PLAIN, afterglow: 'debrief', farewell: 'says_goodnight' })).toEqual([
      AFTERGLOW_HIS_GOODNIGHT_HINT,
    ]);
    expect(toneHintsOfTurn({ ...PLAIN, afterglow: 'asleep', farewell: 'says_goodnight' })).toEqual([
      AFTERGLOW_HINTS.asleep,
    ]);
    expect(toneHintsOfTurn({ ...PLAIN, afterglow: 'debrief', care: true })).not.toContain(
      AFTERGLOW_HINTS.debrief,
    );
  });

  it('names her switch’s notch and lever, and checks he is alone only at her avowal (méthode « Switch »)', () => {
    const at = (
      notch: 'allusion' | 'avowal' | 'scene',
      lever: 'moment' | 'callback' | null,
      checksAlone: boolean,
    ) =>
      toneHintsOfTurn({
        ...PLAIN,
        sexting: { ...CALM, opensItHerself: true, opening: { notch, lever, checksAlone } },
      });
    expect(at('allusion', 'moment', true)).toEqual([
      OPENING_NOTCH_HINTS.allusion,
      leverHint('moment'),
      ONE_NOTCH_HINT,
    ]);
    expect(at('avowal', 'callback', true)).toEqual([
      OPENING_NOTCH_HINTS.avowal,
      OPENING_ALONE_HINT,
      leverHint('callback'),
      ONE_NOTCH_HINT,
    ]);
    expect(at('avowal', 'callback', false)).not.toContain(OPENING_ALONE_HINT);
    expect(at('scene', null, true)).toEqual([OPENING_NOTCH_HINTS.scene, ONE_NOTCH_HINT]);
    // No notch chosen by code: nothing of the switch.
    expect(toneHintsOfTurn({ ...PLAIN, sexting: { ...CALM, opensItHerself: true } })).toEqual([]);
  });

  it('drops the time-waster’s and the spender’s hints in care', () => {
    expect(
      toneHintsOfTurn({ ...PLAIN, care: true, timeWaster: 'slowed', spenderRegister: 'girlfriend' }),
    ).toEqual([]);
  });

  it('says goodbye unless a step leads, and at the end of her day', () => {
    const night: TurnReading = { ...READ, desireSignals: ['says_goodnight'] };
    expect(farewellNow(night, false, false, false)).toBe('says_goodnight');
    expect(farewellNow(night, true, false, false)).toBeNull();
    expect(farewellNow(READ, false, false, true)).toBe('her_day_ends');
    expect(farewellNow(READ, false, true, true)).toBeNull();
  });

  it('teases him only where nothing else leads', () => {
    expect(teaseSaid('again', null, false, false, false)).toBe('again');
    expect(teaseSaid('again', 'away', false, false, false)).toBeNull();
    expect(teaseSaid('again', null, true, false, false)).toBeNull();
    expect(teaseSaid('again', null, false, false, true)).toBeNull();
  });

  it('plays her age as a game only behind her switch, while they get to know each other (Charles 04/12)', () => {
    const facts = {
      care: false,
      customOrder: false,
      standing: 'new' as const,
      ageConfirmed: false,
      noExplicit: false,
      knowsHim: false,
      inSexting: false,
    };
    // Off by default: no word of the game.
    expect(occasionHintsOf(READ, facts)).toEqual([]);
    expect(occasionHintsOf(READ, { ...facts, ageGame: { open: false, guessed: false } })).toEqual([]);
    expect(occasionHintsOf(READ, { ...facts, ageGame: { open: true, guessed: false } })).toEqual([
      AGE_GAME_HINT,
    ]);
    // His age guessed once already: hers may still be a game, his never again.
    expect(occasionHintsOf(READ, { ...facts, ageGame: { open: true, guessed: true } })).toEqual([
      AGE_GAME_GUESSED_HINT,
    ]);
    expect(AGE_GAME_HINT).toContain('jamais moins de 18 ans');
    expect(AGE_GAME_HINT).toContain('une seule fois');
    expect(AGE_GAME_GUESSED_HINT).not.toContain('trop haut');
  });

  it('answers the moments code knows, by where he stands', () => {
    const facts = {
      care: false,
      customOrder: false,
      standing: 'new' as const,
      ageConfirmed: true,
      noExplicit: false,
      knowsHim: true,
      inSexting: false,
    };
    expect(occasionHintsOf({ ...READ, intent: 'asks_if_bot' }, facts)).toEqual([ASKS_IF_BOT_HINT]);
    // He comes back to it: it hurts a little, and what would it change (méthode, avenant du 04/12).
    expect(occasionHintsOf({ ...READ, intent: 'asks_if_bot' }, { ...facts, botAskedBefore: true })).toEqual([
      ASKS_IF_BOT_AGAIN_HINT,
    ]);
    expect(occasionHintsOf({ ...READ, occasion: 'asks_proof' }, facts)).toEqual([PROOF_HINTS.relay]);
    expect(occasionHintsOf({ ...READ, occasion: 'asks_proof' }, { ...facts, customOrder: true })).toEqual([]);
    expect(occasionHintsOf({ ...READ, intent: 'asks_if_bot' }, { ...facts, care: true })).toEqual([]);
    // A proof demanded as a bot test: one hint, never the bot hint and the proof hint stacked (évals 11/12).
    // First she reassures him gently (Charles 23/12); the short refusal only when he asks again or wastes her time.
    for (const botAskedBefore of [false, true])
      expect(
        occasionHintsOf(
          { ...READ, intent: 'asks_if_bot', occasion: 'asks_proof' },
          { ...facts, botAskedBefore },
        ),
      ).toEqual([BOT_PROOF_REASSURE_HINT]);
    expect(
      occasionHintsOf(
        { ...READ, intent: 'asks_if_bot', occasion: 'asks_proof' },
        { ...facts, proofAsksBefore: 1 },
      ),
    ).toEqual([BOT_PROOF_HINT]);
    expect(
      occasionHintsOf(
        { ...READ, intent: 'asks_if_bot', occasion: 'asks_proof' },
        { ...facts, standing: 'proven_time_waster' },
      ),
    ).toEqual([BOT_PROOF_HINT]);
    // Asked again after a proof: she sulks, even with an order of his open, and nothing is passed on.
    expect(
      occasionHintsOf(
        { ...READ, occasion: 'asks_proof' },
        { ...facts, customOrder: true, proofAsksBefore: 1 },
      ),
    ).toEqual([PROOF_HINTS.sulk]);
    const photo = { ...READ, occasion: 'unsolicited_explicit' as const };
    expect(occasionHintsOf(photo, facts)).toEqual([EXPLICIT_PHOTO_HINTS.calm_down]);
    expect(occasionHintsOf(photo, { ...facts, knowsHim: false })).toEqual([EXPLICIT_PHOTO_HINTS.displeased]);
    expect(occasionHintsOf(photo, { ...facts, standing: 'payer' })).toEqual([
      EXPLICIT_PHOTO_HINTS.starts_script,
    ]);
    expect(occasionHintsOf(photo, { ...facts, standing: 'payer', noExplicit: true })).toEqual([
      EXPLICIT_PHOTO_HINTS.calm_down,
    ]);
    expect(occasionHintsOf(photo, { ...facts, inSexting: true })).toEqual([EXPLICIT_PHOTO_HINTS.welcomes]);
    // Cold, she answers with her repartee, never a complaint (Charles 10/12).
    expect(EXPLICIT_PHOTO_HINTS.displeased).toContain('avec sa répartie');
    expect(EXPLICIT_PHOTO_HINTS.calm_down).toContain('avec sa répartie');
  });

  it('tells him the fantasy he asks for, in his words, only when sex may be offered him', () => {
    expect(asksHerToTellIt('Raconte-moi ton fantasme le plus fou')).toBe(true);
    expect(asksHerToTellIt('dis moi ce que tu me ferais là, avec mes mots')).toBe(true);
    expect(asksHerToTellIt("c'est quoi ton plus gros fantasme ?")).toBe(true);
    expect(asksHerToTellIt('tell me what you would do to me')).toBe(true);
    expect(asksHerToTellIt('raconte-moi ta journée')).toBe(false);
    expect(toneHintsOfTurn({ ...PLAIN, tellsFantasy: true })).toContain(TELLS_FANTASY_HINT);
    expect(toneHintsOfTurn({ ...PLAIN, tellsFantasy: true, care: true })).not.toContain(TELLS_FANTASY_HINT);
  });

  it('asks his availability and paces her questions only when nothing else leads', () => {
    expect(asksAvailabilityNow(undefined, undefined, NO_LEADS)).toBe(false);
    const talk = { action: 'reply', intent: 'small_talk' } as const;
    expect(pacedHints({ ...talk, action: 'offer' }, false, 'Salut', [], NO_LEADS)).toEqual([]);
    expect(pacedHints(talk, false, 'Salut', [], { ...NO_LEADS, trapped: true })).toEqual([]);
  });

  it('does not ask her to make him say more on the turn that may ask nothing (audit du 25/12/2026)', () => {
    const sexting = { ...PLAIN.sexting, compliment: true };
    expect(toneHintsOfTurn({ ...PLAIN, sexting })).toContain(COMPLIMENT_HINT);
    expect(toneHintsOfTurn({ ...PLAIN, sexting, paced: [NO_QUESTION_HINT] })).not.toContain(COMPLIMENT_HINT);
  });

  it('never forbids the question the bot hint asks for (audit du 25/12/2026)', () => {
    const at = new Date('2026-12-25T20:00:00Z');
    const history = [
      { from: 'creator', text: 'tu viens d’où ?', at },
      { from: 'fan', text: 'de loin', at },
      { from: 'creator', text: 'tu fais quoi ?', at },
    ] as const;
    const paced = (intent: 'small_talk' | 'asks_if_bot') =>
      pacedHints({ action: 'reply', intent }, false, 'une question pour toi là', history, NO_LEADS);
    expect(paced('small_talk')).toContain(NO_QUESTION_HINT);
    expect(paced('asks_if_bot')).not.toContain(NO_QUESTION_HINT);
  });
});

describe('toneHintsOfTurn: he is annoyed with her (fan simulé, semaine 1)', () => {
  it('tells her never to lecture him, unless he insults her or she is caring for him', () => {
    expect(toneHintsOfTurn({ ...PLAIN, annoyed: true })).toContain(ANNOYED_HINT);
    expect(toneHintsOfTurn({ ...PLAIN, annoyed: true, insulted: true })).not.toContain(ANNOYED_HINT);
    expect(toneHintsOfTurn({ ...PLAIN, annoyed: true, care: true })).not.toContain(ANNOYED_HINT);
    expect(toneHintsOfTurn(PLAIN)).not.toContain(ANNOYED_HINT);
  });
});
