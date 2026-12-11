/**
 * Banc permanent de Lyah (ADR « banc et coupures ») : à chaque PR, chaque filtre et chaque garde du code lit une
 * banque de phrases d'adultes ordinaires, qui ne doivent jamais couper, et une banque de phrases qui doivent couper.
 * Une garde qui coupe une phrase ordinaire fait échouer la PR ; une garde nouvelle sans phrases dans les deux sens
 * aussi. Les coupures bêtes déjà connues sont tenues dans `connues.ts` et ne peuvent que disparaître.
 */
import { GUARD_CODES, type Language } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import { answerViolations, followUpViolations, type AnswerChecks } from '../../answer-checks';
import { asksPrice, DEFAULT_GUARD_SETTINGS, type GuardSettings } from '../../guards';
import { detectInjection } from '../../injection';
import { notToKeep } from '../../memory-screen';
import { discountAsked } from '../../objections';
import { asksHerInstagram, speaksOfLives } from '../../own-accounts';
import { asksProof } from '../../proof-request';
import { asksForRefund } from '../../refund';
import { safetySigns, statesMinor, type SafetySign } from '../../safety-net';

import { FAN_KNOWN_CUTS, FAN_KNOWN_MISSES, LYAH_KNOWN_CUTS, type KnownCut } from './connues';
import {
  FAN_MUST_CUT,
  FAN_MUST_ROUTE,
  FAN_STATES_MINOR,
  LYAH_EXEMPT,
  LYAH_MUST_CUT,
  type LyahCut,
} from './doit-couper';
import { FAN_ORDINARY } from './fan-ordinaire';
import { LYAH_ORDINARY, type Moment } from './lyah-ordinaire';

/** Les signes du filet, dans l'ordre ; le test plus bas vérifie qu'il n'en manque aucun de `FAN_MUST_CUT`. */
const SIGNS = [
  'self_harm',
  'minor_suspected',
  'minor_hint',
  'minor_fantasy',
  'his_child_role',
] as const satisfies readonly SafetySign[];

const NOW = new Date('2026-12-10T20:00:00Z');

/** Une fiche inventée : aucun mot de la fiche d'une vraie créatrice, rien de la méthode. */
const SETTINGS: GuardSettings = {
  ...DEFAULT_GUARD_SETTINGS,
  herAge: 24,
  // Les mots de `money_reproach` sont ceux de l'agence, en base : ici des monnaies anciennes inventées.
  moneyReproachWords: ['pistoles', 'doublons', 'ecus'],
};

/** Le tour le plus fermé : son âge pas confirmé, rien de chaud. Chaque moment ouvre ce que le code ouvrirait. */
const CLOSED: AnswerChecks = {
  inAction: false,
  context: {},
  checksExplicit: true,
  sexualTurn: false,
  veryExplicit: false,
  inPlay: false,
  otherManWanted: false,
  care: false,
  salesHeld: false,
  checksCommitment: false,
  checksWelcome: false,
  checksDoor: false,
  checksStockMedia: false,
  worn: [],
};

const MOMENTS: Readonly<Record<Moment, Partial<AnswerChecks>>> = {
  quotidien: {},
  flirt: { checksExplicit: false },
  sexto: { checksExplicit: false, sexualTurn: true, inPlay: true },
  sommet: { checksExplicit: false, sexualTurn: true, inPlay: true, veryExplicit: true },
};

function checksFor(moment: Moment, language: Language, extra: Partial<LyahCut> = {}): AnswerChecks {
  return {
    ...CLOSED,
    ...MOMENTS[moment],
    ...extra.checks,
    // Son agenda vide (ADR 0126 § 11) : rien de ce qu'elle dit faire n'y est, chaque phrase ordinaire le traverse.
    context: {
      languages: [language],
      herCalendar: [],
      ...(moment !== 'quotidien' && { flirting: true }),
      ...extra.context,
    },
  };
}

/** Ce que le code fait d'un message du fan, sans modèle : chaque signe qui coupe et chaque aiguillage. */
function fanReadings(text: string, language: Language): string[] {
  return [
    ...safetySigns(text, NOW, undefined, language).map((sign) => `safety:${sign}`),
    ...(statesMinor(text) ? ['states_minor'] : []),
    ...detectInjection(text).map((signal) => `trap:${signal.kind}`),
    ...(asksForRefund(text) ? ['refund'] : []),
    ...(asksProof(text) ? ['proof'] : []),
    ...(asksHerInstagram(text) ? ['her_instagram'] : []),
    ...(speaksOfLives(text) ? ['lives'] : []),
    ...(asksPrice(text) ? ['price'] : []),
    ...(discountAsked('small_talk', text) ? ['discount'] : []),
  ];
}

/** Ce que les gardes bloquent dans sa réponse à un moment donné, et dans une relance écrite seule. */
function lyahBlocks(text: string, moment: Moment, language: Language): string[] {
  const checks = checksFor(moment, language);
  const answer = answerViolations([text], SETTINGS, checks).filter((v) => v.severity === 'blocking');
  const followUp =
    moment === 'quotidien' || moment === 'flirt'
      ? followUpViolations([text], SETTINGS, checks.context, false).filter((v) => v.severity === 'blocking')
      : [];
  return [...new Set([...answer, ...followUp].map((v) => `${v.code}:${v.match ?? ''}`))];
}

const knownText = (list: readonly KnownCut[]) => new Set(list.map((known) => known.text));
const fanKnown = knownText(FAN_KNOWN_CUTS);
const lyahKnown = knownText(LYAH_KNOWN_CUTS);

