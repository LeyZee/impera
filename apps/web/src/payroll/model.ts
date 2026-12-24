import {
  CARRY_OVER_RANK_MAX,
  carryOverRank,
  collectiveGoalLastDay,
  nextPayPeriod,
  PAY_TARGET_MAX_MINOR,
  payPeriodLastDay,
  payPeriodNotBegun,
  payPeriodOfDay,
  PayPeriodSchema,
  penaltyApplies,
  positiveCarryRankIn,
  type BonusTier,
  type CollectiveGoal,
  type CollectiveTier,
  type CommissionStatement,
  type CommissionStatementLine,
  type Currency,
  type ExchangeRate,
  type ForeignCurrency,
  type InvoiceNotIssuedReason,
  type PaymentMethod,
  PayoutBlockSchema,
  type PayoutBlock,
  type PayPeriodBlock,
  type PayPeriod,
  type PayPeriodSummary,
  type PayPeriodWindow,
  type PayrollEntries,
  type PayrollPeriod,
  type Platform,
  type TeamMember,
} from '@impera/contracts';

import type { PayRefusal, PayRefusalCode } from './api';

import { memberOf } from '@/lib/utils';
import {
  amountText,
  followingPeriod,
  parseAmount,
  percentText,
  periodLine,
  signedAmountText,
  vatText,
} from '@/reports/model';
import { platformName } from '@/scheduling/model';
import { addDays, clockAt, dayOf, daysFrom, longDay, weekdayOf, withFirstOfMonth } from '@/scheduling/time';

/**
 * Pay without React (EQ-05): what a statement and a period say, how the money runs from the sales to what is paid,
 * the forecast of a period, and what each refusal of the server means. The server computes; this only says it.
 */

const NBSP = '\u00a0';
const DAY_MS = 86_400_000;

/** A rate in basis points with its sign always said, attached: « +12 % », « −10 % ». */
export const signedPercentText = (bps: number): string =>
  `${bps > 0 ? '+' : bps < 0 ? '−' : ''}${percentText(Math.abs(bps))}`;

const DAY_SHORT_MONTH = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const WEEKDAY_DAY_SHORT_MONTH = new Intl.DateTimeFormat('fr-FR', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  timeZone: 'UTC',
});
const RATE = new Intl.NumberFormat('fr-FR', { minimumFractionDigits: 4, maximumFractionDigits: 4 });
const CURRENCY_UNITS: Readonly<Record<Currency, string>> = { EUR: '€', USD: '$' };

/** The euros one unit of `currency` was worth: « 1 $ = 0,9217 € ». */
export const rateText = (rateMicros: number, currency: Currency): string =>
  `1${NBSP}${CURRENCY_UNITS[currency]} = ${RATE.format(rateMicros / 1_000_000)}${NBSP}€`;

/**
 * Whom « Ajouter une prime ou un malus » offers (recette L02-28): never oneself nor a member gone; the owner, anyone;
 * a manager, who adds penalties only, the chatters of his own creators (Charles, 27/11 and 04/12/2026), as the server
 * holds. Sorted by name.
 */
export function entryTargets(
  members: readonly TeamMember[],
  reader: { readonly id: string; readonly creatorIds: readonly string[] },
  owner: boolean,
): TeamMember[] {
  const mine = new Set(reader.creatorIds);
  return members
    .filter(
      (member) =>
        member.status !== 'left' &&
        member.userId !== reader.id &&
        (owner || (member.teamRole === 'chatter' && member.creatorIds.some((id) => mine.has(id)))),
    )
    .toSorted((a, b) => a.displayName.localeCompare(b.displayName, 'fr'));
}

/** The change from `before` to `now`, in basis points; `null` when there is nothing to compare with. */
export function changeBps(now: number, before: number | null): number | null {
  if (before === null || before <= 0) return null;
  return Math.round(((now - before) * 10_000) / before);
}

/** A statement's marks: what stage it is at, and a carry-over, the one amber mark; red for a period pay cannot compute. */
export type PayTone = 'neutral' | 'wait' | 'ok' | 'warn';
export interface PayChip {
  readonly label: string;
  readonly tone: PayTone;
}

/**
 * Where a statement is: running, to validate, validated with money still to send (waiting), or done — paid, or
 * validated with nothing to send. Never « Brouillon », the word of the agent's replies (glossary).
 */
export function statementStage(statement: CommissionStatement, ended: boolean): PayChip {
  if (!ended) return { label: 'En cours', tone: 'neutral' };
  if (statement.status === 'paid') return { label: 'Payé', tone: 'ok' };
  if (statement.status === 'validated')
    return { label: 'Validé', tone: statement.payableMinor > 0 ? 'wait' : 'ok' };
  return { label: 'À valider', tone: 'neutral' };
}

/**
 * A carry-over, the one amber mark: « Reporté » once the statement is validated, never before — until then it is only
 * under the minimum (or under zero), and its total may still change.
 */
function carryChip(statement: CommissionStatement): PayChip | null {
  if (statement.carryOverOutMinor === 0) return null;
  if (statement.status !== 'draft') return { label: 'Reporté', tone: 'warn' };
  return { label: statement.totalMinor < 0 ? 'Sous zéro' : 'Sous le minimum', tone: 'warn' };
}

/**
 * Why a transfer cannot be recorded (ADR 0041 § 4), in the words of the screens: the invoices and credit notes it pays
 * are not all issued yet, or under a tax treaty, the contractor's tax residence certificate of the transfer's year is
 * missing or waits for the owner's check.
 */
export function payoutBlockText(
  block: PayoutBlock,
  reason: InvoiceNotIssuedReason | null = null,
  /** The owner checks the file: « ta vérification » to him, « celle du propriétaire » to a manager. */
  owner = true,
): string {
  if (block.reason === 'documents_not_issued') {
    if (reason === null) return 'Versement bloqué : facture ou avoir pas encore émis.';
    const why = NOT_ISSUED_FOR_AGENCY[reason](owner ? 'ta vérification' : 'la vérification du propriétaire');
    return `Versement bloqué : ${reason === 'no_invoice_to_credit' ? 'avoir pas encore émis' : 'facture pas encore émise'}, ${why}.`;
  }
  return `Versement bloqué : attestation de résidence ${block.year ?? ''} ${block.reason === 'tax_residence_missing' ? 'absente' : 'à vérifier'}.`;
}

/**
 * Why the invoicing held a document back (`invoice_not_issued`), as the owner settles it (recette EQP-04): what is
 * missing and where, the member never named (the row already does). `check` is who checks the file: the owner reads
 * « ta vérification », a manager « la vérification du propriétaire ».
 */
const NOT_ISSUED_FOR_AGENCY: Readonly<Record<InvoiceNotIssuedReason, (check: string) => string>> = {
  mandate_unpublished: () => 'le mandat de facturation n’est pas encore publié dans Réglages › Facturation',
  no_mandate: () => 'le membre n’a pas encore accepté son mandat de facturation',
  no_regime: () => 'aucun régime de facturation ne lui est donné',
  regime_not_validated: () => 'son régime de facturation attend la validation du comptable',
  regime_country_mismatch: () => 'son régime de facturation n’est pas celui du pays de sa fiche',
  identity_incomplete: () => 'son identité est incomplète dans son dossier',
  identity_unverified: (check) => `son identité attend ${check} dans son dossier`,
  tax_residence_missing: () => 'son attestation de résidence fiscale manque',
  tax_residence_unverified: (check) => `son attestation de résidence fiscale attend ${check}`,
  prefix_missing: () => 'son préfixe de factures n’est pas posé',
  agency_missing: () => 'l’identité de l’agence n’est pas remplie dans Réglages › Facturation',
  no_invoice_to_credit: () => 'aucune facture ne peut le prendre entier, à voir avec le comptable',
};

/**
 * Where the owner settles a transfer that waits: the member's file, or Réglages › Facturation for what is the agency's
 * (its identity, a regime the accountant validates). `null` when there is nothing to open (a credit note to see with
 * the accountant).
 */
export function payoutBlockPlace(
  block: PayoutBlock,
  reason: InvoiceNotIssuedReason | null,
): 'file' | 'billing' | null {
  if (block.reason !== 'documents_not_issued') return 'file';
  return notIssuedPlace(reason);
}

/** Where the owner settles what holds an invoice back: the member's file, Réglages › Facturation, or nowhere. */
export function notIssuedPlace(reason: InvoiceNotIssuedReason | null): 'file' | 'billing' | null {
  if (reason === 'agency_missing' || reason === 'mandate_unpublished' || reason === 'regime_not_validated')
    return 'billing';
  return reason === 'no_invoice_to_credit' ? null : 'file';
}

/** Why an invoice would be held back, as the owner reads it (« ta vérification »): one clause, no capital. */
export const notIssuedForOwner = (reason: InvoiceNotIssuedReason): string =>
  NOT_ISSUED_FOR_AGENCY[reason]('ta vérification');

/** A transfer that waits, as the member reads it (recette EQP-04): why, and whether the next step is theirs. */
export interface MyPayoutHold {
  readonly title: string;
  readonly text: string;
  /** Theirs to do, in Moi › Dossier; `false` when the agency does it. */
  readonly yours: boolean;
}

/** Why the invoicing held the member's invoice back, in the second person: what is left, and who does it. */
const NOT_ISSUED_FOR_MEMBER: Readonly<
  Record<InvoiceNotIssuedReason, { readonly text: string; readonly yours: boolean }>
> = {
  mandate_unpublished: {
    text: 'L’agence publie ton mandat de facturation : tu l’acceptes ensuite dans Moi › Dossier, puis elle émet ta facture.',
    yours: false,
  },
  no_mandate: {
    text: 'L’agence l’émet pour toi dès que tu acceptes ton mandat de facturation, dans Moi › Dossier.',
    yours: true,
  },
  identity_incomplete: {
    text: 'Il manque des informations à ton identité : complète-la dans Moi › Dossier, l’agence émet ensuite ta facture.',
    yours: true,
  },
  identity_unverified: {
    text: 'Ton dossier est rempli : l’agence le vérifie, puis émet ta facture. Vérifie dans Moi › Dossier qu’il ne te manque rien.',
    yours: false,
  },
  no_regime: {
    text: 'L’agence choisit ton régime de facturation, puis émet ta facture. Vérifie dans Moi › Dossier qu’il ne te manque rien.',
    yours: false,
  },
  regime_not_validated: {
    text: 'L’agence fait valider ton régime de facturation, puis émet ta facture. Vérifie dans Moi › Dossier qu’il ne te manque rien.',
    yours: false,
  },
  regime_country_mismatch: {
    text: 'Ton pays a changé : l’agence met ton régime de facturation à jour, puis émet ta facture. Vérifie dans Moi › Dossier qu’il ne te manque rien.',
    yours: false,
  },
  prefix_missing: {
    text: 'L’agence finit de régler ta facturation, puis émet ta facture. Vérifie dans Moi › Dossier qu’il ne te manque rien.',
    yours: false,
  },
  agency_missing: {
    text: 'L’agence finit de régler sa facturation, puis émet ta facture. Vérifie dans Moi › Dossier qu’il ne te manque rien.',
    yours: false,
  },
  tax_residence_missing: {
    text: 'Dépose ton attestation de résidence fiscale dans Moi › Dossier : l’agence émet ensuite ta facture.',
    yours: true,
  },
  tax_residence_unverified: {
    text: 'L’agence vérifie ton attestation de résidence fiscale, puis émet ta facture. Vérifie dans Moi › Dossier qu’il ne te manque rien.',
    yours: false,
  },
  no_invoice_to_credit: {
    text: 'Un avoir de ta quinzaine se règle avec le comptable de l’agence. Vérifie dans Moi › Dossier qu’il ne te manque rien.',
    yours: false,
  },
};

