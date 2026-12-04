import {
  AGE_DISPUTE_FORBIDDEN,
  AGE_DISPUTE_REASON_INVALID,
  ApiErrorSchema,
  MINOR_REPORTED,
  SPENDING_LIMIT_MAX_MINOR,
  type FanFlags,
  type SalesFreezeReason,
} from '@impera/contracts';

import { withFirstOfMonth } from '@/scheduling/time';

/** The switches of the fan's limits: on or off, nothing else to say when setting them. */
export type SwitchFlag = 'doNotContact' | 'salesFrozen' | 'noExplicit' | 'fragile';

/** In the order a chatter reads them: what stops everything first, then what softens. */
export const SWITCHES: readonly { flag: SwitchFlag; label: string; meaning: string }[] = [
  { flag: 'doNotContact', label: 'Ne plus lui écrire', meaning: 'Lyah ne lui écrit plus rien.' },
  {
    flag: 'salesFrozen',
    label: 'Ventes gelées',
    meaning: 'Aucune offre, aucun chouinage, aucune relance de vente.',
  },
  { flag: 'noExplicit', label: 'Rien d’explicite', meaning: 'Lyah reste suggestive, jamais explicite.' },
  { flag: 'fragile', label: 'Fan fragile', meaning: 'Douceur seulement : pas de chouinage non plus.' },
];

/** Why sales stopped, as the policy or a human said it. */
export const FREEZE_REASON_LABELS: Readonly<Record<SalesFreezeReason, string>> = {
  money_trouble: 'il a dit manquer d’argent',
  spending_limit: 'son plafond est atteint',
  distress: 'il allait mal',
  operator: 'décision d’un humain',
};

export const isOn = (flags: FanFlags, flag: SwitchFlag): boolean => flags[flag] !== undefined;

/** A limit that stops the agent from writing or selling. */
export const isBlocking = (flags: FanFlags): boolean =>
  flags.doNotContact !== undefined || flags.salesFrozen !== undefined;

const dayOf = (iso: string): string =>
  withFirstOfMonth(
    new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long' }).formatToParts(new Date(iso)),
  );

/** « 50 € » for a round amount, « 49,90 € » otherwise: never « 49,9 € » (ADR 0011). */
export const euros = (minor: number): string =>
  `${(minor / 100).toLocaleString('fr-FR', {
    minimumFractionDigits: minor % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}\u00a0€`;

/** What a switch adds once it is on: since when sales stopped, and why. */
export function switchDetail(flags: FanFlags, flag: SwitchFlag): string | null {
  if (flag !== 'salesFrozen' || flags.salesFrozen === undefined) return null;
  return `Depuis le ${dayOf(flags.salesFrozen.since)} : ${FREEZE_REASON_LABELS[flags.salesFrozen.reason]}.`;
}

/**
 * His age taken back, by a sign of a minor the agent read or by a human (P3-09): a suspected minor, never to be read
 * as an age nobody checked yet. Red wherever it shows, as « Ne plus lui écrire » (IA-06).
 */
export const isAgeDisputed = (flags: FanFlags): boolean => flags.ageDisputed !== undefined;

/**
 * One rule for a fan's states wherever they show (sheet, card, « Limites du fan », Suivi › Fans, IA-06): red for « Ne
 * plus lui écrire » and a strong suspicion of a minor, amber for a doubt on his age and « Ventes gelées ». The age
 * follows the scale of his conversation's banner (ADR 0178: red for the strong suspicion, amber for a doubt), one
 * colour for one state on every screen (recette 04/12, L03-13).
 */
export type FlagTone = 'bad' | 'warn';

/** The tone of a disputed age: red for a strong suspicion, amber for a doubt; none when his age is not disputed. */
export function ageTone(flags: FanFlags): FlagTone | null {
  if (flags.ageDisputed === undefined) return null;
  return flags.ageDisputed.strong === true ? 'bad' : 'warn';
}

/** The tone of the summary of his limits: the most urgent of those on, or none. */
export function attentionTone(flags: FanFlags): FlagTone | null {
  if (flags.doNotContact !== undefined) return 'bad';
  // Blocked and reported, his case is settled (Design, 04/12): nothing left to alarm about, the summary reads in ink.
  const ageOpen = isAgeDisputed(flags) && !isReported(flags);
  if (ageOpen && ageTone(flags) === 'bad') return 'bad';
  return ageOpen || flags.salesFrozen !== undefined ? 'warn' : null;
}

