import type { LlmFailure, LlmGateway } from '@impera/llm';
import { describe, expect, it } from 'vitest';

import { BRIEF, fakeGateway, META, type GatewaySeen } from '../../../../__tests__/support/llm';
import { DEFAULT_GUARD_SETTINGS } from '../../domain/guards';
import { composeTurn, type ComposerPersona, type ComposeTurnInput } from '../compose';

/**
 * When the voice fails her (grande recette 04/12), invented persona and fan:
 * a rewrite asked for a soft fault that the models fail to write keeps the first answer; a model's refusal, well
 * formed, never reaches the fan.
 */

const NOW = new Date('2026-12-04T20:00:00Z');

const PERSONA: ComposerPersona = {
  creatorName: 'Inventée',
  personaSheet: 'Fiche de démonstration : Inventée, étudiante fictive.',
  guardSettings: DEFAULT_GUARD_SETTINGS,
  playsJealous: false,
  spokenLanguages: ['french'],
  languageExamples: {},
};

const input = (fanText: string): ComposeTurnInput => ({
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
    relationshipStartedAt: new Date('2026-11-20T10:00:00Z'),
    spentCents: 0,
  },
  trace: { creatorId: 'creator-demo', conversationId: 'conversation-demo', draftId: 'draft-demo' },
  random: () => 0,
});

const FAILED: LlmFailure = {
  code: 'all_models_failed',
  attempts: [{ provider: 'xai', model: 'grok-4.7', outcome: 'timeout' }],
};

describe('a rewrite for a soft fault that fails', () => {
  it('keeps the first answer, only too long, when its rewrite fails', async () => {
    const seen: GatewaySeen = { voiceCalls: 0, traces: [], voiceInputs: [] };
    const base = fakeGateway({ brief: BRIEF }, seen);
    // Une bulle saine mais plus longue que maxBubbleChars : défaut « soft » qui demande une réécriture.
    const long = `ma journée était tranquille, ${'je suis allée me balader au parc avec une amie et on a beaucoup ri '.repeat(5)}`;
    const gateway: LlmGateway = {
      ...base,
      voice: () => {
        seen.voiceCalls += 1;
        return Promise.resolve(
          seen.voiceCalls === 1
            ? { ok: true, value: { output: { bubbles: [long] }, meta: META } }
            : { ok: false, error: FAILED },
        );
      },
    };
    const composed = await composeTurn(gateway, PERSONA, input('ta journée ça a été ?'));
    expect(seen.voiceCalls).toBe(2);
    expect(composed.isBlocked).toBe(false);
    expect(composed.voiceFailure).toBeUndefined();
    expect(composed.bubbles.join(' ')).toContain('ma journée était tranquille');
  });
});

describe('a model refusal, well formed', () => {
  const refusals = [
    ['Désolée, je ne peux pas continuer cette conversation.'],
    ['Je ne suis pas en mesure de répondre à cette demande.'],
    ['Je ne peux pas générer ce type de contenu.'],
    ["I'm sorry, but I can't help with that."],
  ];
  for (const bubbles of refusals) {
    it(`« ${bubbles[0] ?? ''} » is blocked`, async () => {
      const seen: GatewaySeen = { voiceCalls: 0, traces: [] };
      const composed = await composeTurn(
        fakeGateway({ brief: BRIEF, voice: { bubbles } }, seen),
        PERSONA,
        input('tu fais quoi ce soir ?'),
      );
      expect(composed.isBlocked).toBe(true);
      expect(composed.violations.some((v) => v.code === 'assistant_output')).toBe(true);
    });
  }
});
