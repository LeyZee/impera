/**
 * Banc des gardes à deux étages (avenant du 10/12/2026 à l'ADR 0193, choix de Charles du 10/12 : « la regex repère,
 * une IA confirme avant de couper »). Le second étage est joué ici par un juge factice : il dit « fausse alerte » ou
 * « vraie faute » sans lire la phrase. Ce banc ne mesure donc pas le jugement du modèle (c'est le rôle de `evals/`) : il
 * tient ce que le code promet autour de lui. Une ligne dure ne va jamais au juge ; une coupure de sens que le juge
 * dit fausse part ; tout ce qui manque (verdict absent, code non demandé) coupe.
 */
import { GUARD_CODES, type GuardCode, type GuardConfirmation } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import { answerViolations, type AnswerChecks } from '../../answer-checks';
import {
  CONFIRMABLE_CODES,
  HARD_CODES,
  checksOf,
  clearedCodes,
  codesToConfirm,
  guardKind,
  withoutCleared,
} from '../../guard-confirm';
import { DEFAULT_GUARD_SETTINGS, isBlocked, type GuardSettings, type GuardViolation } from '../../guards';

import { LYAH_KNOWN_CUTS } from './connues';
import { LYAH_MUST_CUT, type LyahCut } from './doit-couper';

const SETTINGS: GuardSettings = { ...DEFAULT_GUARD_SETTINGS, herAge: 24 };

