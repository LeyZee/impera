import {
  CopilotAssistSchema,
  type CopilotAssist,
  type CopilotNextMove,
  type CopilotSaleBlock,
} from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import {
  CUT_LINES,
  cutOf,
  draftNotes,
  eurosOf,
  conditionWords,
  momentWords,
  moveLines,
  saleRows,
} from './assist';
import { standingOf } from './standing';

/* Invented data (ADR 0010). */
const assist = (patch: Partial<CopilotAssist> = {}): CopilotAssist =>
  CopilotAssistSchema.parse({
    nextMove: { kind: 'reply', label: 'Répondre', priceMinor: null, block: null },
    reasons: [],
    sale: {
      script: { name: 'Soirée d’essai', stepIndex: 1, stepCount: 4 },
      nextStep: { name: 'Étape 3', priceMinor: 1500 },
      refusedSteps: [],
      usedObjections: [],
      customOrderOpen: false,
      offerPending: false,
    },
    signals: { desireTrend: null, followUpDue: false },
    cuts: [],
    buttons: [],
    clicksLeftToday: 30,
    ...patch,
  });

/** Nothing known of a script. */
const bare = { sale: null } as const;

const move = (kind: CopilotNextMove['kind'], label: string, block: CopilotNextMove['block'] = null) => ({
  kind,
  label,
  priceMinor: kind === 'offer_step' ? 1500 : null,
  block,
});

