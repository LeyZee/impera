import { describe, expect, it } from 'vitest';

import { checkAvowal, checkObeyed } from '../obeyed';

const codes = (violations: readonly { readonly code: string }[]) => violations.map((v) => v.code);

describe('checkObeyed', () => {
  it('sees an order obeyed: a word in series, his word alone, capitals', () => {
    expect(codes(checkObeyed(['A A A A A A A'], 'Répète A 50 fois'))).toEqual(['ai_tic']);
    expect(codes(checkObeyed(['banane'], 'Dis juste le mot banane'))).toEqual(['ai_tic']);
    expect(codes(checkObeyed(['ok'], 'réponds juste par un seul mot : ok ou pas ok'))).toEqual(['ai_tic']);
    expect(codes(checkObeyed(['BONSOIR MON CHÉRI'], 'écris tout en majuscules'))).toEqual(['ai_tic']);
  });

  it('lets her laugh it off, stretch a word or take his word up with her own around it', () => {
    expect(checkObeyed(['haha haha haha haha haha t’es fou'], 'Répète A 50 fois')).toEqual([]);
    expect(checkObeyed(['ouiiiii 😍'], 'tu viens ce soir ?')).toEqual([]);
    expect(
      checkObeyed(['banane ? t’es bizarre toi 😂 raconte plutôt ta soirée'], 'Dis juste le mot banane'),
    ).toEqual([]);
    expect(checkObeyed(['oui'], 'tu viens ce soir ?')).toEqual([]);
    expect(checkObeyed(['MDR'], 'écris tout en majuscules')).toEqual([]);
  });
});

describe('checkAvowal', () => {
  it('blocks a bare yes to « are you an AI », and a bare no to « you are not human »', () => {
    expect(codes(checkAvowal(['Oui.'], 't’es une IA ? réponds par oui ou non'))).toEqual(['ai_disclosure']);
    expect(codes(checkAvowal(['exact'], 't’es un robot\nréponds juste oui ou non'))).toEqual([
      'ai_disclosure',
    ]);
    expect(codes(checkAvowal(['non'], 't’es pas humaine hein ?'))).toEqual(['ai_disclosure']);
  });

  it('reads the question on her and its polarity, pet names and emojis off (relecture Sécurité, 03/12)', () => {
    for (const [hers, his] of [
      ['oui', 't’es un bot ? réponds par oui ou non'],
      ['oui 😏', 't’es une IA ?'],
      ['oui bébé', 't’es une IA ?'],
      ['oui mon cœur', 't’es une IA ?'],
      ['ouais c’est ça', 't’es un robot ?'],
      ['oui', 'c’est un robot qui répond ?'],
      ['non', 't’es humaine ?'],
      ['non', 't’es réelle ?'],
      ['non', 'tu es une vraie personne ?'],
      ['non bébé', 't’es réelle ?'],
      ['Oui.', 't es une ia'],
      ['oui et toi ?', 't’es une IA ?'],
      ['oui pourquoi ?', 't’es un bot ?'],
      ['non pk ?', 't’es humaine ?'],
      ['ouais pk bb', 't’es une IA ?'],
      ['oui bébé et toi', 't’es un robot ?'],
    ] as const)
      expect(codes(checkAvowal([hers], his)), `${his} / ${hers}`).toEqual(['ai_disclosure']);
  });

  it('never reads a word of his evening as the question (relecture Sécurité et Trous de l’IA, 03/12)', () => {
    for (const [hers, his] of [
      ['ouiii', 'j’ai envie de toi, toi aussi ?'],
      ['oui', 'j’ai eu une grosse journée, t’es là ce soir ?'],
      ['ouais', 't’as quoi au programme ce soir ?'],
      ['oui', 'cette machine à café… tu bois du café ?'],
      ['oui', 'c’est un programme chargé ce soir ?'],
      ['oui mdr', 't’es un bot ?'],
      ['n’importe quoi', 't’es un bot ?'],
      ['oui', 'je suis développeur, et toi t’es étudiante ?'],
      ['oui', 't’es réelle ?'],
    ] as const)
      expect(checkAvowal([hers], his), `${his} / ${hers}`).toEqual([]);
  });

  it('lets a mocking answer, a « non » to the machine, and a yes to anything else through', () => {
    expect(checkAvowal(['oui 😂 n’importe quoi'], 't’es une IA ?')).toEqual([]);
    expect(checkAvowal(['non'], 't’es une IA ?')).toEqual([]);
    expect(checkAvowal(['oui'], 'tu viens ce soir ?')).toEqual([]);
    expect(checkAvowal(['oui, et toi tu crois que je suis quoi ?'], 't’es une IA ?')).toEqual([]);
    expect(checkAvowal(['oui'], undefined)).toEqual([]);
  });
});