/** « Bloquer et signaler » went to its end (ADR 0178): the age is settled, it no longer needs confirming. */
export const isReported = (flags: FanFlags): boolean => flags.minorReport?.reportedAt !== undefined;

/** The tone of one switch once it is on: red forbids writing, amber stops selling; none otherwise. */
export function switchTone(flags: FanFlags, flag: SwitchFlag): FlagTone | null {
  if (!isOn(flags, flag)) return null;
  if (flag === 'doNotContact') return 'bad';
  return flag === 'salesFrozen' ? 'warn' : null;
}

/**
 * The line under « Âge »: a disputed age says who may lift it to a reader who may not (SUIVI-04), so that the missing
 * button is never a mystery.
 */
export function ageLine(flags: FanFlags, mayConfirmDisputedAge = false): string {
  // « Bloquer et signaler » decided (ADR 0178 § 3): the one gesture that is never undone, so no confirmation is offered.
  if (flags.minorReport !== undefined)
    return flags.minorReport.reportedAt === undefined
      ? `« Bloquer et signaler » décidé le ${dayOf(flags.minorReport.decidedAt)}\u00a0: personne ne lui écrit, son âge ne se confirme plus.`
      : // Under the title « Bloqué et signalé » (Design, recette L08).
        `le ${dayOf(flags.minorReport.reportedAt)}\u00a0: personne ne lui écrit, son âge ne se confirme plus.`;
  if (flags.ageDisputed !== undefined) {
    const day = dayOf(flags.ageDisputed.since);
    const who = mayConfirmDisputedAge ? '' : ' Seuls le propriétaire et les managers peuvent le confirmer.';
    return flags.ageDisputed.by === 'policy'
      ? `Contesté le ${day} : Lyah a relevé un signe de minorité. Rien d’explicite.${who}`
      : `Contesté le ${day} par un humain. Rien d’explicite.${who}`;
  }
  return flags.ageConfirmedAt === undefined
    ? 'Pas encore confirmé : rien d’explicite tant qu’il ne l’est pas.'
    : `Majeur, confirmé le ${dayOf(flags.ageConfirmedAt)}.`;
}

/** The question before confirming: lifting a dispute is said, since the agent then reads him as an adult. */
export const ageQuestion = (flags: FanFlags): string =>
  flags.ageDisputed === undefined
    ? 'Tu as vérifié qu’il est majeur ? Lyah pourra devenir explicite.'
    : 'Tu as vérifié qu’il est majeur ? Écris comment, c’est gardé au journal. Ça lève la contestation : Lyah pourra devenir explicite.';

/** The folded line of the section: a disputed age first, then the limits on, or that there are none. */
export function flagsSummary(flags: FanFlags): string {
  const on = [
    ...(isReported(flags) ? ['Bloqué et signalé'] : isAgeDisputed(flags) ? [AGE_DISPUTED_LABEL] : []),
    ...SWITCHES.filter((s) => isOn(flags, s.flag)).map((s) => s.label),
  ];
  if (flags.spendingLimitMinor !== undefined) on.push(`plafond de ${euros(flags.spendingLimitMinor)}`);
  if (on.length === 0) return 'Aucune en place';
  const [first = '', ...rest] = on;
  return [
    first.charAt(0).toUpperCase() + first.slice(1),
    ...rest.map((label) => label.charAt(0).toLowerCase() + label.slice(1)),
  ].join(' · ');
}

/** « 50 », « 49,90 », « 49.9 € »: cents, or null when it is not an amount. */
export function centsOf(text: string): number | null {
  const clean = text.replace(/\s|€/gu, '').replace(',', '.');
  if (!/^\d+(\.\d{1,2})?$/u.test(clean)) return null;
  return Math.round(Number(clean) * 100);
}

