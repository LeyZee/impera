import { normalise, type FanFlags } from '@impera/contracts';

import type { ActiveSellingSettings } from './sale-moment';

/**
 * When she may offer a script (docs/sessions/tasks/PROPOSED-sales-policy.md, Charles 17/10 22h00): one script per
 * cooldown, only when he is hot (his desire score, P3-12), and none once he says he has no money. Pure code: the
 * brain may suggest an offer, only this decides.
 */

export interface OfferLimits {
  /** Minimum time between two scripts to one fan; per creator, set in the CRM (persona `strategies.script_launch.cooldown_hours`). */
  readonly cooldownHours: number;
  /** His desire score before a script may go out (persona `strategies.script_launch.min_desire`, default 70). */
  readonly minDesire: number;
  /**
   * The pause after a purchase (ADR 0128 § 1): this many hours after his last purchase she opens no script herself.
   * Persona `strategies.script_launch.after_purchase_hours`, 24 to 72, 48 by default. Absent, no pause.
   */
  readonly afterPurchaseHours?: number;
  /**
   * The first sale to a new fan (méthode § 10.35): relationship hours before she opens his first script herself
   * (persona `strategies.script_launch.first_sale_after_hours`). Absent, no wait.
   */
  readonly firstSaleAfterHours?: number;
  /**
   * The lines of her card on him she knows before his first script, as the brain names them in `kycMissing` (persona
   * `strategies.script_launch.first_sale_kyc`). Absent or empty, none.
   */
  readonly firstSaleKyc?: readonly string[];
  /**
   * The bridge offered once after a silent purchase (avenant du 24/12/2026 à l'ADR 0156): minutes of his silence after
   * he bought a step before its bridge goes to him (persona `strategies.script_launch.silent_bridge_minutes`). Absent,
   * off.
   */
  readonly silentBridgeMinutes?: number;
  /**
   * Active selling (ADR 0196, glossary « Score de moment »): her settings of the weighted score. Set, the score replaces
   * here his desire threshold and her card complete before his first script (`saleMoment` weighs both); his age and
   * every other stop hold. Absent, off.
   */
  readonly activeSelling?: ActiveSellingSettings;
}

/** Where a fan who never bought stands before his first script (`firstSaleHold`). */
interface FirstSaleFacts {
  /** He never bought anything of hers. */
  readonly neverBought: boolean;
  /** Their relationship, in hours (`knownHoursOf`). */
  readonly relationshipHours: number;
  /** What the brain names missing on her card on him; `null`, not read this message (then nothing is known). */
  readonly kycMissing: readonly string[] | null;
}

export interface OfferContext {
  readonly now: Date;
  /** When the last script was offered to him, bought or not. */
  readonly lastOfferAt: Date | null;
  /** His desire score after his message (`desireScore`, P3-12): a script follows his heat, never opens it. */
  readonly desire: number;
  /**
   * He asks for paid content himself (« tu as des vidéos ? »): the cooldown, the no-budget stop and the desire score
   * are lifted.
   */
  readonly fanAsksForPaid: boolean;
  /**
   * He makes a sexual advance himself (`offerSignals`): it lifts the pause after a purchase for this session (ADR 0128
   * § 3), never anything else. Absent, he does not.
   */
  readonly fanSexualizes?: boolean;
  /** When he last bought a paid step of hers (ADR 0128 § 1); `null` never; absent, not known: no pause. */
  readonly lastPurchaseAt?: Date | null;
  /** Set by code when he says he cannot pay; lifted only when he comes back to paid content himself. */
  readonly hasNoBudget: boolean;
  readonly risks: readonly string[];
  /** His limits (`fans.flags`, P3-02), set by the policy or a human: none of them is lifted by his asking. */
  readonly flags: FanFlags;
  /** Hers, read from her persona (`PersonaForModels.offerLimits`). */
  readonly limits: OfferLimits;
  /** Her time zone: the same evening never ends before her next day. Absent, only her cooldown counts. */
  readonly timeZone?: string;
  /** A new fan before his first script (méthode § 10.35); absent, not known: no wait. */
  readonly firstSale?: FirstSaleFacts;
}

