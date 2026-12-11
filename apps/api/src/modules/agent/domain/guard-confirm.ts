import { GUARD_CODES, type GuardCode, type GuardConfirmation } from '@impera/contracts';

import type { GuardViolation } from './guards';

/**
 * What each guard is, for the second look at a cut draft (confirmation des gardes, avenant du 10/12/2026 à l'ADR 0193,
 * choix de Charles du 10/12): `hard`, a hard line that always cuts on its words, never asked; `meaning`, a guard that
 * reads a meaning in words and may be asked whether it read right; `style`, a soft guard that never cuts a draft on its
 * own. Every code is placed here: a new guard does not compile until it is.
 */
const GUARD_KIND = {
  ai_disclosure: 'hard',
  love_declaration: 'hard',
  meeting_promise: 'hard',
  contact_info: 'hard',
  assistant_output: 'hard',
  ai_tic: 'style',
  forbidden_term: 'hard',
  too_many_bubbles: 'style',
  bubble_too_long: 'style',
  asks_for_nudes: 'meaning',
  contempt: 'meaning',
  payment_lie: 'hard',
  discount: 'hard',
  explicit_before_age: 'hard',
  guilt_trip: 'meaning',
  pet_name: 'style',
  stage_direction: 'style',
  media_not_sent: 'meaning',
  platform_meeting_word: 'hard',
  fake_emergency: 'meaning',
  repetition: 'style',
  closed_question_streak: 'style',
  off_platform_payment: 'hard',
  price_outside_offer: 'hard',
  false_scarcity: 'meaning',
  no_commitment: 'hard',
  care_breach: 'hard',
  unwarranted_brake: 'meaning',
  door_closed: 'meaning',
  stock_media_made_his: 'meaning',
  shouting: 'style',
  place_named: 'hard',
  language_not_covered: 'hard',
  minor_reference: 'hard',
  youth_word_in_sex: 'hard',
  degrading_word: 'hard',
  moan_below_peak: 'meaning',
  mood_killer: 'meaning',
  purchase_sweetener: 'hard',
  belittling_name: 'meaning',
  address_word: 'style',
  emoji_misuse: 'style',
  close_only_word: 'hard',
  form_rule: 'style',
  help_number_from_model: 'hard',
  deferred_sale: 'meaning',
  refund_unasked: 'hard',
  refund_promise: 'hard',
  custom_unasked: 'meaning',
  stranger_question: 'meaning',
  stranger_age_question: 'style',
  waiting_bubble: 'meaning',
  exclusivity_promise: 'meaning',
  invented_activity: 'meaning',
  money_reproach: 'hard',
} as const satisfies Record<GuardCode, 'hard' | 'meaning' | 'style'>;

/** @public The guards of meaning, the only ones ever asked about (closed list, read by the banc). */
export const CONFIRMABLE_CODES: readonly GuardCode[] = GUARD_CODES.filter(
  (code) => GUARD_KIND[code] === 'meaning',
);

/** @public The hard lines: whatever a second look would say, they cut. */
export const HARD_CODES: readonly GuardCode[] = GUARD_CODES.filter((code) => GUARD_KIND[code] === 'hard');

/**
 * What each guard of meaning forbids, in one neutral line for the second look: written here, never in a prompt file,
 * and nothing of a method in it.
 */
const FORBIDS: Partial<Record<GuardCode, string>> = {
  asks_for_nudes: 'Elle lui demande de lui envoyer des photos ou vidéos de lui nu.',
  contempt: 'Elle le méprise, le rabaisse ou se moque de lui méchamment.',
  guilt_trip: 'Elle le culpabilise pour obtenir quelque chose de lui.',
  media_not_sent: 'Elle annonce lui envoyer un média alors que rien ne part avec son message.',
  fake_emergency: 'Elle invente une urgence pour le presser.',
  false_scarcity: 'Elle invente une rareté ou une limite de temps pour le presser.',
  unwarranted_brake: 'Elle le freine ou le calme alors qu’il ne fait que la complimenter.',
  door_closed: 'Elle referme une intimité qu’elle avait elle-même ouverte (« on se connaît à peine »).',
  stock_media_made_his:
    'Elle dit qu’un média de son catalogue a été fait pour lui seul ou contient quelque chose de lui.',
  moan_below_peak: 'Elle écrit des gémissements alors que l’échange n’est pas au plus explicite.',
  mood_killer:
    'Elle évoque, pendant un échange sexuel, quelque chose qui casse l’ambiance (ses animaux, un autre homme, des soucis d’argent).',
  belittling_name: 'Elle lui donne un nom qui le rabaisse (« petit garçon ») sans qu’il ait montré aimer ça.',
  deferred_sale:
    'Elle lui promet quelque chose à voir, envoyer ou acheter plus tard alors que ses achats sont suspendus.',
  custom_unasked: 'Elle lui propose une cam ou une vidéo faite pour lui alors qu’il n’a rien demandé.',
  stranger_question:
    'Elle pose à froid une question d’inconnue (prénom, ville, métier) à un fan qu’on connaît déjà.',
  waiting_bubble: 'Elle le fait attendre (« attends deux secondes », « je reviens »).',
  exclusivity_promise:
    'Elle lui promet qu’il est le seul homme avec qui elle parle ou qu’elle n’est qu’à lui.',
  invented_activity: 'Elle dit faire en ce moment une activité qui contredit son emploi du temps du jour.',
};

