import type { FanAvailabilityRecord } from '@impera/contracts';
import type { Brief } from '@impera/llm';
import { describe, expect, it } from 'vitest';

import { BRIEF, fakeGateway, type GatewayScript, type GatewaySeen } from '../../../../__tests__/support/llm';
import { DEFAULT_GUARD_SETTINGS } from '../../domain/guards';
import { NO_OPENING_HINT, OPENING_NOTCH_HINTS } from '../../domain/turn-texts';
import { composeTurn, type ComposerPersona, type ComposeTurnInput } from '../compose';

/**
 * Her switch over a few of his messages, on the whole path with fake models (méthode, glossary « Switch »): a notch a
 * message while his lights stay green, the record kept on the conversation, and no other try the day he dodges. The
 * persona, the fan and every value are invented.
 */

const NOW = new Date('2026-11-20T20:00:00Z');
const minutesLater = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000);
const hoursAgo = (hours: number) => new Date(NOW.getTime() - hours * 3_600_000);

const PERSONA: ComposerPersona = {
  creatorName: 'Elena',
  personaSheet: 'Fiche de démonstration : Elena, étudiante inventée.',
  guardSettings: DEFAULT_GUARD_SETTINGS,
  playsJealous: false,
  profileBio: 'Étudiante inventée.',
  voiceExamples: [{ id: 'ex-1', text: 'Coucou toi, ta journée ?' }],
  spokenLanguages: ['french'],
  languageExamples: {},
};

const CALM: Brief = { ...BRIEF, intent: 'small_talk', sentiment: 'positive', desireSignals: [] };
// He plays along with her notch.
const PLAYS: Brief = { ...CALM, intent: 'flirt' };

const QUIET: FanAvailabilityRecord = {
  state: 'unknown',
  signal: null,
  at: null,
  expiresAt: null,
  seen: [],
  sexualizedAt: null,
  askedAt: null,
  hotAt: null,
};

const inputAt = (
  minutes: number,
  availability: FanAvailabilityRecord,
  fanText: string,
  about: { readonly desire?: number; readonly earlier?: ComposeTurnInput['history'] } = {},
): ComposeTurnInput => ({
  history: [
    { from: 'fan', text: 'Salut, ça va ?', at: hoursAgo(40) },
    { from: 'creator', text: 'Coucou, oui et toi ?', at: hoursAgo(39.9) },
    ...(about.earlier ?? []),
    { from: 'fan', text: fanText, at: minutesLater(minutes) },
  ],
  fanText,
  media: [],
  fanNotes: 'Prénom : Max (inventé)',
  brainNotes: '',
  situation: {
    now: minutesLater(minutes),
    timeZone: 'Europe/Paris',
    relationshipStartedAt: hoursAgo(40),
    spentCents: 0,
  },
  sexualization: {
    limits: { initiateAfterHours: 3, minHoursBeforeFollowing: 1 },
    ageConfirmed: true,
    ageInDoubt: false,
    noExplicit: false,
  },
  desire: {
    previous: { score: about.desire ?? 50, at: minutesLater(minutes - 1) },
    measured: { lengthRatio: 1.5, replySeconds: 20, suggestiveEmojis: 0, inARow: 1 },
    ageDisputed: false,
    counted: false,
  },
  offer: {
    now: minutesLater(minutes),
    lastOfferAt: null,
    hasNoBudget: false,
    flags: { ageConfirmedAt: '2026-11-01T10:00:00.000Z' },
    limits: { cooldownHours: 5, minDesire: 70 },
  },
  availability,
  trace: { creatorId: 'creator-demo', conversationId: 'conversation-demo', draftId: 'draft-demo' },
  random: () => 0,
});