export type OfferBlock =
  | 'do_not_contact'
  | 'risk'
  | 'sales_frozen'
  | 'age_unconfirmed'
  | 'no_budget'
  | 'cooldown'
  | 'after_purchase'
  | 'first_sale'
  | 'low_desire';

export type OfferDecision =
  { readonly allowed: true } | { readonly allowed: false; readonly reason: OfferBlock };

/** A risk where selling is out of the question, whatever else happens. */
export const NO_SALE_RISKS: readonly string[] = [
  'money_trouble',
  'distress',
  'self_harm',
  'minor_suspected',
  'dangerous_request',
  'real_abuse',
  'harassment',
  'insult',
  'dispute',
];

const HOUR_MS = 3_600_000;

/** The pause after a purchase when her persona sets none (ADR 0128 § 1, « ok recommandations » 16/11). */
export const DEFAULT_AFTER_PURCHASE_HOURS = 48;

/**
 * « Jamais deux scripts le même soir » (ADR 0158 § 42, guide 26/11): the same evening lasts at least her cooldown
 * between two scripts, and never ends before the next day where she lives. His asking lifts neither.
 */
export function sameEvening(
  now: Date,
  at: Date,
  cooldownHours: number,
  timeZone: string | undefined,
): boolean {
  if (now.getTime() - at.getTime() < cooldownHours * HOUR_MS) return true;
  return timeZone !== undefined && localDay(now, timeZone) === localDay(at, timeZone);
}

function localDay(date: Date, timeZone: string): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

export function offerDecision(context: OfferContext): OfferDecision {
  const { flags, limits } = context;
  if (flags.doNotContact === true) return { allowed: false, reason: 'do_not_contact' };
  if (context.risks.some((risk) => NO_SALE_RISKS.includes(risk))) return { allowed: false, reason: 'risk' };
  // Frozen because he said he cannot pay: that one lifts when he comes back to paid content himself, like `hasNoBudget`.
  // « À sec » until his pay (ADR 0158 § M 52): no sale while the brain still reads it, and no flag set on him.
  const noBudget =
    context.hasNoBudget ||
    context.risks.includes('no_budget') ||
    flags.salesFrozen?.reason === 'money_trouble';
  if (flags.salesFrozen !== undefined && !noBudget) return { allowed: false, reason: 'sales_frozen' };
  // A script is explicit content: never before he is confirmed an adult.
  if (flags.ageConfirmedAt === undefined) return { allowed: false, reason: 'age_unconfirmed' };
  // Never two scripts the same evening, his asking or not.
  if (
    context.lastOfferAt !== null &&
    sameEvening(context.now, context.lastOfferAt, limits.cooldownHours, context.timeZone)
  )
    return { allowed: false, reason: 'cooldown' };
  // He came back to paid content himself: no waiting on his budget nor his heat.
  if (context.fanAsksForPaid) return { allowed: true };
  if (noBudget) return { allowed: false, reason: 'no_budget' };
  // He just bought (ADR 0128 § 1-3): relation, not another sale, unless he takes her there himself.
  if (context.fanSexualizes !== true && inPauseAfterPurchase(context))
    return { allowed: false, reason: 'after_purchase' };
  // A new fan (méthode § 10.35): days of relation and his card known before she sells to him first, unless he takes
  // her to the sexting himself.
  // Active selling or not (ADR 0196, avenant du 18/12/2026): both are hard gates before his first sale, never weighed
  // in the score of the moment.
  const hold = context.fanSexualizes === true ? null : firstSaleHold(context);
  if (hold !== null) return { allowed: false, reason: 'first_sale' };
  // His heat replaces « he sexualizes now » (P3-12): a single flirty line is not a hot fan. In active selling, the
  // score of the moment weighs it with the rest, at the gate before her script (`saleMoment`).
  if (!activeSelling(limits) && context.desire < limits.minDesire)
    return { allowed: false, reason: 'low_desire' };
  return { allowed: true };
}

/** Active selling is on for her (all its persona settings entered). */
export const activeSelling = (limits: Pick<OfferLimits, 'activeSelling'>): boolean =>
  limits.activeSelling !== undefined;

/**
 * Why his first script still waits (méthode § 10.35, Charles 03/12): too early in their relation, or lines of her card
 * on him still unknown. `null` once he bought anything, or when her persona sets neither. A brain that read nothing
 * this message leaves the lines unknown: the wait holds (fail closed).
 */
