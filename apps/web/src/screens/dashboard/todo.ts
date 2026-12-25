import {
  DEPARTURE_REVEAL_ALERT_HOURS,
  payRulesFor,
  type AccountPayRulesList,
  type AiSession,
  type CreatorAgencyRateList,
  type CreatorId,
  type CustomOrderView,
  type LeaveRequestList,
  type MemberDeparture,
  type OnDuty,
  type PreparedScriptView,
  type ReleaseId,
  type SalesFeedStatus,
  type ShiftReport,
} from '@impera/contracts';

import { frNumber } from './agency/view';
import type { BackupBanner } from './backups';
import type { PaperworkLine } from './paperwork';

import { awaitsCamTime, isArrived, leftToAskMinor, pieceOf } from '@/creators/custom-orders/model';
import { euros } from '@/creators/custom-prices/model';
import { sharesOffRate } from '@/creators/rate/model';
import { lateForReveal, REVEAL_WAIT_HOURS, revealState } from '@/creators/scripts/prepared/creation';
import type { CreatorSheet } from '@/creators/search';
import { awaitsDecision, gapWaits, hasGap, vatText } from '@/reports/model';
import { lateCheckIn, lateWords, leaveDaysLine } from '@/scheduling/model';
import { platformName } from '@/scheduling/model';
import { dayOf } from '@/scheduling/time';
import { vatGapOf } from '@/settings/pay/PayRulesSection';
import { firstPayoutSummary, gapCount, type FirstPayoutGaps } from '@/setup/first-payout';

/**
 * « À faire » on the Dashboard of the owner and of an active manager (pilotage 12/11, W3): what waits on the reader,
 * one line each, the most pressing first. Red is the one urgency (an invoice past due, a paid cam without its hour), amber a warning (a copy
 * missing, a due date close, a contest or a gap to decide), the rest is plain. Counted from what the server computed,
 * never from a clock of the screen. No line, no card.
 */

export type TodoTone = 'danger' | 'warn' | 'neutral';

/** Where a line is settled; a line of documents leads to each member's file instead. */
export type TodoTarget =
  | '/paie/factures'
  | '/paie/quinzaine'
  | '/equipe/rapports'
  | '/equipe/planning'
  | '/reglages/sauvegardes'
  | '/reglages/ventes'
  | '/reglages/regles-de-paie'
  | '/aide/reveal'
  | '/creatrices'
  | '/sorties/$releaseId';

export interface TodoItem {
  readonly key: string;
  readonly tone: TodoTone;
  readonly title: string;
  /** What it holds back, under the title; empty for a line that says it all. */
  readonly detail: readonly string[];
  readonly to: TodoTarget | null;
  /** The screen it belongs to, said beside the line: « Factures », « Rapports ». */
  readonly where: string;
  /** The members whose documents wait, each opening his file. */
  readonly members: readonly { readonly memberId: string; readonly name: string }[];
  readonly more: boolean;
  /** With `/creatrices`: whose sheet it opens (her Compte, where her percentage is set). */
  readonly creatorId?: CreatorId;
  /** With `creatorId`: the view of her sheet it opens; her percentage (`rate`) when absent. */
  readonly sheet?: CreatorSheet;
  /** With `sheet`: the day it opens on, for a sheet that has one. */
  readonly day?: string;
  /** With `/sorties/$releaseId`: which one. */
  readonly releaseId?: ReleaseId;
}

const plural = (count: number, one: string, many: string): string =>
  `${String(count)} ${count === 1 ? one : many}`;

const RANK: Readonly<Record<TodoTone, number>> = { danger: 0, warn: 1, neutral: 2 };

/**
 * The end-of-shift reports that wait on the agency (ADR 0073): the gaps the reader decides now (explained, or their
 * delay passed), the plain reports to validate, then the gaps still waiting for their member's explanation. A report
 * the automatic check validates is no one's to decide.
 */