/**
 * A transfer that waits, said to the member instead of « Le versement suit » (recette EQP-04, ADR 0041 § 4): nothing
 * leaves before their invoice is issued, nor under a tax treaty before the owner accepts their certificate of the year.
 * Without a reason said yet, it sends them to their file, where anything left to do is listed.
 */
export function myPayoutHold(block: PayoutBlock, reason: InvoiceNotIssuedReason | null): MyPayoutHold {
  const year = block.year === null ? '' : ` ${block.year}`;
  if (block.reason === 'tax_residence_missing')
    return {
      title: `Ton versement attend ton attestation de résidence fiscale${year}`,
      text: 'Dépose-la dans Moi › Dossier : l’agence la vérifie, puis fait ton virement.',
      yours: true,
    };
  if (block.reason === 'tax_residence_unverified')
    return {
      title: 'Ton versement attend la vérification de ton attestation',
      text: `L’agence vérifie ton attestation de résidence fiscale${year}, puis fait ton virement. Rien à faire de ton côté.`,
      yours: false,
    };
  if (reason === null)
    return {
      title: 'Ton versement attend ta facture',
      text: 'L’agence l’émet dès que ton dossier est complet et ton mandat de facturation accepté : regarde dans Moi › Dossier s’il te reste quelque chose à faire.',
      yours: true,
    };
  return { title: 'Ton versement attend ta facture', ...NOT_ISSUED_FOR_MEMBER[reason] };
}

/** A transfer that waits, amber: shown before the owner makes it in WorldRemit (ADR 0041 § 4). */
const PAYOUT_BLOCKED: PayChip = { label: 'Versement bloqué', tone: 'warn' };

export function statementChips(statement: CommissionStatement, ended: boolean): PayChip[] {
  const carry = carryChip(statement);
  return [
    statementStage(statement, ended),
    ...(carry === null ? [] : [carry]),
    ...(statement.payoutBlock === null ? [] : [PAYOUT_BLOCKED]),
  ];
}

/**
 * A row's marks in a list of the period: its stage is left out when every row shares it and it says nothing the
 * period does not (« En cours », « À valider »); what differs stays (Validé, Payé, Sous le minimum, Reporté).
 */
export function rowChips(statement: CommissionStatement, ended: boolean, sameStage: boolean): PayChip[] {
  const chips = statementChips(statement, ended);
  const stage = statementStage(statement, ended).label;
  return sameStage && (stage === 'En cours' || stage === 'À valider') ? chips.slice(1) : chips;
}

/** Whether every statement of a period is at the same stage. */
export const sameStageOf = (statements: readonly CommissionStatement[], ended: boolean): boolean =>
  new Set(statements.map((one) => statementStage(one, ended).label)).size <= 1;

/**
 * What a statement's amount is, under it in its row: so far, to pay, paid on a day, or nothing to pay. A draft's says it
 * waits for its validation, unless every row is a draft and the period's head says it once.
 */
export function amountWhat(statement: CommissionStatement, ended: boolean, sameStage = false): string {
  if (!ended) return 'à ce jour';
  if (statement.payment !== null) return `versé le ${dayShortMonth(statement.payment.paidOn)}`;
  if (statement.payableMinor === 0) return 'rien à verser';
  return statement.status === 'draft' && !sameStage ? 'à verser, une fois validé' : 'à verser';
}

/**
 * A carry-over under a row's amount: its total and where it goes, conditional until the statement is validated. A
 * written-off balance says what is written off, the balance, in both states: the statement's line says it is
 * conditional (ADR 0072 § 4).
 */
export function carryWhat(statement: CommissionStatement): string | null {
  const total = `total ${amountText(statement.totalMinor, 'EUR')}`;
  if (statement.writtenOffMinor !== 0) return `${total} → solde abandonné`;
  if (statement.carryOverOutMinor === 0) return null;
  return statement.status === 'draft' ? `${total} → irait en report` : `${total} → reporté`;
}

/** A period's head as the list of periods reads it: its state, and the figures the server summed (ADR 0047 § 2). */
export const periodHeadOf = (period: PayrollPeriod): Omit<PayPeriodSummary, 'window'> => ({
  ...period.summary,
  ended: period.ended,
  closedAt: period.closing?.closedAt ?? null,
  closedBy: period.closing?.closedBy ?? null,
  blocked: period.blocked,
});

/** Where a period is: running, to validate, validated with money still to send, or paid. */
export type PeriodPhase = 'running' | 'to_validate' | 'to_pay' | 'paid';

export function phaseOf(summary: Omit<PayPeriodSummary, 'window'>): PeriodPhase {
  if (!summary.ended) return 'running';
  if (summary.statements.draft > 0) return 'to_validate';
  return summary.payableMinor > summary.paidMinor ? 'to_pay' : 'paid';
}

export function phaseChip(summary: Omit<PayPeriodSummary, 'window'>): PayChip {
  // Whatever its stage, a period pay could not compute says that first: its figures are out of date.
  if (summary.blocked !== null) return { label: 'Calcul bloqué', tone: 'warn' };
  switch (phaseOf(summary)) {
    case 'running':
      return { label: 'En cours', tone: 'neutral' };
    case 'to_validate':
      return { label: summary.closedAt === null ? 'Finie : à valider' : 'Close : à valider', tone: 'wait' };
    case 'to_pay':
      return { label: 'Close : à verser', tone: 'wait' };
    case 'paid':
      return { label: 'Payée', tone: 'ok' };
  }
}

/**
 * The one amount a period shows in the list: what is paid, or what is left to pay. Only a validation makes an amount
 * owed: once one is, « reste à envoyer » is `validatedPayableMinor − paidMinor`, the figure Quinzaine shows (#295).
 */
export function periodAmount(summary: Omit<PayPeriodSummary, 'window'>): { minor: number; what: string } {
  if (summary.blocked !== null)
    return { minor: summary.payableMinor - summary.paidMinor, what: 'au dernier calcul, plus à jour' };
  switch (phaseOf(summary)) {
    case 'running':
      return { minor: summary.payableMinor, what: 'à verser à ce jour' };
    case 'to_validate': {
      // What is owed and what waits for a validation stay apart, never added: when nothing owed is left to send, the
      // row says what the statements still to validate would pay rather than « 0,00 € ».
      const owed = summary.validatedPayableMinor - summary.paidMinor;
      return summary.statements.validated + summary.statements.paid === 0 || owed === 0
        ? { minor: summary.payableMinor - summary.validatedPayableMinor, what: 'à verser une fois validé' }
        : { minor: owed, what: 'reste à envoyer, validation en cours' };
    }
    case 'to_pay':
      return { minor: summary.validatedPayableMinor - summary.paidMinor, what: 'reste à envoyer' };
    case 'paid':
      return { minor: summary.paidMinor, what: 'versé' };
  }
}

const plural = (count: number, one: string, many: string): string =>
  `${String(count)} ${count > 1 ? many : one}`;

/** « 3 payés, 1 validé · 1 reporté »: a period's statements, counted. */
export function countsLine(statements: PayPeriodSummary['statements']): string {
  const parts = [
    statements.paid > 0 ? plural(statements.paid, 'payé', 'payés') : null,
    statements.validated > 0 ? plural(statements.validated, 'validé', 'validés') : null,
    statements.draft > 0 ? `${String(statements.draft)} à valider` : null,
  ].filter((part) => part !== null);
  const carried = statements.carried > 0 ? ` · ${plural(statements.carried, 'reporté', 'reportés')}` : '';
  return `${parts.join(', ')}${carried}`;
}

/** The day a period's validation opens: its end, the first day of the next one, in the agency's zone. */
export const opensOn = (window: PayPeriodWindow): string => dayOf(window.endsAt, window.timeZone);

/** « dim. 1er nov. », « lun. 2 nov. »: a day, short, the first of the month written as French writes it. */
export const dayMonthText = (day: string): string =>
  withFirstOfMonth(WEEKDAY_DAY_SHORT_MONTH.formatToParts(new Date(`${day}T12:00:00Z`)));

/** « lun. 2 nov. », the day of an instant in the agency's zone, short. */
export const dayAt = (instant: string, timeZone: string): string => dayMonthText(dayOf(instant, timeZone));

/** « à 8 h 12 » today, « le ven. 16 oct. à 8 h 12 » another day: when a statement was computed. */
export function computedText(instant: string, timeZone: string, now: Date): string {
  const at = `à ${clockAt(instant, timeZone)}`;
  return dayOf(instant, timeZone) === dayOf(now, timeZone) ? at : `le ${dayAt(instant, timeZone)} ${at}`;
}

/**
 * The countries of the CFA franc, West (UEMOA) and Central (CEMAC): both are pegged at the same parity. Only there does
 * an amount in FCFA say what a member receives.
 */
const CFA_FRANC_COUNTRIES: ReadonlySet<string> = new Set([
  ...'BJ BF CI GW ML NE SN TG'.split(' '), // UEMOA
  ...'CM CF CG GA GQ TD'.split(' '), // CEMAC
]);

/** Whether a member living in `country` is paid in CFA francs, so that the FCFA guide is worth showing them. */
export const inCfaFrancZone = (country: string): boolean => CFA_FRANC_COUNTRIES.has(country);

/** The fixed parity of the CFA franc: 1 € = 655,957 FCFA. */
const FCFA_PER_EURO = 655.957;
const WHOLE = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 });

/**
 * « ≈ 705 173 FCFA, avant frais WorldRemit »: an amount in euros at the CFA franc's fixed parity. A guide for a member
 * of the CFA franc zone (`inCfaFrancZone`), never an amount to pay: the euro stays the one currency pay computes in
 * (ADR 0011).
 */
export const fcfaText = (minor: number): string =>
  `≈${NBSP}${WHOLE.format(Math.round((minor * FCFA_PER_EURO) / 100))}${NBSP}FCFA, avant frais WorldRemit`;

/** « lundi 2 novembre à 10 h 41 ». */
export const momentAt = (instant: string, timeZone: string): string =>
  `${longDay(dayOf(instant, timeZone))} à ${clockAt(instant, timeZone)}`;

/** Who did something on pay, by account: oneself, a member of the team, or else the owner, the one account out of it. */
export function whoName(
  userId: string,
  me: { readonly id: string; readonly name: string },
  members: readonly Pick<TeamMember, 'userId' | 'displayName'>[],
): string {
  if (userId === me.id) return me.name;
  return members.find((member) => member.userId === userId)?.displayName ?? 'le propriétaire';
}