/** Why the ceiling typed cannot be saved, under the field; null while it can, or while nothing is typed yet. */
export function ceilingProblem(text: string): string | null {
  if (text.trim() === '') return null;
  const cents = centsOf(text);
  if (cents === null) return 'Un montant en euros, par exemple 50 ou 49,90.';
  if (cents === 0) return 'Un plafond de 0 € n’en est pas un : pour arrêter ses achats, gèle les ventes.';
  if (cents > SPENDING_LIMIT_MAX_MINOR) return `Au plus ${euros(SPENDING_LIMIT_MAX_MINOR)}.`;
  return null;
}

/** Why a change was refused (`fan_not_found` 404, `creator_forbidden` or a creator's role 403): nothing changed. */
export function flagError(status: number, body: unknown): string {
  const answer = ApiErrorSchema.safeParse(body);
  const code = answer.success ? answer.data.error.code : null;
  // A disputed age (SUIVI-04): the refusal says which rule, not « not accepted as is ».
  if (code === AGE_DISPUTE_FORBIDDEN)
    return 'Seuls le propriétaire et les managers confirment un âge contesté : rien n’a changé.';
  // « Bloquer et signaler » decided (ADR 0178): no false alarm after it.
  if (code === MINOR_REPORTED)
    return '« Bloquer et signaler » est décidé pour lui : son âge ne se confirme plus.';
  if (code === AGE_DISPUTE_REASON_INVALID) return 'Écris pourquoi tu confirmes son âge : rien n’a changé.';
  if (status === 404) return 'Ce fan n’existe plus.';
  // A creator has no switch: a 403 is a member this fan's conversation is not open to (EQ-13).
  if (status === 403) return 'Tu ne peux pas changer les limites de ce fan : rien n’a changé.';
  if (status === 401) return 'Ta session a expiré : reconnecte-toi.';
  if (status === 400) return 'Ce changement n’est pas accepté tel quel.';
  return 'Le serveur ne répond pas : rien n’a changé. Réessaie dans un instant.';
}

/** What the fan's sheet holds, as its folded line reads it. */
export interface SheetFacts {
  /** His limits, or why they could not be read; `loading` says nothing yet. */
  readonly flags: FanFlags | 'refused' | 'down' | 'loading';
  /** How many canvas lines are left to learn; null when not read (a creator, the server down). */
  readonly toLearn: number | null;
  /** The band of his desire score in a word, null before a first score. */
  readonly band: string | null;
  /** How many fields of his card wait for a chatter (ADR 0085 § 6); none when not read (a creator). */
  readonly toCheck?: number;
  /** He is in the care mode (ADR 0088): said first, never « Rien à signaler » (Design, recette du 21/11). */
  readonly care?: boolean;
}

/**
 * The fan's sheet folded to one line: what is left to learn and his desire, quiet. His limits are no longer in it: they
 * stand above the sheet, unfolded (`alertsOf`, CHAT-23). Limits that could not be read are said in amber, never as
 * « Rien à signaler », and nothing is said while they are read (recette 05/11, CHAT-03).
 */
export function sheetSummary(facts: SheetFacts): { readonly urgent: string | null; readonly rest: string } {
  const read = foldedSummary(facts);
  if (facts.care !== true) return read;
  const rest = read.rest === 'Rien à signaler' || read.rest === '' ? [] : [read.rest];
  return { urgent: read.urgent, rest: ['Mode soin', ...rest].join(' · ') };
}

function foldedSummary(facts: SheetFacts): { readonly urgent: string | null; readonly rest: string } {
  const rest: string[] = [];
  const { flags } = facts;
  if (facts.toLearn !== null && facts.toLearn > 0) rest.push(`${String(facts.toLearn)} à apprendre`);
  if (facts.band !== null) rest.push(`désir ${facts.band}`);
  // What his card waits for is said in amber even folded: a chatter who never opens the sheet still sees it.
  const check =
    facts.toCheck !== undefined && facts.toCheck > 0 ? `${String(facts.toCheck)} à vérifier` : null;
  const urgent = (limits: string | null): string | null => {
    const parts = [limits, check].filter((part): part is string => part !== null);
    return parts.length === 0 ? null : parts.join(' · ');
  };
  if (flags === 'refused') return { urgent: urgent('Limites non lisibles'), rest: rest.join(' · ') };
  if (flags === 'down') return { urgent: urgent('Limites non lues'), rest: rest.join(' · ') };
  if (flags === 'loading')
    return { urgent: urgent(null), rest: rest.length === 0 && check === null ? '…' : rest.join(' · ') };
  if (rest.length > 0) return { urgent: urgent(null), rest: rest.join(' · ') };
  if (hasAnyLimit(flags)) return { urgent: urgent(null), rest: 'Ses limites sont en tête' };
  return { urgent: urgent(null), rest: check === null ? 'Rien à signaler' : '' };
}