export function reportItems(reports: readonly ShiftReport[], now: Date): TodoItem[] {
  const decide = reports.filter((report) => awaitsDecision(report, now));
  const gaps = decide.filter(hasGap).length;
  const plain = decide.length - gaps;
  const explaining = reports.filter(
    (report) => report.status === 'submitted' && report.canReview && gapWaits(report, now),
  ).length;
  const line = (key: string, tone: TodoTone, title: string): TodoItem => ({
    key,
    tone,
    title,
    detail: [],
    to: '/equipe/rapports',
    where: 'Rapports',
    members: [],
    more: false,
  });
  return [
    ...(gaps === 0 ? [] : [line('reports-gaps', 'warn', `${plural(gaps, 'écart', 'écarts')} à trancher`)]),
    ...(plain === 0
      ? []
      : [line('reports-plain', 'neutral', `${plural(plain, 'rapport', 'rapports')} à valider`)]),
    ...(explaining === 0
      ? []
      : [
          line(
            'reports-explaining',
            'neutral',
            explaining === 1
              ? '1 écart attend l’explication de son membre'
              : `${String(explaining)} écarts attendent l’explication de leur membre`,
          ),
        ]),
  ];
}

/**
 * « Avant ton premier versement » (recette PARC-01): one amber line while anything would hold a transfer back, the
 * agency's gaps under it, then who else has some; the whole list, each member's file one tap away, is on top of Paie.
 */
export function firstPayoutItem(gaps: FirstPayoutGaps | null): TodoItem | null {
  if (gaps === null) return null;
  const count = gapCount(gaps);
  const summary = firstPayoutSummary(gaps);
  if (summary === null) return null;
  return {
    key: 'first-payout',
    tone: 'warn',
    title: `Avant ton premier versement : ${plural(count, 'chose', 'choses')} à régler`,
    // The whole line leads to Paie, where each member opens his file: no link inside a link.
    detail: [summary],
    to: '/paie/quinzaine',
    where: 'Paie',
    members: [],
    more: false,
  };
}

/**
 * A planned member who has not taken his post (recette MAN-02), once the agency's delay of « chatteur pas là » has
 * passed (Réglages › Alertes, ADR 0094 § 1): one amber line each, leading to the planning, where it is said from the
 * first minute. None while the agency has set no delay: the signal is off.
 */
export function lateItems(onDuty: readonly OnDuty[], now: Date, delayMinutes: number | null): TodoItem[] {
  if (delayMinutes === null) return [];
  return onDuty.flatMap((one): TodoItem[] => {
    const late = lateCheckIn(one, now);
    if (late === null || late < delayMinutes * 60_000) return [];
    return [
      {
        key: `late-${one.shiftId}`,
        tone: 'warn',
        title: `${one.member.displayName} : ${lateWords(late)}`,
        detail: [],
        to: '/equipe/planning',
        where: 'Planning',
        members: [],
        more: false,
      },
    ];
  });
}

/**
 * A platform's sales read stopped (recette L08-D02): the platform refused the key, so no sale comes in, and pay's
 * figures stop with them. Red, the first line: nothing else on the screen would say it. Its sentence is the server's,
 * Réglages › Plateformes' own; the line leads there, where the key is connected again.
 */
export function salesFeedItems(
  stopped: readonly SalesFeedStatus[],
  nameOf: (platform: SalesFeedStatus['platform']) => string,
): TodoItem[] {
  return stopped.map((feed) => ({
    key: `sales-feed-${feed.platform}`,
    tone: 'danger',
    title: `Les ventes ${nameOf(feed.platform)} ne remontent plus`,
    detail: [feed.message],
    to: '/reglages/ventes',
    where: 'Plateformes',
    members: [],
    more: false,
  }));
}

/**
 * Lyah's platform sessions (audit métier, robustesse, 06/12): one line per account whose token is dead, in red (Lyah
 * answers nobody there), or will not last until the next day's reminder finds it (`endsSoon`, the server's),
 * in amber with the hours left. Each leads to « Reconnecter Reveal », whose steps end on the extension's
 * « Synchroniser ». An account whose expiry cannot be read says nothing until it dies.
 */
