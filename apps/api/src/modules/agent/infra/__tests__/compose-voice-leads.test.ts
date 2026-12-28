import { describe, expect, it } from 'vitest';

import { BRIEF, fakeGateway, type GatewaySeen } from '../../../../__tests__/support/llm';
import { DEFAULT_GUARD_SETTINGS } from '../../domain/guards';
import { COMPLIMENT_BRIEF } from '../../domain/turn-texts';
import { composeTurn, type ComposerPersona, type ComposeTurnInput } from '../compose';

/** She answers plain small talk by herself, and tells her life when he asks (audit du 23/12/2026). Invented persona. */

const NOW = new Date('2026-12-23T20:00:00Z');
const PERSONA: ComposerPersona = {
  creatorName: 'Elena',
  personaSheet: 'Fiche de démonstration : Elena, étudiante inventée.',
  guardSettings: DEFAULT_GUARD_SETTINGS,
  spokenLanguages: ['french'],
  languageExamples: {},
};
const TALK = { ...BRIEF, intent: 'small_talk' as const, sentiment: 'neutral' as const, risks: [] };

async function turn(
  fanText: string,
  more: Partial<ComposeTurnInput> = {},
  brief: Partial<typeof BRIEF> = {},
  bubbles = ['ah la chance'],
) {
  const seen: GatewaySeen = { voiceCalls: 0, traces: [], voiceInputs: [], brainInputs: [] };
  const composed = await composeTurn(
    fakeGateway({ brief: { ...TALK, ...brief }, voice: { bubbles } }, seen),
    PERSONA,
    {
      history: [{ from: 'fan', text: fanText, at: NOW }],
      fanText,
      media: [],
      fanNotes: '',
      situation: {
        now: NOW,
        timeZone: 'Europe/Paris',
        relationshipStartedAt: new Date('2026-12-20T10:00:00Z'),
        spentCents: 0,
      },
      random: () => 0,
      ...more,
    },
  );
  return { composed, seen, voice: seen.voiceInputs?.[0] };
}

describe('she answers an ordinary turn by herself (VOICE_LEADS)', () => {
  it('only once turned on', async () => {
    expect((await turn('je mate un film')).voice?.speaksFreely).toBeUndefined();
    expect((await turn('je mate un film', { voiceLeads: true })).voice?.speaksFreely).toBe(true);
  });

  it('never when something leads her answer', async () => {
    const on = { voiceLeads: true } as const;
    expect(
      (await turn('je suis à sec', on, { risks: ['money_trouble'] })).voice?.speaksFreely,
    ).toBeUndefined();
    expect((await turn('je t’aime', on, { occasion: 'says_love' })).voice?.speaksFreely).toBeUndefined();
    expect((await turn('je file', { ...on, herDayEnds: true })).voice?.speaksFreely).toBeUndefined();
    const limits = { initiateAfterHours: 1, minHoursBeforeFollowing: 1 };
    const seenAs = (noExplicit: boolean) =>
      turn('je mate un film', {
        ...on,
        sexualization: { limits, ageConfirmed: true, ageInDoubt: false, noExplicit },
      });
    expect((await seenAs(false)).voice?.speaksFreely).toBe(true);
    expect((await seenAs(true)).voice?.speaksFreely).toBeUndefined();
  });
});

describe('her prompt on plain talk (PLAIN_TALK_PROMPT)', () => {
  const on = { plainTalk: true } as const;
  it('only once turned on, her brief kept', async () => {
    expect((await turn('je mate un film')).voice?.plainTalk).toBeUndefined();
    const { voice } = await turn('je mate un film', on);
    expect(voice?.plainTalk).toBe(true);
    expect(voice?.speaksFreely).toBeUndefined();
    expect(voice?.brief.replyBrief).toBe(TALK.replyBrief);
  });

  it('keeps the whole prompt as soon as he heats up, asks for a media or the price, or worries her', async () => {
    const whole: Partial<typeof BRIEF>[] = [
      { sentiment: 'aroused' },
      { intent: 'sexting' },
      { intent: 'asks_for_media' },
      { intent: 'price_objection' },
      { risks: ['money_trouble'] },
      { occasion: 'says_love' },
    ];
    for (const brief of whole)
      expect((await turn('dis-moi', on, brief)).voice?.plainTalk, JSON.stringify(brief)).toBeUndefined();
  });

  it('reads a compliment she welcomes as plain talk, an aroused one never', async () => {
    const limits = { initiateAfterHours: 200, minHoursBeforeFollowing: 200 };
    const sexualization = { limits, ageConfirmed: true, ageInDoubt: false, noExplicit: false };
    const { voice } = await turn('t’es belle', { ...on, sexualization }, { intent: 'flirt' });
    expect(voice?.brief.replyBrief).toBe(COMPLIMENT_BRIEF);
    expect(voice?.plainTalk).toBe(true);
    const aroused = { intent: 'flirt', sentiment: 'aroused' } as const;
    expect((await turn('t’es belle', { ...on, sexualization }, aroused)).voice?.plainTalk).toBeUndefined();
  });
});

describe('a detail of her life', () => {
  const told = { selfDisclosure: 'elle dessine' };
  it('reaches the voice when he may be asking for it, never otherwise', async () => {
    expect((await turn('je mate un film', {}, told)).voice?.brief.selfDisclosure).toBeUndefined();
    expect((await turn('je mate un film et toi', {}, told)).voice?.brief.selfDisclosure).toBe('elle dessine');
    expect((await turn('tu fais quoi ?', {}, told)).voice?.brief.selfDisclosure).toBe('elle dessine');
  });
});

describe('a slip of form', () => {
  it('is put right by code, her answer written once', async () => {
    const { composed, seen } = await turn('je mate un film', {}, {}, ['un peu oui 😅 tu vas dormir devant']);
    expect(composed.bubbles).toEqual(['un peu oui, tu vas dormir devant 😅']);
    expect(seen.voiceCalls).toBe(1);
  });
});