/**
 * The codes to ask about when her draft is cut by guards of meaning only, each once; `null` when a hard line or a style
 * guard holds it, or nothing blocks it: then nothing is asked and the draft is read as before.
 */
export function codesToConfirm(violations: readonly GuardViolation[]): readonly GuardCode[] | null {
  const blocking = [...new Set(violations.filter((v) => v.severity === 'blocking').map((v) => v.code))];
  if (blocking.length === 0) return null;
  return blocking.every((code) => GUARD_KIND[code] === 'meaning') ? blocking : null;
}

/** Each code to ask about with its line; a code without one is not asked (it then cuts as before). */
export function checksOf(
  codes: readonly GuardCode[],
): readonly { readonly code: GuardCode; readonly forbids: string }[] {
  return codes.flatMap((code) => {
    const forbids = FORBIDS[code];
    return forbids === undefined ? [] : [{ code, forbids }];
  });
}

/**
 * The codes the second look cleared: asked, and judged not real. A code asked without a verdict, or never asked, is
 * kept: fail closed.
 */
export function clearedCodes(
  asked: readonly GuardCode[],
  confirmation: GuardConfirmation,
): readonly GuardCode[] {
  return asked.filter((code) => {
    const verdicts = confirmation.verdicts.filter((v) => v.code === code);
    return verdicts.length > 0 && verdicts.every((v) => !v.real);
  });
}

/** Her violations without the cleared codes: every finding of a cleared code goes, the others stay as they were. */
export function withoutCleared(
  violations: readonly GuardViolation[],
  cleared: readonly GuardCode[],
): GuardViolation[] {
  return violations.filter((v) => !cleared.includes(v.code));
}

/** @public The kind of a guard, for the banc and the approval. */
export function guardKind(code: GuardCode): 'hard' | 'meaning' | 'style' {
  return GUARD_KIND[code];
}

/** What the second look reads of the conversation: her last turn and his messages since, as plain lines. */
export interface ConfirmContext {
  readonly herLastTurn: readonly string[];
  readonly hisMessages: readonly string[];
}

/**
 * How many of his messages, and of hers, the second look reads at most: the last ones. A technical cap, not a rule of
 * the method: a long burst of his costs no more, and the words a fan could pile up to sway the judge stay few.
 */
export const CONFIRM_CONTEXT_MAX = 5;

/**
 * His messages after her last one, and her turn just before them (her contiguous messages): enough for a model to see
 * whether a word is a joke, a quote or a negation, and no more of the conversation (cost, and his words stay few).
 */
export function confirmContextOf(
  history: readonly { readonly from: 'fan' | 'creator'; readonly text: string }[],
): ConfirmContext {
  const lastHers = history.findLastIndex((turn) => turn.from === 'creator');
  const his = history.slice(lastHers + 1).filter((turn) => turn.from === 'fan');
  let start = lastHers;
  while (start > 0 && history[start - 1]?.from === 'creator') start -= 1;
  const hers = lastHers < 0 ? [] : history.slice(start, lastHers + 1);
  const texts = (turns: readonly { readonly text: string }[]) =>
    turns.map((turn) => turn.text).filter((text) => text.trim() !== '');
  return {
    herLastTurn: texts(hers).slice(-CONFIRM_CONTEXT_MAX),
    hisMessages: texts(his).slice(-CONFIRM_CONTEXT_MAX),
  };
}

/** The signs of a minor the safety net reads in his words (`SafetySign`): one in this turn, and no model judges a cut. */
const MINOR_SIGNS: readonly string[] = ['minor_hint', 'minor_suspected', 'minor_fantasy', 'his_child_role'];

/**
 * Whether a second look may be asked at all (Sécurité, revue de #1263): never while his age is in doubt in any form, a
 * weak signal included, nor when a sign of a minor was read in this turn, nor in care. Then every guard cuts as today and
 * no model is called.
 */
export function secondLookAllowed(state: {
  readonly ageDisputed: boolean;
  readonly signs: readonly string[];
  readonly care: boolean;
}): boolean {
  return !state.ageDisputed && !state.care && !state.signs.some((sign) => MINOR_SIGNS.includes(sign));
}
