import type { Platform, SalesFeedOverview, SalesFeedStatus } from '@impera/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState, type JSX } from 'react';

import { CheckPanel } from './CheckPanel';
import { ImportPanel } from './ImportPanel';
import { KeyRightsLine, SendingKeyLine } from './KeyAccess';
import { KeyForm } from './KeyForm';
import { ModelLinks, TeamLink } from './Links';
import {
  connectKey,
  connectWebhook,
  disconnect,
  disconnectWebhook,
  fetchFeeds,
  fetchOverview,
  newModelsQuery,
  salesFeedsQuery,
  type FeedResult,
} from './api';
import { platformName, shownOf, type Notice } from './shown';
import { capabilityLabel, dotOf, lineOf, quarantineLine, webhookViewOf, type FeedDot } from './view';

import { PasswordPrompt, SignInAgain } from '@/settings/services/PasswordPrompt';
import { isForbidden, isSessionExpired, ReauthRequired, type ShownError } from '@/settings/services/api';
import '@/settings/services/services.css';
import { Dialog } from '@/shell/Dialog';
import type { StateTone } from '@/shell/StateWord';
import { SettingCard, SettingLine } from '@/shell/setting/SettingLine';
import { Failure, Skeleton, SkeletonCard } from '@/shell/states';
import './sales-feed.css';

/** The page refreshes on its own: a key revoked at Reveal turns red without a reload. */
const REFRESH_MS = 30_000;

type Load<T> =
  | { kind: 'loading' }
  | { kind: 'failed'; error: ShownError; isForbidden: boolean }
  | { kind: 'ready'; value: T };

/**
 * Réglages › Plateformes (CRM-01, ADR 0050 §§ 3–5): the key of each platform's sales feed, its webhook, the creators to
 * import from it (CRM-07, ADR 0069), the owner's links of its models and its team, and the reliability check (CRM-02,
 * § 8). Nothing on this page ever shows the
 * key, even masked.
 */
