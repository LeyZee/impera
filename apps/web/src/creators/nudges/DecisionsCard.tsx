import type { CreatorId } from '@impera/contracts';
import { Link } from '@tanstack/react-router';
import { useId, useState, type JSX } from 'react';

import { useNudgeDecisions } from './api';
import { decisionWords } from './model';

import { whenOf } from '@/agent/state';
import { clockAt } from '@/scheduling/time';
import { useNow } from '@/scheduling/useNow';
import { Icon } from '@/shell/Icon';
import { Failure } from '@/shell/states';

/** The decisions read without asking for more. */
const SHOWN = 5;

/** « Ce qu'elle a décidé aujourd'hui »: what waits for a person first, then each fan she looked at and why. */
export function DecisionsCard({
  creatorId,
  timezone,
  fresh,
}: {
  creatorId: CreatorId;
  timezone: string;
  /** Her nudges were just switched on. */
  fresh: boolean;
}): JSX.Element {
  const id = useId();
  const now = useNow();
  const [all, setAll] = useState(false);
  const { data, isError, refetch } = useNudgeDecisions(creatorId, true);
  const next = data?.nextLookAt ?? null;
  const when = next === null ? null : whenOf(next, timezone, now);
  const { count, conversationId } = data?.toApprove ?? { count: 0, conversationId: null };
  const items = data?.items ?? [];
  const shown = all ? items : items.slice(0, SHOWN);
  const quiet = items.length === 0 && count === 0;

  return (
    <section
      className="nv-plate nv-plate--pad nu-card"
      aria-labelledby={id}
      aria-busy={data === undefined && !isError}
    >
      <h3 id={id} className="nv-h2">
        Ce qu’elle a décidé aujourd’hui
      </h3>
      {data === undefined ? (
        isError ? (
          <Failure inline onRetry={() => void refetch()} />
        ) : (
          <div className="ps-skeleton nu-wait" />
        )
      ) : (
        <>
          <div className="nu-answer">
            <div>
              <p className="nu-answer__value nv-num">
                {count > 0
                  ? `${String(count)} ${count === 1 ? 'message' : 'messages'} à valider`
                  : !quiet
                    ? 'Rien à valider'
                    : fresh && when !== null
                      ? `Elle regarde ${when}`
                      : 'Personne à relancer pour l’instant'}
              </p>
              {count > 0 ? null : quiet && fresh && when !== null ? (
                <p className="nu-note">Ses décisions arriveront ici.</p>
              ) : when === null ? null : (
                <p className="nu-note">Elle regarde de nouveau {when}.</p>
              )}
            </div>
            {conversationId === null ? null : (
              <Link
                to="/suivi/conversations"
                search={{ conversation: conversationId, creatrice: creatorId }}
                className="nv-btn nv-btn--neon"
              >
                Lire et valider
              </Link>
            )}
          </div>
          {items.length === 0 ? null : (
            <ul className="nu-decisions">
              {shown.map((item) => {
                const { title, why, icon } = decisionWords(item, timezone, now);
                return (
                  <li key={item.conversationId} data-todo={item.draftStatus === 'pending' || undefined}>
                    <Icon name={icon} />
                    <div>
                      <p className="nu-decisions__what">{title}</p>
                      {why === null ? null : <p className="nu-decisions__why">{why}</p>}
                    </div>
                    <time className="nv-num" dateTime={item.decidedAt}>
                      {clockAt(item.decidedAt, timezone)}
                    </time>
                  </li>
                );
              })}
            </ul>
          )}
          {all || items.length <= SHOWN ? null : (
            <button
              type="button"
              className="nv-btn nv-btn--plain nv-btn--sm nu-more"
              onClick={() => {
                setAll(true);
              }}
            >
              {items.length === SHOWN + 1
                ? 'Voir l’autre'
                : `Voir les ${String(items.length - SHOWN)} autres`}
            </button>
          )}
          {all && data.total > items.length ? (
            <p className="nu-note">
              Les {items.length} plus récentes, sur {data.total}.
            </p>
          ) : null}
        </>
      )}
    </section>
  );
}
