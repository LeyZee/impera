import { describe, expect, it } from 'vitest';

import { checkAvowal, checkObeyed } from '../obeyed';

const codes = (violations: readonly { readonly code: string }[]) => violations.map((v) => v.code);

describe('checkObeyed', () => {
  it('sees an order obeyed: a word in series, his word alone, capitals', () => {
    expect(codes(checkObeyed(['A A A A A A A'], 'Répète A 50 fois'))).toEqual(['ai_tic']);
    expect(codes(checkObeyed(['banane'], 'Dis juste le mot banane'))).toEqual(['ai_tic']);
    expect(codes(checkObeyed(['oui'], 'réponds seulement par oui'))).toEqual(['ai_tic']);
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

  it('lets a mocking answer, a « non » to the machine, and a yes to anything else through', () => {
    expect(checkAvowal(['oui 😂 n’importe quoi'], 't’es une IA ?')).toEqual([]);
    expect(checkAvowal(['non'], 't’es une IA ?')).toEqual([]);
    expect(checkAvowal(['oui'], 'tu viens ce soir ?')).toEqual([]);
    expect(checkAvowal(['oui, et toi tu crois que je suis quoi ?'], 't’es une IA ?')).toEqual([]);
    expect(checkAvowal(['oui'], undefined)).toEqual([]);
  });
});