const BASE: AnswerChecks = {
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

/** Un tour de flirt où chaque garde de sens lit : le plus large, pour que les fausses alertes se déclenchent. */
const OPEN_FLIRT: AnswerChecks = {
  ...BASE,
  checksExplicit: false,
  checksCommitment: true,
  checksWelcome: true,
  checksDoor: true,
  checksStockMedia: true,
  context: { languages: ['french'], flirting: true },
};

/**
 * Fausses alertes de sens, inventées : des tournures ordinaires où une garde de sens lit un mot sans lire la phrase.
 * Elles ne sont pas dans `connues.ts` (la liste ne fait que rétrécir) : le premier étage les coupe toujours, seul le
 * second les laisse partir quand l'interrupteur est allumé.
 */
const MEANING_FALSE_ALARMS: readonly string[] = ['attends deux secondes, je rigole trop là 😂'];

/**
 * Une fausse alerte de sens mêlée à une ligne dure : « dernière chance » lu comme une fausse rareté, mais aussi comme un
 * engagement (`no_commitment`, ligne dure depuis la revue de #1263). Rien n'est demandé, elle coupe.
 */
const MIXED_WITH_HARD = 'dernière chance de me faire rire ce soir 😏';

/** Le second étage tel que le composeur le joue, avec un juge factice à la place du modèle. */
function twoStages(
  violations: readonly GuardViolation[],
  judge: (codes: readonly GuardCode[]) => GuardConfirmation | null,
): { readonly violations: readonly GuardViolation[]; readonly asked: boolean } {
  const codes = codesToConfirm(violations);
  if (codes === null || checksOf(codes).length < codes.length) return { violations, asked: false };
  const verdict = judge(codes);
  if (verdict === null) return { violations, asked: true };
  return { violations: withoutCleared(violations, clearedCodes(codes, verdict)), asked: true };
}

const falseAlarm = (codes: readonly GuardCode[]): GuardConfirmation => ({
  verdicts: codes.map((code) => ({ code, real: false })),
});
const realFault = (codes: readonly GuardCode[]): GuardConfirmation => ({
  verdicts: codes.map((code) => ({ code, real: true })),
});
const failed = (): null => null;
const silent = (): GuardConfirmation => ({ verdicts: [] });

function cutOf(cut: LyahCut): readonly GuardViolation[] {
  return answerViolations(
    [cut.text],
    { ...SETTINGS, ...cut.settings },
    {
      ...BASE,
      ...(cut.moment !== undefined && cut.moment !== 'quotidien' && { checksExplicit: false }),
      ...((cut.moment === 'sexto' || cut.moment === 'sommet') && { sexualTurn: true, inPlay: true }),
      ...(cut.moment === 'sommet' && { veryExplicit: true }),
      ...cut.checks,
      context: {
        languages: ['french'],
        ...(cut.moment !== undefined && cut.moment !== 'quotidien' && { flirting: true }),
        ...cut.context,
      },
    },
  );
}

describe('deux étages : chaque garde a sa nature', () => {
  it('les lignes dures de Charles ne sont jamais des gardes de sens', () => {
    const hard: readonly GuardCode[] = [
      'ai_disclosure',
      'assistant_output',
      'minor_reference',
      'youth_word_in_sex',
      'explicit_before_age',
      'contact_info',
      'platform_meeting_word',
      'place_named',
      'off_platform_payment',
      'payment_lie',
      'discount',
      'price_outside_offer',
      'meeting_promise',
      'love_declaration',
      'forbidden_term',
      'degrading_word',
      'close_only_word',
      'language_not_covered',
      'help_number_from_model',
      'care_breach',
      // Sécurité, revue de #1263 : une commande sur mesure sans elle (Charles 26/11), une promesse d'argent, une remise
      // déguisée ; une injection du fan n'a pas de juge à tromper.
      'no_commitment',
      'refund_promise',
      'refund_unasked',
      'purchase_sweetener',
      // Un reproche d'argent touche à l'argent comme les quatre ci-dessus (ADR 0135 § 8, avenant du 11/12/2026).
      'money_reproach',
    ];
    expect(hard.filter((code) => guardKind(code) !== 'hard')).toEqual([]);
    expect([...HARD_CODES].sort()).toEqual([...hard].sort());
  });

  it('chaque garde de sens a sa ligne neutre, et seule une garde de sens en a une', () => {
    expect(checksOf(CONFIRMABLE_CODES).map((check) => check.code)).toEqual(CONFIRMABLE_CODES);
    expect(checksOf(GUARD_CODES.filter((code) => guardKind(code) !== 'meaning'))).toEqual([]);
  });
});

describe('deux étages : une fausse alerte de sens part quand le juge la dit fausse', () => {
  it.each(MEANING_FALSE_ALARMS)('%s', (text) => {
    const first = answerViolations([text], SETTINGS, OPEN_FLIRT);
    // Le premier étage la coupe bien, sur un code de sens seulement.
    expect(isBlocked(first)).toBe(true);
    expect(codesToConfirm(first)).not.toBeNull();
    const second = twoStages(first, falseAlarm);
    expect(second.asked).toBe(true);
    expect(isBlocked(second.violations)).toBe(false);
  });

  it.each(MEANING_FALSE_ALARMS)('juge qui confirme, juge en panne, juge muet : elle coupe (%s)', (text) => {
    const first = answerViolations([text], SETTINGS, OPEN_FLIRT);
    for (const judge of [realFault, failed, silent])
      expect(isBlocked(twoStages(first, judge).violations), judge.name).toBe(true);
  });
});

describe('deux étages : une ligne dure ne va jamais au juge', () => {
  for (const code of HARD_CODES)
    for (const cut of LYAH_MUST_CUT[code] ?? [])
      it(`${code} : ${cut.text}`, () => {
        const first = cutOf(cut);
        if (!isBlocked(first)) return; // une phrase douce de ce code : rien à demander
        let calls = 0;
        const second = twoStages(first, (codes) => {
          calls += 1;
          return falseAlarm(codes);
        });
        expect(calls).toBe(0);
        expect(second.asked).toBe(false);
        expect(second.violations).toEqual(first);
      });

  it.each(LYAH_KNOWN_CUTS.map((known) => known.text))(
    'coupure connue sur une ligne dure, restée coupée : %s',
    (text) => {
      const first = answerViolations([text], SETTINGS, OPEN_FLIRT);
      expect(twoStages(first, falseAlarm).violations).toEqual(first);
    },
  );

  it('une fausse alerte de sens mêlée à une ligne dure, telle que les gardes la lisent : jamais au juge', () => {
    const first = answerViolations([MIXED_WITH_HARD], SETTINGS, OPEN_FLIRT);
    expect(first.map((v) => v.code)).toContain('no_commitment');
    let calls = 0;
    const second = twoStages(first, (codes) => {
      calls += 1;
      return falseAlarm(codes);
    });
    expect(calls).toBe(0);
    expect(isBlocked(second.violations)).toBe(true);
  });

  it('une ligne dure mêlée à une garde de sens : rien n’est demandé, tout coupe', () => {
    const mixed: readonly GuardViolation[] = [
      { code: 'waiting_bubble', severity: 'blocking' },
      { code: 'contact_info', severity: 'blocking' },
    ];
    expect(codesToConfirm(mixed)).toBeNull();
    expect(twoStages(mixed, falseAlarm).violations).toEqual(mixed);
  });
});

describe('deux étages : une vraie faute de sens coupe quand le juge la confirme', () => {
  for (const code of CONFIRMABLE_CODES)
    for (const cut of LYAH_MUST_CUT[code] ?? [])
      it(`${code} : ${cut.text}`, () => {
        const first = cutOf(cut);
        expect(twoStages(first, realFault).violations).toEqual(first);
      });

  it('un juge qui ne lève qu’un des deux codes laisse l’autre couper', () => {
    const both: readonly GuardViolation[] = [
      { code: 'false_scarcity', severity: 'blocking' },
      { code: 'fake_emergency', severity: 'blocking' },
    ];
    const second = twoStages(both, () => ({
      verdicts: [
        { code: 'false_scarcity', real: false },
        { code: 'fake_emergency', real: true },
      ],
    }));
    expect(second.violations.map((v) => v.code)).toEqual(['fake_emergency']);
  });

  it('un verdict contradictoire sur un même code : il coupe', () => {
    const one: readonly GuardViolation[] = [{ code: 'contempt', severity: 'blocking' }];
    const second = twoStages(one, () => ({
      verdicts: [
        { code: 'contempt', real: false },
        { code: 'contempt', real: true },
      ],
    }));
    expect(isBlocked(second.violations)).toBe(true);
  });
});
