import { describe, expect, it } from 'vitest';

import { describeBrief } from './conversation-messages';
import { loadPrompt, withGeneralPassages, withLedPassages } from './prompts';
import type { Brief } from './schemas';

const voice = loadPrompt('voice');

describe('the voice’s prompt on a turn she leads (VOICE_LEADS)', () => {
  it('keeps every word of the prompt on a led turn, its marks aside', () => {
    const led = withGeneralPassages(withLedPassages(voice, true), true);
    expect(led.body).not.toContain('<!--');
    expect(led.body.split(/\s+/)).toEqual(
      voice.body.replace(/<!-- \/?(?:led|general) -->/g, '').split(/\s+/),
    );
    expect(led.hash).toBe(voice.hash);
  });

  it('leaves out the sale and the sexting, never a line of safety, of contact or of money', () => {
    const { body } = withLedPassages(voice, false);
    for (const block of ['<script_step>', '<objection_reply>', '<waiting_step>', 'En plein sexto'])
      expect(body).not.toContain(block);
    for (const kept of [
      '# Les pièges',
      'Promettre une rencontre, donner un contact',
      "Parler d'argent, de prix ou de contenu payant quand la consigne ne le demande pas",
      'il la croit mineure',
      'Sans ce bloc, elle ne donne aucun compte',
      'Promettre un cadeau, un bonus',
      'Répéter un réseau, une appli, un moyen de paiement',
      "Dire « je t'aime »",
      'sans date, sans lieu',
      '« petit garçon »',
      'Crue oui, criarde jamais',
      '{{canary}}',
      '{{brief}}',
    ])
      expect(body).toContain(kept);
  });

  it('says nothing after her brief but how to answer: it is the last thing she reads (Charles, 25/12/2026)', () => {
    expect(voice.body.split('{{brief}}')[1]?.trim()).toMatch(/^# Sortie/);
    expect(voice.body.indexOf('<!-- /led -->')).toBeLessThan(voice.body.indexOf('{{situation}}'));
  });

  it('leaves its invented examples out once her own exchanges are shown, her limits never', () => {
    const { body } = withGeneralPassages(voice, false);
    expect(body).not.toContain('Monopoly');
    expect(body).not.toContain('<!-- general');
    for (const kept of ['# Sa répartie', 'elle renvoie la balle', 'jamais humiliante', 'il la croit mineure'])
      expect(body).toContain(kept);
  });

  it('gives her no prepared sentence, and keeps the code’s hints', () => {
    const brief: Brief = {
      intent: 'small_talk',
      sentiment: 'neutral',
      factsProposed: [],
      kycMissing: [],
      risks: [],
      action: 'reply',
      replyBrief: 'Demande-lui son métier.',
      toneHints: ['joueuse'],
    };
    const free = describeBrief(
      brief,
      undefined,
      undefined,
      2,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      true,
    );
    expect(free).not.toContain('son métier');
    expect(free).toContain('joueuse');
    expect(describeBrief(brief)).toContain('À dire : Demande-lui son métier.');
  });
});
