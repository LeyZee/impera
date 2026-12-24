import type { InstagramAccountStatus } from '@impera/contracts';
import { useCallback, useEffect, useState, type JSX } from 'react';

import { ConfirmDisconnect, useInstagramActions } from './actions';
import { fetchInstagramAccount } from './api';
import { accountLineOf, connectLabelOf, toneOf } from './view';

import { SignInAgain } from '@/settings/services/PasswordPrompt';
import { showError, type ShownError } from '@/settings/services/api';
import { SettingCard, SettingLine } from '@/shell/setting/SettingLine';
import '@/settings/services/services.css';
import '@/settings/sales-feed/sales-feed.css';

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
      <div className="nv-plate nv-plate--pad sf-below">
        <h2 className="nv-h2">Instagram</h2>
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
    <SettingCard
      title="Instagram, lecture seule"
      lead="Impera lit tes publications et leurs chiffres. Il ne peut rien publier."
    >
      <SettingLine
        name="Ton compte Instagram"
        value={
          connected
            ? accountLineOf(account, new Date())
            : account.ready
              ? 'Pas branché'
              : 'Ton agence prépare le branchement.'
        }
        tone={toneOf(account)}
        below={
          label !== null || isConfirming || actions.outcome !== null ? (
            <div className="sf-below">
              {/* Under the words, so that they keep their width on her phone. */}
              {label === null ? null : (
                <button
                  type="button"
                  className="nv-btn nv-btn--neon sv-self-start"
                  disabled={actions.busy}
                  onClick={() => {
                    actions.connect(null);
                  }}
                >
                  {connected ? 'Rebrancher avec Instagram' : 'Connecter avec Instagram'}
                </button>
              )}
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
          ) : null
        }
      >
        {connected ? (
          <button
            type="button"
            className="nv-btn nv-btn--plain nv-btn--sm"
            disabled={actions.busy}
            onClick={() => {
              setIsConfirming(true);
            }}
          >
            Débrancher
          </button>
        ) : null}
      </SettingLine>
    </SettingCard>
  );
}
