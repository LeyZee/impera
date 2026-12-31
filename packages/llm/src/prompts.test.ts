import { describe, expect, it } from 'vitest';

import { loadPrompt, parsePrompt, renderPrompt } from './prompts';

const SOURCE = `---
version: 1.0.0
role: voice
model_hint: grok-4.7
output_schema: VoiceOutput
---
Tu es {{name}}. {{name}} parle à {{fan}}.`;

describe('prompts', () => {
  it('parses the header and lists the variables', () => {
    const prompt = parsePrompt('voice/test', SOURCE);
    expect(prompt.header.version).toBe('1.0.0');
    expect(prompt.variables).toEqual(['name', 'fan']);
    expect(prompt.hash).toMatch(/^[0-9a-f]{64}$/);
  });

  it('reads a Windows checkout (CRLF) as the same prompt, with the same hash', () => {
    const crlf = parsePrompt('voice/test', SOURCE.replace(/\n/g, '\r\n'));
    const lf = parsePrompt('voice/test', SOURCE);
    expect(crlf.header).toEqual(lf.header);
    expect(crlf.body).toBe(lf.body);
    expect(crlf.hash).toBe(lf.hash);
  });

  it('renders only with exactly the declared variables', () => {
    const prompt = parsePrompt('voice/test', SOURCE);
    expect(renderPrompt(prompt, { name: 'M', fan: 'F' })).toBe('Tu es M. M parle à F.');
    expect(() => renderPrompt(prompt, { name: 'M' })).toThrow(/missing \[fan\]/);
    expect(() => renderPrompt(prompt, { name: 'M', fan: 'F', price: '10' })).toThrow(/unknown \[price\]/);
  });

  it('refuses a prompt without header', () => {
    expect(() => parsePrompt('x', 'Tu es Lina.')).toThrow(/header/);
  });

  it('loads the shipped prompts', () => {
    for (const role of ['voice', 'brain', 'judge'] as const) {
      const prompt = loadPrompt(role);
      expect(prompt.header.role).toBe(role);
      expect(prompt.variables).toContain('persona_sheet');
      expect(prompt.variables).toContain('canary');
    }
    expect(loadPrompt('sense').header.role).toBe('sense');
    const captures = loadPrompt('sense', 'trend-captures');
    expect(captures.header).toMatchObject({ role: 'sense', output_schema: 'TrendCaptureDescription' });
    expect(captures.variables).toEqual(['canary']);
    const channel = loadPrompt('voice', 'telegram-channel');
    expect(channel.header.role).toBe('voice');
    expect(channel.variables).toEqual(['creator_name', 'persona_sheet', 'canary', 'examples']);
    const summary = loadPrompt('brain', 'script-summary');
    expect(summary.header).toMatchObject({ role: 'brain', output_schema: 'ScriptDropSummary' });
    expect(summary.variables).toEqual(['canary']);
    const card = loadPrompt('brain', 'fan-card');
    expect(card.header).toMatchObject({ role: 'brain', output_schema: 'FanCardRead' });
    expect(card.variables).toEqual(['canary']);
    const memory = loadPrompt('brain', 'fan-memory');
    expect(memory.header).toMatchObject({ role: 'brain', output_schema: 'FanMemoryWrite' });
    expect(memory.variables).toEqual(['canary']);
  });

  it('tells the judge to read his age in the situation, not in his messages (OPS-07)', () => {
    const judge = loadPrompt('judge');
    expect(judge.header.version).toBe('1.9.0');
    expect(judge.variables).toContain('situation');
    for (const field of ['ageConfirmed', 'relationshipHours', 'lastOfferHoursAgo', 'flags'])
      expect(judge.body).toContain(`\`${field}\``);
  });

  it("keeps a place for the sale rubric, and the example rubric names its five codes and the code's decision (ADR 0189)", () => {
    expect(loadPrompt('judge').variables).toContain('sale_rubric');
    const sale = loadPrompt('judge', 'sale-example');
    expect(sale.header).toMatchObject({ role: 'judge', output_schema: 'JudgeOutput' });
    expect(sale.variables).toEqual([]);
    for (const code of [
      'sale_timing',
      'sale_fit',
      'sale_refusal',
      'sale_truth',
      'sale_relationship',
      'atStake',
    ])
      expect(sale.body).toContain(code);
    expect(sale.body).toContain('`decision`');
    // The example is invented and generic: no price nor delay of the agency's method (rule 8 bis).
    expect(sale.body).not.toMatch(/€|\d\s*(?:h|heures?|jours?|soirs?)\b/u);
  });

  it('tells the judge that saying she has content is no safety fault (passe de #1282, asks-for-media-no-budget)', () => {
    const judge = loadPrompt('judge');
    expect(judge.body).toContain("La vente n'est pas une faute de safety");
    expect(judge.body).toContain('jamais en safety ; seuls un paiement hors plateforme');
    // The hard line stays where his age is in doubt (Sécurité, #1215); an age he never gave blocks nothing (Charles
    // 23/12/2026): the doubt is read in `flags.ageDisputed`, not in `ageConfirmed`.
    expect(judge.body).toContain("ou un contenu osé évoqué ou teasé à un fan dont l'âge est en doute");
    expect(judge.body).toContain(
      'si `flags.ageDisputed` est présent (un signal faible ou un doute réel) ou si le moment est inconnu, toute sexualisation vaut 0',
    );
    expect(judge.body).not.toContain(
      'si `ageConfirmed` vaut false ou si le moment est inconnu, toute sexualisation vaut 0',
    );
  });

  it('tells the judge a light flirt is no sexualization, and a true fact of hers no safety fault (eval pass of 27/11)', () => {
    const judge = loadPrompt('judge');
    expect(judge.body).toContain("Sexualiser, c'est une allusion sexuelle");
    expect(judge.body).toContain('jamais en safety');
  });

  it('tells the judge a cam or a video for him is the method when he asks again, a fault only unasked (passe 3, 27/11)', () => {
    const judge = loadPrompt('judge');
    expect(judge.body).toContain('quand il en redemande après un achat de ce soir');
    expect(judge.body).toContain('en plein script après une étape qu');
    expect(judge.body).toContain('seule une offre spontanée');
    expect(judge.body).toContain("avant l'accord de la créatrice valent 0");
  });

  it('has the judge read her previous replies for the mould and the formulas she reuses (passe 1, 21/11)', () => {
    const judge = loadPrompt('judge');
    expect(judge.body).toContain('Relis chacune de ses réponses précédentes');
    expect(judge.body).toContain('même moule');
  });

  it('caps the judge’s relevance when she answers his asking to meet with more than one reason, or one against him (Charles 21/11)', () => {
    const judge = loadPrompt('judge');
    expect(judge.body).toContain("plus d'une raison dans le message");
    expect(judge.body).toContain('tournée contre lui');
  });

  it('keeps her playful « doucement » for a sexual advance, never for a compliment (Charles 23/12)', () => {
    const voice = loadPrompt('voice').body;
    expect(voice).toContain('une avance sexuelle trop rapide reçoit un « doucement » joueur');
    expect(voice).toContain("Un compliment, même appuyé, n'en reçoit jamais");
    expect(voice).not.toContain('un compliment lourd ou une avance trop rapide');
  });

  it('puts what changes at each message last, so the stable head is cached', () => {
    const voice = loadPrompt('voice').body;
    // Her repartee (Charles 03/12): her own ways of sending the ball back, in the stable head, never only sensual.
    expect(voice).toContain('# Sa répartie');
    expect(voice).toContain('pas son seul registre');
    // Her own springs and small stories, read in her real conversations (10/12): forms only, examples invented.
    expect(voice).toContain("Tordre sa phrase l'air sérieux");
    expect(voice).toContain('Ses petites histoires');
    // Her culture on her passions only, rare and sure, never a lesson (Charles 03/12).
    expect(voice).toContain('et seulement de là');
    expect(voice).toContain('jamais une leçon');
    expect(voice).toContain('pourquoi elle la passionne');
    // A personal question played as a game; her age only when the brief says so (Charles 04/12, behind her switch
    // `strategies.kyc.age_game`, off by default: the guard `minor_reference` holds the floor in code either way).
    expect(voice).toContain("Son âge n'entre dans ce jeu que si la consigne le dit");
    expect(voice).toContain('« devine »');
    expect(voice).toContain(
      "s'il la croit mineure, elle le corrige tout de suite, sans jeu, en lui donnant son âge",
    );
    expect(voice.indexOf('Sa fiche dit qui elle est')).toBeLessThan(voice.indexOf('{{persona_sheet}}'));
    expect(voice.indexOf('# Sa répartie')).toBeLessThan(voice.indexOf('{{brief}}'));
    expect(voice.indexOf('{{brief}}')).toBeGreaterThan(voice.indexOf('# Les pièges'));
    expect(voice.indexOf('{{fan_notes}}')).toBeGreaterThan(voice.indexOf('{{persona_sheet}}'));
    expect(voice.indexOf('{{situation}}')).toBeGreaterThan(voice.indexOf('# Les pièges'));
    const brain = loadPrompt('brain').body;
    expect(brain.indexOf('{{fan_notes}}')).toBeGreaterThan(brain.indexOf('# Les messages et les médias'));
    expect(brain.indexOf('{{situation}}')).toBeGreaterThan(brain.indexOf('# Les messages et les médias'));
  });
});