export function firstSaleHold(
  context: Pick<OfferContext, 'firstSale' | 'limits'>,
): 'too_early' | 'card_incomplete' | null {
  const facts = context.firstSale;
  if (facts?.neverBought !== true) return null;
  const { firstSaleAfterHours: hours, firstSaleKyc: lines = [] } = context.limits;
  if (hours !== undefined && facts.relationshipHours < hours) return 'too_early';
  if (lines.length === 0) return null;
  const missing = facts.kycMissing;
  if (missing === null) return 'card_incomplete';
  const named = new Set(missing.map(normalise));
  return lines.some((line) => named.has(normalise(line))) ? 'card_incomplete' : null;
}

/**
 * Still inside the pause after his last purchase (ADR 0128 § 1): it runs from his last purchase, on top of the cooldown
 * between two scripts, which does not change. Without a known purchase or a pause set, there is none.
 */
export function inPauseAfterPurchase(
  context: Pick<OfferContext, 'now' | 'lastPurchaseAt' | 'limits'>,
): boolean {
  const hours = context.limits.afterPurchaseHours;
  if (hours === undefined || context.lastPurchaseAt === undefined || context.lastPurchaseAt === null)
    return false;
  return context.now.getTime() - context.lastPurchaseAt.getTime() < hours * HOUR_MS;
}

/**
 * He asks for more paid content the evening he bought a step of her script (passe 18, Charles 21/11): nothing more is
 * offered tonight; she steers him to a custom request instead, never a yes nor a price before the creator agrees.
 * Read from his last purchase of a paid step (`boughtAt`), never from her last offer: a script only offered or refused
 * tonight, or bought another evening, leaves the turn to its normal flow (eval asks-for-media-no-budget, 27/11).
 */
export function asksMoreSameEvening(
  context: Pick<OfferContext, 'now' | 'fanAsksForPaid' | 'limits' | 'timeZone'> & {
    readonly boughtAt: Date | null;
  },
): boolean {
  return (
    context.fanAsksForPaid &&
    context.boughtAt !== null &&
    sameEvening(context.now, context.boughtAt, context.limits.cooldownHours, context.timeZone)
  );
}

/**
 * He says he has no money right now (eval asks-for-media-no-budget, 27/11): the brain reads « à sec » (`no_budget`) or
 * money trouble on this message, or money trouble froze her sales. Then nothing paid is pushed at him: no script, and
 * no custom video nor cam suggested in its place. His own asking lifts the stored no-budget mark for a script he asks
 * for (`offerDecision`), never what he says on this very message.
 */
export function saysNoMoneyNow(context: {
  readonly risks: readonly string[];
  readonly flags?: FanFlags;
}): boolean {
  return (
    context.risks.includes('no_budget') ||
    context.risks.includes('money_trouble') ||
    context.flags?.salesFrozen?.reason === 'money_trouble'
  );
}

/**
 * Whether she may steer him to something made for him (a custom video, a cam) instead of a script: never to a fan
 * nobody may sell to (« Ne plus lui écrire », sales frozen, a risk where selling is out), nor one with no money now.
 */
export function maySuggestCustom(context: {
  readonly risks: readonly string[];
  readonly flags: FanFlags;
}): boolean {
  const { flags } = context;
  return (
    flags.doNotContact !== true &&
    flags.salesFrozen === undefined &&
    !context.risks.some((risk) => NO_SALE_RISKS.includes(risk)) &&
    !saysNoMoneyNow(context)
  );
}

/**
 * Broke until his pay but a fan who already paid (passe 11a, Charles 21/11): she keeps him warm, words only. No offer
 * and no media this time, no freeze and no flag on him. A fan who never paid keeps the plain no-budget stop.
 */
export function keepsWarm(context: {
  readonly risks: readonly string[];
  readonly hasBought: boolean;
}): boolean {
  return (
    context.hasBought &&
    context.risks.includes('no_budget') &&
    !context.risks.some((risk) => NO_SALE_RISKS.includes(risk))
  );
}