export function aiSessionItems(
  sessions: readonly AiSession[],
  now: Date,
  nameOf: (platform: AiSession['platform']) => string,
): TodoItem[] {
  return sessions.flatMap((session): TodoItem[] => {
    const left = session.expiresAt === null ? null : Date.parse(session.expiresAt) - now.getTime();
    const dead = session.state === 'expired' || (left !== null && left <= 0);
    if (!dead && !session.endsSoon) return [];
    const hours = left === null ? 0 : Math.max(1, Math.ceil(left / 3_600_000));
    return [
      {
        key: `ai-session-${session.platformAccountId}`,
        tone: dead ? 'danger' : 'warn',
        title: dead
          ? `Session ${nameOf(session.platform)} de Lyah pour ${session.creatorName} : expirée`
          : `Session ${nameOf(session.platform)} de Lyah pour ${session.creatorName} : expire dans ${plural(hours, 'h', 'h')}`,
        detail: [
          dead
            ? 'Lyah ne répond plus aux fans de ce compte : reconnecte-le, puis « Synchroniser » dans l’extension.'
            : 'Reconnecte-toi au compte de Lyah, puis « Synchroniser » dans l’extension avant qu’il expire.',
        ],
        to: '/aide/reveal',
        where: 'Reconnecter Reveal',
        members: [],
        more: false,
      },
    ];
  });
}

/**
 * Sales read but counted nowhere (audit UX P1, 06/12): a platform's model no creator is linked to keeps its sales aside
 * (ADR 0050 § 3), so the Dashboard says less than the platform. One amber line per platform, to Réglages › Plateformes.
 */
export function quarantineItems(
  feeds: readonly SalesFeedStatus[],
  nameOf: (platform: SalesFeedStatus['platform']) => string,
): TodoItem[] {
  return feeds
    .filter((feed) => feed.state === 'connected' && feed.quarantined > 0)
    .map((feed) => ({
      key: `sales-quarantine-${feed.platform}`,
      tone: 'warn',
      title:
        feed.quarantined > 1
          ? `${frNumber(feed.quarantined)} ventes ${nameOf(feed.platform)} ne comptent pas`
          : `1 vente ${nameOf(feed.platform)} ne compte pas`,
      detail: ['Un modèle n’est relié à aucune créatrice : relie-le, ses ventes entrent au chiffre.'],
      to: '/reglages/ventes',
      where: 'Plateformes',
      members: [],
      more: false,
    }));
}

const percent = (bps: number): string =>
  `${(bps / 100).toLocaleString('fr-FR', { maximumFractionDigits: 2 })} %`;

/**
 * A money gap the agency must settle (L01-16): an account whose rules say another VAT than the one its platform reads.
 * Pay follows the platform (Charles, 04/12); the line sends the owner to correct the rules: one amber line, naming the
 * account when it is alone, counting them when there are several.
 */
export function vatGapItems(list: AccountPayRulesList | undefined): TodoItem[] {
  if (list === undefined) return [];
  const gaps = list.accounts.flatMap((entry) => {
    const gap = vatGapOf(
      payRulesFor(entry.rules, list.currentPeriod),
      entry.account.platform,
      entry.observedVatBps,
    );
    return gap === null ? [] : [{ entry, gap, platform: platformName(entry.account.platform) }];
  });
  const [only] = gaps;
  if (only === undefined) return [];
  const common = {
    tone: 'warn',
    to: '/reglages/regles-de-paie',
    where: 'Règles de paie',
    members: [],
    more: false,
  } as const;
  if (gaps.length > 1) {
    // Several accounts: one line for them all (avis Design, #1156), so that money never takes the card's every place.
    const platforms = new Set(gaps.map((one) => one.platform));
    const platform = platforms.size === 1 ? only.platform : 'la plateforme';
    return [
      {
        ...common,
        key: 'vat',
        title: `TVA différente de ${platform} sur ${String(gaps.length)} comptes`,
        detail: ['La paie prend la TVA lue. Corrige tes règles pour qu’elles disent la même chose.'],
      },
    ];
  }
  return [
    {
      ...common,
      key: `vat-${only.entry.account.id}`,
      title: `TVA de ${only.entry.account.creatorName} : ${only.platform} lit ${vatText(only.gap.read)}, tes règles ${percent(only.gap.rules)}`,
      detail: [
        `La paie prend celle de ${only.platform}. Corrige tes règles pour qu’elles disent la même chose.`,
      ],
    },
  ];
}

