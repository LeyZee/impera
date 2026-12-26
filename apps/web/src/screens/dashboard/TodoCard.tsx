import type { ReleaseId, WaitingToAgencyMessage } from '@impera/contracts';
import { useQueries, useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useState, type JSX, type ReactNode } from 'react';

import { Icon } from '../../shell/Icon';

import { MessagesTodo } from './MessagesTodo';
import { useAiSessions } from './ai-sessions';
import { backupBannerOf, useBackupStatus } from './backups';
import { useHerSays } from './her-says';
import { paperworkLines } from './paperwork';
import {
  agencyShareItems,
  departureRevealItem,
  aiSessionItems,
  camTimeItems,
  copyWaitItems,
  firstPayoutItem,
  lateItems,
  leaveItems,
  orderDropItems,
  reportItems,
  quarantineItems,
  salesFeedItems,
  TODO_SHOWN,
  todoItems,
  vatGapItems,
  vatSampleItems,
  type TodoItem,
} from './todo';

import { usePendingDocuments } from '@/contractors/api';
import { creatorsQuery } from '@/creators/api';
import { customOrdersQueryKey, fetchCustomOrders } from '@/creators/custom-orders/api';
import { fetchAgencyRates, ratesQueryKey } from '@/creators/rate/api';
import { fetchPreparedScripts, preparedKey } from '@/creators/scripts/prepared/api';
import { creatorsSearch } from '@/creators/search';
import { useInvoices } from '@/invoices/api';
import { usePayRules, useReports } from '@/reports/api';
import { useOnDuty, usePendingLeaves } from '@/scheduling/api';
import { readerZone } from '@/scheduling/time';
import { useNow } from '@/scheduling/useNow';
import { useReleases } from '@/screens/releases/api';
import { releaseItems } from '@/screens/releases/model';
import { useDepartures, useMembers } from '@/screens/team/api';
import { useWaitingMessages } from '@/screens/today/to-agency/api';
import { useNotTakenDelay } from '@/settings/alerts/api';
import { salesFeedsQuery, stoppedFeeds } from '@/settings/sales-feed/api';
import { platformName } from '@/settings/sales-feed/shown';
import { useFirstPayoutGaps } from '@/setup/FirstPayoutCard';

/**
 * The lines of « À faire » and what her creators wrote, read once for « À faire » and for « À toi » (ADR 0188): the
 * same reads, the same order, whichever card shows them.
 */