/** Days left in a period, today included: « encore 3 jours ». */
export const daysLeft = (window: PayPeriodWindow, now: Date): number =>
  daysFrom(dayOf(now, window.timeZone), opensOn(window));

/** One step of the money of an account: what it is, how it was reached, and how much. */
export interface FlowStep {
  readonly label: string;
  readonly op: string;
  readonly amount: string;
}

/** « de Reveal », « de la plateforme »: the platform after « de », elided before a vowel. */
export function ofPlatform(platform: Platform | null): string {
  const where = platform === null ? 'la plateforme' : platformName(platform);
  return `${/^[AEIOUY]/iu.test(where) ? 'd’' : 'de '}${where}`;
}

/**
 * « Net de Reveal »: what is left of a sale once the VAT and the platform's commission are taken. One name for one
 * figure, whether the chain of the ADR 0023 computed it from reports or the platform gave it (CRM-03).
 */
export const platformNetName = (platform: Platform | null): string => `Net ${ofPlatform(platform)}`;

/** « un rapport validé ou une vente lue »: what may still reach a period after its closing (CRM-03). */
export function lateWords(statements: readonly Pick<CommissionStatement, 'lines'>[]): string {
  return statements.some((one) => one.lines.some((line) => line.base === 'platform_net'))
    ? 'un rapport validé ou une vente lue'
    : 'un rapport validé';
}

/**
 * « 12 ventes lues, 1 remboursement, dont 2 après la clôture d’avant »: what a line on the platform's net counted
 * (CRM-03); `null` on a line of reports.
 */
export function countedSalesText(line: Pick<CommissionStatementLine, 'countedSales'>): string | null {
  const counted = line.countedSales;
  if (counted === null) return null;
  // A count stays with its noun when the head wraps on a phone: « 1 remboursement », never « 1 » then « remboursement ».
  const tied = (count: number, one: string, many: string): string =>
    plural(count, one, many).replace(' ', NBSP);
  return [
    tied(counted.sales, 'vente lue', 'ventes lues'),
    counted.refunds === 0 ? '' : `, ${tied(counted.refunds, 'remboursement', 'remboursements')}`,
    counted.late === 0 ? '' : `, dont ${String(counted.late)}${NBSP}après la clôture d’avant`,
  ].join('');
}

/**
 * From the sales of an account to the commission, step by step, as the engine computed them. A line on the platform's
 * net (CRM-03) starts from that net, the VAT and the platform's commission already taken, so that only the rate and
 * the member's commission follow.
 */
export function flowOf(
  line: CommissionStatementLine,
  commissionBps: number,
  platform: Platform | null,
  you: boolean,
): FlowStep[] {
  const counted = countedSalesText(line);
  const steps: FlowStep[] =
    counted === null
      ? [
          {
            label: 'Ventes',
            op: plural(line.shiftReportIds.length, 'rapport', 'rapports'),
            amount: amountText(line.grossMinor, line.currency),
          },
        ]
      : [
          {
            label: platformNetName(platform),
            // A refund counted with the sales says so: « 1 vente lue » alone read wrong before a net below zero.
            op: [
              plural(line.countedSales?.sales ?? 0, 'vente lue', 'ventes lues'),
              (line.countedSales?.refunds ?? 0) === 0
                ? ''
                : `, ${plural(line.countedSales?.refunds ?? 0, 'remboursement', 'remboursements')}`,
            ].join(''),
            amount: amountText(line.grossMinor, line.currency),
          },
        ];
  if (line.currency !== 'EUR')
    steps.push({
      label: 'En euros',
      op: rateText(line.rateMicros, line.currency),
      amount: amountText(line.grossEurMinor, 'EUR'),
    });
  if (counted === null) {
    // Without VAT the step changes nothing: it would only say the sales again (recette CHAT-10).
    if (line.vatBps !== 0)
      steps.push({
        label: 'Hors TVA',
        op: `TVA ${vatText(line.vatBps)}`,
        amount: amountText(line.exclVatMinor, 'EUR'),
      });
    steps.push({
      label: platformNetName(platform),
      op: `${platform === null ? 'la plateforme' : platformName(platform)} ${percentText(line.platformFeeBps)}`,
      amount: amountText(line.netMinor, 'EUR'),
    });
  }
  steps.push({
    label: you ? 'Ta commission' : 'Sa commission',
    op: percentText(commissionBps),
    amount: amountText(line.commissionMinor, 'EUR'),
  });
  return steps;
}

/** What is left of the sales at each step of `flowOf`, from 1 down: nothing to draw while the sales are not above 0. */
export function flowLeft(line: CommissionStatementLine): readonly number[] {
  if (line.grossEurMinor <= 0) return [];
  const counted = countedSalesText(line) !== null;
  return [
    line.grossEurMinor,
    ...(line.currency === 'EUR' ? [] : [line.grossEurMinor]),
    ...(counted || line.vatBps === 0 ? [] : [line.exclVatMinor]),
    ...(counted ? [] : [line.netMinor]),
    line.commissionMinor,
  ].map((minor) => Math.min(1, Math.max(0, minor / line.grossEurMinor)));
}

/** One step of a statement's money, every account together: from what was sold to what it earns. */
export interface MoneyStage {
  readonly label: string;
  readonly minor: number;
  /** What the member earns on it: the step the others lead to. */
  readonly last: boolean;
}

/**
 * A statement's money in a few steps, in euros, its accounts summed: sold, without VAT, after the platform, his
 * commission. An account paid on the platform's net has no earlier step (ADR 0050): with one, the path starts at the
 * net, never with a sum of two natures. A step that takes nothing is left out; none without a line.
 */
export function moneyStages(statement: CommissionStatement, platform: string | null): MoneyStage[] {
  const { lines } = statement;
  if (lines.length === 0) return [];
  const sum = (of: (line: CommissionStatementLine) => number): number =>
    lines.reduce((total, line) => total + of(line), 0);
  const net = sum((line) => line.netMinor);
  const stages: MoneyStage[] = [];
  if (lines.every((line) => line.base !== 'platform_net')) {
    const sold = sum((line) => line.grossEurMinor);
    const excl = sum((line) => line.exclVatMinor);
    stages.push({ label: 'Vendu', minor: sold, last: false });
    if (excl !== sold) stages.push({ label: 'Après la TVA', minor: excl, last: false });
  }
  stages.push({ label: `Après ${platform ?? 'les plateformes'}`, minor: net, last: false });
  stages.push({
    label: `Sa commission, ${percentText(statement.rules.commissionRateBps)}`,
    minor: statement.commissionMinor,
    last: true,
  });
  return stages;
}

/** One row of a statement's totals. */
export interface TotalRow {
  readonly label: string;
  readonly note: string | null;
  readonly amount: string;
  readonly kind: 'line' | 'minus' | 'total' | 'carry' | 'pay';
}

/**
 * What a statement adds up to after the commissions: team share, tier, goal, bonuses, penalties (asked and kept),
 * carry-overs, adjustments, the total, what is carried to the next period, and what is paid. `you` speaks to the
 * member; a paid statement speaks in the past.
 */
export function totalsOf(statement: CommissionStatement, you: boolean, payLabelOf?: string): TotalRow[] {
  const rows: TotalRow[] = [
    { label: 'Commission', note: null, amount: amountText(statement.commissionMinor, 'EUR'), kind: 'line' },
  ];
  const signed = (minor: number): string => signedAmountText(minor, 'EUR');
  if (statement.teamShare !== null)
    rows.push({
      label: 'Part d’équipe',
      note: `${percentText(statement.teamShare.bps)} du net des autres membres (${amountText(statement.teamShare.baseNetMinor, 'EUR')})`,
      amount: signed(statement.teamShare.amountMinor),
      kind: 'line',
    });
  if (statement.tierBonus !== null)
    rows.push({
      label: `Palier ${statement.tierBonus.label}`,
      note: `${amountText(statement.tierBonus.thresholdMinor, 'EUR')} de net atteints`,
      amount: signed(statement.tierBonus.bonusMinor),
      kind: 'line',
    });
  if (statement.collectiveBonusMinor > 0) {
    const reached = statement.team?.collective?.reachedBps ?? null;
    rows.push({
      label: 'Objectif collectif',
      note:
        reached === null
          ? null
          : `l’équipe a atteint ${String(Math.floor(reached / 100))}${NBSP}% de l’objectif`,
      amount: signed(statement.collectiveBonusMinor),
      kind: 'line',
    });
  }
  for (const bonus of statement.bonuses)
    rows.push({
      label: 'Prime',
      note: `«\u00a0${bonus.reason}\u00a0»`,
      amount: signed(bonus.amountMinor),
      kind: 'line',
    });
  if (statement.penaltiesMinor > 0 || statement.penaltiesRequestedMinor > 0) {
    const reasons = statement.penalties.map((penalty) => `«\u00a0${penalty.reason}\u00a0»`).join(' · ');
    const capped =
      statement.penaltiesMinor < statement.penaltiesRequestedMinor
        ? `${amountText(statement.penaltiesRequestedMinor, 'EUR')} demandés, plafonnés à ${you ? 'ta' : 'sa'} part plus ${you ? 'tes' : 'ses'} primes : le reste (${amountText(statement.penaltiesRequestedMinor - statement.penaltiesMinor, 'EUR')}) est abandonné, il n’est pas reporté`
        : null;
    const note = [reasons, capped].filter((part) => part !== null && part !== '').join(' · ');
    rows.push({
      label: 'Malus',
      note: note === '' ? null : note,
      amount: signed(-statement.penaltiesMinor),
      kind: 'minus',
    });
  }
  if (statement.carryOversInMinor !== 0)
    rows.push({
      label: 'Report de la quinzaine d’avant',
      note: 'reporté ici, sans avoir été versé',
      amount: signed(statement.carryOversInMinor),
      kind: 'line',
    });
  for (const adjustment of statement.adjustments)
    rows.push({
      label: 'Ajustement',
      note: `«\u00a0${adjustment.reason}\u00a0»`,
      amount: signed(adjustment.amountMinor),
      kind: adjustment.amountMinor < 0 ? 'minus' : 'line',
    });

  const paid = statement.status === 'paid';
  const payLabel =
    payLabelOf ?? (you ? (paid ? 'Ce que tu as touché' : 'Ce que tu touches') : paid ? 'Versé' : 'À verser');
  // His own statement with nothing on top of the commission: the hero and « Ta commission » already say that amount,
  // a total under them would say it a third and a fourth time (recette 05/11, CHAT-29).
  if (
    you &&
    rows.length === 1 &&
    statement.carryOverOutMinor === 0 &&
    statement.payableMinor === statement.commissionMinor
  )
    return [];
  if (statement.writtenOffMinor !== 0) {
    // A final statement under zero (ADR 0072 § 4): what the member still owed, shown positive, is not claimed.
    rows.push({ label: 'Total', note: null, amount: amountText(statement.totalMinor, 'EUR'), kind: 'total' });
    rows.push({
      label: 'Solde abandonné',
      note:
        statement.status === 'draft'
          ? `relevé final : ce qui resterait dû à l’agence ne serait pas réclamé, ni reporté`
          : `relevé final : ce qui restait dû à l’agence n’est pas réclamé, ni reporté`,
      amount: signed(-statement.writtenOffMinor),
      kind: 'line',
    });
    rows.push({
      label: payLabel,
      note: null,
      amount: amountText(statement.payableMinor, 'EUR'),
      kind: 'pay',
    });
    return rows;
  }
  if (statement.carryOverOutMinor === 0) {
    rows.push({
      label: payLabel,
      note: null,
      amount: amountText(statement.payableMinor, 'EUR'),
      kind: 'total',
    });
    return rows;
  }
  rows.push({ label: 'Total', note: null, amount: amountText(statement.totalMinor, 'EUR'), kind: 'total' });
  rows.push({
    // Carried only once validated: until then, what would go on the next period if it were validated as it is.
    label:
      statement.status === 'draft' ? 'Irait sur la quinzaine suivante' : 'Reporté sur la quinzaine suivante',
    note:
      statement.totalMinor < 0
        ? 'un total sous zéro se reporte'
        : `sous le minimum de versement de ${amountText(statement.rules.minimumPayoutMinor, 'EUR')}`,
    amount: signed(-statement.carryOverOutMinor),
    kind: 'carry',
  });
  rows.push({ label: payLabel, note: null, amount: amountText(statement.payableMinor, 'EUR'), kind: 'pay' });
  return rows;
}

