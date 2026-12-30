import { describe, expect, it } from 'vitest';

import { paymentBlockOf, saysPaymentBlocked, tellsWhatHeSees } from '../payment-block';

const NOW = new Date('2026-11-20T20:00:00Z');
const minutesAgo = (minutes: number) => new Date(NOW.getTime() - minutes * 60_000);

describe('« ma carte ne passe pas » (Charles 24/12/2026)', () => {
  it('reads a payment he says is blocked, in four languages', () => {
    for (const text of [
      'Oh ma carte elle passe pas',
      'ma carte ne passe pas désolé',
      'Bah je sais pas, ma carte passe toujours pas',
      'ça passe vraiment pas',
      'Le paiement est refusé',
      'ma banque bloque',
      'J’arrive pas à payer',
      'je peux pas le débloquer',
      'Ça marche toujours pas, je clique et rien ne se passe',
      'my card got declined',
      'I can’t unlock it',
      'mi tarjeta no pasa',
      'non riesco a pagare',
    ])
      expect(saysPaymentBlocked(text), text).toBe(true);
  });

  it('reads none in a question on how it works, nor in ordinary words', () => {
    for (const text of [
      'C’est combien et comment je l’ouvre ?',
      'Je dois payer pour voir ?',
      'Comment ça marche ?',
      'Je paie par carte ?',
      'how do I unlock it?',
      'Je prends ma carte et je reviens',
    ])
      expect(saysPaymentBlocked(text), text).toBe(false);
  });

  it('knows a fan who tells what he sees from one who stays vague', () => {
    expect(tellsWhatHeSees('Ça me met « transaction non autorisée »')).toBe(true);
    expect(tellsWhatHeSees('j’ai un message d’erreur')).toBe(true);
    expect(tellsWhatHeSees('Bah je sais pas, ma carte passe pas')).toBe(false);
  });

  const ask = (over: Partial<Parameters<typeof paymentBlockOf>[0]> = {}) =>
    paymentBlockOf({
      intent: 'payment_help',
      fanText: 'Ma carte passe pas',
      history: [{ from: 'creator', text: 'Regarde ça', at: minutesAgo(30) }],
      saleTrouble: { seen: { paymentHelpAt: null, complaintAt: null }, hasBought: false },
      ...over,
    });
  const helped = { seen: { paymentHelpAt: minutesAgo(20), complaintAt: null }, hasBought: false };
  const saidBefore = [
    { from: 'fan' as const, text: 'Ma carte passe pas', at: minutesAgo(21) },
    { from: 'creator' as const, text: 'Appuie sur le bouton', at: minutesAgo(20) },
  ];

  it('is first, then the excuse once she helped him and he says it again', () => {
    expect(ask()).toBe('first');
    expect(ask({ saleTrouble: helped, history: saidBefore })).toBe('excuse');
  });

  it('still helps once a fan who only asked how it works before', () => {
    const asked = [
      { from: 'fan' as const, text: 'Comment je l’ouvre ?', at: minutesAgo(21) },
      ...saidBefore.slice(1),
    ];
    expect(ask({ saleTrouble: helped, history: asked })).toBe('first');
  });

  it('remembers it another day, her help too old for the messages read', () => {
    const old = { seen: { paymentHelpAt: minutesAgo(5_000), complaintAt: null }, hasBought: false };
    expect(ask({ saleTrouble: old })).toBe('excuse');
  });

  it('is nothing of the kind for a payer, one who tells what he sees, or another subject', () => {
    expect(ask({ saleTrouble: { ...helped, hasBought: true }, history: saidBefore })).toBeNull();
    expect(
      ask({ saleTrouble: helped, history: saidBefore, fanText: 'Ça me met paiement refusé' }),
    ).toBeNull();
    expect(ask({ intent: 'small_talk' })).toBeNull();
    expect(ask({ saleTrouble: undefined })).toBeNull();
  });
});
