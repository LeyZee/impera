import type { CreatorSummary, InstagramAccountStatus, InstagramAppStatus } from '@impera/contracts';
import { useCallback, useEffect, useState, type JSX } from 'react';

import { AppForm } from './AppForm';
import { ConfirmDisconnect, useInstagramActions, type InstagramActions } from './actions';
import { fetchInstagramAccount, fetchInstagramApp } from './api';
import { accountLineOf, cardDotOf, connectLabelOf, connectedLineOf, dotOf, type Dot } from './view';

import { fetchCreators } from '@/creators/api';
import { SignInAgain } from '@/settings/services/PasswordPrompt';
import { isForbidden, showError, type ShownError } from '@/settings/services/api';
import '@/settings/services/services.css';
import '@/settings/sales-feed/sales-feed.css';
import '@/settings/link-service/link-service.css';
import './instagram.css';

interface Row {
  readonly creator: CreatorSummary;
  readonly account: InstagramAccountStatus;
}

type Load =
  | { readonly kind: 'loading' }
  | { readonly kind: 'failed'; readonly error: ShownError }
  | { readonly kind: 'ready'; readonly app: InstagramAppStatus; readonly rows: readonly Row[] };

async function readRows(app: InstagramAppStatus): Promise<readonly Row[]> {
  if (app.state !== 'configured') return [];
  const creators = await fetchCreators();
  return Promise.all(
    creators.map(async (creator) => ({ creator, account: await fetchInstagramAccount(creator.id) })),
  );
}

/**
 * Réglages › Plateformes, « Instagram » (ADR 0120): her account read only. The agency's Meta application is given
 * once; after that, one button opens Instagram, she accepts, and the readings run on their own.
 */
export function InstagramCard(): JSX.Element | null {
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [isChangingApp, setIsChangingApp] = useState(false);
  const actions = useInstagramActions();

  const refresh = useCallback(async (): Promise<void> => {
    try {
      const app = await fetchInstagramApp();
      setLoad({ kind: 'ready', app, rows: await readRows(app) });
    } catch (error) {
      // The page's first card already says who may open Réglages: this one stays silent for anyone else.
      setLoad(isForbidden(error) ? { kind: 'loading' } : { kind: 'failed', error: showError(error) });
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

  const { app, rows } = load;
  const needsApp = app.state === 'not_configured' || app.state === 'needs_reconnect';
  const anyConnected = rows.some((row) => row.account.state !== 'not_connected');
  // One creator and nothing connected yet: the button stands in the card's head, one click and no list.
  const only = !anyConnected && rows.length === 1 ? rows[0] : undefined;
  const dot: Dot = needsApp
    ? app.state === 'needs_reconnect'
      ? 'bad'
      : 'off'
    : cardDotOf(rows.map((row) => row.account));

  return (
    <div className="nv-plate sf-key">
      <div className="sf-head">
        <span className="sv-dot sv-dot--big" data-dot={app.state === 'not_configured' ? 'must' : dot} />
        <div className="sf-head__text">
          <h2 className="nv-h2 sv-lead">
            Instagram{' '}
            <small className="sf-sub">
              {app.state === 'not_configured' ? 'à préparer une seule fois' : 'lecture seule'}
            </small>
          </h2>
          <p className="sv-muted sf-line" data-state={app.state} aria-live="polite">
            {headLineOf(app, rows)}
          </p>
        </div>
        {only === undefined || isChangingApp ? null : (
          <div className="sf-head__act">
            <button
              type="button"
              className="nv-btn nv-btn--neon"
              disabled={actions.busy}
              onClick={() => {
                actions.connect(only.creator.id);
              }}
            >
              Connecter avec Instagram
            </button>
          </div>
        )}
      </div>

      {needsApp || isChangingApp ? (
        <AppForm
          redirectUri={app.redirectUri}
          onSaved={() => {
            setIsChangingApp(false);
            void refresh();
          }}
          {...(isChangingApp
            ? {
                onCancel: () => {
                  setIsChangingApp(false);
                },
              }
            : {})}
        />
      ) : null}

      {only !== undefined || rows.length === 0 ? null : (
        <ul className="ig-rows">
          {rows.map((row) => (
            <AccountRow
              key={row.creator.id}
              row={row}
              actions={actions}
              onDisconnected={() => void refresh()}
            />
          ))}
        </ul>
      )}

      {actions.outcome}

      {/* The way out of a wrong secret, only while no account depends on the application. */}
      {app.state === 'configured' && !anyConnected && !isChangingApp ? (
        <button
          type="button"
          className="nv-btn nv-btn--plain nv-btn--sm sv-self-start ig-flush"
          onClick={() => {
            setIsChangingApp(true);
          }}
        >
          Changer l’application Meta
        </button>
      ) : null}
    </div>
  );
}

function headLineOf(app: InstagramAppStatus, rows: readonly Row[]): string {
  switch (app.state) {
    case 'off':
      return 'Cette installation ne peut pas encore garder un secret chiffré : cela se règle au déploiement, pas ici.';
    case 'not_configured':
      return 'Colle l’identifiant et le secret de ton application Meta. Ensuite, cette étape disparaît.';
    case 'needs_reconnect':
      return 'Le secret gardé ne se lit plus. Colle-le de nouveau.';
    case 'configured':
      if (rows.some((row) => row.account.state !== 'not_connected'))
        return connectedLineOf(rows.map((row) => row.account));
      return rows.length === 0
        ? 'Ajoute d’abord une créatrice : son compte Instagram se branche ici.'
        : 'Impera lira les publications et leurs chiffres, sans rien pouvoir publier.';
  }
}

function AccountRow({
  row: { creator, account },
  actions,
  onDisconnected,
}: {
  row: Row;
  actions: InstagramActions;
  onDisconnected: () => void;
}): JSX.Element {
  const [isConfirming, setIsConfirming] = useState(false);
  const label = connectLabelOf(account);
  return (
    <li className="ig-row">
      <div className="ig-row__main">
        <span className="sv-dot" data-dot={dotOf(account)} />
        <div className="ig-row__text">
          <b>{creator.displayName}</b>
          <span className="sv-muted">{accountLineOf(account, new Date())}</span>
        </div>
        <div className="sf-head__act">
          {label === null ? null : (
            <button
              type="button"
              className="nv-btn nv-btn--soft nv-btn--sm"
              disabled={actions.busy}
              aria-label={`${label} : ${creator.displayName}`}
              onClick={() => {
                actions.connect(creator.id);
              }}
            >
              {label}
            </button>
          )}
          {account.state === 'not_connected' ? null : (
            <button
              type="button"
              className="nv-btn nv-btn--plain nv-btn--sm ig-row__off"
              disabled={actions.busy}
              aria-label={`Débrancher : ${creator.displayName}`}
              onClick={() => {
                setIsConfirming(true);
              }}
            >
              Débrancher
            </button>
          )}
        </div>
      </div>
      {isConfirming ? (
        <ConfirmDisconnect
          whose={` de ${creator.displayName}`}
          onKeep={() => {
            setIsConfirming(false);
          }}
          onConfirm={() => {
            setIsConfirming(false);
            actions.disconnect(creator.id, onDisconnected);
          }}
        />
      ) : null}
    </li>
  );
}