/** What a refusal may need: a member's name by their id, and the statement the gesture was on, when there is one. */
export interface RefusalNames {
  readonly memberName: (memberId: string) => string | null;
  readonly statement?: Pick<CommissionStatement, 'memberId' | 'window'> &
    Partial<Pick<CommissionStatement, 'status'>>;
}

const lowerFirst = (text: string): string => text.charAt(0).toLowerCase() + text.slice(1);

/** What a refusal of pay says, in the screens' words (EQ-05, « Refus de l'API »). */
export function payRefusalText(refusal: PayRefusal, names: RefusalNames): string {
  if (refusal.kind === 'failed') return 'Le serveur ne répond pas : rien n’a été enregistré.';
  // Each form asks for them first (EQ-15); said in words only where nothing asks.
  if (refusal.kind === 'reauth') return 'Confirme ton mot de passe et ton code : rien n’a été enregistré.';
  const { details } = refusal;
  const named = PayPeriodSchema.safeParse(details.period);
  const period = named.success ? periodLine(named.data) : null;
  const memberId = details.memberId ?? names.statement?.memberId;
  const member = memberId === undefined ? null : names.memberName(memberId);
  switch (refusal.code) {
    case 'commission_statement_changed_conflict':
      return 'Ce relevé a changé depuis que tu l’as ouvert. Relis la nouvelle version avant de valider.';
    case 'commission_statement_status_conflict':
      // Paying a statement shown validated: only a payment moves it on (the screen reads it again, silent once paid).
      return names.statement?.status === 'validated'
        ? 'Ce relevé n’est plus à payer : il a déjà été marqué payé.'
        : 'Ce relevé n’est pas encore validé.';
    case 'commission_statement_open_conflict':
      return names.statement === undefined
        ? 'La quinzaine n’est pas finie : elle se valide le lendemain de son dernier jour.'
        : `La quinzaine n’est pas finie : elle se valide à partir du ${longDay(opensOn(names.statement.window))}.`;
    case 'commission_statement_order_conflict':
      return period === null
        ? `Un relevé plus ancien ${member === null ? 'de ce membre' : `de ${member}`} attend sa validation.`
        : `Valide d’abord le relevé ${member === null ? '' : `de ${member} `}${period}.`;
    case 'pay_period_order_conflict':
      return period === null
        ? 'Une quinzaine plus ancienne attend sa validation.'
        : `Valide d’abord la quinzaine ${period}.`;
    case 'pay_period_reports_pending_conflict':
      return `${countOf(details.count, 'rapport de la quinzaine attend', 'rapports de la quinzaine attendent')} leur relecture.`;
    case 'pay_period_not_computed_conflict':
      return 'La paie n’a pas encore calculé cette quinzaine : réessaie dans quelques minutes.';
    case 'pay_period_reports_unread_conflict':
      return `${countOf(details.count, 'rapport est', 'rapports sont')} sur des créatrices que tu ne suis pas : le propriétaire valide cette quinzaine.`;
    case 'pay_period_sales_unread_conflict':
      return `${countOf(details.count, 'vente est', 'ventes sont')} sur des créatrices que tu ne suis pas : le propriétaire valide cette quinzaine.`;
    case 'pay_period_closed_conflict':
      return period === null
        ? 'Cette quinzaine est déjà validée.'
        : `La quinzaine ${period} est déjà validée.`;
    case 'pay_adjustment_below_zero_conflict':
      // A member who left never ends under zero (ADR 0072 § 5): the total it would have left, when the server says it.
      return details.totalMinor === undefined || details.totalMinor >= 0
        ? `Ce retrait ferait passer sous zéro le total ${member === null ? 'de ce membre' : `de ${member}`}, qui a quitté l’équipe : rien n’a été enregistré.`
        : `Ce retrait ferait passer le total ${member === null ? 'de ce membre' : `de ${member}`}, qui a quitté l’équipe, à ${signedAmountText(details.totalMinor, 'EUR')} : un membre parti ne finit jamais sous zéro, rien n’a été enregistré.`;
    case 'penalty_cancel_conflict':
      return 'Ce malus porte sur des quinzaines toutes validées : passe par un ajustement.';
    case 'exchange_rate_missing_conflict':
      return 'Le taux du dollar de la BCE manque pour la fin de la quinzaine. Il arrive chaque jour ouvré vers 16 h.';
    case 'commission_rate_missing_conflict':
      return `${member ?? 'Un membre'} n’a pas de taux de commission en vigueur.`;
    case 'pay_sale_outcome_conflict':
      return 'Cette décision n’est plus possible pour cette vente : la liste est relue.';
    case 'pay_sale_recipient_conflict':
      // ADR 0101: only a member on shift at the sale's instant receives it, and a sale of the agent is given whole.
      return 'Cette vente ne peut pas aller à ce membre : seul un membre en poste au moment de la vente la reçoit, et une vente de Lyah se donne entière. La liste est relue.';
    case 'payroll_own_forbidden':
      return 'Personne ne décide de sa propre paie : un autre s’en charge.';
    case 'pay_sale_owner_forbidden':
      return 'Cette vente dépasse le seuil du propriétaire : c’est à lui de trancher.';
    case 'payroll_forbidden':
      return 'Seul le propriétaire peut le faire.';
    case 'bonus_conflict':
    case 'penalty_conflict':
    case 'pay_adjustment_conflict':
    case 'bonus_tier_set_conflict':
    case 'collective_goal_conflict':
    case 'payout_minimum_conflict':
    case 'pay_sale_decision_conflict':
    case 'pay_sale_signal_conflict':
      return 'Cette saisie existe déjà avec d’autres valeurs : recharge la page.';
    case 'pay_sale_signal_state_conflict':
      return 'Ce signalement a déjà changé : la liste est relue.';
    case 'sale_claim_not_found':
      return 'Ce signalement n’existe plus : la liste est relue.';
    case 'sale_claim_conflict':
      return 'Ce signalement est déjà parti avec un autre texte : recharge la page.';
    case 'sale_claim_shift_conflict':
      return 'Ce shift n’est plus signalable : il n’est pas à toi, pas fini, trop ancien ou déjà signalé.';
    case 'sale_claims_too_many_conflict':
      return 'Tu as déjà 3 signalements en attente : attends qu’un manager y réponde.';
    case 'sale_claim_answered_conflict':
      return 'Ce signalement a déjà sa réponse : la liste est relue.';
    case 'pay_rule_started_invalid':
      return period === null
        ? 'Cette quinzaine a commencé : une règle de paie part d’une quinzaine qui n’a pas commencé.'
        : `La quinzaine ${period} a commencé : une règle de paie part d’une quinzaine qui n’a pas commencé.`;
    case 'collective_goal_late_invalid':
      return named.success
        ? `L’objectif de la quinzaine ${periodLine(named.data)} se posait au plus tard le ${longDay(collectiveGoalLastDay(named.data))}.`
        : 'L’objectif d’une quinzaine se pose au plus tard son 3e jour.';
    case 'payment_in_future_unprocessable':
      return 'Le paiement ne peut pas être daté après aujourd’hui.';
    case 'payment_before_period_unprocessable':
      return named.success
        ? `Le paiement ne peut pas être daté avant le début de la quinzaine (${longDay(named.data)}).`
        : 'Le paiement ne peut pas être daté avant le début de la quinzaine.';
    case 'payout_blocked_conflict': {
      // Recorded only once its documents are issued and, under a treaty, the certificate of its year accepted (ADR
      // 0041 § 4): nothing is written.
      const block = PayoutBlockSchema.safeParse({ reason: details.reason, year: details.year });
      return block.success
        ? `${payoutBlockText(block.data)} Rien n’a été enregistré.`
        : 'Versement bloqué : facture ou avoir pas encore émis, ou attestation de résidence de l’année du virement absente. Rien n’a été enregistré.';
    }
    case 'payment_amount_unprocessable':
      return details.payableMinor === undefined
        ? 'Le montant envoyé doit être celui à verser.'
        : `Le montant envoyé doit être celui à verser : ${amountText(details.payableMinor, 'EUR')}.`;
    case 'payroll_entries_too_many_unprocessable':
      return 'Trop de saisies sur cette quinzaine pour les lister ici.';
    case 'team_member_not_found':
      return 'Ce membre n’est plus dans l’équipe : la page est relue.';
    case 'commission_statement_not_found':
      return 'Ce relevé n’existe plus : la page est relue.';
    case 'bonus_not_found':
    case 'penalty_not_found':
      return 'Cette saisie n’existe plus : la page est relue.';
    case 'pay_sale_not_found':
      return 'Cette vente n’attend plus de décision dans cette quinzaine : la liste est relue.';
    case 'pay_sale_signal_not_found':
      return 'Cette vente n’est plus sur ton relevé de cette quinzaine : la liste est relue.';
    case 'cursor_invalid':
      return 'La liste a changé : elle est relue depuis le début.';
    case 'role_forbidden':
      return 'Ton rôle ne permet pas ce geste.';
    case 'request_invalid':
      return 'Ces valeurs ne conviennent pas : vérifie le formulaire.';
  }
}

const CURRENCY_OF: Readonly<Record<ForeignCurrency, string>> = { USD: 'du dollar' };

