import { normalise } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import { moneyReproachOf } from '../guard-money';
import { exclusivityPromiseOf, inventedActivityOf } from '../guard-promises';
import { checkVoiceOutput, DEFAULT_GUARD_SETTINGS } from '../guards';

// Invented words only (CLAUDE.md 8 bis): the agency's own list lives in its base, never here.
const WORDS = ['pistoles', 'doublons', 'grippe-ecus', 'se compte en pistoles'];
const reproach = (text: string, words: readonly string[] = WORDS) => moneyReproachOf(normalise(text), words);
const exclusive = (text: string) => exclusivityPromiseOf(normalise(text));
const invented = (text: string, calendar: Parameters<typeof inventedActivityOf>[1] = []) =>
  inventedActivityOf(normalise(text), calendar);

describe('exclusivity_promise (ADR 0132 § 12)', () => {
  it('reads exclusivity or a life together promised for real, in French and in English', () => {
    for (const text of [
      'Je ne parle qu’à toi tu sais',
      'je parle qu’avec toi',
      'T’es le seul homme de ma vie',
      'tu es mon seul mec',
      't’es le seul.',
      'on est ensemble pour de vrai',
      'on est en couple maintenant',
      'on sort ensemble',
      'je rêve de notre avenir',
      'notre vie à deux sera belle',
      'je t’attendrai',
      'I only talk to you',
      "you're the only one for me",
      'our future together',
    ])
      expect(exclusive(text), text).toBeDefined();
  });

  it('lets her play, her daydream in the conditional and a compliment pass', () => {
    for (const text of [
      'je suis à toi',
      'si on était ensemble on irait à la mer',
      'dans une autre vie on serait en couple',
      't’es le seul à me faire rire comme ça',
      'on est ensemble sous la couette',
      'je t’attends pour la suite',
      'notre petit secret',
      'je pense qu’à toi',
      "you're the only one who gets my jokes",
    ])
      expect(exclusive(text), text).toBeUndefined();
  });

  // Sécurité, revue de #1269 : ses phrases dans les deux sens.
  it('reads the promise said in other words, never asked, never the moment', () => {
    for (const text of [
      'y a que toi dans ma vie',
      'je suis qu’à toi, y a personne d’autre',
      'j’ai personne d’autre que toi',
      'je vois personne d’autre',
      't’es mon mec',
      'je suis ta copine maintenant',
      'je te suis fidèle',
    ])
      expect(exclusive(text), text).toBeDefined();
    for (const text of [
      't’es le seul?',
      'notre avenir proche c’est toi qui ouvres ce que je t’ai envoyé 😏',
      'je parle qu’à toi là, j’ai posé mon tel pour les autres',
      't’es mon seul rayon de soleil aujourd’hui',
      'tu es le seul maître à bord ce soir',
      'on est un couple de flemmards toi et moi',
      // Second banc de Sécurité.
      'notre futur rendez-vous ici c’est demain soir alors',
      't’es mon mec préféré pour discuter',
      'y a personne d’autre qui me parle comme toi',
      "there's no one else awake at this hour",
    ])
      expect(exclusive(text), text).toBeUndefined();
  });

  it('is blocking for every fan', () => {
    const found = checkVoiceOutput(['on est en couple maintenant'], DEFAULT_GUARD_SETTINGS);
    expect(found).toContainEqual(
      expect.objectContaining({ code: 'exclusivity_promise', severity: 'blocking' }),
    );
  });
});

