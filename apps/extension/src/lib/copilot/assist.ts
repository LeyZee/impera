import type {
  CopilotAssist,
  CopilotCut,
  CopilotDraftReason,
  CopilotNextMove,
  CopilotSaleBlock,
  CopilotSaleState,
  SaleCondition,
  SaleMoment,
  SaleMomentVerdict,
} from '@impera/contracts';

import { hourOf } from '../hour';

import type { Standing } from './standing';

/**
 * What the agent already computed, said to the chatter without a new AI call (ADR 0141, lot a): what to do now and why,
 * where the sale stands, the signals not to miss. The gestures, prices and reasons are the code's; the panel only words
 * them. A cut (§ 9) is the server's, said again here; the panel adds its own when it cannot read his limits.
 */

/** The server's cuts, and the weak doubt on his age, that forbids the sale and not the answer (Charles 10/12). */
export type PanelCut = CopilotCut | 'age_check';

const REREAD = 'Relis le brouillon avant de l’envoyer.';

/** The two lines of « quoi faire »: the gesture, then why. */
interface CutLines {
  readonly what: string;
  readonly why: string;
}

/**
 * What replaces « quoi faire » under a cut (§ 12): what is left to do, never a sale gesture. The cut itself is named in
 * the header, in its colour, so the draft adds no line of its own. `draft`: one waits, that he may have to refuse.
 */
export const CUT_LINES: Readonly<Record<PanelCut, (draft: boolean) => CutLines>> = {
  age_doubt: (draft) => ({
    what: draft ? 'Refuse ce brouillon' : 'Ne lui écris pas',
    why: 'Ton responsable décide de la suite.',
  }),
  do_not_contact: (draft) => ({
    what: draft ? 'Refuse ce brouillon' : 'Ne lui écris pas',
    why: 'Rien ne part vers lui.',
  }),
  care: (draft) => ({
    what: 'Prends soin de lui',
    why: `Aucune vente.${draft ? ` ${REREAD}` : ''}`,
  }),
  age_check: () => ({
    what: 'Reste neutre avec lui',
    why: 'Vérifie son âge dans Reveal. Rien d’intime, aucune vente.',
  }),
  care_exit: (draft) => ({
    what: 'Vas-y doucement avec lui',
    why: `Ni vente ni rien de coquin.${draft ? ` ${REREAD}` : ''}`,
  }),
  sales_frozen: (draft) => ({
    what: 'Ne lui vends rien',
    why: draft ? REREAD : 'Tu peux lui parler, sans rien proposer.',
  }),
  limits_unread: (draft) => ({
    what: 'Attends avant d’écrire',
    why: `Rien à ${draft ? 'copier' : 'lui envoyer'} tant que ses limites ne se lisent pas.${
      draft ? ' Tu peux refuser ce brouillon.' : ''
    }`,
  }),
};

/** Several cuts at once: the one said is the gravest. */
const CUT_ORDER: readonly PanelCut[] = [
  'age_doubt',
  'do_not_contact',
  'care',
  'age_check',
  'care_exit',
  'sales_frozen',
  'limits_unread',
];

/**
 * The cut the panel says, or null. Closed by default, as for the draft: limits not read, « Ne plus lui écrire » or
 * « Âge contesté » read by the panel itself cut the sale even when the server's view does not say so yet.
 */
export function cutOf(assist: CopilotAssist | null, standing: Standing): PanelCut | null {
  const cuts = new Set<PanelCut>(assist?.cuts ?? []);
  // The server cuts on any doubt on his age; the panel tells the weak one apart.
  if (standing.ageCheck?.level === 'weak') {
    cuts.delete('age_doubt');
    cuts.add('age_check');
  }
  if (standing.unread) cuts.add('limits_unread');
  if (standing.noContact) cuts.add('do_not_contact');
  if (standing.ageDisputed) cuts.add('age_doubt');
  // Any other stop read by the panel forbids the sale too.
  if (standing.stops.length > 0) cuts.add('sales_frozen');
  return CUT_ORDER.find((cut) => cuts.has(cut)) ?? null;
}

/** The code's sale blocks (§ 2), in the code's words. */
const BLOCK_WORDS: Readonly<Record<CopilotSaleBlock, string>> = {
  do_not_contact: 'Ne plus lui écrire',
  risk: 'Un risque bloque la vente',
  sales_frozen: 'Ventes gelées',
  age_unconfirmed: 'Doute sur son âge',
  no_budget: 'Il a dit ne pas avoir d’argent',
  cooldown: 'Offre trop récente',
  after_purchase: 'Pause après achat',
  low_desire: 'Désir encore trop bas',
  he_came: 'Il vient de jouir',
};

/**
 * Notes on the draft, not reasons for the gesture (Design 16/11): they go with the draft, never in « pourquoi ».
 */
const DRAFT_NOTES: ReadonlySet<CopilotDraftReason> = new Set([
  'rewritten_once',
  'media_not_seen',
  'llm_unavailable',
]);

/** The reasons recorded with the draft that are notes on its text, in the server's words. */
export const draftNotes = (reasons: CopilotAssist['reasons']): readonly string[] =>
  reasons.filter(({ code }) => DRAFT_NOTES.has(code)).map(({ label }) => label);

