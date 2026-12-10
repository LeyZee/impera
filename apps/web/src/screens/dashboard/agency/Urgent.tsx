import type { CreatorTodo } from '@impera/contracts';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate, useRouteContext } from '@tanstack/react-router';
import type { JSX } from 'react';

import { Chevron } from '../parts';

import { lengthOf } from '@/scheduling/time';
import { todosAcrossQuery } from '@/screens/tracking/api';
import { railLabel, railOf } from '@/shell/nav';
import { Failure } from '@/shell/states';

/** At most this many lines: the rest one tap away, in Suivi. */
const SHOWN = 3;

/**
 * « Ils t'attendent » (grande recette 21/11, point 2, validé par Charles): « À traiter » of every creator followed, at the
 * top of the agency's Dashboard, so it never opens on figures while fans wait. Red for the grave lines (a possible minor,
 * consent, distress), amber for the rest; three at most, the gravest then the longest waiting, as the server orders
 * them. Nothing while nothing waits. A read that fails says so: it must never look like « nobody waits », since a
 * possible minor may be among them (grande recette 04/12).
 */
export function UrgentCard({
  opensTracking,
  quiet = false,
}: {
  opensTracking: boolean;
  /** The page already says the server is down, above: its own failure would be a second card (Design 04/12, L05-242). */
  quiet?: boolean;
}): JSX.Element | null {
  const query = useQuery({ ...todosAcrossQuery, enabled: opensTracking });
  const navigate = useNavigate();
  const { user } = useRouteContext({ from: '__root__' });
  if (opensTracking && query.isError && query.data === undefined) {
    if (quiet) return null;
    return (
      <Failure title="Impossible de lire qui t’attend" onRetry={() => void query.refetch()}>
        {`Ouvre ${railLabel(railOf(user), '/suivi')} ou réessaie dans un instant.`}
      </Failure>
    );
  }
  const items = query.data?.items ?? [];
  if (!opensTracking || items.length === 0) return null;
  const grave = items.filter((todo) => todo.tone === 'bad').length;
  const shown = items.slice(0, SHOWN);
  // One cause for every line shown: said once, at the head of the list, never three times (Design 05/12).
  const cause =
    shown.every((todo) => todo.why === shown[0]?.why) && shown.length > 1 ? (shown[0]?.why ?? null) : null;
  const oldest = items.reduce((longest, todo) =>
    todo.waitingMinutes > longest.waitingMinutes ? todo : longest,
  );
  const open = (todo: CreatorTodo): void =>
    void navigate({ to: '/suivi', search: { conversation: todo.conversationId, creatrice: todo.creatorId } });
  return (
    <section
      className="nv-plate urg nv-enter"
      data-tone={grave > 0 ? 'bad' : 'warn'}
      style={{ '--nv-i': 0 }}
      aria-labelledby="urg-title"
    >
      <header className="urg__head">
        <span className="urg__pulse" aria-hidden="true" />
        <h2 className="nv-h3 urg__title" id="urg-title">
          {items.length === 1 ? 'Un fan t’attend' : `${String(items.length)} fans t’attendent`}
          {grave > 0 ? (
            <span className="urg__grave">
              {grave === 1 ? 'dont 1 grave' : `dont ${String(grave)} graves`}
            </span>
          ) : null}
        </h2>
        <Link to="/suivi" className="urg__all nv-tap">
          Tout voir
          <Chevron className="db-chev" />
        </Link>
      </header>
      {/* Beside the month on a computer, one line says it all; the list is for the page's width and the phone. */}
      <p className="urg__oldest">
        {`Le plus ancien depuis ${lengthOf(oldest.waitingMinutes * 60_000)} · ${oldest.creatorName}`}
      </p>
      {cause === null ? null : <p className="urg__cause">{cause}</p>}
      <ul className="urg__list">
        {shown.map((todo, i) => (
          <li key={`${todo.creatorId}:${todo.conversationId}:${todo.kind}`} style={{ '--_i': i }}>
            <button
              type="button"
              className="urg__row"
              data-tone={todo.tone === 'bad' ? 'bad' : 'warn'}
              onClick={() => {
                open(todo);
              }}
            >
              <span className="urg__dot" aria-hidden="true" />
              <span className="urg__who">
                <b>{todo.title}</b>
                <span className="urg__creator">{todo.creatorName}</span>
              </span>
              {/* A cause the line above already said is not said again (Design 05/12). */}
              {cause === null && shown[i - 1]?.why !== todo.why ? (
                <span className="urg__why">{todo.why}</span>
              ) : null}
              <span className="urg__time">{`depuis ${lengthOf(todo.waitingMinutes * 60_000)}`}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