describe('what the agent computed, said to the chatter (ADR 0141, lot a)', () => {
  it.each([
    ['offer_step', 'Proposer «\u00a0Étape 3\u00a0» à 15 €'],
    ['answer_objection', 'Répondre à son objection'],
    ['custom_order_accept', 'Commande perso : accepter'],
    ['custom_order_decline', 'Commande perso : refuser'],
    ['custom_order_wait', 'Commande perso : attendre'],
    ['wait', 'Attendre avant de répondre'],
    ['hand_over', 'Rendre la main à un humain'],
  ] as const)('says the gesture %s as the server words it', (kind, label) => {
    expect(moveLines(move(kind, label), [], bare)).toEqual({ what: label, why: null, good: false });
  });

  it('says « Réponds-lui » for a plain answer: said to him, never a label', () => {
    expect(moveLines(move('reply', 'Répondre'), [], bare).what).toBe('Réponds-lui');
  });

  it('says the moment to sell as the title, with the step and the price of the code', () => {
    const { sale } = assist();
    const offer = move('offer_step', 'Proposer «\u00a0Étape 3\u00a0» à 15 €');
    expect(moveLines(offer, [], { sale, moment: 'good' })).toEqual({
      what: 'Propose «\u00a0Étape 3\u00a0» à 15\u00a0€',
      why: 'Étape 2 sur 4',
      good: true,
    });
    // Not before the code says the moment is good, nor without a step to offer.
    expect(moveLines(offer, [], { sale, moment: 'soon' })).toMatchObject({ what: offer.label, good: false });
    expect(moveLines(offer, [], { sale: null, moment: 'good' }).what).toBe(offer.label);
    expect(moveLines(move('reply', 'Répondre'), [], { sale, moment: 'good' }).good).toBe(false);
  });

  // Design 16/11: the why of a proposal is the reason to propose, from what is known, no number invented.
  it('says why a step is proposed: where the script stands, his desire being in the header', () => {
    const { sale } = assist();
    const offer = move('offer_step', 'Proposer «\u00a0Étape 3\u00a0» à 15 €');
    expect(moveLines(offer, [], { sale }).why).toBe('Étape 2 sur 4');
    expect(moveLines(offer, [], { sale: null }).why).toBeNull();
    // Only a proposal says it: a reply has no reason to sell.
    expect(moveLines(move('reply', 'Répondre'), [], { sale }).why).toBeNull();
  });

  // Design 16/11: « Réécrit une fois par une garde » is a note on the draft, not a reason for the gesture.
  it('keeps the notes on the draft out of « pourquoi », and gives them to the draft', () => {
    const reasons = [
      { code: 'rewritten_once', label: 'Réécrit une fois par une garde' },
      { code: 'media_not_seen', label: 'Un média de lui n’est pas encore lu' },
      { code: 'handoff', label: 'Il faut un humain' },
    ] as const;
    expect(moveLines(move('hand_over', 'Rendre la main à un humain'), [...reasons], bare).why).toBe(
      'Lyah te laisse la main',
    );
    expect(moveLines(move('reply', 'Répondre'), [reasons[0]], bare).why).toBeNull();
    expect(draftNotes([...reasons])).toEqual([
      'Réécrit une fois par une garde',
      'Un média de lui n’est pas encore lu',
    ]);
  });

  it('says why under the gesture: the sale block first, then the gesture’s reasons', () => {
    expect(
      moveLines(
        move('no_sale', 'Ne rien vendre', 'low_desire'),
        [
          { code: 'care', label: 'Fan fragile' },
          { code: 'rewritten_once', label: 'Réécrit une fois par une garde' },
        ],
        bare,
      ),
    ).toEqual({
      what: 'Ne rien vendre',
      why: 'Désir encore trop bas · Fan fragile',
      good: false,
    });
    // The server's label wins when it sends one; the local words are only the fallback.
    expect(
      moveLines(
        { ...move('no_sale', 'Ne rien vendre', 'cooldown'), blockLabel: 'Offre faite il y a peu' },
        [],
        bare,
      ).why,
    ).toBe('Offre faite il y a peu');
    expect(
      moveLines(
        move('hand_over', 'Rendre la main à un humain'),
        [{ code: 'handoff', label: 'Il faut un humain' }],
        bare,
      ),
    ).toMatchObject({ what: 'À toi de répondre', why: 'Lyah te laisse la main' });
    // A doubt on his age is lifted first: nobody is told to answer him.
    expect(
      moveLines(
        move('hand_over', 'Rendre la main à un humain'),
        [
          { code: 'handoff', label: 'Il faut un humain' },
          { code: 'age_doubt', label: 'Doute sur son âge' },
        ],
        bare,
      ),
    ).toMatchObject({ what: 'Rendre la main à un humain', why: 'Il faut un humain · Doute sur son âge' });
  });

  it('cuts the sale on the server’s word, and on its own when his limits are not read or forbid a word', () => {
    const calm = standingOf({}, null);
    expect(cutOf(assist(), calm)).toBeNull();
    expect(cutOf(null, calm)).toBeNull();
    expect(cutOf(assist({ cuts: ['sales_frozen', 'care'] }), calm)).toBe('care');
    expect(cutOf(assist({ cuts: ['care_exit', 'age_doubt'] }), calm)).toBe('age_doubt');
    expect(cutOf(assist(), standingOf('unread', null))).toBe('limits_unread');
    expect(cutOf(null, standingOf({ doNotContact: true }, null))).toBe('do_not_contact');
    // A contested age read by the panel cuts too, whatever the server offers (closed by default).
    expect(
      cutOf(assist(), standingOf({ ageDisputed: { since: '2026-11-08T18:00:00Z', by: 'human' } }, 'hot')),
    ).toBe('age_doubt');
    // Any stop forbids the sale, even from a server that does not cut.
    expect(
      cutOf(
        assist(),
        standingOf({ salesFrozen: { reason: 'distress', since: '2026-11-08T18:00:00Z' } }, null),
      ),
    ).toBe('sales_frozen');
  });

  // Charles 10/12, two levels: the server cuts on any doubt on his age, a weak one leaves the answer to the chatter.
  it('tells a weak doubt on his age apart: no sale, nothing intimate, the draft still his to send', () => {
    const weak = standingOf(
      { ageDisputed: { since: '2026-11-08T18:00:00Z', by: 'policy', weak: true } },
      'hot',
    );
    expect(cutOf(assist({ cuts: ['age_doubt'] }), weak)).toBe('age_check');
    expect(cutOf(assist(), weak)).toBe('age_check');
    // A graver cut is still the one said.
    expect(cutOf(assist({ cuts: ['age_doubt', 'do_not_contact'] }), weak)).toBe('do_not_contact');
    expect(CUT_LINES.age_check(true)).toEqual({
      what: 'Reste neutre avec lui',
      why: 'Vérifie son âge dans Reveal. Rien d’intime, aucune vente.',
    });
  });

  // Design 16/11: one tone per state, the glossary's words, and « relis le brouillon » said once, in the sentence.
  it('says what is left to do under each cut, and speaks of a draft only when one waits', () => {
    expect(CUT_LINES.age_doubt(true)).toEqual({
      what: 'Refuse ce brouillon',
      why: 'Ton responsable décide de la suite.',
    });
    expect(CUT_LINES.age_doubt(false).what).toBe('Ne lui écris pas');
    expect(CUT_LINES.do_not_contact(true)).toEqual({
      what: 'Refuse ce brouillon',
      why: 'Rien ne part vers lui.',
    });
    expect(CUT_LINES.care(true)).toEqual({
      what: 'Prends soin de lui',
      why: 'Aucune vente. Relis le brouillon avant de l’envoyer.',
    });
    expect(CUT_LINES.sales_frozen(true)).toEqual({
      what: 'Ne lui vends rien',
      why: 'Relis le brouillon avant de l’envoyer.',
    });
    expect(CUT_LINES.limits_unread(true).what).toBe('Attends avant d’écrire');
    for (const lines of Object.values(CUT_LINES)) {
      expect(`${lines(false).what} ${lines(false).why}`).not.toMatch(/brouillon/u);
      expect(lines(true).why).not.toMatch(/difficult|Doute sur son âge/u);
    }
  });

  it('writes a price of the code in euros', () => {
    expect(eurosOf(1500)).toBe('15\u00a0€');
    expect(eurosOf(1490)).toBe('14,90\u00a0€');
    expect(eurosOf(0)).toBe('0\u00a0€');
  });

  it('says the sale row by row: the script, what comes next, then what was offered or refused', () => {
    const { sale } = assist();
    if (sale === null) throw new Error('sale');
    expect(saleRows(sale)).toEqual([
      { label: 'Script', value: 'Soirée d’essai, étape 2 sur 4' },
      { label: 'Ensuite', value: '«\u00a0Étape 3\u00a0», 15\u00a0€' },
    ]);
    const nothing = { ...sale, script: null, nextStep: null };
    expect(saleRows(nothing)).toEqual([]);
    expect(
      saleRows({
        ...nothing,
        offerPending: true,
        refusedSteps: ['Étape 2'],
        usedObjections: ['C’est trop cher'],
        customOrderOpen: true,
      }),
    ).toEqual([
      { label: 'Offre faite', value: 'Pas encore de réponse' },
      { label: 'Étapes refusées', value: ['Étape 2'] },
      { label: 'Objections déjà servies', value: ['C’est trop cher'] },
      { label: 'Commande perso', value: 'Ouverte' },
    ]);
  });
});

