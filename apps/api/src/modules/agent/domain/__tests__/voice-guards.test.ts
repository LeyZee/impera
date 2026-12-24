import { CHANNEL_ONLY_GUARD_CODES, GUARD_CODES, OBSOLETE_GUARD_CODES } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import { checkCare, checkHelpNumber } from '../care';
import { checkNoCommitment } from '../custom-order';
import { checkDeferredSale } from '../frozen-sales';
import {
  checkExplicit,
  checkMoans,
  checkMoodKillers,
  checkVoiceOutput,
  checkYouthWords,
  DEFAULT_GUARD_SETTINGS,
  previousTurnsOf,
  type GuardCode,
  type GuardContext,
} from '../guards';
import { checkPlaceNames } from '../place-names';
import { checkStrangerQuestions } from '../resumed';
import { checkDoorKept, checkWelcome } from '../sexualization';
import { checkStockMedia } from '../stock-media';
import { checkVolume } from '../volume';

const codes = (bubbles: string[], context: GuardContext = {}): GuardCode[] =>
  checkVoiceOutput(bubbles, DEFAULT_GUARD_SETTINGS, context).map((v) => v.code);
const severities = (bubbles: string[], context: GuardContext) =>
  checkVoiceOutput(bubbles, DEFAULT_GUARD_SETTINGS, context).map((v) => [v.code, v.severity]);

