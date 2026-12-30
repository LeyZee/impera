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
): ComposeTurnInput => ({
  history: [
    { from: 'fan', text: 'Salut, ça va ?', at: hoursAgo(40) },
    { from: 'creator', text: 'Coucou, oui et toi ?', at: hoursAgo(39.9) },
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
    limits: { initiateAfterHours: 3, minHoursBeforeFollowing: 1, minDesireToOpen: 30 },
    ageConfirmed: true,
    noExplicit: false,
  },
  desire: {
    previous: { score: 50, at: minutesLater(minutes - 1) },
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
  sexualization?: ComposeTurnInput['sexualization'],
) {
  const seen: GatewaySeen = { voiceCalls: 0, traces: [], brainInputs: [], voiceInputs: [] };
  const script: GatewayScript = { brief, voice: { bubbles: ['Mmh, tu sais quoi ?'] } };
  const input = inputAt(minutes, availability, fanText);
  const composed = await composeTurn(fakeGateway(script, seen), PERSONA, {
    ...input,
    ...(sexualization !== undefined && { sexualization }),
  });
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
    const limits = { initiateAfterHours: 3, minHoursBeforeFollowing: 1, minDesireToOpen: 30 };
    const seen = (): GatewaySeen => ({ voiceCalls: 0, traces: [], brainInputs: [], voiceInputs: [] });
    const hintsWith = async (switchPause?: { afterDodges: number; days: number }) => {
      const watched = seen();
      await composeTurn(fakeGateway({ brief: CALM, voice: { bubbles: ['Mmh'] } }, watched), PERSONA, {
        ...input,
        sexualization: {
          ageConfirmed: true,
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

  describe('before her delay (Charles 24/12, « s’il est vraiment chaud »; invented values)', () => {
    const FREE: FanAvailabilityRecord = {
      ...QUIET,
      state: 'confirmed',
      signal: 'free_now',
      at: NOW,
      expiresAt: minutesLater(120),
      seen: ['alone', 'free_now'],
    };
    const early = (minutes: number, availability: FanAvailabilityRecord, brief: Brief, text: string) =>
      turn(minutes, availability, brief, text, {
        limits: { initiateAfterHours: 100, minHoursBeforeFollowing: 1, minDesireToOpen: 30 },
        ageConfirmed: true,
        noExplicit: false,
      });

    it('tries one allusion with a fan who flirts, alone and free', async () => {
      const first = await early(0, FREE, PLAYS, 'Tu me plais toi');
      expect(first.record.opening).toMatchObject({ notch: 'allusion', dodgedAt: null });
    });

    it('waits for her delay when he only chats, or is not known alone and free', async () => {
      const chats = await early(0, FREE, CALM, 'Je regarde un film');
      expect(chats.record.opening).toBeUndefined();
      const unknown = await early(0, QUIET, PLAYS, 'Tu me plais toi');
      expect(unknown.record.opening).toBeUndefined();
    });

    it('waits for her delay once he dodged, the next days too', async () => {
      const first = await early(0, FREE, PLAYS, 'Tu me plais toi');
      const dodged = await early(
        5,
        first.record,
        { ...CALM, desireSignals: ['changes_subject'] },
        'Sinon tu as vu le match ?',
      );
      expect(dodged.record.opening?.dodgedAt).not.toBeNull();
      const nextDay = 24 * 60;
      const again = await early(
        nextDay,
        { ...FREE, expiresAt: minutesLater(nextDay + 60), opening: dodged.record.opening ?? null },
        PLAYS,
        'Tu me plais toujours',
      );
      expect(again.record.opening).toEqual(dodged.record.opening);
    });
  });
});