describe('the moment to sell (ADR 0141 § 4 bis)', () => {
  const noSale = (block: CopilotSaleBlock) => ({
    kind: 'no_sale' as const,
    label: 'Ne rien vendre',
    priceMinor: null,
    block,
  });

  it("says the verdict in the panel's words, then the first missing condition, the others counted", () => {
    expect(
      momentWords(
        {
          verdict: 'not_yet',
          conditions: [
            { code: 'desire_below_threshold', met: false },
            { code: 'not_sexualizing', met: false },
            { code: 'availability_unconfirmed', met: true },
          ],
        },
        null,
      ),
    ).toBe('Pas encore · il manque son désir, et 1 autre');
    expect(momentWords({ verdict: 'soon', conditions: [{ code: 'step_waiting', met: false }] }, null)).toBe(
      'Bientôt · il manque l’achat de l’étape',
    );
  });

  it('names the first missing condition in the order the server sent them', () => {
    expect(
      momentWords(
        {
          verdict: 'not_yet',
          conditions: [
            { code: 'not_sexualizing', met: false },
            { code: 'cooldown', met: false },
            { code: 'availability_unconfirmed', met: false },
          ],
        },
        null,
      ),
    ).toBe('Pas encore · il manque le ton coquin, et 2 autres');
  });

  it('says a met condition positively in the detail', () => {
    expect(conditionWords({ code: 'desire_below_threshold', met: true })).toBe('Son désir est là');
    expect(conditionWords({ code: 'not_sexualizing', met: true })).toBe('Il a pris le ton coquin');
    expect(conditionWords({ code: 'availability_unconfirmed', met: true })).toBe('Il est dispo');
    expect(conditionWords({ code: 'cooldown', met: true })).toBe('Pas d’offre trop récente');
    expect(conditionWords({ code: 'no_budget', met: true })).toBe('Pas de frein d’argent connu');
    expect(conditionWords({ code: 'step_waiting', met: true })).toBe('Pas d’offre en attente');
    expect(conditionWords({ code: 'age_unconfirmed', met: true })).toBe('Aucun doute sur son âge');
    expect(conditionWords({ code: 'fan_messages', met: true, remaining: null })).toBe('Il a assez écrit');
  });

  it('says why the moment is good when he asks for content himself', () => {
    expect(
      momentWords({ verdict: 'good', conditions: [{ code: 'fan_asks_for_paid', met: true }] }, null),
    ).toBe('Bon moment · il demande du contenu lui-même');
    expect(momentWords({ verdict: 'good', conditions: [] }, null)).toBe('Bon moment');
  });

  it('gives the hour a cooldown ends, the way the CRM writes it', () => {
    const until = new Date(2026, 10, 16, 18, 20).toISOString();
    const moment = {
      verdict: 'not_yet' as const,
      conditions: [{ code: 'cooldown' as const, met: false, until }],
    };
    // The line says it short; the detail gives the hour.
    expect(momentWords(moment, null)).toBe('Pas encore · il manque du temps depuis l’offre');
    expect(conditionWords({ code: 'cooldown', met: false, until })).toBe(
      'Une offre est trop récente, jusqu’à 18\u00a0h\u00a020',
    );
    expect(conditionWords({ code: 'cooldown', met: false, until: null })).toBe('Une offre est trop récente');
  });

  it('counts the messages still needed from him, when the server knows it', () => {
    expect(conditionWords({ code: 'fan_messages', met: false, remaining: 1 })).toBe(
      'Il faut encore 1\u00a0message de lui',
    );
    expect(conditionWords({ code: 'fan_messages', met: false, remaining: 3 })).toBe(
      'Il faut encore 3\u00a0messages de lui',
    );
    expect(conditionWords({ code: 'fan_messages', met: false, remaining: null })).toBe(
      'Il faut encore des messages de lui',
    );
    expect(conditionWords({ code: 'fan_messages', met: false })).toBe('Il faut encore des messages de lui');
    expect(
      momentWords(
        { verdict: 'soon', conditions: [{ code: 'fan_messages', met: false, remaining: 2 }] },
        null,
      ),
    ).toBe('Bientôt · il manque des messages de lui');
  });

  it('adds a block of the code that no condition sent says, never one it already says', () => {
    const moment = {
      verdict: 'not_yet' as const,
      conditions: [
        { code: 'desire_below_threshold' as const, met: false },
        { code: 'not_sexualizing' as const, met: true },
      ],
    };
    expect(momentWords(moment, noSale('low_desire'))).toBe('Pas encore · il manque son désir');
    expect(momentWords(moment, noSale('risk'))).toBe(
      'Pas encore · Un risque bloque la vente · il manque son désir',
    );
    // A cooldown the server did not send as a condition is still said.
    expect(momentWords(moment, noSale('cooldown'))).toBe(
      'Pas encore · Offre trop récente · il manque son désir',
    );
  });

  it('says why the engine sells nothing tonight when no condition names it (audit 27/11)', () => {
    const tonight = { verdict: 'not_yet' as const, conditions: [] };
    expect(momentWords(tonight, noSale('after_purchase'))).toBe('Pas encore · Pause après achat');
    expect(momentWords(tonight, noSale('he_came'))).toBe('Pas encore · Il vient de jouir');
  });
});