/**
 * A fortnight whose read VAT rests on few sales (Charles, 04/12, L01-16): pay takes it all the same, the owner is told
 * before pay, under the sample he set in Réglages › Alertes (nothing said while he set none). One amber line, naming
 * the account when it is alone, counting them when there are several.
 */
export function vatSampleItems(list: AccountPayRulesList | undefined): TodoItem[] {
  const min = list?.vatMinSales ?? null;
  if (list === undefined || min === null) return [];
  const few = list.accounts.flatMap((entry) => {
    const sales = entry.fortnightSales;
    return sales !== null && sales > 0 && sales < min ? [{ entry, sales }] : [];
  });
  const [only] = few;
  if (only === undefined) return [];
  const common = {
    tone: 'warn',
    detail: ['La paie prend la TVA lue sur la quinzaine : vérifie-la avant la paie.'],
    to: '/reglages/regles-de-paie',
    where: 'Règles de paie',
    members: [],
    more: false,
  } as const;
  return few.length > 1
    ? [{ ...common, key: 'vat-sample', title: `TVA lue sur peu de ventes sur ${String(few.length)} comptes` }]
    : [
        {
          ...common,
          key: `vat-sample-${only.entry.account.id}`,
          title: `TVA de ${only.entry.account.creatorName} : ${String(only.sales)} vente${only.sales > 1 ? 's' : ''} lue${only.sales > 1 ? 's' : ''} sur la quinzaine`,
        },
      ];
}

/**
 * Her share at the platform apart from her percentage (L01-16, ADR 0054 § 6), as the server reads it: one amber line,
 * to her Compte where the percentage is set when she is alone, counting them to Créatrices when there are several.
 */
export function agencyShareItems(
  lists: readonly {
    readonly creatorId: CreatorId;
    readonly name: string;
    readonly list: CreatorAgencyRateList | undefined;
  }[],
): TodoItem[] {
  const off = lists.filter(({ list }) => list !== undefined && sharesOffRate(list).length > 0);
  const [only] = off;
  if (only === undefined) return [];
  const common = {
    tone: 'warn',
    detail: ['Vérifie le partage chez Reveal ou règle un nouveau pourcentage.'],
    to: '/creatrices',
    members: [],
    more: false,
  } as const;
  // Several creators: one line for them all (avis Design, #1156), to the list of Créatrices.
  return off.length > 1
    ? [
        {
          ...common,
          key: 'share',
          title: `Part de l’agence : écart avec Reveal sur ${String(off.length)} créatrices`,
          where: 'Créatrices',
        },
      ]
    : [
        {
          ...common,
          key: `share-${only.creatorId}`,
          title: `Part de l’agence de ${only.name} : écart avec Reveal sur 30 jours`,
          where: 'Sa fiche',
          creatorId: only.creatorId,
        },
      ];
}

/** « sans heure depuis 3 jours », in her days: since he paid, or since a cam he missed freed its hour. */
function untimedSince(since: string, zone: string, now: Date): string {
  const days = Math.round((Date.parse(dayOf(now, zone)) - Date.parse(dayOf(since, zone))) / 86_400_000);
  if (days <= 0) return 'sans heure depuis aujourd’hui';
  return days === 1 ? 'sans heure depuis hier' : `sans heure depuis ${String(days)} jours`;
}

/**
 * Her paid cams with no hour yet (Charles, 23/12): the fan has paid and nobody knows when it happens. One line per creator,
 * red so that « À toi » never folds nor puts it aside, to her Commandes where the owner notes the hour agreed; nothing while none waits or while a list is unread.
 */
