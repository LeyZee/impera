import { useQuery } from '@tanstack/react-query';
import { useRouter } from '@tanstack/react-router';
import { useMemo, useState, type JSX } from 'react';

import { Icon } from '../shell/Icon';

import {
  byDay,
  clockOfInstant,
  FAMILY_ICON,
  FAMILY_OF,
  FAMILY_WORDS,
  inboxQuery,
  isUrgent,
  linesOf,
} from './inbox';

import { clockAt, readerZone } from '@/scheduling/time';
import { NavIcon } from '@/shell/NavIcon';
import { Panel, PanelSection } from '@/shell/layout';
import { Empty, Failure, Skeleton, SkeletonCard } from '@/shell/states';

/**
 * « Tes notifications » (trou 9 du 21/11): the last seven days of the account, the ones kept without ringing included,
 * which the morning recap says « t’attendent dans Impera ». On /notifications, beside what rings: each line by day, its
 * family's icon in grey, red for what is urgent or about safety, a touch away from its page.
 */
export function NotificationInbox({
  hers = false,
  now: given,
}: {
  /** A creator's own: the words under each title, her sales of a day on one line. */
  hers?: boolean;
  now?: Date;
}): JSX.Element {
  const [now] = useState(() => given ?? new Date());
  const inbox = useQuery(inboxQuery);
  const router = useRouter();
  const items = inbox.data?.items;
  const days = useMemo(() => (items === undefined ? [] : byDay(items, now)), [items, now]);

  if (items === undefined) {
    return inbox.isError ? (
      <Failure
        onRetry={() => {
          void inbox.refetch();
        }}
      />
    ) : (
      <Skeleton label="Chargement de tes notifications…">
        <SkeletonCard lines={3} />
      </Skeleton>
    );
  }

  return (
    <Panel title="Ces 7 derniers jours" className="nv-inbox">
      <div>
        {items.length === 0 ? (
          <PanelSection>
            <Empty title="Rien cette semaine">
              Quand Impera te préviendra de quelque chose, ça restera ici une semaine.
            </Empty>
          </PanelSection>
        ) : null}
        {days.map((day) => (
          <PanelSection key={day.key} label={day.label} className="nv-inbox__day">
            <ul className="nv-inbox__list">
              {linesOf(day.items, hers).map((line, index) => {
                const { item } = line;
                const family = FAMILY_OF[item.reason];
                return (
                  <li key={item.id} style={{ '--nv-i': index }}>
                    <a
                      className="nv-inbox__item"
                      href={line.url}
                      data-family={family}
                      data-urgent={isUrgent(item.reason) || family === 'safety' ? '' : undefined}
                      onClick={(event) => {
                        event.preventDefault();
                        void router.navigate({ href: line.url });
                      }}
                    >
                      <span className="nv-inbox__icon" title={FAMILY_WORDS[family]}>
                        <NavIcon name={FAMILY_ICON[family]} />
                      </span>
                      <span className="nv-inbox__text">
                        <span className="nv-inbox__title">{line.title}</span>
                        {line.body === null ? null : <span className="nv-inbox__body">{line.body}</span>}
                        {line.count > 1 ? (
                          <span className="nv-inbox__count nv-num">{`${String(line.count)} fois`}</span>
                        ) : null}
                        {line.quiet ? <span className="nv-inbox__tag">Sans sonner</span> : null}
                      </span>
                      <time className="nv-inbox__time nv-num" dateTime={item.at}>
                        {hers ? clockAt(item.at, readerZone()) : clockOfInstant(item.at)}
                      </time>
                      <Icon name="next" className="nv-inbox__go" />
                    </a>
                  </li>
                );
              })}
            </ul>
          </PanelSection>
        ))}
      </div>
    </Panel>
  );
}
