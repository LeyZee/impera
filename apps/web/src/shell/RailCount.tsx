import { useQueries, useQuery } from '@tanstack/react-query';
import type { JSX } from 'react';

import type { RailKind, Section } from './nav';
import { unseenLabel, useUnseenNotifications } from './unseen-notifications';

import { useCreators } from '@/creators/api';
import { useReports } from '@/reports/api';
import { awaitsDecision } from '@/reports/model';
import { useNow } from '@/scheduling/useNow';
import { waitingQuery } from '@/screens/fans/api';
import { useValidateCount } from '@/screens/pay/data';
import { fetchConversations, todosAcrossQuery } from '@/screens/tracking/api';
import { groupByTask, isTodo } from '@/screens/tracking/view';
import { salesFeedsQuery, stoppedFeeds } from '@/settings/sales-feed/api';

/**
 * What waits for the reader behind a tab of the rail (ADR 0134 § 8): the conversations to treat on Suivi, the reports
 * to decide on Équipe, the statements to validate on Paie. The counts the sub-tabs and the screens already read, on
 * the same query keys: one number, never two. A read that fails shows the tab without a count, never a wrong figure.
 */

const plural = (count: number, one: string, many: string): string =>
  `${String(count)} ${count > 1 ? many : one}`;

function Count({ count, label }: { count: number; label: string }): JSX.Element | null {
  if (count <= 0) return null;
  return (
    <>
      <span className="nv-count nv-rail__count" aria-hidden="true" title={label}>
        {count > 99 ? '99+' : count}
      </span>
      <span className="sr-only">{`, ${label}`}</span>
    </>
  );
}

/**
 * Something new to look at, without its number (« ok maquette », 23/12): the menu keeps one figure, the fans who wait;
 * the screen itself says how many. The words stay for a screen reader and under the mouse.
 */
function News({ count, label }: { count: number; label: string }): JSX.Element | null {
  if (count <= 0) return null;
  return (
    <>
      <span className="nv-rail__alarm nv-dot" aria-hidden="true" title={label} />
      <span className="sr-only">{`, ${label}`}</span>
    </>
  );
}

/** « À répondre » for the agency (écran des fans): its fans « Sans réponse », as its verdict and her tabs count them. */
function AnswerCount(): JSX.Element | null {
  const waiting = useQuery(waitingQuery);
  const count = waiting.data?.counts.unanswered ?? 0;
  return <Count count={count} label={plural(count, 'fan sans réponse', 'fans sans réponse')} />;
}

function SuiviCount(): JSX.Element | null {
  const queue = useQuery(todosAcrossQuery);
  const count = queue.data?.items.length ?? 0;
  return <Count count={count} label={plural(count, 'conversation à traiter', 'conversations à traiter')} />;
}

/** How often the menu reads a chatter's fans again; his screen, once open, reads them more often under the same key. */
const CHATTER_REFRESH_MS = 60_000;

/** A chatter's own fans who wait for him, counted as the title of his list counts them (Design, 24/12). */
function ChatterCount(): JSX.Element | null {
  const creators = useCreators().data ?? [];
  const lists = useQueries({
    queries: creators.map((creator) => ({
      queryKey: ['conversations', creator.id],
      queryFn: () => fetchConversations(creator.id),
      refetchInterval: CHATTER_REFRESH_MS,
    })),
  });
  const outage = useQuery(todosAcrossQuery).data?.aiOutage != null;
  if (lists.some((list) => list.data === undefined)) return null;
  const lines = lists.flatMap((list) => (list.data?.items ?? []).map((conversation) => ({ conversation })));
  const count = groupByTask(lines, outage)
    .filter((group) => isTodo(group.task))
    .reduce((sum, group) => sum + group.lines.length, 0);
  return <Count count={count} label={plural(count, 'fan attend', 'fans attendent')} />;
}

/** The reports the reader decides now; `enabled` false for a menu without Équipe. */
export function useTeamCount(enabled = true): number {
  const open = useReports(null, enabled);
  const now = useNow();
  return enabled ? (open.data?.reports ?? []).filter((one) => awaitsDecision(one, now)).length : 0;
}

function TeamCount(): JSX.Element | null {
  const count = useTeamCount();
  return <News count={count} label={plural(count, 'rapport à décider', 'rapports à décider')} />;
}

function PayCount(): JSX.Element | null {
  const count = useValidateCount();
  return <News count={count} label={plural(count, 'relevé à valider', 'relevés à valider')} />;
}

/**
 * Réglages, the owner's alone (`CRM_RAILS`): a still red dot while a platform's sales read is stopped (a key refused or
 * revoked, recette L08-D02), since no sale then comes in and pay stops with them. No figure: one thing to fix, said in
 * words on the Dashboard's « À faire » and in Réglages › Plateformes.
 */
function SettingsAlarm(): JSX.Element | null {
  const feeds = useQuery(salesFeedsQuery).data;
  if (feeds === undefined || stoppedFeeds(feeds).length === 0) return null;
  return (
    <>
      <span
        className="nv-rail__alarm nv-dot nv-tone--bad"
        aria-hidden="true"
        title="Lecture des ventes arrêtée"
      />
      <span className="sr-only">, lecture des ventes arrêtée</span>
    </>
  );
}

/**
 * Moi on a phone, the way to the notifications there: what came since the last visit (audit du 21/12). A computer has
 * the bell for it, and shows nothing here (shell.css).
 */
function NewsCount(): JSX.Element {
  const count = useUnseenNotifications();
  return (
    <span className="nv-rail__news">
      <Count count={count} label={unseenLabel(count)} />
    </span>
  );
}

/** The sections that carry a count, each read only when its tab is drawn. */
const COUNTS: Partial<Record<Section, () => JSX.Element | null>> = {
  '/suivi': SuiviCount,
  '/equipe': TeamCount,
  '/paie': PayCount,
  '/reglages': SettingsAlarm,
  '/moi': NewsCount,
};

export function RailCount({
  section,
  kind,
}: {
  section: Section;
  /** The menu's kind: Suivi is « À répondre » for the owner and an active manager. */
  kind?: RailKind;
}): JSX.Element | null {
  if (section === '/suivi' && (kind === 'owner' || kind === 'manager')) return <AnswerCount />;
  if (section === '/suivi' && kind === 'chatter') return <ChatterCount />;
  const Read = COUNTS[section];
  return Read === undefined ? null : <Read />;
}