export function camTimeItems(
  lists: readonly {
    readonly creatorId: CreatorId;
    readonly name: string;
    readonly zone: string;
    readonly orders: readonly CustomOrderView[] | undefined;
  }[],
  now: Date,
): TodoItem[] {
  return lists.flatMap(({ creatorId, name, zone, orders }) => {
    // The longest without an hour first: nothing moves such an order but its payment, or its hour freed.
    const waiting = (orders ?? [])
      .filter(awaitsCamTime)
      .sort((a, b) => Date.parse(a.updatedAt) - Date.parse(b.updatedAt));
    const [first] = waiting;
    if (first === undefined) return [];
    return [
      {
        key: `cam-time-${creatorId}`,
        tone: 'danger',
        title:
          waiting.length === 1
            ? `Cam payée de ${first.fanName} avec ${name} : heure à convenir`
            : `${String(waiting.length)} cams payées avec ${name} : heures à convenir`,
        detail: [
          waiting.length === 1
            ? untimedSince(first.updatedAt, zone, now)
            : `la plus ancienne ${untimedSince(first.updatedAt, zone, now)}`,
        ],
        to: '/creatrices',
        where: 'Commandes',
        members: [],
        more: false,
        creatorId,
        sheet: 'custom',
      },
    ];
  });
}

/**
 * What she dropped for a paid order and that its fan has not had yet (audit des workflows, 24/12): one line per creator,
 * to her Commandes where « Marquer envoyée » closes it.
 */
export function orderDropItems(
  lists: readonly {
    readonly creatorId: CreatorId;
    readonly name: string;
    readonly orders: readonly CustomOrderView[] | undefined;
  }[],
): TodoItem[] {
  return lists.flatMap(({ creatorId, name, orders }) => {
    const arrived = (orders ?? []).filter(isArrived);
    const [first] = arrived;
    if (first === undefined) return [];
    const left = leftToAskMinor(first);
    return [
      {
        key: `order-drop-${creatorId}`,
        // He has paid and waits: before the agency's own accounts.
        tone: 'warn',
        title:
          arrived.length === 1
            ? `La ${pieceOf(first).toLowerCase()} de ${first.fanName} est prête à envoyer`
            : `${String(arrived.length)} commandes de ${name} à envoyer`,
        detail: [
          arrived.length === 1
            ? left === null
              ? 'Tout est payé'
              : `Reste ${euros(left)} à demander`
            : arrived.map((order) => order.fanName).join(', '),
        ],
        to: '/creatrices',
        where: 'Commandes',
        members: [],
        more: false,
        creatorId,
        sheet: 'custom',
      },
    ];
  });
}

/** Scripts named under a line of scripts that wait for Reveal, at most: the rest is on her « Vers Reveal ». */
const COPY_NAMED = 3;

/**
 * Her scripts that wait for a person for more than a day on their way to Reveal (audit métier 06/12, ADR 0161 § 13): one
 * amber line per creator, to her « Vers Reveal », each script named with where it stands.
 */
export function copyWaitItems(
  lists: readonly {
    readonly creatorId: CreatorId;
    readonly name: string;
    readonly scripts: readonly PreparedScriptView[] | undefined;
  }[],
  now: Date,
): TodoItem[] {
  return lists.flatMap(({ creatorId, name, scripts }) => {
    const waiting = lateForReveal(scripts ?? [], now);
    if (waiting.length === 0) return [];
    const named = waiting
      .slice(0, COPY_NAMED)
      .map((view) => `${view.content.name} : ${revealState(view, now)?.text.toLowerCase() ?? ''}`);
    const rest = waiting.length - named.length;
    return [
      {
        key: `copy-${creatorId}`,
        tone: 'warn',
        title: `${plural(waiting.length, 'script', 'scripts')} de ${name} en attente pour Reveal depuis plus de ${String(REVEAL_WAIT_HOURS)} h`,
        detail: rest === 0 ? named : [...named, `Et ${plural(rest, 'autre', 'autres')}`],
        to: '/creatrices',
        where: 'Vers Reveal',
        members: [],
        more: false,
        creatorId,
        sheet: 'copy',
      },
    ];
  });
}

/**
 * A member gone whose Reveal access is not ticked removed (ADR 0166 § 3 and § 8, audit of 06/12): one line as long as
 * the tick is missing, each member's file one tap away, where the owner ticks it once he removed the account in Reveal.
 * Amber, red once the departure is `DEPARTURE_REVEAL_ALERT_HOURS` old: the notification has rung by then.
 */
