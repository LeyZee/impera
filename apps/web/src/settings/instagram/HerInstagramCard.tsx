import type { InstagramAccountStatus } from '@impera/contracts';
import { useCallback, useEffect, useState, type JSX } from 'react';

import { ConfirmDisconnect, useInstagramActions } from './actions';
import { fetchInstagramAccount } from './api';
import { accountLineOf, connectLabelOf, dotOf } from './view';

import { SignInAgain } from '@/settings/services/PasswordPrompt';
import { showError, type ShownError } from '@/settings/services/api';
import '@/settings/services/services.css';
import '@/settings/sales-feed/sales-feed.css';
import './instagram.css';

type Load =
  | { readonly kind: 'loading' }
  | { readonly kind: 'failed'; readonly error: ShownError }
  | { readonly kind: 'ready'; readonly account: InstagramAccountStatus };

/** Moi › Profil, the creator's: her Instagram account, which she connects herself in one click (ADR 0120). */
export function HerInstagramCard(): JSX.Element | null {
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [isConfirming, setIsConfirming] = useState(false);
  const actions = useInstagramActions();

  const refresh = useCallback(async (): Promise<void> => {
    try {
      setLoad({ kind: 'ready', account: await fetchInstagramAccount(null) });
    } catch (error) {
      setLoad({ kind: 'failed', error: showError(error) });
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  if (load.kind === 'loading') return null;
  if (load.kind === 'failed') {
    return (
      <div className="nv-plate sf-key">
        <h2 className="nv-h2 sv-lead">Instagram</h2>
        <p className="sv-notice" role="alert" data-tone="error">
          {load.error.message}
        </p>
        {load.error.isSessionExpired ? (
          <SignInAgain />
        ) : (
          <button
            type="button"
            className="nv-btn nv-btn--soft nv-btn--sm sv-self-start"
            onClick={() => void refresh()}
          >
            Réessayer
          </button>
        )}
      </div>
    );
  }

  const { account } = load;
  const connected = account.state !== 'not_connected';
  const label = account.ready ? connectLabelOf(account) : null;
  return (
    <div className="nv-plate sf-key ig-hers">
      <div className="sf-head">
        <span className="sv-dot sv-dot--big" data-dot={dotOf(account)} />
        <div className="sf-head__text">
          <h2 className="nv-h2 sv-lead">
            Instagram <small className="sf-sub">lecture seule</small>
          </h2>
          <p className="sv-muted sf-line" aria-live="polite">
            {connected
              ? accountLineOf(account, new Date())
              : account.ready
                ? 'Impera lira tes publications et leurs chiffres. Il ne pourra rien publier.'
                : 'Ton agence prépare le branchement.'}
          </p>
        </div>
      </div>
      <div className="sf-head__act">
        {label === null ? null : (
          <button
            type="button"
            className="nv-btn nv-btn--neon"
            disabled={actions.busy}
            onClick={() => {
              actions.connect(null);
            }}
          >
            {connected ? 'Rebrancher avec Instagram' : 'Connecter avec Instagram'}
          </button>
        )}
        {connected ? (
          <button
            type="button"
            className="nv-btn nv-btn--plain nv-btn--sm ig-flush"
            disabled={actions.busy}
            onClick={() => {
              setIsConfirming(true);
            }}
          >
            Débrancher
          </button>
        ) : null}
      </div>
      {isConfirming ? (
        <ConfirmDisconnect
          whose=""
          onKeep={() => {
            setIsConfirming(false);
          }}
          onConfirm={() => {
            setIsConfirming(false);
            actions.disconnect(null, (next) => {
              setLoad({ kind: 'ready', account: next });
            });
          }}
        />
      ) : null}
      {actions.outcome}
    </div>
  );
}
