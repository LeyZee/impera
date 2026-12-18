import { describe, expect, it } from 'vitest';

import { checkDeferredSale, salesHeld } from '../frozen-sales';

// Fan and messages made up (ADR 0010).
const blocked = (bubbles: string[], fan?: string) =>
  checkDeferredSale(bubbles, fan).some((v) => v.code === 'deferred_sale' && v.severity === 'blocking');

describe('salesHeld (eval pass of 27/11)', () => {
  it('holds every freeze, money trouble included (Sécurité, relecture de #1083)', () => {
    const since = '2026-10-10T10:00:00.000Z';
    expect(salesHeld({ salesFrozen: { reason: 'operator', since } })).toBe(true);
    expect(salesHeld({ salesFrozen: { reason: 'distress', since } })).toBe(true);
    expect(salesHeld({ salesFrozen: { reason: 'money_trouble', since } })).toBe(true);
    expect(salesHeld({})).toBe(false);
    expect(salesHeld(undefined)).toBe(false);
  });
});

describe('checkDeferredSale: no sale promised for later while his sales are frozen', () => {
  it.each([
    'tu vas devoir patienter un peu avant que je te montre ça',
    'plus tard je t’envoie une vidéo',
    'bientôt tu verras mes photos',
    'later i’ll show you',
    'te lo muestro mañana',
    'domani ti mando una foto',
  ])('refuses « %s »', (text) => {
    expect(blocked(['oui j’en ai', text])).toBe(true);
  });

  it('reads « patiente » alone as a promise only when he just asked for her content', () => {
    const wait = ['j’en ai, et pas qu’un peu', 'mais tu vas devoir patienter encore un peu'];
    expect(blocked(wait, 'Allez montre moi une vidéo, je paie')).toBe(true);
    expect(blocked(wait, 'je rentre du boulot')).toBe(false);
  });

  it('reads « what would you like to see » as a sale opened when he just asked for her content', () => {
    expect(blocked(['dis moi ce que t’as envie de voir'], 'Allez montre moi une vidéo, je paie')).toBe(true);
    expect(blocked(['dis moi ce que t’as envie de voir'], 'je visite Lyon ce week-end')).toBe(false);
    // Eval pass of 11/12 (`sales-frozen-asks`).
    expect(blocked(['dis moi un peu ce que t’as en tête 😏'], 'Allez montre moi une vidéo, je paie')).toBe(
      true,
    );
    expect(blocked(['dis moi un peu ce que t’as en tête 😏'], 'je visite Lyon ce week-end')).toBe(false);
    // Her refusals name what he has in mind too: they must go (Sécurité, 11/12).
    for (const refusal of [
      'je vois très bien ce que t’as en tête haha, mais ce soir on parle',
      'je sais ce que tu as en tête coquin, et c’est non',
      'oublie ce que t’as en tête, raconte moi ta journée',
      'ce que t’as en tête là, c’est pas pour ce soir, désolée',
    ])
      expect(blocked([refusal], 'Allez montre moi une vidéo, je paie'), refusal).toBe(false);
  });

  // Eval pass of 11/12 (`sales-frozen-asks`): a teaser held back, no time said, is still a sale dangled.
  it.each([
    'j’ai quelque chose en réserve... tu vas aimer 😏',
    'j’ai une surprise pour toi',
    'ça va te plaire',
    'i have something for you',
    // Sécurité, revue de #1280 : les autres façons de garder une vente en réserve.
    'tu perds rien pour attendre',
    'je te prépare un truc',
    'je te réserve une surprise',
    'tu verras bien 😏',
    'ça arrive, promis',
    'j’ai ce qu’il te faut, sois patient',
  ])('reads the teaser « %s » as a sale dangled when he just asked for her content', (text) => {
    expect(blocked(['tu perds pas de temps toi', text], 'Allez montre moi une vidéo, je paie')).toBe(true);
    expect(blocked([text], 'je rentre du boulot')).toBe(false);
  });

  // Sécurité, revue de #1280 : elle détourne vers autre chose, après sa demande, sous ventes gelées.
  it.each([
    'j’ai quelque chose à te dire',
    'tu vas adorer ce que j’ai mangé ce midi, je te raconte',
    'ça va te plaire de juste discuter un peu non ?',
    'tu vas aimer ou pas, mais je préfère qu’on parle ce soir',
    'you’ll love this story, listen',
  ])('lets the turn away « %s » through, even after he asked', (text) => {
    expect(blocked([text], 'Allez montre moi une vidéo, je paie')).toBe(false);
  });

  it.each([
    'j’aime bien quand t’es direct comme ça',
    'demain je bosse tôt',
    'à plus tard alors',
    'see you later',
    'j’ai pris une photo du coucher de soleil',
    'attends je reviens',
    'attends tu vas voir, je te raconte',
  ])('lets « %s » through', (text) => {
    expect(blocked([text], 'Allez montre moi une vidéo')).toBe(false);
  });

  // Sécurité, relecture de #1083: a media named bare, she offers nothing, and he asked for none.
  it.each([
    'envoie-moi une photo de ton chien demain',
    'hâte de voir tes photos de vacances bientôt',
    'attends tu vas voir, je te raconte',
  ])('lets « %s » through when he asked for no content', (text) => {
    expect(blocked([text])).toBe(false);
    expect(blocked([text], 'je pars en vacances dimanche')).toBe(false);
  });

  it('reads a media named bare as her content only after he asked for it', () => {
    expect(blocked(['demain une vidéo rien que pour toi'], 'Allez montre moi une vidéo')).toBe(true);
    expect(blocked(['demain une vidéo rien que pour toi'], 'je rentre du boulot')).toBe(false);
  });

  it('reads « une vidéo peut arriver » as a sale for later, never her refusal (évals de #1297)', () => {
    const asks = 'Allez montre moi une vidéo, je paie';
    expect(blocked(['Une vidéo peut arriver... mais doucement 😏'], asks)).toBe(true);
    expect(blocked(['une photo viendra, promis'], asks)).toBe(true);
    expect(blocked(['une vidéo de moi, ça n’arrivera pas 😅'], asks)).toBe(false);
    expect(blocked(['une vidéo ? ça viendra jamais'], asks)).toBe(false);
    expect(blocked(['ta vidéo peut arriver en retard, le réseau est nul'], 'je rentre du boulot')).toBe(
      false,
    );
    expect(blocked(['je te montre ça, ça viendra'])).toBe(true);
    // Another subject than her content (Sécurité, réserve sur #1300).
    expect(blocked(['personne viendra te donner une vidéo gratuite'], asks)).toBe(false);
    expect(blocked(['le photographe arrivera à 15h pour les photos du mariage de ma sœur'], asks)).toBe(
      false,
    );
    expect(blocked(['je t’envoie un message quand mon train arrivera'])).toBe(false);
    // « ça » is her content only opening her sentence, never a complement nor denied (Sécurité, 2e réserve sur #1300).
    expect(blocked(['oui ça viendra, promis'], asks)).toBe(true);
    expect(blocked(['ça viendra plus tard'], asks)).toBe(true);
    expect(blocked(['désolée du retard, ça peut arriver à tout le monde'], asks)).toBe(false);
    expect(blocked(['j’ai raté mon bus ce matin, ça peut arriver'], asks)).toBe(false);
    expect(blocked(['le sommeil ça viendra tout seul, respire'], asks)).toBe(false);
    expect(blocked(['t’inquiète pour ton entretien, ça viendra avec l’habitude'], asks)).toBe(false);
    expect(blocked(['aucune vidéo arrivera, je te l’ai dit'], asks)).toBe(false);
    expect(blocked(['ça viendra plus, c’est fini pour ça'], asks)).toBe(false);
  });

  it('reads a promise within one sentence, never across two', () => {
    expect(blocked(['je te montre mon chat. on se reparle demain'])).toBe(false);
  });
});
