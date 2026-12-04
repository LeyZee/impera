import type { Me } from '@impera/contracts';
import { useEffect, useState, type JSX } from 'react';

import { leaveView } from './api';
import './view-as.css';

import { readSession } from '@/auth/session';
import { clockAt, readerZone } from '@/scheduling/time';
import { Icon } from '@/shell/Icon';
import { railKindOf } from '@/shell/nav';

/** How often the page asks whether the view still holds: a view the server ended shows nothing of it on its own. */
const RECHECK_MS = 30_000;

/** Where a view opens and where it closes: a full load, so that nothing read as one account is shown to the other. */
export function reloadAt(path: string): void {
  window.location.assign(path);
}

/**
 * The banner of a view (EQ-19), above the scene on every screen for as long as it lasts: whose screen this is, that
 * nothing can be changed, when it closes, and the way out. At the end of its time, or when the server ended it (the
 * member left, the viewer's role changed), the page goes back to the viewer's own.
 */
export function ViewAsBanner({ user }: { user: Me }): JSX.Element | null {
  const view = user.viewAs;
  const [leaving, setLeaving] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (view === null) return undefined;
    const back = (): void => {
      reloadAt('/equipe/membres');
    };
    const atEnd = setTimeout(back, Math.max(0, new Date(view.expiresAt).getTime() - Date.now()) + 1_000);
    const recheck = setInterval(() => {
      readSession().then(
        (session) => {
          if (session.kind !== 'signed_in' || session.user.viewAs?.viewId !== view.viewId) back();
        },
        () => undefined,
      );
    }, RECHECK_MS);
    return () => {
      clearTimeout(atEnd);
      clearInterval(recheck);
    };
  }, [view]);

  if (view === null) return null;

  const leave = async (): Promise<void> => {
    setLeaving(true);
    setFailed(false);
    if (await leaveView()) {
      reloadAt('/equipe/membres');
      return;
    }
    setLeaving(false);
    setFailed(true);
  };

  const role = railKindOf(user) === 'manager' ? 'manager' : 'chatteur';
  const first = user.name.split(' ')[0] ?? user.name;
  return (
    <aside className="va-band nv-enter" role="status" aria-label="Voir comme, lecture seule">
      <Icon name="viewAs" size={20} className="va-band__icon" />
      <p className="va-band__text">
        <span className="va-band__who">
          <span className="va-band__long">
            Tu vois comme {user.name}, {role}
          </span>
          <span className="va-band__short">Tu vois comme {first}</span>
        </span>{' '}
        <span className="va-band__mode">· lecture seule</span>{' '}
        <span className="va-band__until">
          {failed ? '· le retour a échoué, réessaie' : `· jusqu’à ${clockAt(view.expiresAt, readerZone())}`}
        </span>
      </p>
      <button
        type="button"
        className="nv-btn nv-btn--soft nv-btn--sm va-band__leave"
        disabled={leaving}
        aria-busy={leaving}
        onClick={() => {
          void leave();
        }}
      >
        <span className="va-band__long">Revenir à mon compte</span>
        <span className="va-band__short">Revenir</span>
      </button>
    </aside>
  );
}