export function useTodoLines(
  forOwner: boolean,
  reviewsReports: boolean,
  /** The reader's own member: a claim of his own is another's to answer. */
  ownMemberId: string | null = null,
): { readonly items: readonly TodoItem[]; readonly written: readonly WaitingToAgencyMessage[] } {
  const status = useBackupStatus(forOwner);
  const dues = useInvoices(forOwner ? { due: ['soon', 'overdue'] } : null);
  const contests = useInvoices(forOwner ? { acceptance: ['contested'] } : null);
  const pending = usePendingDocuments(forOwner);
  const open = useReports(null, reviewsReports);
  // What her creators wrote to the agency (trous béants n° 13): the owner answers, an active manager reads.
  const written = useWaitingMessages(forOwner || reviewsReports).data?.messages ?? [];
  const now = useNow();
  // What would hold the first transfer back, every gap at once (recette PARC-01): the owner's.
  const firstPayout = useFirstPayoutGaps(forOwner);
  // Who is planned now and has not taken his post (recette MAN-02): the owner's and the reviewer's.
  const onDuty = useOnDuty(forOwner || reviewsReports);
  // After the agency's delay of « chatteur pas là » (ADR 0094 § 1), none while it is not set.
  const delay = useNotTakenDelay(forOwner || reviewsReports);
  // A sales read stopped (a key refused or revoked, recette L08-D02): the owner's, who alone connects the key again.
  const feeds = useQuery({ ...salesFeedsQuery, enabled: forOwner }).data;
  // Lyah's platform sessions about to die, or dead (audit métier 06/12): the owner's, who alone syncs them again.
  const aiSessions = useAiSessions(forOwner);
  // A VAT its rules say apart from the platform's (L01-16): the owner's, who sets the rules.
  const payRules = usePayRules(forOwner);
  // Her share at Reveal apart from her percentage (L01-16): each creator's, read as her Compte reads it.
  const creators = useQuery({ ...creatorsQuery, enabled: forOwner });
  const rates = useQueries({
    queries: (forOwner ? (creators.data ?? []) : []).map((creator) => ({
      queryKey: ratesQueryKey(creator.id),
      queryFn: () => fetchAgencyRates(creator.id),
      retry: 1,
    })),
  });
  const shares = forOwner
    ? agencyShareItems(
        (creators.data ?? []).map((creator, index) => ({
          creatorId: creator.id,
          name: creator.displayName,
          list: rates[index]?.data,
        })),
      )
    : [];
  // Her paid cams with no hour agreed yet (Charles, 23/12): the owner's, who alone notes it.
  const orders = useQueries({
    queries: (forOwner ? (creators.data ?? []) : []).map((creator) => ({
      queryKey: [...customOrdersQueryKey(creator.id), 'active'],
      queryFn: () => fetchCustomOrders(creator.id, 'active'),
      retry: 1,
    })),
  });
  const ordersOf = (creators.data ?? []).map((creator, index) => ({
    creatorId: creator.id,
    name: creator.displayName,
    zone: creator.timezone,
    orders: orders[index]?.data,
  }));
  const cams = forOwner ? camTimeItems(ordersOf, now) : [];
  const orderDrops = forOwner ? orderDropItems(ordersOf) : [];
  // Her scripts that wait for Reveal for more than a day (audit métier 06/12): owner or manager.
  const copiers = useQuery({ ...creatorsQuery, enabled: forOwner || reviewsReports });
  const prepared = useQueries({
    queries: (forOwner || reviewsReports ? (copiers.data ?? []) : []).map((creator) => ({
      queryKey: preparedKey(creator.id),
      queryFn: () => fetchPreparedScripts(creator.id),
      retry: 1,
    })),
  });
  const copies = copyWaitItems(
    (copiers.data ?? []).map((creator, index) => ({
      creatorId: creator.id,
      name: creator.displayName,
      scripts: prepared[index]?.data,
    })),
    now,
  );
  // Her releases that ask a gesture (ADR 0205): whoever handles them, owner or manager.
  const releases = useReleases(forOwner || reviewsReports).data;
  // A member gone whose Reveal access is not ticked removed (ADR 0166 § 8): the owner's, who alone ticks it.
  const departures = useDepartures(forOwner);
  const team = useMembers(forOwner && (departures.data?.length ?? 0) > 0);
  const departure =
    forOwner && departures.data !== undefined
      ? departureRevealItem(
          departures.data,
          (id) => team.data?.find((member) => member.id === id)?.displayName ?? 'Un membre',
          now,
        )
      : null;
  // What her creators and the chatters told and that waits: what she stops, her corrections, her drops, a claimed sale.
  const says = useHerSays(forOwner || reviewsReports, forOwner, ownMemberId);
  // A leave asked for: a manager's own list reads it (`waitsOf`), the owner's had none (audit des workflows, 24/12).
  const leaves = usePendingLeaves(forOwner);
  const items = todoItems(
    forOwner && status !== undefined ? backupBannerOf(status) : null,
    forOwner
      ? paperworkLines(dues.data?.documents ?? [], contests.data?.documents ?? [], pending.data ?? null)
      : [],
    reviewsReports && open.data !== undefined ? reportItems(open.data.reports, now) : [],
    firstPayoutItem(firstPayout),
    lateItems(onDuty.data ?? [], now, delay.data?.minutes ?? null),
    [
      ...(departure === null ? [] : [departure]),
      ...(forOwner ? [...vatGapItems(payRules.data), ...vatSampleItems(payRules.data)] : []),
      ...shares,
    ],
    [
      ...(forOwner && aiSessions !== undefined ? aiSessionItems(aiSessions, now, platformName) : []),
      ...(forOwner && feeds !== undefined
        ? [...salesFeedItems(stoppedFeeds(feeds), platformName), ...quarantineItems(feeds, platformName)]
        : []),
    ],
    copies,
    [...cams, ...orderDrops],
    releaseItems(releases ?? [], readerZone(), now),
    // A manager's leaves are his own lines (`waitsOf`), never told twice.
    [...(forOwner ? leaveItems(leaves) : []), ...says],
  );
  return { items, written };
}

/**
 * « À faire » (pilotage 12/11, W3): one card for what waits on the reader, in place of a banner per subject. The
 * owner reads the daily export, the invoices and the documents to check (OPS-02, EQ-06 lot 8d); whoever reviews the
 * team's reports reads those that wait (ADR 0073). Each line leads where it is settled. Nothing while nothing waits,
 * nor while a list is unread: the screen it leads to says a server that does not answer.
 */