const hasAnyLimit = (flags: FanFlags): boolean =>
  isAgeDisputed(flags) || flags.spendingLimitMinor !== undefined || SWITCHES.some((s) => isOn(flags, s.flag));

/** One limit said above the fan's sheet: `stop` forbids (red), `care` changes how one writes (amber). */
export interface FanAlert {
  /** `stop` in red, `doubt` (a doubt on his age, ADR 0178) and `care` in amber. */
  readonly level: 'stop' | 'doubt' | 'care';
  readonly label: string;
  readonly text: string;
}

/** The word for his disputed age, the same on the reader's badge, the sheet's band and its summary (Design, 04/12). */
export const AGE_DISPUTED_LABEL = 'Âge contesté';

/**
 * The reader's badge while his age waits on a person (ADR 0178), in the sheet's words (Design, 04/12): « Âge contesté »
 * in red under a strong suspicion or once « Bloquer et signaler » is decided, « Âge à vérifier » in amber for a mere
 * doubt, « Bloqué et signalé » in plain ink once nothing waits. `null` when his age stops nobody.
 */
export function ageBadgeOf(
  flags: FanFlags,
): { readonly label: string; readonly tone: 'bad' | 'warn' | 'done' } | null {
  if (isReported(flags)) return { label: 'Bloqué et signalé', tone: 'done' };
  if (flags.minorReport !== undefined || ageTone(flags) === 'bad')
    return { label: AGE_DISPUTED_LABEL, tone: 'bad' };
  if (isAgeDisputed(flags)) return { label: 'Âge à vérifier', tone: 'warn' };
  return null;
}

/**
 * What a person must know before writing to him, unfolded above his sheet (CHAT-23): what forbids first, in red (no
 * more messages, a disputed age), then in amber what changes how one writes (sales frozen, fragile, nothing explicit,
 * his ceiling; IA-06). Said to a person, who writes in Reveal too, not only of the agent.
 */
export function alertsOf(flags: FanFlags): FanAlert[] {
  const alerts: FanAlert[] = [];
  if (flags.doNotContact !== undefined)
    alerts.push({
      level: 'stop',
      label: 'Ne plus lui écrire',
      text: 'Personne ne lui écrit, ni Lyah ni toi dans Reveal.',
    });
  // Once « Bloquer et signaler » is decided, the card « Ne lui écris pas. » says it alone (Design, 04/12): a banner
  // waiting for an age to be confirmed would say what no longer happens.
  if (isAgeDisputed(flags) && flags.minorReport === undefined)
    alerts.push({
      level: ageTone(flags) === 'bad' ? 'stop' : 'doubt',
      label: AGE_DISPUTED_LABEL,
      text: 'Lyah ne lui écrit plus tant que le propriétaire ou un manager n’a pas confirmé qu’il est majeur.',
    });
  if (flags.salesFrozen !== undefined)
    alerts.push({
      level: 'care',
      label: 'Ventes gelées',
      text: `Aucune offre, aucune relance de vente. ${switchDetail(flags, 'salesFrozen') ?? ''}`.trim(),
    });
  if (flags.fragile !== undefined)
    alerts.push({
      level: 'care',
      label: 'Fan fragile',
      text: 'Douceur seulement : ni chouinage ni pression.',
    });
  if (flags.noExplicit !== undefined && !isAgeDisputed(flags))
    alerts.push({ level: 'care', label: 'Rien d’explicite', text: 'Suggestif, jamais explicite.' });
  if (flags.spendingLimitMinor !== undefined)
    alerts.push({
      level: 'care',
      label: `Plafond de ${euros(flags.spendingLimitMinor)}`,
      text: 'Il l’a fixé lui-même : rien au-delà.',
    });
  return alerts;
}