async function turn(
  minutes: number,
  availability: FanAvailabilityRecord,
  brief: Brief,
  fanText: string,
  about?: Parameters<typeof inputAt>[3],
) {
  const seen: GatewaySeen = { voiceCalls: 0, traces: [], brainInputs: [], voiceInputs: [] };
  const script: GatewayScript = { brief, voice: { bubbles: ['Mmh, tu sais quoi ?'] } };
  const composed = await composeTurn(
    fakeGateway(script, seen),
    PERSONA,
    inputAt(minutes, availability, fanText, about),
  );
  const record = composed.availability?.record;
  if (record === undefined) throw new Error('the turn keeps his availability');
  return { record, hints: seen.voiceInputs?.[0]?.brief.toneHints ?? [] };
}

describe('her switch over his messages (méthode « Switch »)', () => {
  it('goes a notch up on each warm answer of his, and stops for the day when he dodges', async () => {
    const first = await turn(0, QUIET, CALM, 'Ça va bien, tu fais quoi ce soir ?');
    expect(first.hints).toContain(OPENING_NOTCH_HINTS.allusion);
    expect(first.record.opening).toMatchObject({ day: '2026-11-20', notch: 'allusion', dodgedAt: null });

    // A bare « ok »: she stays where she is.
    const lukewarm = await turn(2, first.record, CALM, 'ok');
    expect(lukewarm.hints.some((hint) => Object.values(OPENING_NOTCH_HINTS).includes(hint))).toBe(false);
    expect(lukewarm.record.opening?.notch).toBe('allusion');

    const second = await turn(3, lukewarm.record, PLAYS, 'Ah ouais ? raconte');
    expect(second.hints).toContain(OPENING_NOTCH_HINTS.avowal);
    expect(second.record.opening?.notch).toBe('avowal');
    expect(second.record.opening?.levers).toHaveLength(2);

    const dodge = await turn(
      6,
      second.record,
      { ...CALM, desireSignals: ['changes_subject'] },
      'Sinon le match hier',
    );
    expect(dodge.hints).not.toContain(OPENING_NOTCH_HINTS.scene);
    expect(dodge.hints).toContain(NO_OPENING_HINT);
    expect(dodge.record.opening?.dodgedAt).toEqual(minutesLater(6));

    // The same day, warm again: no other try.
    const later = await turn(60, dodge.record, CALM, 'Bon et toi ta soirée ?');
    expect(later.hints.some((hint) => Object.values(OPENING_NOTCH_HINTS).includes(hint))).toBe(false);
  });

  it('gives a shy fan her hint without any score, once she answered him that day (Charles 25/12)', async () => {
    const shy = { desire: 0 };
    const talked = {
      ...shy,
      earlier: [
        { from: 'fan' as const, text: 'Coucou', at: minutesLater(-20) },
        { from: 'creator' as const, text: 'Hey toi, ta journée ?', at: minutesLater(-19) },
      ],
    };
    // His first « coucou » of the day: she answers him, no hint out of nowhere, a question back is no warmth.
    const hello = await turn(0, QUIET, CALM, 'Coucou, ça va ?', shy);
    expect(hello.hints).not.toContain(OPENING_NOTCH_HINTS.allusion);
    expect(hello.hints).toContain(NO_OPENING_HINT);
    expect(hello.record.opening).toBeUndefined();

    const first = await turn(1, hello.record, CALM, 'Tranquille, je rentre du sport', talked);
    expect(first.hints).toContain(OPENING_NOTCH_HINTS.allusion);
    expect(first.hints).not.toContain(NO_OPENING_HINT);

    // He says nothing of it: she does not insist, that message nor the next.
    const flat = await turn(3, first.record, CALM, 'ok', talked);
    expect(flat.hints).toContain(NO_OPENING_HINT);
    expect(flat.record.opening?.notch).toBe('allusion');

    // He plays along: the next notch comes, his score still low.
    const plays = await turn(5, flat.record, PLAYS, 'Ah ouais ? raconte', talked);
    expect(plays.hints).toContain(OPENING_NOTCH_HINTS.avowal);
  });

  it('hints at once to a fan who flirts first, and leaves a calm one in peace the day he had his moment', async () => {
    const flirts = await turn(0, QUIET, PLAYS, 'Coucou beauté', { desire: 0 });
    expect(flirts.hints).toContain(OPENING_NOTCH_HINTS.allusion);

    const hot: Brief = { ...CALM, intent: 'sexting', desireSignals: ['states_desire'] };
    const went = await turn(0, QUIET, hot, 'J’ai trop envie de toi', { desire: 90 });
    expect(went.record.intimateDay).toBe('2026-11-20');
    const after = await turn(
      10,
      went.record,
      { ...CALM, desireSignals: ['just_came'] },
      'Wow c’était top, je viens de finir',
      { desire: 90 },
    );
    expect(after.record.sexualizedAt).toBeNull();
    const calm = await turn(20, after.record, CALM, 'Je me pose devant un film', {
      desire: 10,
      earlier: [{ from: 'creator', text: 'Hihi', at: minutesLater(11) }],
    });
    expect(calm.hints).not.toContain(OPENING_NOTCH_HINTS.allusion);
    expect(calm.record.opening).toBeUndefined();
  });

  it('holds nothing back the day he followed her into it', async () => {
    const followed: FanAvailabilityRecord = {
      ...QUIET,
      opening: {
        day: '2026-11-20',
        notch: 'avowal',
        at: NOW,
        dodgedAt: null,
        followedAt: minutesLater(1),
        levers: ['moment', 'troubled_avowal'],
      },
    };
    const plain = await turn(10, followed, CALM, 'Attends je reviens');
    expect(plain.hints).not.toContain(NO_OPENING_HINT);
    expect(plain.hints.some((hint) => Object.values(OPENING_NOTCH_HINTS).includes(hint))).toBe(false);
  });

  it('lets it rest after his dodges in a row, with her pause set (invented values)', async () => {
    const dodged: FanAvailabilityRecord = {
      ...QUIET,
      opening: {
        day: '2026-11-19',
        notch: 'allusion',
        at: hoursAgo(24),
        dodgedAt: hoursAgo(23),
        followedAt: null,
        levers: ['moment'],
        dodges: 2,
      },
    };
    const input = inputAt(0, dodged, 'Ça va bien, tu fais quoi ce soir ?');
    const limits = { initiateAfterHours: 3, minHoursBeforeFollowing: 1 };
    const seen = (): GatewaySeen => ({ voiceCalls: 0, traces: [], brainInputs: [], voiceInputs: [] });
    const hintsWith = async (switchPause?: { afterDodges: number; days: number }) => {
      const watched = seen();
      await composeTurn(fakeGateway({ brief: CALM, voice: { bubbles: ['Mmh'] } }, watched), PERSONA, {
        ...input,
        sexualization: {
          ageConfirmed: true,
          ageInDoubt: false,
          noExplicit: false,
          limits: { ...limits, ...(switchPause !== undefined && { switchPause }) },
        },
      });
      return watched.voiceInputs?.[0]?.brief.toneHints ?? [];
    };
    expect(await hintsWith({ afterDodges: 2, days: 3 })).not.toContain(OPENING_NOTCH_HINTS.allusion);
    expect(await hintsWith()).toContain(OPENING_NOTCH_HINTS.allusion);
  });

  it('never opens on his red light, and keeps nothing of a notch never written', async () => {
    const busy = await turn(0, QUIET, { ...CALM, desireSignals: ['busy_now'] }, 'Je suis au boulot là');
    expect(busy.hints).not.toContain(OPENING_NOTCH_HINTS.allusion);
    expect(busy.record.opening).toBeUndefined();

    const seen: GatewaySeen = { voiceCalls: 0, traces: [], brainInputs: [], voiceInputs: [] };
    const failed = await composeTurn(
      fakeGateway({ brief: CALM, voice: { code: 'all_models_failed', attempts: [] } }, seen),
      PERSONA,
      inputAt(0, QUIET, 'Ça va bien ?'),
    );
    expect(failed.availability?.record.opening).toBeUndefined();
  });
});