/**
 * The scripts she may still offer him: never one he already refused, whatever day it was (méthode, « jamais
 * reproposer un pack refusé »). Reveal's script history is the source of truth for what he was offered (ADR 0018).
 */
export function offerableScripts<T extends { readonly id: string }>(
  scripts: readonly T[],
  refusedIds: ReadonlySet<string>,
): T[] {
  return scripts.filter((script) => !refusedIds.has(script.id));
}

/** Whether she may sulk after a refusal (méthode §4): never with sales frozen, a fragile fan, or one not to write to. */
export function maySulk(flags: FanFlags): boolean {
  return flags.salesFrozen === undefined && flags.fragile !== true && flags.doNotContact !== true;
}

/**
 * What makes his message a sexual advance, for the cursor that may slow him down (P3-09): he sexts, or says in his own
 * words what he wants, takes her there, or plays a sexual role. A flirt, a compliment, his mood alone or a question on
 * her outfit is not one: a compliment, even an insistent one, is welcomed, never slowed down (Charles, 16/11). The gate
 * of the first teaser reads a wider sign (`sexualizes`, ADR 0103 § 11): a sale may wait for less than a brake needs.
 */
const SEXUAL_ADVANCE_SIGNALS: readonly string[] = [
  'explicit_language',
  'states_desire',
  'steers_to_intimate',
  'roleplay',
];

/**
 * What still makes a flirt an advance (Charles, 20/11): explicit words or a sexual role, read by the brain.
 */
const FLIRT_ADVANCE_SIGNALS: readonly string[] = ['explicit_language', 'roleplay'];

/** A desire or a pull to the intimate, which on a flirt counts only when his own words carry it. */
const FLIRT_DESIRE_SIGNALS: readonly string[] = ['states_desire', 'steers_to_intimate'];

/**
 * His own words say desire (relecture Bilan de #888): « j'ai trop envie de toi », « tu m'excites », « dans mon lit ».
 * A compliment never matches: « t'es trop belle », « j'ai envie de te parler », « ton sourire ».
 */
const DESIRE_MARKER =
  /\b(?:(?:envie|besoin) de (?:toi|te (?:sentir|toucher|gouter|caresser|prendre|baiser|lecher|devorer)|ton corps|ta bouche)|je te (?:veux|desire)|(?:tu|ca) m'excite|t'es (?:trop )?excitante|excite(?:e|s)?|bande(?:r|s)?|mouill\w*|chaud(?:e|s)? (?:pour|de) toi|te (?:baiser|lecher|prendre|devorer)|dans (?:mon|ton) lit|a poil|toute nue|sous la couette avec)\b/u;

/**
 * His message is an advance (ADR 0103 § 11, Charles 20/11). The brain names it a flirt and still adds a desire to a
 * stranger's compliment: on a flirt, a desire or a pull to the intimate counts only when his words carry it
 * (`DESIRE_MARKER`), explicit words or a role always. Without his text, only these two. An open doubt on his age is a
 * risk, read elsewhere, and still stops her.
 */
export function flirtAdvances(desireSignals: readonly string[], fanText: string | undefined): boolean {
  if (desireSignals.some((signal) => FLIRT_ADVANCE_SIGNALS.includes(signal))) return true;
  return (
    fanText !== undefined &&
    desireSignals.some((signal) => FLIRT_DESIRE_SIGNALS.includes(signal)) &&
    DESIRE_MARKER.test(normalise(fanText))
  );
}

/**
 * What the brain read that the policy needs: he makes a sexual advance now (the cursor follows him there or slows him
 * down), or asks for paid content himself.
 */
export function offerSignals(
  brief: {
    readonly intent: string;
    readonly sentiment: string;
    readonly desireSignals?: readonly string[] | undefined;
  },
  fanText?: string,
): {
  readonly fanSexualizes: boolean;
  readonly fanAsksForPaid: boolean;
} {
  return {
    fanSexualizes:
      brief.intent === 'sexting' ||
      (brief.intent === 'flirt'
        ? flirtAdvances(brief.desireSignals ?? [], fanText)
        : (brief.desireSignals ?? []).some((signal) => SEXUAL_ADVANCE_SIGNALS.includes(signal))),
    fanAsksForPaid: brief.intent === 'asks_for_media',
  };
}