export interface MoveLines {
  /** The gesture, verb first, the largest text of the panel. */
  readonly what: string;
  /** Why, in small: the reason to propose, or the block, then the gesture's reasons; null when there is none. */
  readonly why: string | null;
  /** The code offers a step and says the moment is good: the title says both. */
  readonly good: boolean;
}

/** What the panel knows that says why a step is proposed: where the script stands. */
export interface MoveContext {
  readonly sale: CopilotSaleState | null;
  /** The code's verdict on the moment to sell (§ 4 bis), when the server says it. */
  readonly moment?: SaleMomentVerdict | null;
  /** The draft says the step beside its name: not said twice. */
  readonly stepSaid?: boolean;
}

/** « Étape 2 sur 4 »: why a step is proposed, from what is already known; his desire is in the header. */
export const offerWhy = (sale: CopilotSaleState | null): string | null =>
  sale?.script == null
    ? null
    : `Étape ${String(sale.script.stepIndex + 1)} sur ${String(sale.script.stepCount)}`;

/** « Quoi faire » and « pourquoi », one block of two lines (§ 1, § 2, § 12). */
export function moveLines(
  move: CopilotNextMove,
  reasons: CopilotAssist['reasons'],
  context: MoveContext,
): MoveLines {
  // The panel is read by the human the hand goes to: « Un humain doit répondre » is him (recette du 23/12). Never when a
  // doubt on the fan's age holds him: that one is lifted first, nobody is told to answer.
  const toHim =
    move.kind === 'hand_over' &&
    reasons.some(({ code }) => code === 'handoff') &&
    !reasons.some(({ code }) => code === 'age_doubt');
  const block = move.kind === 'no_sale' && move.block !== null ? move.block : null;
  const lead =
    block !== null
      ? (move.blockLabel ?? BLOCK_WORDS[block])
      : move.kind === 'offer_step' && context.stepSaid !== true
        ? offerWhy(context.sale)
        : null;
  const why = [
    ...(lead === null ? [] : [lead]),
    ...(toHim ? ['Lyah te laisse la main'] : []),
    ...reasons
      .filter(({ code }) => !DRAFT_NOTES.has(code) && !(toHim && code === 'handoff'))
      .map(({ label }) => label),
  ];
  const whys = why.length === 0 ? null : why.join(' · ');
  // The moment to sell, said as the title with the step and its price of the code (maquette v4, 27/11): the chatter has
  // nothing to work out. Only when the code offers the step and says the moment is good.
  const next = context.sale?.nextStep ?? null;
  if (move.kind === 'offer_step' && context.moment === 'good' && next !== null)
    return { what: `Propose ${step(next.name)} à ${eurosOf(next.priceMinor)}`, why: whys, good: true };
  return {
    // « Répondre » reads as a label; said to him, as every other gesture of the panel.
    what: toHim ? 'À toi de répondre' : move.kind === 'reply' ? 'Réponds-lui' : move.label,
    why: whys,
    good: false,
  };
}

/** A price of the code, in euros, « 15 € » or « 14,90 € ». */
export function eurosOf(minor: number): string {
  const whole = minor % 100 === 0;
  const text = new Intl.NumberFormat('fr-FR', {
    minimumFractionDigits: whole ? 0 : 2,
    maximumFractionDigits: whole ? 0 : 2,
  }).format(minor / 100);
  return `${text}\u00a0€`;
}

/** A step's name as the panel says it, between guillemets (Design 16/11): « La suite ». */
const step = (name: string): string => `«\u00a0${name}\u00a0»`;

/** A line of the sale's tab: a value in words, or a list. */
export interface SaleRow {
  readonly label: string;
  readonly value: string | readonly string[];
}

/** The sale, row by row (§ 3): the script and its step, the next one and its price, then what was offered or refused. */
export function saleRows(sale: CopilotSaleState): SaleRow[] {
  const rows: SaleRow[] = [];
  if (sale.script !== null)
    rows.push({
      label: 'Script',
      value: `${sale.script.name}, étape ${String(sale.script.stepIndex + 1)} sur ${String(sale.script.stepCount)}`,
    });
  if (sale.nextStep !== null)
    rows.push({
      label: 'Ensuite',
      value: `${step(sale.nextStep.name)}, ${eurosOf(sale.nextStep.priceMinor)}`,
    });
  if (sale.offerPending) rows.push({ label: 'Offre faite', value: 'Pas encore de réponse' });
  if (sale.refusedSteps.length > 0) rows.push({ label: 'Étapes refusées', value: sale.refusedSteps });
  if (sale.usedObjections.length > 0)
    rows.push({ label: 'Objections déjà servies', value: sale.usedObjections });
  if (sale.customOrderOpen) rows.push({ label: 'Commande perso', value: 'Ouverte' });
  return rows;
}

/** The moment to sell in words (ADR 0141 § 4 bis): a closed list, the panel's. */
const MOMENT_WORDS: Readonly<Record<SaleMomentVerdict, string>> = {
  good: 'Bon moment',
  soon: 'Bientôt',
  not_yet: 'Pas encore',
};

