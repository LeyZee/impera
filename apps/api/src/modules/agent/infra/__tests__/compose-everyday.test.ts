import { EverydaySubjectIdSchema, MediaAssetIdSchema } from '@impera/contracts';
import type { Brief } from '@impera/llm';
import { describe, expect, it } from 'vitest';

import { BRIEF, fakeGateway, type GatewaySeen } from '../../../../__tests__/support/llm';
import type { EverydayPhoto } from '../../domain/everyday-offer';
import { DEFAULT_GUARD_SETTINGS } from '../../domain/guards';
import { NAMED_MEDIA_HINT } from '../../domain/turn-texts';
import { composeTurn, type ComposerPersona, type ComposeTurnInput } from '../compose';

/** A photo of her everyday folder through the whole turn (ADR 0203 § 7). Invented persona, subjects and photos. */

const NOW = new Date('2026-11-27T20:00:00Z');
const DRAWING = EverydaySubjectIdSchema.parse('0199f2a0-0000-7000-8000-0000000000a1');
const GARDEN = EverydaySubjectIdSchema.parse('0199f2a0-0000-7000-8000-0000000000a2');
const PERSONA: ComposerPersona = {
  creatorName: 'Elena',
  personaSheet: 'Fiche de démonstration : Elena, étudiante inventée.',
  guardSettings: DEFAULT_GUARD_SETTINGS,
  playsJealous: false,
  spokenLanguages: ['french'],
  languageExamples: {},
};
const photo = (over: Partial<EverydayPhoto> = {}): EverydayPhoto => ({
  subjectId: DRAWING,
  mediaAssetId: MediaAssetIdSchema.parse('0199f2a0-0000-7000-8000-0000000000b1'),
  kind: 'photo',
  shows: 'Elle dessine à une table, en pull.',
  spokenBefore: false,
  ...over,
});
const asks: Brief = { ...BRIEF, intent: 'asks_for_media', everydaySubject: { ref: 'q1' } };

async function turn(
  brief: Brief,
  over: Partial<ComposeTurnInput> = {},
  bubbles = ['tiens, me voilà en plein dessin'],
) {
  const seen: GatewaySeen = { voiceCalls: 0, traces: [], voiceInputs: [], brainInputs: [] };
  const composed = await composeTurn(fakeGateway({ brief, voice: { bubbles } }, seen), PERSONA, {
    history: [{ from: 'fan', text: 'tu dessines toujours ?', at: NOW }],
    fanText: 'tu dessines toujours ?',
    media: [],
    fanNotes: '',
    situation: {
      now: NOW,
      timeZone: 'Europe/Paris',
      relationshipStartedAt: new Date('2026-11-20T10:00:00Z'),
      spentCents: 0,
    },
    trace: { creatorId: 'creator-demo', conversationId: 'conversation-demo', draftId: 'draft-demo' },
    random: () => 0,
    everydaySubjects: [
      { id: DRAWING, label: 'en train de dessiner' },
      { id: GARDEN, label: 'dans son jardin' },
    ],
    everydayPhotos: [photo()],
    ...over,
  });
  return { composed, voice: seen.voiceInputs?.[0] };
}

describe('a photo of her everyday folder in a turn', () => {
  it('leaves when he speaks of its subject: the voice knows what it shows, and may say it is there', async () => {
    const { composed, voice } = await turn(asks, {}, ['je t’envoie une photo, regarde']);
    expect(composed.everydayPhoto).toMatchObject({ subjectId: DRAWING });
    expect(voice?.everydayMedium).toEqual({ shows: 'Elle dessine à une table, en pull.' });
    expect(voice?.brief.toneHints).not.toContain(NAMED_MEDIA_HINT);
    expect(composed.isBlocked).toBe(false);
  });

  it('none left for him: she never says she has it, and the subject is still noted', async () => {
    const { composed, voice } = await turn(asks, { everydayPhotos: [] }, ['je t’envoie une photo, regarde']);
    expect(composed.everydayPhoto).toBeUndefined();
    expect(voice?.everydayMedium).toBeUndefined();
    expect(voice?.brief.toneHints).toContain(NAMED_MEDIA_HINT);
    expect(composed.isBlocked).toBe(true);
    expect(composed.everydayWish).toEqual({ subjectId: DRAWING });
  });

  it('never another subject than the one he names', async () => {
    const { composed } = await turn({ ...asks, everydaySubject: { ref: 'q2' } });
    expect(composed.everydayPhoto).toBeUndefined();
  });

  it('comes back on small talk to a subject he spoke of before she had it, and to no other', async () => {
    const small: Brief = { ...BRIEF, intent: 'small_talk' };
    expect((await turn(small)).composed.everydayPhoto).toBeUndefined();
    const { composed } = await turn(small, { everydayPhotos: [photo({ spokenBefore: true })] });
    expect(composed.everydayPhoto).toBeDefined();
  });

  it('never in a sexual turn, in care, on a risk, at the end of her day nor to a time waster', async () => {
    for (const [brief, over] of [
      [{ ...asks, intent: 'sexting' }, {}],
      [asks, { care: true }],
      [{ ...asks, risks: ['money_trouble'] }, {}],
      [asks, { herDayEnds: true }],
      [asks, { timeWaster: 'slowed' }],
    ] satisfies [Brief, Partial<ComposeTurnInput>][]) {
      expect((await turn(brief, over)).composed.everydayPhoto).toBeUndefined();
    }
  });

  it('is said to be stock, never made for him', async () => {
    const { composed } = await turn(asks, {}, ['je l’ai faite rien que pour toi']);
    expect(composed.violations).not.toEqual([]);
  });
});