export function SalesFeedSection(): JSX.Element {
  const [load, setLoad] = useState<Load<SalesFeedStatus[]>>({ kind: 'loading' });

  const refresh = useCallback(async (): Promise<void> => {
    try {
      setLoad({ kind: 'ready', value: await fetchFeeds() });
    } catch (error) {
      setLoad({ kind: 'failed', error: shownOf(error), isForbidden: isForbidden(error) });
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  if (load.kind !== 'ready') {
    return (
      <section className="sv-page" aria-busy={load.kind === 'loading'}>
        {load.kind === 'failed' ? (
          <Failed load={load} onRetry={() => void refresh()} />
        ) : (
          <Skeleton label="Chargement des plateformes…">
            <SkeletonCard lines={4} />
          </Skeleton>
        )}
      </section>
    );
  }
  return (
    <section className="sv-page">
      {load.value.map((feed) => (
        <FeedPanel key={feed.platform} platform={feed.platform} />
      ))}
    </section>
  );
}

function Failed({
  load,
  onRetry,
}: {
  load: { error: ShownError; isForbidden: boolean };
  onRetry: () => void;
}): JSX.Element {
  if (!load.isForbidden && !load.error.isSessionExpired) return <Failure onRetry={onRetry} />;
  return (
    <div className="nv-plate sv-next">
      <p className="sv-lead">
        {load.isForbidden ? 'Seul le propriétaire règle la lecture des ventes' : 'Ta session a expiré'}
      </p>
      <p className="sv-muted">{load.error.message}</p>
      {load.isForbidden ? null : <SignInAgain />}
    </div>
  );
}

/** A sensitive action waiting for the password and the code (ADR 0016, ADR 0046 § 3), run again once confirmed. */
type Pending = 'disconnect' | 'webhook' | 'unwebhook';
const PROMPT_LEADS: Record<Pending, string> = {
  disconnect: 'Pour retirer la clé, confirme ton mot de passe et ton code.',
  webhook: 'Pour inscrire le webhook, confirme ton mot de passe et ton code.',
  unwebhook: 'Pour couper la réception instantanée, confirme ton mot de passe et ton code.',
};

/** What did not happen, before the reason. */
const LEADS: Record<Pending, string> = {
  disconnect: 'La clé n’a pas été retirée.',
  webhook: 'Le webhook n’a pas été inscrit.',
  unwebhook: 'La réception instantanée n’a pas été coupée.',
};

const TONE_OF_DOT: Record<FeedDot, StateTone> = { ok: 'quiet', off: 'warn', low: 'warn', bad: 'danger' };

const KEY_BUTTON: Record<SalesFeedStatus['state'], string> = {
  not_connected: 'Connecter la clé',
  needs_reconnect: 'Reconnecter la clé',
  connected: 'Remplacer la clé',
};

function FeedPanel({ platform }: { platform: Platform }): JSX.Element {
  const name = platformName(platform);
  const [load, setLoad] = useState<Load<SalesFeedOverview>>({ kind: 'loading' });
  const [now, setNow] = useState(() => new Date());
  const [isKeyOpen, setIsKeyOpen] = useState(false);
  /** « Vérifier les comptes », a window of its own. */
  const [isChecking, setIsChecking] = useState(false);
  const [isConfirmingRemove, setIsConfirmingRemove] = useState(false);
  /** « Couper » asks first, as « Retirer la clé » does (recette L08-M05). */
  const [isConfirmingCut, setIsConfirmingCut] = useState(false);
  const [pending, setPending] = useState<Pending | null>(null);
  const [busy, setBusy] = useState<Pending | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  /** Only the latest refresh may land: an older answer arriving late would show a stale state. */
  const latest = useRef(0);
  const client = useQueryClient();

  const refresh = useCallback(async (): Promise<void> => {
    latest.current += 1;
    const ticket = latest.current;
    try {
      const overview = await fetchOverview(platform);
      if (ticket !== latest.current) return;
      setLoad({ kind: 'ready', value: overview });
      setNow(new Date());
    } catch (error) {
      if (ticket !== latest.current) return;
      const shown = shownOf(error);
      setLoad((current) =>
        current.kind === 'ready'
          ? current
          : { kind: 'failed', error: shown, isForbidden: isForbidden(error) },
      );
      if (isSessionExpired(error)) setNotice({ ...shown, tone: 'error' });
    }
  }, [platform]);

  /** A change of ours lands at once; the lists come with the next read. */
  const land = useCallback((overview: SalesFeedOverview): void => {
    latest.current += 1;
    setLoad({ kind: 'ready', value: overview });
    setNow(new Date());
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  // Each read of the panel after the first (an import, a model set aside or linked, the refresh) reads the tab's count
  // again with it; the first one comes with the tab's own read (Bilan, #550).
  const overview = load.kind === 'ready' ? load.value : null;
  const seenOverview = useRef(false);
  useEffect(() => {
    if (overview === null) return;
    if (seenOverview.current) void client.invalidateQueries({ queryKey: newModelsQuery.queryKey });
    // The Dashboard's line and Réglages' mark follow each read of the panel: a key connected again clears them at once.
    void client.invalidateQueries({ queryKey: salesFeedsQuery.queryKey });
    seenOverview.current = true;
  }, [overview, client]);

  const isIdle = !isKeyOpen && !isConfirmingRemove && !isConfirmingCut && pending === null && busy === null;
  useEffect(() => {
    if (!isIdle) return undefined;
    const timer = window.setInterval(() => void refresh(), REFRESH_MS);
    return () => {
      window.clearInterval(timer);
    };
  }, [refresh, isIdle]);

  /** Runs a sensitive action; a sign-in too old for it asks for the password and the code, then runs it again. */
  const run = (action: Pending): void => {
    setNotice(null);
    setBusy(action);
    const call: Promise<FeedResult | SalesFeedStatus> =
      action === 'disconnect'
        ? disconnect(platform)
        : action === 'webhook'
          ? connectWebhook(platform)
          : disconnectWebhook(platform);
    call
      .then(
        (result) => {
          if ('ok' in result && !result.ok) {
            setNotice({
              message: `${LEADS[action]} ${result.refusal.message}`,
              isSessionExpired: false,
              tone: 'error',
            });
          }
          return refresh();
        },
        (error: unknown) => {
          if (error instanceof ReauthRequired) {
            setPending(action);
            return;
          }
          setNotice({ ...shownOf(error, LEADS[action]), tone: 'error' });
        },
      )
      .finally(() => {
        setBusy(null);
      });
  };

  if (load.kind !== 'ready') {
    return (
      <div className="sf-feed" aria-busy={load.kind === 'loading'}>
        {load.kind === 'failed' ? (
          <Failed load={load} onRetry={() => void refresh()} />
        ) : (
          <Skeleton label="Chargement des plateformes…">
            <SkeletonCard lines={4} />
          </Skeleton>
        )}
      </div>
    );
  }

  const { status, models, accounts, chatters, listError, candidates, dismissed, keyRights, sendingKey } =
    load.value;
  const isConnected = status.state !== 'not_connected';
  const webhook = webhookViewOf(status.webhook, now);
  const canWebhook = status.state === 'connected';

  return (
    <div className="sf-feed">
      <SettingCard title={name}>
        <SettingLine
          name="Lecture des ventes"
          value={<span aria-live="polite">{lineOf(status, now)}</span>}
          tone={TONE_OF_DOT[dotOf(status)]}
          hint={
            isConnected && status.capabilities.length > 0
              ? `La clé, gardée chiffrée, lit : ${status.capabilities.map((one) => capabilityLabel(one).toLocaleLowerCase('fr')).join(', ')}.`
              : undefined
          }
          below={
            isKeyOpen || isConfirmingRemove || status.quarantined > 0 ? (
              <div className="sf-below">
                {status.quarantined > 0 ? (
                  <p className="sf-warn">{quarantineLine(status.quarantined)}</p>
                ) : null}
                {isKeyOpen ? (
                  <KeyForm
                    name={name}
                    label={`Clé de l’API CRM de ${name}`}
                    lead={`Pour ${isConnected ? 'remplacer' : 'connecter'} la clé de ${name}, confirme ton mot de passe et ton code.`}
                    steps={[
                      <>
                        Dans {name}, ouvre <b>Paramètres › CRM / API</b> et crée une clé.
                      </>,
                      <>
                        Coche tes modèles et tout le reste, <b>sauf</b> ce qui écrit aux fans : « Envoi de
                        messages », « Publication », « Mass DM » et « Message de bienvenue ».
                      </>,
                      <>
                        Colle-la ici : elle commence par «&nbsp;rvl_&nbsp;» et Impera la vérifie toute seule.
                      </>,
                    ]}
                    connect={(key) => connectKey(platform, key)}
                    onSaved={(saved) => {
                      setIsKeyOpen(false);
                      setNotice(null);
                      setLoad((current) =>
                        current.kind === 'ready'
                          ? { kind: 'ready', value: { ...current.value, status: saved } }
                          : current,
                      );
                      void refresh();
                    }}
                    onCancel={() => {
                      setIsKeyOpen(false);
                    }}
                  />
                ) : null}
                {isConfirmingRemove ? (
                  <div className="nv-confirm sv-confirm">
                    <p>
                      <b>Retirer la clé de {name} ?</b> Les ventes ne remontent plus et la réception
                      instantanée s’arrête aussi. Les ventes déjà enregistrées restent. Chez {name}, la clé
                      reste valide tant que tu ne la supprimes pas.
                    </p>
                    {/* As every confirmation of Réglages: « Garder » first, the destructive action on the right. */}
                    <div className="nv-confirm__actions">
                      <button
                        type="button"
                        className="nv-btn nv-btn--soft nv-btn--sm"
                        onClick={() => {
                          setIsConfirmingRemove(false);
                        }}
                      >
                        Garder
                      </button>
                      <button
                        type="button"
                        className="nv-btn nv-btn--soft nv-btn--destructive nv-btn--sm"
                        onClick={() => {
                          setIsConfirmingRemove(false);
                          run('disconnect');
                        }}
                      >
                        Retirer la clé
                      </button>
                    </div>
                  </div>
                ) : null}
              </div>
            ) : undefined
          }
        >
          {isKeyOpen ? null : (
            <>
              <button
                type="button"
                className={
                  status.state === 'connected' ? 'nv-btn nv-btn--soft nv-btn--sm' : 'nv-btn nv-btn--neon'
                }
                onClick={() => {
                  setIsConfirmingRemove(false);
                  setIsKeyOpen(true);
                }}
              >
                {KEY_BUTTON[status.state]}
              </button>
              {isConnected ? (
                <button
                  type="button"
                  className="nv-btn nv-btn--plain nv-btn--sm"
                  disabled={busy !== null}
                  onClick={() => {
                    setPending(null);
                    setIsConfirmingRemove(true);
                  }}
                >
                  Retirer
                </button>
              ) : null}
            </>
          )}
        </SettingLine>

        <KeyRightsLine status={status} rights={keyRights} now={now} />
        {sendingKey === null || !isConnected ? null : (
          <SendingKeyLine
            platform={platform}
            sendingKey={sendingKey}
            onChanged={() => {
              void refresh();
            }}
          />
        )}

        {canWebhook ? (
          <SettingLine
            name="Réception instantanée"
            value={
              webhook.kind === 'none'
                ? 'Une vente arrivera en quelques secondes au lieu d’une minute.'
                : webhook.line
            }
            below={
              webhook.kind === 'rejected' || isConfirmingCut ? (
                <div className="sf-below">
                  {webhook.kind === 'rejected' ? <p className="sf-warn">{webhook.warning}</p> : null}
                  {isConfirmingCut ? (
                    <div className="nv-confirm sv-confirm">
                      <p>
                        <b>Couper la réception instantanée ?</b> Les ventes arriveront dans la minute au lieu
                        de quelques secondes. Aucune vente n’est perdue, et tu peux la réactiver ensuite ; le
                        compte des ventes reçues par ce chemin repartira de zéro.
                      </p>
                      <div className="nv-confirm__actions">
                        <button
                          type="button"
                          className="nv-btn nv-btn--soft nv-btn--sm"
                          onClick={() => {
                            setIsConfirmingCut(false);
                          }}
                        >
                          Garder
                        </button>
                        <button
                          type="button"
                          className="nv-btn nv-btn--soft nv-btn--destructive nv-btn--sm"
                          onClick={() => {
                            setIsConfirmingCut(false);
                            run('unwebhook');
                          }}
                        >
                          Couper
                        </button>
                      </div>
                    </div>
                  ) : null}
                </div>
              ) : undefined
            }
          >
            <>
              {webhook.kind === 'active' ? null : (
                <button
                  type="button"
                  className={
                    webhook.kind === 'rejected'
                      ? 'nv-btn nv-btn--neon nv-btn--sm'
                      : 'nv-btn nv-btn--soft nv-btn--sm'
                  }
                  disabled={busy !== null}
                  onClick={() => {
                    setPending(null);
                    run('webhook');
                  }}
                >
                  {busy === 'webhook' ? 'Inscription…' : webhook.kind === 'none' ? 'Activer' : 'Réinscrire'}
                </button>
              )}
              {webhook.kind === 'none' ? null : (
                <button
                  type="button"
                  className="nv-btn nv-btn--plain nv-btn--sm"
                  disabled={busy !== null || isConfirmingCut}
                  onClick={() => {
                    setPending(null);
                    setIsConfirmingCut(true);
                  }}
                >
                  {busy === 'unwebhook' ? 'Coupure…' : 'Couper'}
                </button>
              )}
            </>
          </SettingLine>
        ) : null}
        {isConnected ? <TeamLink platform={platform} /> : null}
        {/* The check reads the platform's statistics: only while the key is read (CRM-02). */}
        {status.state === 'connected' ? (
          <SettingLine name="Vérifier les comptes" value={`Compare Impera et ${name} au centime.`}>
            <button
              type="button"
              className="nv-btn nv-btn--soft nv-btn--sm"
              aria-haspopup="dialog"
              onClick={() => {
                setIsChecking(true);
              }}
            >
              Vérifier
            </button>
          </SettingLine>
        ) : null}
      </SettingCard>
      {pending === null ? null : (
        <div className="nv-confirm sv-confirm">
          <PasswordPrompt
            lead={PROMPT_LEADS[pending]}
            onConfirmed={() => {
              const action = pending;
              setPending(null);
              run(action);
            }}
            onCancel={() => {
              setPending(null);
            }}
          />
        </div>
      )}
      {notice === null ? null : (
        <>
          <p className="sv-notice" role="alert" data-tone={notice.tone}>
            {notice.message}
          </p>
          {notice.isSessionExpired ? <SignInAgain /> : null}
        </>
      )}

      {isConnected ? (
        <>
          {listError === null ? null : (
            <p className="sf-warn sf-list-error">
              {name} n’a pas renvoyé la liste à jour de ses modèles et de son équipe. Les liens déjà posés
              restent ; la page réessaie toute seule.
            </p>
          )}
          {/* Her creators to add first (CRM-07): what the links below are made of. */}
          <ImportPanel platform={platform} candidates={candidates} dismissed={dismissed} onChanged={land} />
          <ModelLinks platform={platform} models={models} accounts={accounts} onChanged={land} />
          {isChecking ? (
            <Dialog
              title="Vérifier les comptes"
              lead={`Avant qu’un compte passe sur le net de ${name}, compare au centime le registre d’Impera avec les statistiques de ${name}. Rien n’est écrit, aucun montant ne bouge.`}
              className="sf-dialog"
              onClose={() => {
                setIsChecking(false);
              }}
            >
              <CheckPanel platform={platform} models={models} chatters={chatters} />
            </Dialog>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