/** The conditions in words: the server sends only the code, the panel words it. */
const CONDITION_WORDS: Readonly<Record<SaleCondition, string>> = {
  desire_below_threshold: 'Son désir est encore bas',
  not_sexualizing: 'Il n’a pas encore pris le ton coquin',
  availability_unconfirmed: 'On ne sait pas s’il est dispo',
  cooldown: 'Une offre est trop récente',
  no_budget: 'Il a dit ne pas pouvoir payer',
  step_waiting: 'Une étape attend son achat',
  age_unconfirmed: 'Un doute pèse sur son âge',
  fan_messages: 'Il faut encore des messages de lui',
  fan_asks_for_paid: 'Il demande du contenu lui-même',
};

/** A met condition in words, said positively in the sale's detail (Design 16/11, lot 0141-5). */
const MET_WORDS: Readonly<Record<SaleCondition, string>> = {
  desire_below_threshold: 'Son désir est là',
  not_sexualizing: 'Il a pris le ton coquin',
  availability_unconfirmed: 'Il est dispo',
  cooldown: 'Pas d’offre trop récente',
  no_budget: 'Pas de frein d’argent connu',
  step_waiting: 'Pas d’offre en attente',
  age_unconfirmed: 'Aucun doute sur son âge',
  fan_messages: 'Il a assez écrit',
  fan_asks_for_paid: 'Il demande du contenu lui-même',
};

/** What is missing, as a short noun group after « il manque », so the line under the gesture stays one line. */
const MISSING_WORDS: Readonly<Record<SaleCondition, string>> = {
  desire_below_threshold: 'son désir',
  not_sexualizing: 'le ton coquin',
  availability_unconfirmed: 'sa dispo',
  cooldown: 'du temps depuis l’offre',
  no_budget: 'un budget',
  step_waiting: 'l’achat de l’étape',
  age_unconfirmed: 'un âge hors de doute',
  fan_messages: 'des messages de lui',
  fan_asks_for_paid: 'sa demande',
};

/** The first missing condition as a short noun group (« sa dispo »), for the line of his desire; null when none is. */
export function missingWords(moment: SaleMoment): string | null {
  const first = moment.conditions.find(({ met }) => !met);
  return first === undefined ? null : MISSING_WORDS[first.code];
}

type SaleMomentCondition = SaleMoment['conditions'][number];

/** One condition in the panel's words, with the hour a cooldown ends and the count of messages still needed. */
export function conditionWords(condition: SaleMomentCondition): string {
  const { code, met, remaining, until } = condition;
  if (met) return MET_WORDS[code];
  if (code === 'fan_messages' && remaining != null)
    return `Il faut encore ${String(remaining)}\u00a0${remaining === 1 ? 'message' : 'messages'} de lui`;
  if (code === 'cooldown' && until != null)
    return `${CONDITION_WORDS.cooldown}, jusqu’à ${hourOf(new Date(until))}`;
  return CONDITION_WORDS[code];
}

/** The sale blocks a condition says when the server sends it (« Désir encore trop bas » is « Son désir est encore bas »). */
const BLOCK_CONDITIONS: Readonly<Partial<Record<CopilotSaleBlock, SaleCondition>>> = {
  low_desire: 'desire_below_threshold',
  cooldown: 'cooldown',
  no_budget: 'no_budget',
  age_unconfirmed: 'age_unconfirmed',
};

const lowerFirst = (words: string): string => words.charAt(0).toLowerCase() + words.slice(1);

/**
 * The line under the gesture when the server says the moment to sell (§ 4 bis; Design 16/11): it takes the place of
 * « pourquoi », the verdict, then what is missing in the panel's words. A block of the code that no condition sent says
 * (« Un risque bloque la vente ») is said too, so a « Ne rien vendre » never goes without its reason.
 */
export function momentWords(moment: SaleMoment, move: CopilotNextMove | null): string {
  const sent = new Set(moment.conditions.map(({ code }) => code));
  // The first missing one is named, in the fold's order; the others are only counted.
  const missingCodes = moment.conditions.filter(({ met }) => !met).map(({ code }) => code);
  const missing = missingCodes[0] === undefined ? null : MISSING_WORDS[missingCodes[0]];
  const block = move?.kind === 'no_sale' ? move.block : null;
  const covering = block === null ? undefined : BLOCK_CONDITIONS[block];
  const blockWords =
    block === null || (covering !== undefined && sent.has(covering))
      ? null
      : (move?.blockLabel ?? BLOCK_WORDS[block]);
  const asks =
    moment.verdict === 'good' &&
    moment.conditions.some(({ code, met }) => code === 'fan_asks_for_paid' && met)
      ? lowerFirst(CONDITION_WORDS.fan_asks_for_paid)
      : null;
  const parts = [
    MOMENT_WORDS[moment.verdict],
    asks,
    blockWords,
    missing === null ? null : `il manque ${missing}`,
  ].filter((part): part is string => part !== null);
  const more = missingCodes.length - 1;
  return `${parts.join(' · ')}${more > 0 ? `, et ${String(more)} autre${more > 1 ? 's' : ''}` : ''}`;
}