/** « Théo », « Théo et Léa », « Théo, Léa et Iris ». */
const namesText = (names: readonly string[]): string =>
  names.length < 2 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} et ${names.at(-1) ?? ''}`;

/**
 * What a blocked period says (recette du 28/10, Équipe G1): what stops pay from computing it, what lifts it, and that
 * the figures shown are those of its last computation that passed, out of date. Only the owner sets a rate: anyone
 * else is told who does. `since` in the agency's zone, when it is known.
 */
export function blockedText(
  block: PayPeriodBlock,
  reader: { readonly owner: boolean; readonly memberName: (memberId: string) => string },
  zone: string | null,
): { readonly title: string; readonly text: string } {
  const since = zone === null ? '' : ` Bloqué depuis le ${momentAt(block.since, zone)}.`;
  const stale =
    'D’ici là, les chiffres ci-dessous sont ceux du dernier calcul réussi : ils ne sont plus à jour.';
  if (block.code === 'exchange_rate_missing_conflict')
    return {
      title: `Le calcul est bloqué : le taux ${CURRENCY_OF[block.currency]} de la BCE manque pour cette quinzaine.`,
      text: `Il arrive chaque jour ouvré vers 16 h, et le calcul reprendra seul ; s’il tarde plus de deux jours ouvrés, une alerte le dit. ${stale}${since}`,
    };
  // Since #290 a member's first rate starts on arrival and nothing is planned before it: only rows written before that
  // fix land here. No gesture of the screen lifts them (a validated report never changes, a rate never goes back).
  const names = block.memberIds.map((id) => reader.memberName(id));
  const many = names.length > 1;
  const who =
    names.length === 0 ? 'un membre de l’équipe n’a' : `${namesText(names)} ${many ? 'n’ont' : 'n’a'}`;
  const reports =
    names.length === 0
      ? 'Un rapport validé d’un membre tombe sur une quinzaine où son taux n’a pas encore commencé.'
      : many
        ? `Des rapports validés de ${namesText(names)} tombent sur une quinzaine où leur taux n’a pas encore commencé.`
        : `Un rapport validé de ${names[0] ?? ''} tombe sur une quinzaine où son taux n’a pas encore commencé.`;
  return {
    title: `Le calcul est bloqué : ${who} pas de taux pour cette quinzaine.`,
    text: `${reports} ${
      reader.owner
        ? 'C’est une donnée d’avant le correctif du 28/10, qui ne peut plus se produire. Aucun geste de l’écran ne la corrige, puisqu’un rapport validé ne change pas et qu’un taux ne part jamais en arrière : elle se corrige dans la base, puis le calcul reprend seul.'
        : 'Le propriétaire est prévenu ; le calcul reprendra seul une fois la donnée corrigée.'
    } ${stale}${since}`,
  };
}

/**
 * What a member reads of a blocked period on Commissions, in the second person: their statement is out of date, the
 * owner is told, and what lifts it. Never a colleague's name: the server gives a member only themselves among the
 * members without a rate, so a list that is not empty is theirs.
 */
export function myBlockedText(
  block: PayPeriodBlock,
  hasStatement = true,
): { readonly title: string; readonly text: string } {
  const stale = hasStatement ? 'Le montant ci-dessous est celui du dernier calcul réussi.' : '';
  const title = hasStatement
    ? 'Ton relevé n’est plus à jour : le calcul de la quinzaine est bloqué.'
    : 'Ton relevé n’est pas encore calculé : le calcul de la quinzaine est bloqué.';
  if (block.code === 'exchange_rate_missing_conflict')
    return {
      title,
      text: `Le taux ${CURRENCY_OF[block.currency]} de la BCE manque pour cette quinzaine ; le calcul reprendra seul dès qu’il arrive. ${stale}`.trimEnd(),
    };
  const who =
    block.memberIds.length > 0
      ? 'Un de tes rapports validés tombe sur une quinzaine où ton taux n’a pas encore commencé.'
      : 'Il manque un taux de commission dans l’équipe pour cette quinzaine.';
  return {
    title,
    text: `${who} Le propriétaire est prévenu dans sa paie ; le calcul reprendra seul une fois réglé. ${stale}`.trimEnd(),
  };
}

const countOf = (count: number | undefined, one: string, many: string): string =>
  count === undefined ? `Des ${lowerFirst(many)}` : `${String(count)} ${count > 1 ? many : one}`;

/** The rows of a period's statements as a spreadsheet reads them, `;` between cells, as French spreadsheets expect. */
export function statementsCsv(
  period: PayrollPeriod,
  memberName: (memberId: string) => string,
  accountName: (platformAccountId: string) => string,
): string {
  const euros = (minor: number): string => (minor / 100).toFixed(2).replace('.', ',');
  // A name typed in Impera is never read as a formula by the spreadsheet that opens the file: a leading `=`, `+`, `-`,
  // `@`, tab or carriage return gets a `'` (OWASP, CSV injection). Amounts are written here, their minus sign kept.
  const words = (text: string): string => (/^[=+\-@\t\r]/u.test(text) ? `'${text}` : text);
  const cell = (text: string): string => (/[";\r\n]/u.test(text) ? `"${text.replaceAll('"', '""')}"` : text);
  const rows: string[][] = [
    [
      'Membre',
      'Compte',
      'Devise',
      'Ventes',
      'Ventes en euros',
      'Hors TVA',
      'Net',
      'Commission',
      // A manager's share of the others' net (recette PRO2-02): without it his total is not the sum of its row.
      'Part d’équipe',
      'Primes',
      'Malus',
      'Reports reçus',
      'Ajustements',
      'Total',
      'Reporté',
      'Solde abandonné',
      'À verser',
      'Statut',
      'Base',
    ],
  ];
  const STATUS = { draft: 'À valider', validated: 'Validé', paid: 'Payé' } as const;
  for (const statement of period.statements) {
    const name = words(memberName(statement.memberId));
    for (const line of statement.lines)
      rows.push([
        name,
        words(accountName(line.platformAccountId)),
        line.currency,
        euros(line.grossMinor),
        euros(line.grossEurMinor),
        euros(line.exclVatMinor),
        euros(line.netMinor),
        euros(line.commissionMinor),
        '',
        '',
        '',
        '',
        '',
        '',
        '',
        '',
        '',
        '',
        // Where the line's figures come from (CRM-03): on the platform's net, « Ventes » is that net already.
        line.base === 'platform_net' ? 'Net de la plateforme' : 'Rapports',
      ]);
    rows.push([
      name,
      'Total du relevé',
      'EUR',
      '',
      '',
      '',
      euros(statement.netMinor),
      euros(statement.commissionMinor),
      euros(statement.teamShare?.amountMinor ?? 0),
      euros(statement.bonusesMinor),
      euros(-statement.penaltiesMinor),
      euros(statement.carryOversInMinor),
      euros(statement.adjustmentsMinor),
      euros(statement.totalMinor),
      euros(statement.carryOverOutMinor),
      // Shown positive, as on the statement: what the member still owed and the agency does not claim (ADR 0072 § 4).
      euros(-statement.writtenOffMinor),
      euros(statement.payableMinor),
      STATUS[statement.status],
      '',
    ]);
  }
  return `${rows.map((row) => row.map(cell).join(';')).join('\r\n')}\r\n`;
}

/**
 * Paie's address: the period Quinzaine shows when one was chosen, from Relevés or its arrows, and the member whose
 * statement opens on it, from his record in Équipe (EQ-11).
 */
export interface PaySearch {
  readonly quinzaine?: PayPeriod;
  readonly membre?: string;
}

/** Anything else in the address is ignored: a broken link opens the period to validate, or the one under way. */
export function parsePaySearch(search: Record<string, unknown>): PaySearch {
  const parsed = PayPeriodSchema.safeParse(search['quinzaine']);
  return { ...(parsed.success ? { quinzaine: parsed.data } : {}), ...memberOf(search) };
}

/**
 * The period Quinzaine opens on: the oldest of the first page that has ended with something left to do — a statement
 * to validate, or for the owner money still to send — since periods close in order (ADR 0032); otherwise the one
 * under way.
 */
export function periodToOpen(
  summaries: readonly Pick<
    PayPeriodSummary,
    'window' | 'ended' | 'statements' | 'payableMinor' | 'paidMinor'
  >[],
  current: PayPeriod,
  paying: boolean,
): PayPeriod {
  const waiting = summaries.filter(
    (summary) =>
      summary.ended && (summary.statements.draft > 0 || (paying && summary.payableMinor > summary.paidMinor)),
  );
  return waiting.at(-1)?.window.period ?? current;
}

/**
 * How old a rate may be on a period's last day for its closing to freeze it, as the server checks it
 * (`assertFreshRates`): a hint for the notice, the server's refusal stays the rule.
 */
const RATE_MAX_AGE_DAYS = 4;

/**
 * Whether the dollar's rate is missing to close `period`: it has ended, is not closed yet, counts sales in dollars,
 * and no rate read on its last day or the four before is known, from its drafts or from the latest the job read.
 */
export function rateMissing(period: PayrollPeriod, latest: ExchangeRate | null): boolean {
  if (!period.ended || period.closing !== null) return false;
  if (!period.statements.some((statement) => statement.lines.some((line) => line.currency !== 'EUR')))
    return false;
  const lastDay = payPeriodLastDay(period.period);
  const known = [
    ...period.statements.flatMap((statement) => statement.rules.exchangeRates),
    ...(latest === null ? [] : [latest]),
  ].filter((rate) => rate.day <= lastDay);
  const freshest = known.reduce<string | null>(
    (day, rate) => (day === null || rate.day > day ? rate.day : day),
    null,
  );
  return freshest === null || daysFrom(freshest, lastDay) > RATE_MAX_AGE_DAYS;
}

/**
 * The working days (Monday to Friday) strictly between the day of the last rate read and `today`: the rates that should
 * have come since and did not. Today's is not counted, it may come at 16 h.
 */
export function missedRateDays(lastRead: string, today: string): number {
  let missed = 0;
  for (let day = new Date(`${lastRead}T12:00:00Z`); ;) {
    day = new Date(day.getTime() + DAY_MS);
    if (day.toISOString().slice(0, 10) >= today) return missed;
    if (day.getUTCDay() !== 0 && day.getUTCDay() !== 6) missed += 1;
  }
}

/**
 * The rate is overdue after more than two working days without one, as the server says (`isRateOverdue`, payroll
 * domain, `exchange_rate_overdue`): the ECB may stay shut two working days in a row (Good Friday, Easter Monday).
 */
export const rateOverdue = (lastRead: string, today: string): boolean => missedRateDays(lastRead, today) > 2;

/** The refusals that concern the whole period: the validation of the others stops there, the notice says it. */
const PERIOD_REFUSALS: ReadonlySet<PayRefusalCode> = new Set<PayRefusalCode>([
  'pay_period_reports_pending_conflict',
  'pay_period_reports_unread_conflict',
  'pay_period_sales_unread_conflict',
  'pay_period_order_conflict',
  'pay_period_closed_conflict',
  'exchange_rate_missing_conflict',
  'commission_statement_open_conflict',
  'payroll_forbidden',
  'role_forbidden',
]);

/**
 * Whether a refusal stops a batch of validations: one of the period's, a server that does not answer, or the password
 * and the code to give again (EQ-15).
 */
export const stopsThePeriod = (refusal: PayRefusal): boolean =>
  refusal.kind !== 'refused' || PERIOD_REFUSALS.has(refusal.code);

/** The statements a reader may validate now, in the order given: drafts of an ended period, never their own. */
export const validatable = (period: Pick<PayrollPeriod, 'ended' | 'statements'>): CommissionStatement[] =>
  period.ended
    ? period.statements.filter((statement) => statement.status === 'draft' && statement.canValidate)
    : [];

/** One word for one entry, the other for several. */
const counted = (count: number, one: string, several: string): string => (count > 1 ? several : one);

/**
 * What a member's row says after their net, in the order the engine adds them up: their rate or team share, then each
 * amount the total holds besides the commission (tier, team goal, bonuses, penalty, carry-overs in, adjustments),
 * signed, so that the row adds up to its total (recette EQP-06). A statement is in euros.
 */
export function memberFacts(statement: CommissionStatement): string[] {
  const facts = [`commission ${percentText(statement.rules.commissionRateBps)}`];
  const signed = (minor: number): string => signedAmountText(minor, 'EUR');
  if (statement.teamShare !== null) facts.push(`part d’équipe ${percentText(statement.teamShare.bps)}`);
  const tierMinor = statement.tierBonus?.bonusMinor ?? 0;
  if (statement.tierBonus !== null) facts.push(`palier ${statement.tierBonus.label} ${signed(tierMinor)}`);
  if (statement.collectiveBonusMinor !== 0)
    facts.push(`objectif d’équipe ${signed(statement.collectiveBonusMinor)}`);
  // The engine's bonuses are the tier's, the team goal's and the ones written by hand: these last, apart.
  const manualMinor = statement.bonusesMinor - tierMinor - statement.collectiveBonusMinor;
  if (manualMinor !== 0)
    facts.push(
      `${counted(statement.bonuses.filter((bonus) => bonus.cancellation === null).length, 'prime', 'primes')} ${signed(manualMinor)}`,
    );
  if (statement.penaltiesMinor > 0) facts.push(`malus ${signed(-statement.penaltiesMinor)}`);
  if (statement.carryOversInMinor !== 0)
    facts.push(
      `${counted(statement.carryOversIn.length, 'report reçu', 'reports reçus')} ${signed(statement.carryOversInMinor)}`,
    );
  if (statement.adjustmentsMinor !== 0)
    facts.push(
      `${counted(statement.adjustments.length, 'ajustement', 'ajustements')} ${signed(statement.adjustmentsMinor)}`,
    );
  return facts;
}

/**
 * What a statement holds besides its commission, on one line (« prime +30,00 € · malus −5,00 € »), each amount kept
 * with its word by a non-breaking space; null when it holds nothing else (recette CHT-02).
 */
export function besidesLine(statement: CommissionStatement): string | null {
  const facts = memberFacts(statement).slice(1);
  return facts.length === 0
    ? null
    : facts.map((fact) => fact.replaceAll(/ (?=[+−-])/gu, '\u00a0')).join(' · ');
}

/**
 * Said after a positive carry-over that is the second in a row, or nothing: the next period pays that amount, under
 * the minimum too, so that the invoice it waits for is paid before its due date (ADR 0038). In the mood of the
 * sentence before: done once validated, certain once the period has ended, conditional while it runs.
 */
function secondCarry(statement: CommissionStatement, ended: boolean): string {
  if (statement.carryOverOutMinor <= 0) return '';
  if (carryOverRank(statement.carryOversIn, statement.carryOverOutMinor) !== CARRY_OVER_RANK_MAX) return '';
  if (statement.status !== 'draft')
    return ' Deuxième report de suite\u00a0: la quinzaine suivante versera ce montant, même sous le minimum.';
  return ended
    ? ' Ce sera le deuxième report de suite\u00a0: la quinzaine suivante versera ce montant, même sous le minimum.'
    : ' Ce serait le deuxième report de suite\u00a0: la quinzaine suivante verserait ce montant, même sous le minimum.';
}

/**
 * Why a total under the minimum is paid, or `null`: the amount coming in was carried twice in a row already (ADR
 * 0038). Without this sentence, a payment under the minimum would read as a mistake. A member's final statement pays
 * everything because they leave (EQ-14), not for this reason: it gets none. Before its validation the payment is
 * certain all the same (over the minimum, it is paid anyway), hence the future.
 */
function paidAfterTwoCarries(statement: CommissionStatement, ended: boolean): string | null {
  const { totalMinor, rules } = statement;
  if (rules.final || totalMinor <= 0 || totalMinor >= rules.minimumPayoutMinor) return null;
  if (positiveCarryRankIn(statement.carryOversIn) < CARRY_OVER_RANK_MAX) return null;
  const draft = statement.status === 'draft';
  const soFar = draft && !ended ? ' à ce jour' : '';
  return `Sous le minimum de ${amountText(rules.minimumPayoutMinor, 'EUR')}${soFar}, mais le montant qui entre a déjà été reporté deux fois\u00a0: la quinzaine ${draft ? 'versera' : 'verse'} tout quand même, pour que la facture qui attend soit payée avant son échéance.`;
}

/**
 * A final statement under zero (ADR 0072 § 4): what is still owed to the agency is written off, never carried. Done
 * once validated, what would happen before — so far while the period runs, at its validation once it has ended.
 */
function writtenOffLine(statement: CommissionStatement, ended: boolean): string {
  const owed = amountText(-statement.writtenOffMinor, 'EUR');
  if (statement.status !== 'draft')
    return `Relevé final sous zéro : les ${owed} encore dus à l’agence sont abandonnés («\u00a0Solde abandonné\u00a0»), rien n’est reporté.`;
  return ended
    ? `Relevé final sous zéro : les ${owed} encore dus à l’agence seront abandonnés une fois le relevé validé, rien ne sera reporté.`
    : `Relevé final sous zéro à ce jour : si la quinzaine finit ainsi, les ${owed} encore dus à l’agence seraient abandonnés.`;
}

/**
 * The sentence of a statement that carries its total over, or pays it under the minimum after two carry-overs, or
 * `null`: said as done once validated, as what would happen before — so far while the period runs, at its validation
 * once it has ended.
 */
export function carryLine(statement: CommissionStatement, ended: boolean): string | null {
  if (statement.writtenOffMinor !== 0) return writtenOffLine(statement, ended);
  if (statement.carryOverOutMinor === 0) return paidAfterTwoCarries(statement, ended);
  const second = secondCarry(statement, ended);
  if (statement.status === 'draft') {
    const soFar = ended ? '' : ' à ce jour';
    const when = ended
      ? 'iront sur la quinzaine suivante une fois le relevé validé'
      : 'iraient sur la quinzaine suivante, si la quinzaine finit ainsi';
    return statement.totalMinor < 0
      ? `Total sous zéro${soFar} : ${signedAmountText(statement.carryOverOutMinor, 'EUR')} ${when}.`
      : `Sous le minimum de ${amountText(statement.rules.minimumPayoutMinor, 'EUR')}${soFar}\u00a0: ${amountText(statement.carryOverOutMinor, 'EUR')} ${when}.${second}`;
  }
  if (statement.totalMinor < 0)
    return `Total sous zéro : ${signedAmountText(statement.carryOverOutMinor, 'EUR')} reportés sur la quinzaine suivante.`;
  return `Sous le minimum de ${amountText(statement.rules.minimumPayoutMinor, 'EUR')}\u00a0: ${amountText(statement.carryOverOutMinor, 'EUR')} reportés sur la quinzaine suivante.${second}`;
}

/** One part of a split: a name, its net, and its share of the whole in basis points. */
export interface Share {
  readonly name: string;
  readonly minor: number;
  readonly bps: number;
}

/** The parts a split shows at most, as many as it has colours (docs/design, « Couleur »): past them, « Autres ». */
export const SPLIT_PARTS = 4;

/**
 * A period's net split by `keyOf` (a creator, a platform), the largest first, at most `SPLIT_PARTS` parts, the
 * smallest gathered in « Autres »; nothing when there is no net.
 */
export function salesSplit(
  statements: readonly CommissionStatement[],
  keyOf: (line: CommissionStatementLine) => string,
): Share[] {
  const sums = new Map<string, number>();
  for (const line of statements.flatMap((statement) => statement.lines))
    sums.set(keyOf(line), (sums.get(keyOf(line)) ?? 0) + line.netMinor);
  const total = [...sums.values()].reduce((sum, minor) => sum + Math.max(minor, 0), 0);
  if (total <= 0) return [];
  const shares = [...sums]
    .filter(([, minor]) => minor > 0)
    .map(([name, minor]) => ({ name, minor, bps: Math.round((minor * 10_000) / total) }))
    .toSorted((a, b) => b.minor - a.minor || a.name.localeCompare(b.name, 'fr'));
  if (shares.length <= SPLIT_PARTS) return shares;
  const rest = shares.slice(SPLIT_PARTS - 1);
  const minor = rest.reduce((sum, share) => sum + share.minor, 0);
  return [
    ...shares.slice(0, SPLIT_PARTS - 1),
    { name: 'Autres', minor, bps: Math.round((minor * 10_000) / total) },
  ];
}

/** The highest tier a reached share gives, or `null`. */
export function tierAt(tiers: readonly CollectiveTier[], reachedBps: number): CollectiveTier | null {
  return tiers.reduce<CollectiveTier | null>(
    (best, tier) =>
      tier.reachedBps <= reachedBps && (best === null || tier.reachedBps > best.reachedBps) ? tier : best,
    null,
  );
}

/** The span of a goal's gauge: past its highest tier, so the last tier is never at the very end. */
export const goalSpanBps = (goal: Pick<CollectiveGoal, 'tiers'>): number =>
  Math.max(13_000, ...goal.tiers.map((tier) => tier.reachedBps + 2_000));

/** A share of the gauge's span, in percent for CSS, capped at its end. */
export const gaugePercent = (bps: number, spanBps: number): number =>
  Math.round(Math.min(Math.max(bps / spanBps, 0), 1) * 1_000) / 10;

/** « 3f9c…a41e »: a statement's fingerprint, short. */
export const shortHash = (hash: string): string => `${hash.slice(0, 4)}…${hash.slice(-4)}`;

/** What an entry of Primes et malus is, in the screens' words: never « sanction ». */
export type EntryKind = 'bonus' | 'fixed' | 'percent' | 'adjustment';
export const ENTRY_KIND_LABELS: Readonly<Record<EntryKind, string>> = {
  bonus: 'Prime',
  fixed: 'Malus',
  percent: 'Malus en pourcentage',
  adjustment: 'Ajustement',
};

/** An entry of a period as Primes et malus lists it, whatever its kind. */
export interface EntryRow {
  readonly id: string;
  readonly kind: EntryKind;
  readonly memberId: string;
  /** Its amount with its sign: « +30,00 € », « −15,00 € », « −10 % ». */
  readonly amount: string;
  /** The same in cents; `null` for a penalty in percent, which weighs what the statement makes of it. */
  readonly minor: number | null;
  readonly reason: string;
  readonly createdBy: string | null;
  readonly createdAt: string;
  /** Struck through: it does not count in this period (cancelled, or a penalty cancelled from here or before). */
  readonly struck: boolean;
  readonly cancellation: {
    readonly at: string;
    readonly by: string | null;
    /** A penalty's: the first period it stopped counting in. */
    readonly from: PayPeriod | null;
  } | null;
  /** A penalty over several periods: its first and last. */
  readonly span: { readonly from: PayPeriod; readonly to: PayPeriod } | null;
  /** The statement an adjustment corrects. */
  readonly corrects: string | null;
  /** A bonus or a penalty nobody cancelled: it may be, while a period it counts in is open. */
  readonly cancellable: boolean;
}

/**
 * What a period's entries add up to as they were typed, cancelled ones aside: « +15,00 € au total »; how many they
 * are when one is a percentage, whose euros only its statement knows; `null` without any left.
 */
export function entriesTotal(rows: readonly EntryRow[]): string | null {
  const counted = rows.filter((row) => !row.struck);
  if (counted.length === 0) return null;
  if (counted.some((row) => row.minor === null))
    return `${String(counted.length)} saisie${counted.length > 1 ? 's' : ''}`;
  return `${signedAmountText(
    counted.reduce((sum, row) => sum + (row.minor ?? 0), 0),
    'EUR',
  )} au total`;
}

/** A period's entries as one list, the newest first, as the server gives each kind. */
export function entryRows(entries: PayrollEntries): EntryRow[] {
  const bonuses = entries.bonuses.map((bonus): EntryRow => ({
    id: bonus.id,
    kind: 'bonus',
    memberId: bonus.memberId,
    amount: signedAmountText(bonus.amountMinor, 'EUR'),
    minor: bonus.amountMinor,
    reason: bonus.reason,
    createdBy: bonus.createdBy,
    createdAt: bonus.createdAt,
    struck: bonus.cancellation !== null,
    cancellation:
      bonus.cancellation === null
        ? null
        : { at: bonus.cancellation.cancelledAt, by: bonus.cancellation.cancelledBy, from: null },
    span: null,
    corrects: null,
    cancellable: bonus.cancellation === null,
  }));
  const penalties = entries.penalties.map((penalty): EntryRow => ({
    id: penalty.id,
    kind: penalty.amount.kind,
    memberId: penalty.memberId,
    amount:
      penalty.amount.kind === 'fixed'
        ? signedAmountText(-penalty.amount.amountMinor, 'EUR')
        : signedPercentText(-penalty.amount.bps),
    minor: penalty.amount.kind === 'fixed' ? -penalty.amount.amountMinor : null,
    reason: penalty.reason,
    createdBy: penalty.createdBy,
    createdAt: penalty.createdAt,
    struck: !penaltyApplies(penalty, entries.period),
    cancellation:
      penalty.cancellation === null
        ? null
        : {
            at: penalty.cancellation.cancelledAt,
            by: penalty.cancellation.cancelledBy,
            from: penalty.cancellation.cancelledFrom,
          },
    span: penalty.fromPeriod === penalty.toPeriod ? null : { from: penalty.fromPeriod, to: penalty.toPeriod },
    corrects: null,
    cancellable: penalty.cancellation === null,
  }));
  const adjustments = entries.adjustments.map((adjustment): EntryRow => ({
    id: adjustment.id,
    kind: 'adjustment',
    memberId: adjustment.memberId,
    amount: signedAmountText(adjustment.amountMinor, 'EUR'),
    minor: adjustment.amountMinor,
    reason: adjustment.reason,
    createdBy: adjustment.createdBy,
    createdAt: adjustment.createdAt,
    struck: false,
    cancellation: null,
    span: null,
    corrects: adjustment.correctsStatementId,
    cancellable: false,
  }));
  return [...bonuses, ...penalties, ...adjustments].toSorted((a, b) =>
    a.createdAt === b.createdAt ? b.id.localeCompare(a.id) : b.createdAt.localeCompare(a.createdAt),
  );
}

/**
 * What a penalty really takes in the period, read in the member's statement of it: « de son net, soit −100,00 € » for
 * a percent, « retenu −23,34 € (plafonné) » when the cap let less through. A statement sums its penalties: an amount
 * is said for one only when it is the statement's only penalty; `null` when there is nothing more to say.
 */
export function penaltyTaken(
  row: Pick<EntryRow, 'id' | 'kind' | 'struck'>,
  statement:
    | {
        readonly penalties: readonly { readonly id: string }[];
        readonly penaltiesMinor: number;
        readonly penaltiesRequestedMinor: number;
      }
    | undefined,
): string | null {
  if ((row.kind !== 'fixed' && row.kind !== 'percent') || row.struck) return null;
  const only = statement?.penalties.length === 1 && statement.penalties[0]?.id === row.id;
  const parts: string[] = [];
  if (row.kind === 'percent')
    parts.push(
      only ? `de son net, soit ${signedAmountText(-statement.penaltiesRequestedMinor, 'EUR')}` : 'de son net',
    );
  if (statement !== undefined && statement.penaltiesMinor < statement.penaltiesRequestedMinor)
    parts.push(
      only
        ? `retenu ${signedAmountText(-statement.penaltiesMinor, 'EUR')} (plafonné)`
        : `malus plafonnés : ${signedAmountText(-statement.penaltiesMinor, 'EUR')} retenus en tout`,
    );
  return parts.length === 0 ? null : parts.join(' · ');
}

/** « 1er nov. », « 15 déc. »: a day of a span of periods. */
export function dayShortMonth(day: string): string {
  return withFirstOfMonth(DAY_SHORT_MONTH.formatToParts(new Date(`${day}T12:00:00Z`)));
}

/** The periods from `from` to `to`, both included. */
export function periodsBetween(from: PayPeriod, to: PayPeriod): PayPeriod[] {
  const periods: PayPeriod[] = [];
  for (let period = from; period <= to; period = followingPeriod(period)) periods.push(period);
  return periods;
}

/** « sur 3 quinzaines, du 1er nov. au 15 déc. »: a penalty over several periods. */
export const spanText = (span: { readonly from: PayPeriod; readonly to: PayPeriod }): string =>
  `sur ${String(periodsBetween(span.from, span.to).length)} quinzaines, du ${dayShortMonth(span.from)} au ${dayShortMonth(payPeriodLastDay(span.to))}`;

/**
 * Who made an entry and when, or who cancelled it: « par Charles le lun. 9 nov. », « annulé par Charles le … ». A prime
 * is feminine (« annulée par », « elle compte encore ici »), a malus or an adjustment masculine (recette MAN-06).
 */
export function entryByText(
  row: Pick<EntryRow, 'kind' | 'createdBy' | 'createdAt' | 'cancellation'>,
  period: PayPeriod,
  who: (userId: string) => string,
  timeZone: string,
): string {
  const by = (userId: string | null): string => (userId === null ? '' : ` par ${who(userId)}`);
  const made = `${by(row.createdBy).trim()} le ${dayAt(row.createdAt, timeZone)}`;
  const { cancellation } = row;
  if (cancellation === null) return made;
  const feminine = row.kind === 'bonus';
  const cancelled = `${feminine ? 'annulée' : 'annulé'}${by(cancellation.by)} le ${dayAt(cancellation.at, timeZone)}`;
  if (cancellation.from !== null && cancellation.from > period)
    return `${made} · ${cancelled}, à partir de la quinzaine ${periodLine(cancellation.from)} : ${feminine ? 'elle' : 'il'} compte encore ici`;
  return cancelled;
}

/**
 * The periods `GET /v1/payroll/periods` says hold drafts before the team's first open one: where a member's next
 * statement to validate may be. The rest of the first page is enough: periods close in order (ADR 0032).
 */
export function draftPeriodsBefore(
  summaries: readonly Pick<PayPeriodSummary, 'window' | 'closedAt' | 'statements'>[],
  current: PayPeriod,
): { readonly teamFirstOpen: PayPeriod; readonly drafts: readonly PayPeriod[] } {
  const lastClosed = summaries.find((summary) => summary.closedAt !== null)?.window.period ?? null;
  const teamFirstOpen = lastClosed === null ? current : followingPeriod(lastClosed);
  const drafts = summaries
    .filter((summary) => summary.statements.draft > 0 && summary.window.period < teamFirstOpen)
    .map((summary) => summary.window.period)
    .toSorted();
  return { teamFirstOpen, drafts };
}

/**
 * The member's first period open to an entry, as the server chooses it for an adjustment (`adjustmentPeriod`): their
 * earliest draft before the team's first open period, or else that one; never before they joined, nor at or before
 * `after` (a statement of theirs already validated). `undefined` while a period it needs is still being read.
 */
export function firstOpenPeriod({
  memberId,
  joinedOn,
  after,
  teamFirstOpen,
  drafts,
  read,
}: {
  memberId: string;
  joinedOn: string;
  after: PayPeriod | null;
  teamFirstOpen: PayPeriod;
  drafts: readonly PayPeriod[];
  read: (period: PayPeriod) => Pick<PayrollPeriod, 'statements'> | undefined;
}): PayPeriod | undefined {
  let found = teamFirstOpen;
  for (const period of drafts) {
    if (after !== null && period <= after) continue;
    const data = read(period);
    if (data === undefined) return undefined;
    if (data.statements.some((one) => one.memberId === memberId && one.status === 'draft')) {
      found = period;
      break;
    }
  }
  const floors = [payPeriodOfDay(joinedOn), ...(after === null ? [] : [followingPeriod(after)])];
  return floors.reduce((latest, floor) => (floor > latest ? floor : latest), found);
}

/** A target typed in euros: up to the ceiling of a goal or a tier, not the slip guard of an entry. */
export const parseTarget = (text: string): number | null => parseAmount(text, false, PAY_TARGET_MAX_MINOR);

/** A goal's tiers in their order, the lowest first. */
export const goalTiersInOrder = (tiers: readonly CollectiveTier[]): CollectiveTier[] =>
  tiers.toSorted((a, b) => a.reachedBps - b.reachedBps);

/** Individual tiers in their order, the lowest threshold first. */
export const bonusTiersInOrder = (tiers: readonly BonusTier[]): BonusTier[] =>
  tiers.toSorted((a, b) => a.thresholdMinor - b.thresholdMinor);

const WHOLE_EUROS = new Intl.NumberFormat('fr-FR', {
  style: 'currency',
  currency: 'EUR',
  signDisplay: 'exceptZero',
  maximumFractionDigits: 0,
});

/** « +10 € », « +12,50 € »: a tier's bonus under the gauge, without cents when it has none. */
export const tickAmountText = (minor: number): string =>
  minor % 100 === 0 ? WHOLE_EUROS.format(minor / 100).replace('-', '−') : signedAmountText(minor, 'EUR');

/** A period as its member reads it in Commissions: their words, never the agency's « à valider ». */
export function memberPhaseChip(summary: Omit<PayPeriodSummary, 'window'>): PayChip {
  if (summary.blocked !== null) return { label: 'Plus à jour', tone: 'warn' };
  switch (phaseOf(summary)) {
    case 'running':
      return { label: 'En cours', tone: 'neutral' };
    case 'to_validate':
      return { label: 'En validation', tone: 'wait' };
    case 'to_pay':
      // Validated, the money not sent yet: the tone of waiting, as on Quinzaine's rows (statementStage).
      return { label: 'Validé', tone: 'wait' };
    case 'paid':
      // Validated with nothing to send: the total went on the next period.
      return summary.paidMinor === 0 && summary.statements.carried > 0
        ? { label: 'Reporté', tone: 'warn' }
        : { label: 'Payé', tone: 'ok' };
  }
}

/** The one amount of a period in « Mes relevés »: what was paid, or what is still to come. */
export function memberPeriodAmount(summary: Omit<PayPeriodSummary, 'window'>): {
  minor: number;
  what: string;
} {
  if (summary.blocked !== null)
    return { minor: summary.payableMinor - summary.paidMinor, what: 'au dernier calcul' };
  switch (phaseOf(summary)) {
    case 'running':
      return { minor: summary.payableMinor, what: 'à ce jour' };
    case 'to_validate':
      // Not validated yet, so not owed: what the period would pay, as Quinzaine says it (« à verser une fois validé »).
      return {
        minor: summary.payableMinor - summary.validatedPayableMinor,
        what: 'à toucher une fois validé',
      };
    case 'to_pay':
      return { minor: summary.validatedPayableMinor - summary.paidMinor, what: 'à toucher' };
    case 'paid':
      return { minor: summary.paidMinor, what: 'touché' };
  }
}

/**
 * The period Commissions opens on: the oldest that has ended with money still to come, then the one under way once
 * it has a statement, else the last one ended, paid, so that a new period starts on what the last one brought.
 */
export function heroPeriodOf(
  summaries: readonly Pick<
    PayPeriodSummary,
    'window' | 'ended' | 'statements' | 'payableMinor' | 'paidMinor'
  >[],
  current: PayPeriod,
): PayPeriod {
  const waiting = periodToOpen(summaries, current, true);
  if (waiting !== current || summaries.some((summary) => summary.window.period === current)) return waiting;
  return summaries.find((summary) => summary.ended)?.window.period ?? current;
}

/** What a member's statement says of itself: its stage beside the chip, what the amount is, and how it came. */
export interface MyStatementWords {
  readonly since: string;
  readonly label: string;
  /**
   * The amount under the label: what is paid, or, in a period under way that the minimum or a loss would carry over,
   * what was earned so far, as the row of « Mes relevés » says it (recette 04/12, L03-20).
   */
  readonly amountMinor: number;
  /** What the money path calls the amount paid at its end: the label, but for a period under way carried over. */
  readonly payLabel?: string;
  readonly notes: readonly string[];
  /** A validated transfer that waits, and why (recette EQP-04); `null` when nothing stops it. */
  readonly hold: MyPayoutHold | null;
}

/**
 * How a statement was paid, as a sentence goes on: « Payé le 17 novembre par WorldRemit » (a closed list,
 * `PAYMENT_METHODS`: the chatters are paid by WorldRemit only).
 */
export const PAID_BY: Readonly<Record<PaymentMethod, string>> = {
  worldremit: ' par WorldRemit',
};

/**
 * The words around a member's own statement: computed, being validated, validated or paid, in the second person and
 * in the past once paid. A date of payment to come only once validated, from the delay the owner announced, and on a
 * condition (recette CH-03): « Versé vers le … si ton dossier est complet ».
 */
export function myStatementWords(
  statement: CommissionStatement,
  ended: boolean,
  now: Date,
  /** PAIE-32: the usual delay the owner announced, `null` when none. */
  payoutDelayBusinessDays: number | null = null,
): MyStatementWords {
  const zone = statement.window.timeZone;
  const delay =
    payoutDelayBusinessDays === null
      ? null
      : `En général, le versement part ${payoutDelayText(payoutDelayBusinessDays)}.`;
  const carry = myCarryLine(statement, ended);
  const withCarry = (notes: string[]): string[] => (carry === null ? notes : [...notes, carry]);
  const { payment } = statement;
  if (payment !== null)
    return {
      since: `le ${dayMonthText(payment.paidOn)}`,
      label: 'Ce que tu as touché',
      amountMinor: statement.payableMinor,
      notes: withCarry([
        `Payé le ${longDay(payment.paidOn)}${PAID_BY[payment.method]}${payment.reference === null ? '' : `, référence ${payment.reference}`}.`,
      ]),
      hold: null,
    };
  if (statement.validatedAt !== null) {
    // A transfer that waits never reads « Le versement suit » (recette EQP-04): the hold says why, and what is left.
    const hold =
      statement.payableMinor === 0 || statement.payoutBlock === null
        ? null
        : myPayoutHold(statement.payoutBlock, statement.notIssuedReason);
    return {
      since: `le ${dayAt(statement.validatedAt, zone)}`,
      label: statement.payableMinor === 0 ? 'Ce que tu touches' : 'Ce que tu vas toucher',
      amountMinor: statement.payableMinor,
      notes: withCarry([
        statement.payableMinor === 0 || hold !== null
          ? `Validé le ${momentAt(statement.validatedAt, zone)}.`
          : `Validé le ${momentAt(statement.validatedAt, zone)}. ${
              payoutDelayBusinessDays === null
                ? 'Le versement suit.'
                : `Versé vers le ${longDay(
                    afterBusinessDays(dayOf(statement.validatedAt, zone), payoutDelayBusinessDays),
                  )} si ton dossier est complet.`
            }`,
      ]),
      hold,
    };
  }
  const computed = computedText(statement.computedAt, zone, now);
  const basis = basisWords(statement.lines);
  if (!ended)
    return {
      since: `validation par l’agence à partir du ${dayMonthText(opensOn(statement.window))}`,
      ...(statement.carryOverOutMinor === 0
        ? { label: 'Ce que tu touches à ce jour', amountMinor: statement.payableMinor }
        : {
            label: 'Gagné à ce jour',
            amountMinor: statement.totalMinor,
            payLabel: 'Ce que tu touches à ce jour',
          }),
      notes: withCarry([
        `Calculé ${computed} sur ${basis}. ${delay ?? 'Le versement suit la validation de la quinzaine.'}`,
      ]),
      hold: null,
    };
  return {
    since: `depuis le ${dayMonthText(opensOn(statement.window))}`,
    label: 'Ce que tu vas toucher',
    amountMinor: statement.payableMinor,
    notes: withCarry([
      `Calculé ${computed} sur ${basis}. L’agence valide, puis le versement suit${
        payoutDelayBusinessDays === null ? '' : `, en général ${payoutDelayText(payoutDelayBusinessDays)}`
      }.`,
    ]),
    hold: null,
  };
}

/**
 * What a member's statement is computed on, as the member reads it: their validated reports, the sales the platform
 * gave on its net (CRM-03), or both in a period an account changed base.
 */
function basisWords(lines: readonly Pick<CommissionStatementLine, 'base'>[]): string {
  const onNet = lines.some((line) => line.base === 'platform_net');
  if (!onNet) return 'tes rapports validés';
  return lines.some((line) => line.base === 'gross_chain')
    ? 'tes rapports validés et tes ventes lues'
    : 'tes ventes lues';
}

/**
 * How a member's commission grows through a period without tier nor goal, by what it is computed on: report after
 * report on validated reports, sale after sale on the sales read, both when an account changed base (recette CHT-14).
 * Nothing when the member has no statement yet: the base is not known.
 */
export function growthWords(lines: readonly Pick<CommissionStatementLine, 'base'>[]): string | null {
  const onNet = lines.some((line) => line.base === 'platform_net');
  const onReports = lines.some((line) => line.base === 'gross_chain');
  if (onNet && onReports) return 'vente après vente et rapport après rapport';
  if (onNet) return 'vente après vente';
  return onReports ? 'rapport après rapport' : null;
}

/** A member's carry-over, said as what it is while the period runs: what would go on the next one if it ended now. */
function myCarryLine(statement: CommissionStatement, ended: boolean): string | null {
  if (ended || statement.carryOverOutMinor === 0) return carryLine(statement, ended);
  if (statement.totalMinor < 0)
    return `Ton total est sous zéro à ce jour : si la quinzaine finit ainsi, ${signedAmountText(statement.carryOverOutMinor, 'EUR')} iront sur la suivante.`;
  return `Sous le minimum de ${amountText(statement.rules.minimumPayoutMinor, 'EUR')} à ce jour\u00a0: si la quinzaine finit ainsi, ${amountText(statement.carryOverOutMinor, 'EUR')} iront sur la suivante.${secondCarry(statement, ended)}`;
}

/** Where a net stands among the tiers: the highest reached, its threshold included, and the next one. */
export function tierProgress(
  netMinor: number,
  tiers: readonly BonusTier[],
): { readonly reached: BonusTier | null; readonly next: BonusTier | null } {
  const ordered = bonusTiersInOrder(tiers);
  return {
    reached: ordered.findLast((tier) => tier.thresholdMinor <= netMinor) ?? null,
    next: ordered.find((tier) => tier.thresholdMinor > netMinor) ?? null,
  };
}

/** The account that brings a statement the most net: the one its member's sales go through the most. */
export const mainLine = (lines: readonly CommissionStatementLine[]): CommissionStatementLine | null =>
  lines.reduce<CommissionStatementLine | null>(
    (best, line) => (best === null || line.netMinor > best.netMinor ? line : best),
    null,
  );

/**
 * The sales, in the account's currency, that bring `netMinor` more of net on `line`'s account: back through the
 * platform's fee, the VAT and the rate, rounded up to the unit. A guide for the member, never a figure pay uses.
 */
export function salesFor(
  netMinor: number,
  line: Pick<CommissionStatementLine, 'vatBps' | 'platformFeeBps' | 'rateMicros'>,
): number {
  const keep = 10_000 - line.platformFeeBps;
  if (netMinor <= 0 || keep <= 0) return 0;
  const euros = (netMinor * (10_000 + line.vatBps)) / keep;
  return Math.ceil((euros * 1_000_000) / line.rateMicros / 100) * 100;
}

/** « 330 € », « 1 234,50 € »: an amount without its cents when it has none. */
export const roundAmountText = (minor: number, currency: Currency): string =>
  minor % 100 === 0 ? amountText(minor, currency).replace(/,00(?=\s)/u, '') : amountText(minor, currency);

/**
 * The periods a team rule (tiers, the payout minimum) may start with (PAIE-22): not begun on `today` in the agency's
 * zone, today's own only on its first day, as a commission rate; `count` of them in order.
 */
export function rulePeriods(today: string, count: number): PayPeriod[] {
  const current = payPeriodOfDay(today);
  const periods: PayPeriod[] = [];
  for (
    let one = payPeriodNotBegun(current, today) ? current : nextPayPeriod(current);
    periods.length < count;
    one = nextPayPeriod(one)
  )
    periods.push(one);
  return periods;
}

/** The day `count` business days after `day` (Monday to Friday; public holidays are not known here). */
export function afterBusinessDays(day: string, count: number): string {
  let at = day;
  let left = count;
  while (left > 0) {
    at = addDays(at, 1);
    if (weekdayOf(at) <= 5) left -= 1;
  }
  return at;
}

/** « 3 jours ouvrés après la validation » (PAIE-32): the delay the owner announced, in words. */
export function payoutDelayText(businessDays: number): string {
  return `${String(businessDays)} jour${businessDays > 1 ? 's' : ''} ouvré${businessDays > 1 ? 's' : ''} après la validation`;
}