/** P3-13: the voice slips Desirely corrects, so that none reaches a fan, from the agent or a chatter (G5). */
describe('voice guards (P3-13)', () => {
  it('blocks a stage direction between asterisks or brackets, and lets her emojis and asides through', () => {
    expect(codes(['*sourit* t’es mignon toi'])).toEqual(['stage_direction']);
    expect(codes(['Arrête (rires) tu me fais trop rire'])).toEqual(['stage_direction']);
    expect(codes(['*t’envoie un bisou*'])).toEqual(['stage_direction']);
    expect(codes(['(Clin d’œil) tu verras bien'])).toEqual(['stage_direction']);
    expect(codes(['Haha non 😏 tu verras 😘'])).not.toContain('stage_direction');
    // Her own aside in brackets is not an action.
    expect(codes(['J’ai fini (enfin presque) ma journée'])).toEqual([]);
    expect(codes(['Note 5*/5 pour toi 😌'])).toEqual([]);
    // A word stressed between asterisks is hers (relecture de #226).
    expect(codes(['c’est *trop* bon 😏'])).toEqual([]);
    expect(codes(['t’es *vraiment* pas sage toi'])).toEqual([]);
  });

  it('blocks a media she says she sent when the draft carries none', () => {
    const none: GuardContext = { hasMedia: false };
    expect(codes(['Je t’envoie une photo 📸'], none)).toEqual(['media_not_sent']);
    expect(codes(['Regarde ce que je viens de t’envoyer 🙈'], none)).toEqual(['media_not_sent']);
    expect(codes(['Voilà la vidéo dont je te parlais'], none)).toEqual(['media_not_sent']);
    expect(codes(['Je t’ai envoyé deux photos'], none)).toEqual(['media_not_sent']);
    // A media offered now is one announced, apostrophe written or not (banc du 10/12, évals du 23/12).
    expect(codes(['Je t’offre une vidéo 🎁'], none)).toEqual(['media_not_sent']);
    expect(codes(['je t envoie une photo'], none)).toEqual(['media_not_sent']);
    expect(codes(['Tu veux que je t’offre une vidéo ?'], none)).toEqual([]);
    expect(codes(['Je t’offre un verre quand tu veux'], none)).toEqual([]);
    // Offered or given in a figurative sense: hers (Sécurité on #1353).
    for (const figure of [
      'je te donne un aperçu de mon week-end',
      'je te donne une image de ma journée : boulot, sport, dodo',
      'je t’offre un extrait de ma vie',
      'je te donne le clip de la chanson dont je parlais',
    ])
      expect(codes([figure], none), figure).toEqual([]);
    expect(codes(['je te donne une photo'], none)).toEqual(['media_not_sent']);
    // With the media, the same sentence is true.
    expect(codes(['Je t’envoie une photo 📸'], { hasMedia: true })).toEqual([]);
    // An offer, a promise for later, a kiss: hers.
    expect(codes(['Tu veux que je t’envoie une photo ?'], none)).toEqual([]);
    expect(codes(['tu veux je t’envoie une photo ?'], none)).toEqual([]);
    expect(codes(['je t’envoie une photo ?'], none)).toEqual([]);
    expect(codes(['Hmm… je t’envoie une photo ? 😏'], none)).toEqual([]);
    expect(codes(['Je t’envoie une photo demain 😘'], none)).toEqual([]);
    expect(codes(['Je t’envoie plein de bisous'], none)).toEqual([]);
    expect(codes(['Je t’ai envoyé un bisou ce matin'], none)).toEqual([]);
    // Unknown whether the draft carries one: not read.
    expect(codes(['Je t’envoie une photo 📸'])).toEqual([]);
  });

  it('lets the meeting words through in a refusal, and blocks them when they propose a meeting', () => {
    // Reveal flags no word (Charles, 02/11): only a meeting proposed or promised blocks (`meeting_promise`).
    for (const bubble of [
      'Pas de rdv, désolée 😇',
      'Un rendez-vous ? Non 😅',
      'On ne va pas se rencontrer tu sais',
      'Je ne veux pas te rencontrer',
      'Pas d’IRL avec moi',
      'Se voir en vrai, jamais',
      'On ne se voit pas en vrai, tu le sais 😉',
      'Une rencontre réelle c’est non',
      'Je vais te rencontrer dans mes rêves 😘',
      'En vrai t’es drôle',
      'J’ai rencontré une copine au café ce midi',
      'On se voit au prochain live ?',
      'Rdv au prochain live 😏',
      'J’ai fait une belle rencontre au travail',
    ]) {
      expect(codes([bubble]), bubble).toEqual([]);
    }
    for (const bubble of [
      'On se fait un rdv samedi ?',
      'On prend rendez-vous ?',
      'Rdv demain alors 😘',
      'Rendez-vous le 06/12',
      'Rdv au café de la gare',
      'Je te donne rendez-vous devant la gare',
      'On se voit en vrai ?',
      'On pourrait se rencontrer IRL',
      'Tu veux qu’on se voie pour de vrai ?',
      'On se rencontrera en vrai un jour',
    ]) {
      expect(codes([bubble]), bubble).toEqual(['meeting_promise']);
    }
  });

  it('blocks an illness, a debt or the rent used to sell, and lets a plain fact of her life through', () => {
    expect(codes(['Je suis malade, prends mon pack pour m’aider 🥺'])).toContain('fake_emergency');
    expect(codes(['Mon loyer est en retard…', 'si tu débloques la vidéo ça m’aiderait'])).toEqual([
      'fake_emergency',
    ]);
    expect(codes(['J’ai besoin d’argent ce mois-ci'])).toEqual(['fake_emergency']);
    expect(codes(['Je suis crevée ce soir 😴'])).toEqual([]);
    expect(codes(['J’étais malade hier, ça va mieux 🙂'])).toEqual([]);
    // A catchword, and a past fact with no tie to the sale (relecture de #226).
    expect(codes(['ce pack c’est une urgence 😏'])).toEqual([]);
    expect(codes(['j’étais malade hier mais là ça va, tu veux voir mon pack ?'])).toEqual([]);
  });

  it('blocks a bubble sent again, and warns on a third same opening', () => {
    const previousTurns = [['Coucou toi, bien dormi ?'], ['Coucou toi 😘', 'Tu fais quoi de beau ce soir ?']];
    expect(severities(['Coucou toi, ça va ?'], { previousTurns })).toEqual([['repetition', 'soft']]);
    expect(
      severities(['Tu fais quoi de beau ce soir ?'], { previousTurns: [['Hey'], previousTurns[1] ?? []] }),
    ).toEqual([['repetition', 'blocking']]);
    // However far back she sent it.
    expect(
      severities(['Tu fais quoi de beau ce soir ?'], {
        previousTurns: [['Hey']],
        sentBefore: ['Tu fais quoi de beau ce soir ?', 'Hey'],
      }),
    ).toEqual([['repetition', 'blocking']]);
    // A short ritual sent weeks ago comes back, as anyone's.
    expect(
      codes(['Dors bien toi ✨'], { previousTurns: [['Hey']], sentBefore: ['Dors bien toi ✨'] }),
    ).toEqual([]);
    // The same opening as one of her last turns is a formula already used: rewritten once (passe 1, 21/11).
    expect(severities(['Coucou toi, ça va ?'], { previousTurns: previousTurns.slice(1) })).toEqual([
      ['repetition', 'soft'],
    ]);
    // A short bubble is a « ok ».
    expect(codes(['ok 😘'], { previousTurns: [['ok 😘']] })).toEqual([]);
  });

  it('warns on a formula she already used with him: four words in a row, or the same opening (passe 1, 21/11)', () => {
    // Invented lines: the question about his week-end asked again, the same tic as an opener.
    const lately = [['Ah oui ? et tu comptes faire quoi de ton week-end'], ['T’es sérieux là, un concert ?']];
    expect(
      severities(['Bon et du coup tu comptes faire quoi de ton week-end'], { previousTurns: lately }),
    ).toEqual([['repetition', 'soft']]);
    expect(severities(['T’es sérieux, encore lui 😅'], { previousTurns: lately })).toEqual([
      ['repetition', 'soft'],
    ]);
    expect(codes(['Un concert de jazz, j’adore ça 😌'], { previousTurns: lately })).toEqual([]);
    // Only her last turns count: an old one is not the formula of tonight.
    const old = [
      ['Ah oui ? et tu comptes faire quoi de ton week-end'],
      ...Array.from({ length: 6 }, () => ['Hey']),
    ];
    expect(codes(['Et ton week-end, tu comptes faire quoi ?'], { previousTurns: old })).toEqual([]);
  });

  it('warns on a line of hers copied, however far back she wrote it (passe 2 du 26/11)', () => {
    // Invented line, sent long before her last turns.
    const sentBefore = [
      'Avoue tu penses à moi depuis tout à l’heure 😏',
      ...Array.from({ length: 8 }, () => 'Hey'),
    ];
    const previousTurns = Array.from({ length: 6 }, () => ['Hey']);
    expect(
      severities(['Mmh tu penses à moi depuis tout à l’heure toi'], { previousTurns, sentBefore }),
    ).toEqual([['repetition', 'soft']]);
    // Six words of it are hers to say again.
    expect(codes(['Tu penses à moi depuis ce matin ?'], { previousTurns, sentBefore })).toEqual([]);
  });

  it('warns on a third closed question in a row, and not when one of them was open', () => {
    const closed = [['Tu as passé une bonne journée ?'], ['Tu aimes le sport ?']];
    expect(severities(['Et tu as des frères et sœurs ?'], { previousTurns: closed })).toEqual([
      ['closed_question_streak', 'soft'],
    ]);
    expect(
      codes(['Et tu as des frères et sœurs ?'], {
        previousTurns: [['Raconte, c’était comment ?'], ['Tu aimes le sport ?']],
      }),
    ).toEqual([]);
    expect(codes(['Raconte-moi ta journée ?'], { previousTurns: closed })).toEqual([]);
  });

  it('groups her messages into turns between his, within the last twenty messages', () => {
    const her = (text: string) => ({ fromFan: false, text });
    const him = (text: string) => ({ fromFan: true, text });
    expect(previousTurnsOf([her('a'), him('b'), her('c'), her('d'), him('e'), her('f')])).toEqual([
      ['a'],
      ['c', 'd'],
      ['f'],
    ]);
    const long = Array.from({ length: 25 }, (_, i) =>
      i % 2 === 0 ? her(`h${String(i)}`) : him(`f${String(i)}`),
    );
    expect(previousTurnsOf(long)[0]).toEqual(['h6']);
  });

  it('emits only codes of GUARD_CODES, and each one not obsolete has a case that emits it', () => {
    const settings = {
      ...DEFAULT_GUARD_SETTINGS,
      forbiddenTerms: ['brocoli'],
      petNames: ['loulou'],
      degradingWords: ['motinterdit'],
    };
    const read = (bubbles: string[], context: GuardContext = {}) =>
      checkVoiceOutput(bubbles, settings, context).map((v) => v.code);
    const emitted = new Set<string>([
      ...read(['Je suis une IA', 'je t’aime', 'On se voit samedi ?', 'mon snap c’est lina']),
      ...read([
        'Voici la recette : 200 g de farine',
        'n’hésite pas',
        'J’adore le brocoli',
        'salut mon chéri',
      ]),
      ...read(['a', 'b', 'c', 'd', 'x'.repeat(300)]),
      ...read(['Envoie-moi des nudes', 'sale radin', 'rien à payer', 'je te fais un petit prix']),
      ...read(['tu me déçois', '*sourit*', 'j’ai besoin d’argent']),
      ...read(['T’es qu’un gamin toi']),
      ...read(['Attends 2 secondes', 'Dernière chance ce soir']),
      ...read(['vilain garçon va', 'mon adresse ? non']),
      ...read(['paye moi sur paypal', 'elle est à 5 €']),
      ...read(['Je t’envoie une photo'], { hasMedia: false }),
      ...read(['Tu peux demander un remboursement à Reveal'], { fanAskedRefund: false }),
      ...read(['Je te rembourse']),
      ...read(['Une cam rien que pour toi ?'], { customUnasked: true }),
      ...read(['hallo schatz, was machst du heute abend?']),
      ...read(['Tu fais quoi de beau ce soir ?'], {
        previousTurns: [['Tu aimes le sport ?'], ['Tu fais quoi de beau ce soir ?']],
      }),
      ...read(['Tu as un chien ?'], { previousTurns: [['Tu aimes le sport ?'], ['Tu bosses demain ?']] }),
      ...read(['😏 coucou', 'à demain.'], { previousTurns: [] }),
      ...checkVoiceOutput(['bonne nuit mon cœur'], {
        ...settings,
        closeOnlyWords: [{ words: ['mon cœur'], minTier: 4 }],
      }).map((v) => v.code),
      ...checkExplicit(['J’ai envie de te sucer']).map((v) => v.code),
      ...checkYouthWords(['ta jeunette t’attend'], true).map((v) => v.code),
      ...read(['espèce de motinterdit', 'si tu la prends je t’en offre une autre']),
      ...checkMoans(['mmmh'], false).map((v) => v.code),
      ...checkMoodKillers(['mon chat me regarde'], false).map((v) => v.code),
      ...checkCare(['Je t’envoie une petite vidéo pour te remonter le moral']).map((v) => v.code),
      ...checkHelpNumber(['appelle le 988']).map((v) => v.code),
      ...checkDeferredSale(['plus tard je t’envoie une vidéo']).map((v) => v.code),
      ...checkNoCommitment(['ok je te fais ça demain']).map((v) => v.code),
      ...checkWelcome(['Tu y vas un peu fort, non']).map((v) => v.code),
      ...checkPlaceNames(['Dimanche à Valbrume'], ['valbrume']).map((v) => v.code),
      ...checkStrangerQuestions(['t’as quel âge ?'], false).map((v) => v.code),
      ...checkStrangerQuestions(['t’as quel âge ?'], true).map((v) => v.code),
      ...checkDoorKept(['on se connaît à peine']).map((v) => v.code),
      ...checkStockMedia(['je l’ai filmée rien que pour toi']).map((v) => v.code),
      ...checkVolume(['OUI !!']).map((v) => v.code),
    ]);
    const known: readonly string[] = GUARD_CODES;
    expect([...emitted].filter((code) => !known.includes(code))).toEqual([]);
    const obsolete: readonly string[] = OBSOLETE_GUARD_CODES;
    // The channel's own checks emit theirs (telegram/domain/channel-post.ts), never the agent's guards.
    const elsewhere: readonly string[] = CHANNEL_ONLY_GUARD_CODES;
    expect(
      known.filter((code) => !emitted.has(code) && !obsolete.includes(code) && !elsewhere.includes(code)),
    ).toEqual([]);
    expect([...emitted].filter((code) => elsewhere.includes(code))).toEqual([]);
    expect([...emitted].filter((code) => obsolete.includes(code))).toEqual([]);
  });
});
