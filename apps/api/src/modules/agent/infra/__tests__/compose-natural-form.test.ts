import type { VoiceInput } from '@impera/llm';
import { describe, expect, it } from 'vitest';

import { BRIEF, fakeGateway, type GatewaySeen } from '../../../../__tests__/support/llm';
import { NATURAL_MAX_BUBBLES } from '../../domain/bubbles';
import { DEFAULT_GUARD_SETTINGS } from '../../domain/guards';
import { composeTurn, type ComposerPersona, type ComposeTurnInput } from '../compose';

/**
 * Her natural form through the whole turn (Charles 10/12/2026): off, the form as before; on, as many bubbles as she has
 * to say under a higher ceiling, and longer ones when he asks her to talk about herself. Invented persona only.
 */

const NOW = new Date('2026-12-10T20:00:00Z');

const PERSONA: ComposerPersona = {
  creatorName: 'Elena',
  personaSheet: 'Fiche de démonstration : Elena, étudiante inventée.',
  guardSettings: DEFAULT_GUARD_SETTINGS,
  playsJealous: false,
  spokenLanguages: ['french'],
  languageExamples: {},
};

const inputOf = (fanText: string, natural: boolean): ComposeTurnInput => ({
  history: [
    { from: 'fan', text: 'Salut', at: new Date(NOW.getTime() - 3_600_000) },
    { from: 'creator', text: 'Coucou toi', at: new Date(NOW.getTime() - 3_500_000) },
    { from: 'fan', text: fanText, at: NOW },
  ],
  fanText,
  media: [],
  fanNotes: '',
  situation: {
    now: NOW,
    timeZone: 'Europe/Paris',
    relationshipStartedAt: new Date('2026-12-01T10:00:00Z'),
    spentCents: 0,
  },
  trace: { creatorId: 'creator-demo', conversationId: 'conversation-demo', draftId: 'draft-demo' },
  random: () => 0,
  ...(natural && { naturalForm: true }),
});

async function turn(fanText: string, bubbles: string[], natural: boolean) {
  const seen: GatewaySeen = { voiceCalls: 0, traces: [], voiceInputs: [], brainInputs: [] };
  const composed = await composeTurn(
    fakeGateway({ brief: BRIEF, voice: { bubbles } }, seen),
    PERSONA,
    inputOf(fanText, natural),
  );
  const voice: VoiceInput | undefined = seen.voiceInputs?.[0];
  return { composed, voice };
}

const FOUR = ['ah trop bien', 'moi aussi j’adore ça', 'surtout le soir', 'et toi depuis quand ?'];
const codesOf = (violations: readonly { readonly code: string }[]) => violations.map((v) => v.code);

describe('her natural form in a turn (Charles 10/12/2026)', () => {
  it('off, keeps the form as before: two bubbles for a short message, nothing told the voice', async () => {
    const { composed, voice } = await turn('ça va ?', FOUR, false);
    expect(voice?.maxBubbles).toBe(2);
    expect(voice?.naturalForm).toBeUndefined();
    expect(composed.bubbles).toEqual(FOUR.slice(0, 2));
  });

  it('on, lets her write as many as she has to say under the ceiling, none flagged as too many', async () => {
    const { composed, voice } = await turn('ça va ?', FOUR, true);
    expect(voice?.maxBubbles).toBe(NATURAL_MAX_BUBBLES);
    expect(voice?.naturalForm).toEqual({ aboutHer: false });
    expect(composed.bubbles).toEqual(FOUR);
    expect(codesOf(composed.violations)).not.toContain('too_many_bubbles');
  });

  it('on, lets a longer bubble through when he asks her to talk about herself, and only then', async () => {
    const long = `je suis étudiante, ${'et j’adore les longues balades en ville le dimanche '.repeat(6)}`;
    expect(long.length).toBeGreaterThan(DEFAULT_GUARD_SETTINGS.maxBubbleChars);
    expect(long.length).toBeLessThan(DEFAULT_GUARD_SETTINGS.maxBubbleChars * 2);
    const about = await turn('tu fais quoi dans la vie ?', [long], true);
    expect(about.voice?.naturalForm).toEqual({ aboutHer: true });
    expect(codesOf(about.composed.violations)).not.toContain('bubble_too_long');
    const ordinary = await turn('ça va ?', [long], true);
    expect(codesOf(ordinary.composed.violations)).toContain('bubble_too_long');
  });
});
