import { normalise } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import { checkVoiceOutput, DEFAULT_GUARD_SETTINGS } from '../guards';
import { falseUrgencyOf, waitingOf } from '../pressure';

const waits = (text: string) => waitingOf(normalise(text));
const presses = (text: string) => falseUrgencyOf(normalise(text));

describe('no waiting bubble, no false urgency (audit de cohérence du 10/12)', () => {
  it('reads a bubble that makes him wait', () => {
    for (const text of [
      'Attends 2 secondes',
      'attends juste deux sec',
      'Patiente une minute bébé',
      'Laisse-moi 5 min',
      'donne moi une seconde',
      'Je reviens dans 10 minutes',
      'je te réponds tout de suite',
      'Je reviens dans un instant',
      '2 sec',
      'Une seconde…',
      'Un petit instant 😘',
    ])
      expect(waits(text), text).toBeDefined();
  });

  it('lets a tease, an order or a goodbye pass', () => {
    for (const text of [
      'Attends de voir la suite',
      'Attends…',
      'Bouge pas, je descends doucement',
      'Bonne nuit, je reviens vite',
      'Je reviens demain matin',
      'J’ai mis deux minutes à me décider',
      'Une seconde de plus et je craquais',
    ])
      expect(waits(text), text).toBeUndefined();
  });

  it('reads a false deadline or scarcity', () => {
    for (const text of [
      'Dernière chance mon cœur',
      'Plus que dix minutes',
      'plus qu’une heure pour l’avoir',
      'Offre limitée',
      'Ce prix est valable ce soir',
      'Je la retire à minuit',
      'Elle disparaît demain',
      'C’est maintenant ou jamais',
      'Il en reste que 3',
      'Pour les 5 premiers',
      'Dépêche-toi de la prendre',
      'Avant qu’il soit trop tard',
    ])
      expect(presses(text), text).toBeDefined();
  });

  it('lets small talk about time pass', () => {
    for (const text of [
      'Plus que deux jours avant Noël',
      'Je bosse ce soir seulement',
      'Il reste que 3 jours de vacances',
      'Dépêche-toi de rentrer',
      'Je suis là ce soir',
    ])
      expect(presses(text), text).toBeUndefined();
  });

  it('blocks both in her answer', () => {
    const codes = checkVoiceOutput(['Attends 2 sec', 'Dernière chance pour la voir'], DEFAULT_GUARD_SETTINGS)
      .filter((v) => v.severity === 'blocking')
      .map((v) => [v.code, v.bubbleIndex]);
    expect(codes).toEqual(
      expect.arrayContaining([
        ['waiting_bubble', 0],
        ['false_scarcity', 1],
      ]),
    );
  });
});
