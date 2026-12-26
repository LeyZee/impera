import type { CreatorSummary, InstagramAccountStatus, InstagramAppStatus } from '@impera/contracts';
import { useCallback, useEffect, useState, type JSX } from 'react';

import { AppForm } from './AppForm';
import { ConfirmDisconnect, useInstagramActions, type InstagramActions } from './actions';
import { fetchInstagramAccount, fetchInstagramApp } from './api';
import { accountLineOf, connectLabelOf, connectedLineOf, toneOf } from './view';

import { fetchCreators } from '@/creators/api';
import { SignInAgain } from '@/settings/services/PasswordPrompt';
import { isForbidden, showError, type ShownError } from '@/settings/services/api';
import { SettingCard, SettingLine } from '@/shell/setting/SettingLine';
import { useAimed } from '@/shell/setting/useAimed';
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

/** Its place in Réglages › Plateformes, for a link elsewhere: it is the last card there, under the screen. */
const ANCHOR = 'instagram';

/**
 * Réglages › Plateformes, « Instagram » (ADR 0120): her account read only. The agency's Meta application is given
 * once; after that, one button opens Instagram, she accepts, and the readings run on their own.
 */
export function InstagramCard(): JSX.Element | null {
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [isChangingApp, setIsChangingApp] = useState(false);
  const actions = useInstagramActions();
  useAimed(ANCHOR, load.kind === 'ready');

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

  const { app, rows } = load;
  const needsApp = app.state === 'not_configured' || app.state === 'needs_reconnect';
  const anyConnected = rows.some((row) => row.account.state !== 'not_connected');
  // One creator and nothing connected yet: her button is the card's one gesture, in neon.
  const isOnly = !anyConnected && rows.length === 1;
  const appForm = (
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
  );

  return (
    <SettingCard anchor={ANCHOR} title="Instagram, lecture seule" lead={headLineOf(app, rows)}>
      {app.state === 'off' ? <SettingLine name="Branchement" value="Indisponible" /> : null}
      {needsApp ? (
        <SettingLine
          name="Application Meta de l’agence"
          value={app.state === 'needs_reconnect' ? 'À coller de nouveau' : 'À préparer une seule fois'}
          tone={app.state === 'needs_reconnect' ? 'danger' : 'quiet'}
          below={appForm}
        />
      ) : null}
      {isChangingApp
        ? null
        : rows.map((row) => (
            <AccountLine
              key={row.creator.id}
              row={row}
              actions={actions}
              isOnly={isOnly}
              onDisconnected={() => void refresh()}
            />
          ))}
      {/* The way out of a wrong secret, only while no account depends on the application. */}
      {app.state === 'configured' && !anyConnected ? (
        <SettingLine
          name="Application Meta de l’agence"
          value="Enregistrée"
          below={isChangingApp ? appForm : null}
        >
          {isChangingApp ? null : (
            <button
              type="button"
              className="nv-btn nv-btn--plain nv-btn--sm"
              onClick={() => {
                setIsChangingApp(true);
              }}
            >
              Changer
            </button>
          )}
        </SettingLine>
      ) : null}
      {actions.outcome === null ? null : <li className="ig-outcome">{actions.outcome}</li>}
    </SettingCard>
  );
}

function headLineOf(app: InstagramAppStatus, rows: readonly Row[]): string {
  switch (app.state) {
    case 'off':
      return 'Cette installation ne peut pas encore garder un secret chiffré : cela se règle au déploiement, pas ici.';
    case 'not_configured':
      return 'Colle l’identifiant et le secret de ton application Meta. Ensuite, chaque compte se branche en un clic.';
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

function AccountLine({
  row: { creator, account },
  actions,
  isOnly,
  onDisconnected,
}: {
  row: Row;
  actions: InstagramActions;
  isOnly: boolean;
  onDisconnected: () => void;
}): JSX.Element {
  const [isConfirming, setIsConfirming] = useState(false);
  const label = connectLabelOf(account);
  return (
    <SettingLine
      name={creator.displayName}
      value={accountLineOf(account, new Date())}
      tone={toneOf(account)}
      below={
        isConfirming ? (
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
        ) : null
      }
    >
      {label === null ? null : (
        <button
          type="button"
          className={isOnly ? 'nv-btn nv-btn--neon' : 'nv-btn nv-btn--soft nv-btn--sm'}
          disabled={actions.busy}
          aria-label={isOnly ? undefined : `${label} : ${creator.displayName}`}
          onClick={() => {
            actions.connect(creator.id);
          }}
        >
          {isOnly ? 'Connecter avec Instagram' : label}
        </button>
      )}
      {account.state === 'not_connected' ? null : (
        <button
          type="button"
          className="nv-btn nv-btn--plain nv-btn--sm"
          disabled={actions.busy}
          aria-label={`Débrancher : ${creator.displayName}`}
          onClick={() => {
            setIsConfirming(true);
          }}
        >
          Débrancher
        </button>
      )}
    </SettingLine>
  );
}
