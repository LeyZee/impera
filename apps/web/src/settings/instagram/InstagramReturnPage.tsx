import type { Me } from '@impera/contracts';
import { Link, useNavigate } from '@tanstack/react-router';
import { useEffect, useRef, useState, type JSX } from 'react';

import { completeInstagramConsent } from './api';

import { SignInAgain } from '@/settings/services/PasswordPrompt';
import { showError, type ShownError } from '@/settings/services/api';
import { Icon } from '@/shell/Icon';
import { Page, PageHeader } from '@/shell/layout';
import { Empty } from '@/shell/states';
import './instagram.css';

const REFUSED = 'Tu as refusé l’accès sur Instagram. Rien n’a été branché.';
const UNFINISHED = 'Instagram n’a pas terminé la connexion. Recommence.';
/** Said to her in place of a setting only the agency can change. */
const TELL_AGENCY = 'Instagram a refusé la connexion. Préviens ton agence.';
const INCOMPLETE = 'Ce retour d’Instagram est incomplet. Recommence depuis le bouton de connexion.';

/** What Instagram put in the address: a code and our state, or the reason there is none. */
function returnOf(search: string): { code: string; state: string } | { failure: string } {
  const query = new URLSearchParams(search);
  const error = query.get('error');
  if (error !== null) return { failure: error === 'access_denied' ? REFUSED : UNFINISHED };
  const code = query.get('code')?.replace(/#_$/, '') ?? '';
  const state = query.get('state') ?? '';
  return code === '' || state === '' ? { failure: INCOMPLETE } : { code, state };
}

/**
 * The fixed address Instagram sends back to (ADR 0120): it hands the code to the server, then returns where the
 * connection was started. It only stays on screen when something went wrong.
 */
export function InstagramReturnPage({ user }: { user: Pick<Me, 'role'> }): JSX.Element {
  const navigate = useNavigate();
  /** `isChoice`: she said no herself, which is no breakdown: said in ink, not in amber. */
  const [failure, setFailure] = useState<(ShownError & { readonly isChoice?: boolean }) | null>(null);
  // A code works once: the request leaves once, whatever React does with the effect.
  const sent = useRef(false);
  const back = user.role === 'creator' ? '/moi/profil' : '/reglages/ventes';

  useEffect(() => {
    if (sent.current) return;
    sent.current = true;
    const returned = returnOf(window.location.search);
    // The code and the state leave the address, so the browser's history does not keep them.
    window.history.replaceState(window.history.state, '', window.location.pathname);
    if ('failure' in returned) {
      setFailure({
        message: returned.failure,
        isSessionExpired: false,
        isChoice: returned.failure === REFUSED,
      });
      return;
    }
    completeInstagramConsent(returned.code, returned.state).then(
      (answer) => {
        if (answer.ok) void navigate({ to: back, replace: true });
        else {
          const { kind, message } = answer.refusal;
          const agencys = kind === 'refused' || kind === 'not_configured' || kind === 'off';
          setFailure({
            message: user.role === 'creator' && agencys ? TELL_AGENCY : message,
            isSessionExpired: false,
          });
        }
      },
      (error: unknown) => {
        setFailure(showError(error, 'Instagram n’a pas été branché.'));
      },
    );
  }, [back, navigate, user.role]);

  return (
    <Page width="narrow">
      <PageHeader title="Instagram" />
      {failure === null ? (
        <div role="status">
          <Empty plate icon={<Icon name="link" size={20} />} title="Branchement en cours…" />
        </div>
      ) : (
        <div role="alert">
          <Empty
            plate
            {...(failure.isChoice ? {} : { className: 'ig-return--warn' })}
            icon={<Icon name={failure.isChoice ? 'info' : 'warning'} size={20} />}
            title={failure.message}
            action={
              failure.isSessionExpired ? (
                <SignInAgain />
              ) : (
                <Link to={back} className="nv-btn nv-btn--soft">
                  Revenir
                </Link>
              )
            }
          />
        </div>
      )}
    </Page>
  );
}