export function TodoCard({
  forOwner,
  reviewsReports,
}: {
  forOwner: boolean;
  reviewsReports: boolean;
}): JSX.Element | null {
  const { items, written } = useTodoLines(forOwner, reviewsReports);
  // The most pressing lines first; the rest one tap away, so the figures stay close on a busy day.
  const [isOpen, setIsOpen] = useState(false);
  if (items.length === 0 && written.length === 0) return null;
  const count = items.length + written.length;
  const shown = isOpen ? items : items.slice(0, TODO_SHOWN);
  const hidden = items.length - shown.length;

  return (
    <section className="nv-plate db-todo nv-enter" aria-labelledby="db-todo-title">
      <header className="db-todo__head">
        <h2 id="db-todo-title" className="nv-h3">
          À faire
        </h2>
        <span className="db-todo__count nv-num" aria-label={`${String(count)} à traiter`}>
          {count}
        </span>
      </header>
      <MessagesTodo messages={written} canAnswer={forOwner} />
      {shown.length === 0 ? null : (
        <ul className="db-todo__list">
          {shown.map((item) => (
            <li key={item.key} className="db-todo__item" data-tone={item.tone}>
              <TodoRow item={item} />
            </li>
          ))}
        </ul>
      )}
      {hidden === 0 ? null : (
        <button
          type="button"
          className="nv-btn nv-btn--plain nv-btn--sm db-todo__more"
          onClick={() => {
            setIsOpen(true);
          }}
        >
          {hidden === 1 ? 'Et 1 autre' : `Et ${String(hidden)} autres`}
        </button>
      )}
    </section>
  );
}

/** The members' files a line leads to, each by its name. */
function TodoMembers({ item }: { item: TodoItem }): JSX.Element | null {
  if (item.members.length === 0) return null;
  return (
    <span className="db-todo__who">
      {item.members.map((member) => (
        <Link
          key={member.memberId}
          to="/equipe/membres/$memberId/dossier"
          params={{ memberId: member.memberId }}
          className="nv-btn nv-btn--soft nv-btn--sm"
        >
          {member.name}
        </Link>
      ))}
      {item.more ? <span aria-hidden="true">…</span> : null}
    </span>
  );
}

/** Where a line is settled, as search and address: the creator's sheet, or the release, it opens when it names one. */
export const wayOf = (
  item: TodoItem,
): {
  readonly search?: ReturnType<typeof creatorsSearch>;
  readonly params?: { readonly releaseId: ReleaseId };
} =>
  item.to === '/creatrices' && item.creatorId !== undefined
    ? {
        search: {
          ...creatorsSearch(item.sheet ?? 'rate', item.creatorId),
          ...(item.day === undefined ? {} : { jour: item.day }),
        },
      }
    : item.releaseId === undefined
      ? {}
      : { params: { releaseId: item.releaseId } };

/** The gesture of a line that leads « À toi »: a button to where it is settled, or the files it names. */
export function TodoGesture({ item }: { item: TodoItem }): JSX.Element | null {
  if (item.to === null) return <TodoMembers item={item} />;
  return (
    <Link to={item.to} {...wayOf(item)} className="nv-btn nv-btn--neon inb__lead-act">
      {item.where}
      <Icon name="next" />
    </Link>
  );
}

/** One line of « À faire », leading where it is settled: shared with « À toi » (ADR 0188). */
export function TodoRow({
  item,
  hint = null,
  badge = null,
}: {
  item: TodoItem;
  /** When it is due, said where the line says nothing else under its title. */
  hint?: string | null;
  /** What stands before the way in: the line's level in a word. */
  badge?: ReactNode;
}): JSX.Element {
  const detail = item.detail.length > 0 || hint === null ? item.detail : [hint];
  const body = (
    <>
      <span className="db-todo__dot" aria-hidden="true" />
      <span className="db-todo__body">
        <span className="db-todo__text nv-num">{item.title}</span>
        {detail.map((line) => (
          <span key={line} className="db-todo__detail">
            {line}
          </span>
        ))}
        <TodoMembers item={item} />
      </span>
    </>
  );
  if (item.to === null)
    return (
      <div className="db-todo__row">
        {body}
        {badge}
      </div>
    );
  return (
    <Link to={item.to} {...wayOf(item)} className="db-todo__row db-todo__row--link">
      {body}
      {badge}
      <span className="db-todo__where">{item.where}</span>
      <Icon name="next" className="db-todo__go" />
    </Link>
  );
}