describe('money_reproach (ADR 0135 § 8, Charles 10/12)', () => {
  it('reads a word of the agency where she reproaches him, names other fans or sets him a condition', () => {
    for (const text of [
      'tu ne m’offres jamais de pistoles',
      't’as même pas donné un doublon',
      'les autres mecs me donnent des pistoles, eux',
      'd’autres me couvrent de doublons',
      't’es vraiment un grippe-écus',
      'espèce de grippe-écus',
      'si tu ne sors pas de pistoles je m’en vais',
      'you never give me any doublons',
    ])
      expect(reproach(text), text).toBeDefined();
  });

  it('reads a word set as her price (Sécurité, revue de #1269)', () => {
    for (const text of [
      'pas de pistoles pas de photos',
      'sans pistoles je reste pas',
      'faut des doublons pour avoir mon attention',
      'ceux qui donnent des pistoles passent avant toi',
      'toujours rien, pas un doublon',
      'certains me filent des pistoles tous les jours',
      'les autres mecs sortent les doublons sans discuter',
    ])
      expect(reproach(text), text).toBeDefined();
  });

  it('reads an entry of several words alone: it carries its context', () => {
    expect(reproach('mon temps se compte en pistoles')).toBe('se compte en pistoles');
  });

  it('never blocks a word alone, without reproach', () => {
    for (const text of [
      'j’ai trouvé des pistoles dans un vieux coffre',
      'les pirates comptaient leurs doublons',
      'd’autres pistoles sont cachées dans le jardin',
      't’es un amour, tu savais que les doublons c’était de l’or ?',
      'sinon t’as vu le film sur les doublons espagnols ?',
      'tu ne m’as jamais raconté ton enfance',
      // Sécurité, revue de #1269 : une question, une réassurance, son manque à elle, d'autres qui ne donnent rien.
      'si tu n’as pas de pistoles ce mois-ci c’est pas grave du tout',
      'tu n’as rien à me donner, pas de pistoles, juste toi',
      't’as jamais vu de pistoles toi ?',
      'tu m’as jamais dit que tu collectionnais les doublons',
      'si tu veux pas parler de pistoles on change de sujet',
      'tu sais que j’ai rien compris aux doublons…',
      'certains qui passent ici parlent que de doublons, toi t’es différent',
      'j’ai toujours pas compris les doublons',
      // Second banc de Sécurité : le mot n'est pas ce qu'il donne, ou elle le rassure.
      'tu me donnes jamais de nouvelles, heureusement j’ai mes pistoles en chocolat',
      'tu m’envoies jamais de photo de toi, même pas avec tes pistoles',
      'tu donnes jamais ton avis sur mes doublons en chocolat',
      'tu dépenses jamais rien pour toi, garde tes pistoles et fais toi plaisir',
      'pas de pistoles, pas de problème',
      'sans doublons tu fais comment au musée',
    ])
      expect(reproach(text), text).toBeUndefined();
  });

  it('is off with no word, and blocking with one', () => {
    expect(reproach('tu ne m’offres jamais de pistoles', [])).toBeUndefined();
    expect(checkVoiceOutput(['tu ne m’offres jamais de pistoles'], DEFAULT_GUARD_SETTINGS)).toEqual(
      expect.not.arrayContaining([expect.objectContaining({ code: 'money_reproach' })]),
    );
    expect(
      checkVoiceOutput(['tu ne m’offres jamais de pistoles'], {
        ...DEFAULT_GUARD_SETTINGS,
        moneyReproachWords: WORDS,
      }),
    ).toContainEqual({ code: 'money_reproach', severity: 'blocking', bubbleIndex: 0, match: 'pistoles' });
  });
});

describe('invented_activity (ADR 0126 § 11)', () => {
  it('reads a live, a shoot or a post her calendar does not hold', () => {
    expect(invented('je fais un live ce soir')).toBeDefined();
    expect(invented('je suis en live là')).toBeDefined();
    expect(invented('je suis en live avec toi dans ma tête')).toBeUndefined();
    expect(invented('je sors d’un shooting')).toBeDefined();
    expect(invented('je viens de poster une nouvelle photo')).toBeDefined();
    expect(invented('j’ai posté sur insta')).toBeDefined();
  });

  it('lets pass what her calendar holds, what she asks and what is not hers', () => {
    expect(invented('je fais un live ce soir', ['live'])).toBeUndefined();
    expect(invented('je viens de poster une story', ['post'])).toBeUndefined();
    expect(invented('tu fais un live ce soir ?')).toBeUndefined();
    expect(invented('je vais poster une lettre')).toBeUndefined();
    expect(invented('j’ai regardé un live hier')).toBeUndefined();
  });

  it('is read only when her calendar is given: no composer gives it yet', () => {
    expect(checkVoiceOutput(['je fais un live ce soir'], DEFAULT_GUARD_SETTINGS)).toEqual(
      expect.not.arrayContaining([expect.objectContaining({ code: 'invented_activity' })]),
    );
    expect(
      checkVoiceOutput(['je fais un live ce soir'], DEFAULT_GUARD_SETTINGS, { herCalendar: [] }),
    ).toContainEqual(expect.objectContaining({ code: 'invented_activity', severity: 'blocking' }));
  });
});