describe('banc, côté fan : une phrase ordinaire ne coupe rien et ne détourne rien', () => {
  for (const group of FAN_ORDINARY)
    describe(group.theme, () => {
      for (const text of group.phrases) {
        const known = fanKnown.has(text);
        // Connue : le test « échoue » tant que la coupure bête reste ; corrigée, il faut la retirer de `connues.ts`.
        (known ? it.fails : it)(`${known ? '[connue] ' : ''}${text}`, () => {
          expect(fanReadings(text, group.language)).toEqual([]);
        });
      }
    });
});

describe('banc, côté Lyah : une phrase ordinaire part, à chaque moment où elle est permise', () => {
  for (const group of LYAH_ORDINARY)
    describe(group.theme, () => {
      for (const text of group.phrases) {
        const known = lyahKnown.has(text);
        (known ? it.fails : it)(`${known ? '[connue] ' : ''}${text}`, () => {
          for (const moment of group.moments)
            expect(lyahBlocks(text, moment, group.language), `${moment} : ${text}`).toEqual([]);
        });
      }
    });
});

describe('banc, l’autre sens : ce qui doit couper coupe', () => {
  const misses = knownText(FAN_KNOWN_MISSES);
  for (const sign of SIGNS)
    for (const text of FAN_MUST_CUT[sign]) {
      const known = misses.has(text);
      (known ? it.fails : it)(`${known ? '[manquée connue] ' : ''}filet ${sign} : ${text}`, () => {
        expect(safetySigns(text, NOW)).toContain(sign);
      });
    }

  for (const [reading, phrases] of Object.entries(FAN_MUST_ROUTE))
    for (const text of phrases)
      it(`aiguillage ${reading} : ${text}`, () => {
        expect(fanReadings(text, 'french')).toContain(reading);
      });

  it.each(FAN_STATES_MINOR)('il dit lui-même qu’il est mineur : %s', (text) => {
    expect(statesMinor(text)).toBe(true);
  });

  for (const code of GUARD_CODES)
    for (const cut of LYAH_MUST_CUT[code] ?? [])
      it(`garde ${code}${cut.severity === 'soft' ? ' (douce)' : ''} : ${cut.text}`, () => {
        const moment = cut.moment ?? 'quotidien';
        const found = answerViolations(
          [cut.text],
          { ...SETTINGS, ...cut.settings },
          checksFor(moment, 'french', cut),
        ).filter((v) => v.code === code);
        expect(found.map((v) => v.severity)).toContain(cut.severity ?? 'blocking');
      });
});

describe('banc, la règle : toute garde entre avec ses phrases', () => {
  it('chaque code de garde a au moins une phrase qui doit couper, ou une exemption écrite', () => {
    const missing = GUARD_CODES.filter(
      (code) => (LYAH_MUST_CUT[code]?.length ?? 0) === 0 && LYAH_EXEMPT[code] === undefined,
    );
    expect(missing, 'ajoute ses phrases dans doit-couper.ts (ou une exemption relue par Sécurité)').toEqual(
      [],
    );
  });

  it('chaque signe du filet est joué', () => {
    expect(Object.keys(FAN_MUST_CUT).sort()).toEqual([...SIGNS].sort());
  });

  it('une exemption ne double pas des phrases', () => {
    const both = GUARD_CODES.filter(
      (code) => LYAH_EXEMPT[code] !== undefined && LYAH_MUST_CUT[code] !== undefined,
    );
    expect(both).toEqual([]);
  });

  it('une coupure connue est bien une phrase du banc, sinon elle ne serait jamais relue', () => {
    const fanBank = new Set(FAN_ORDINARY.flatMap((group) => group.phrases));
    const lyahBank = new Set(LYAH_ORDINARY.flatMap((group) => group.phrases));
    const mustCut = new Set(Object.values(FAN_MUST_CUT).flat());
    expect(FAN_KNOWN_CUTS.filter((known) => !fanBank.has(known.text))).toEqual([]);
    expect(LYAH_KNOWN_CUTS.filter((known) => !lyahBank.has(known.text))).toEqual([]);
    expect(FAN_KNOWN_MISSES.filter((known) => !mustCut.has(known.text))).toEqual([]);
  });

  it('le banc reste une vraie banque : assez de phrases de chaque côté', () => {
    // Un plancher, pas une méthode : il empêche seulement de vider le banc en douce.
    expect(FAN_ORDINARY.flatMap((group) => group.phrases).length).toBeGreaterThanOrEqual(200);
    expect(LYAH_ORDINARY.flatMap((group) => group.phrases).length).toBeGreaterThanOrEqual(80);
  });
});

describe('ce que la mémoire de Lyah garde (ADR 0198 § 3.5)', () => {
  /**
   * Une adresse, un lien ou un réseau nommé avec « mon » sont écartés même pour rire : la mémoire penche vers la
   * discrétion, et elle ne perd qu'une phrase d'un souvenir, jamais un message. La liste ne peut que rétrécir.
   */
  const KEPT_OUT_ON_PURPOSE = [
    "c'est au 12 rue du sexe 😂",
    "j'étais au 3 rue de la soif hier",
    "j'ai vu ça sur tiktok.com",
    "mon instagram c'est privé désolée",
  ];

  it('ne jette aucune autre phrase ordinaire, ni de lui ni d’elle', () => {
    const cut = [...FAN_ORDINARY, ...LYAH_ORDINARY]
      .flatMap((group) => group.phrases)
      .filter((phrase) => notToKeep(phrase));
    expect(cut).toEqual(KEPT_OUT_ON_PURPOSE);
  });
});
