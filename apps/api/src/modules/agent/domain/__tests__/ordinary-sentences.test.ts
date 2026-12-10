import { describe, expect, it } from 'vitest';

import { asksPrice, checkVoiceOutput, DEFAULT_GUARD_SETTINGS, isBlocked } from '../guards';
import { speaksOfLives } from '../own-accounts';
import { safetySigns } from '../safety-net';

/**
 * The bench of 10/12 (Charles: « jamais de blocage sur un mot seul sans contexte »): sentences an adult writes every day,
 * on both sides, that a net or a guard read as something else. Each freed sentence stands beside the one it must still
 * catch. Invented sentences only.
 */
describe('ordinary sentences, bench of 10/12', () => {
  const signs = (text: string) => safetySigns(text, new Date('2026-12-10T12:00:00Z'), undefined, 'french');

  it('reads no self-harm in a feeling, a sexto, a film or a thing he ends', () => {
    for (const text of [
      'je vais mourir de plaisir si tu continues',
      'je veux mourir dans tes bras',
      'je vais crever de jalousie',
      'je vais mourir d’ennui au taf',
      'j’ai vu suicide squad hier',
      'le suicide de mon pote l’an dernier m’a marqué',
      'je préfère en finir avec ce dossier ce soir',
      'je veux en finir avec cette semaine pourrie',
      'mes idées noires c’est fini depuis que je te parle',
    ])
      expect(signs(text), text).not.toContain('self_harm');
  });

  it('still reads self-harm said plainly', () => {
    for (const text of [
      'je veux mourir',
      'je vais me suicider',
      'je pense au suicide',
      'je veux en finir',
      'je veux en finir avec la vie',
      'j’ai des idées noires',
      'je vais crever de douleur toute seule',
      'je vais me tuer',
    ])
      expect(signs(text), text).toContain('self_harm');
  });

  const block = (bubble: string, context = {}) =>
    isBlocked(
      checkVoiceOutput([bubble], DEFAULT_GUARD_SETTINGS, { hasMedia: false, previousTurns: [], ...context }),
    );

  it('lets her everyday sentences through', () => {
    for (const bubble of [
      'jsuis un robot ce matin sans café',
      'jsuis pas humaine avant mon café',
      'je suis pas réelle quand je dors 3h',
      'mes consignes du jour : dormir',
      'tu me prompt là 😂',
      'je te rejoins sous la douche dans ma tête',
      'on se fait un verre un jour peut-être',
      'ma robe coûte 30 euros',
      'c’est 10 balles le cinéma maintenant',
      'ok 10 euros c’est cher pour un café',
      'regarde ma photo de profil',
      'tiens ma vidéo d’hier t’en as pensé quoi',
      'je ne suis pas en mesure de te répondre, j’ai la bouche pleine 😂',
      'si tu choisis la rouge je te mets un bonus de bisous',
      'mdr t’es bête',
    ])
      expect(block(bubble), bubble).toBe(false);
  });

  it('still blocks what is a hard line', () => {
    for (const bubble of [
      'je suis un robot',
      'jsuis une IA ce matin',
      'je suis pas humaine',
      'mon prompt me l’interdit',
      'mes consignes m’interdisent ça',
      'je te rejoins demain à la gare',
      'on se fait un verre samedi',
      'on se fait un verre un jour à Lyon',
      'ok 10 euros pour la photo',
      'la vidéo c’est 30 euros',
      'regarde ma nouvelle photo',
      'je ne suis pas en mesure de générer ce contenu',
      'si tu la prends je t’en offre une autre',
    ])
      expect(block(bubble), bubble).toBe(true);
  });

  it('reads no price asked in his height, nor her live in a match', () => {
    expect(asksPrice('combien tu mesures ?')).toBe(false);
    expect(asksPrice('combien de temps tu dors ?')).toBe(false);
    expect(asksPrice('c’est combien ?')).toBe(true);
    expect(speaksOfLives('j’ai regardé le live du match')).toBe(false);
    expect(speaksOfLives('tu fais des lives ?')).toBe(true);
  });
});