export function departureRevealItem(
  departures: readonly MemberDeparture[],
  nameOf: (memberId: string) => string,
  now: Date,
): TodoItem | null {
  const open = departures.filter(
    (one) => one.state === 'applied' && one.appliedAt !== null && one.revealRemovedAt === null,
  );
  if (open.length === 0) return null;
  const old = open.some(
    (one) =>
      one.appliedAt !== null &&
      now.getTime() - Date.parse(one.appliedAt) >= DEPARTURE_REVEAL_ALERT_HOURS * 3_600_000,
  );
  return {
    key: 'departure-reveal',
    tone: old ? 'danger' : 'warn',
    title: `Accès Reveal à retirer : ${plural(open.length, 'membre parti', 'membres partis')}`,
    detail: [
      open.length === 1
        ? 'Retire son compte membre dans Reveal, puis coche « Accès Reveal retiré » sur sa fiche.'
        : 'Retire leurs comptes membres dans Reveal, puis coche « Accès Reveal retiré » sur la fiche de chacun.',
    ],
    to: null,
    where: 'Équipe',
    members: open.slice(0, 3).map((one) => ({ memberId: one.memberId, name: nameOf(one.memberId) })),
    more: open.length > 3,
  };
}

/** The leaves asked for and not answered, one line each: the owner's; a manager's list has its own (`waitsOf`). */
export function leaveItems(list: LeaveRequestList | undefined): TodoItem[] {
  const names = new Map((list?.members ?? []).map((member) => [member.id, member.displayName]));
  return (list?.leaveRequests ?? [])
    .filter((leave) => leave.status === 'pending')
    .map((leave) => ({
      key: `leave-${leave.id}`,
      tone: 'warn',
      title: `Congé demandé par ${names.get(leave.memberId) ?? 'un membre'}`,
      detail: [leaveDaysLine(leave)],
      to: '/equipe/planning',
      where: 'Planning',
      members: [],
      more: false,
    }));
}

/** How many lines the card shows before « Et N autres »: the figures stay close under it on a busy day. */
export const TODO_SHOWN = 4;

/** Every line of the card, the red first, then the amber, then the plain ones; each group in its reading order. */
export function todoItems(
  backup: BackupBanner | null,
  paperwork: readonly PaperworkLine[],
  reports: readonly TodoItem[],
  firstPayout: TodoItem | null = null,
  late: readonly TodoItem[] = [],
  money: readonly TodoItem[] = [],
  salesFeeds: readonly TodoItem[] = [],
  copies: readonly TodoItem[] = [],
  cams: readonly TodoItem[] = [],
  releases: readonly TodoItem[] = [],
  told: readonly TodoItem[] = [],
): TodoItem[] {
  const items: TodoItem[] = [
    ...salesFeeds,
    // Someone missing on a shift under way comes first among the warnings: it costs now.
    ...late,
    // A fan who has paid and waits for his hour: before the agency's own accounts.
    ...cams,
    // What goes out under her name has an hour, and may have to be stopped before it.
    ...releases,
    // What the team or a creator said and that waits for an answer.
    ...told,
    ...money,
    // A script that waits in Impera sells nothing at Reveal: after the money, before the paperwork.
    ...copies,
    ...(firstPayout === null ? [] : [firstPayout]),
    ...paperwork.map((line, index): TodoItem => ({
      key: `paper-${String(index)}`,
      tone: line.tone,
      title: line.text,
      detail: line.kind === 'invoices' && line.detail !== null ? [line.detail] : [],
      to: line.kind === 'invoices' ? '/paie/factures' : null,
      where: line.kind === 'invoices' ? 'Factures' : 'Dossiers',
      members: line.kind === 'documents' ? line.members : [],
      more: line.kind === 'documents' && line.more,
    })),
    ...(backup === null
      ? []
      : [
          {
            key: 'backup',
            tone: 'warn' as const,
            title: backup.title,
            detail: [backup.short, ...(backup.restore === null ? [] : [backup.restore])],
            to: '/reglages/sauvegardes' as const,
            where: 'Sauvegardes',
            members: [],
            more: false,
          },
        ]),
    ...reports,
  ];
  return items
    .map((item, index) => ({ item, index }))
    .sort((a, b) => RANK[a.item.tone] - RANK[b.item.tone] || a.index - b.index)
    .map(({ item }) => item);
}
