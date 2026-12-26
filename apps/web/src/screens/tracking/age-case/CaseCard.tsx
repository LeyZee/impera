import type { AgeCase, FanFlagsView } from '@impera/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useState, type JSX, type ReactNode } from 'react';

import { showAlertingMessage } from '../age/AlertContext';

import { ageCasesKey, decideLift, reportMinor, useAgeSettled, type AgeChange } from './api';
import {
  REASON_LINES,
  conversationLink,
  isRed,
  isWeak,
  stageOf,
  supportMessage,
  whenOf,
  type CaseStage,
} from './model';
import './case.css';

import { readerZone } from '@/scheduling/time';
import { setFanFlag } from '@/screens/tracking/api';

const ICONS = {
  age: 'M12 4.5a3.5 3.5 0 1 1 0 7 3.5 3.5 0 0 1 0-7zM5 20c.6-4 3.4-6 7-6s6.4 2 7 6',
  hist: 'M12 3.5a8.5 8.5 0 1 1 0 17 8.5 8.5 0 0 1 0-17zM12 7.5V12l3 2',
  ok: 'M5 12.5l4.5 4.5L19 7',
  copy: 'M10 8h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-8a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2zM16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2',
} as const;

function Icon({ d }: { d: string }): JSX.Element {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

/**
 * What Impera read of a fan's age and did, then what is left to a person (ADR 0178): put him back, or « Bloquer et
 * signaler » and its guide. Under the banner of his conversation, which already says who he is and what is cut.
 */
export function CaseCard({
  creatorId,
  item,
  onFinished,
  onClose,
}: {
  creatorId: string;
  item: AgeCase;
  /** The last step ticked: the card stays, with its trace, until « Fermer ». */
  onFinished: (view: FanFlagsView) => void;
  onClose: () => void;
}): JSX.Element {
  const zone = readerZone();
  const stage = stageOf(item.flags);
  const client = useQueryClient();
  const settled = useAgeSettled(creatorId);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [why, setWhy] = useState(false);

  const act = async (gesture: () => Promise<AgeChange>): Promise<boolean> => {
    setPending(true);
    setError(null);
    const result = await gesture();
    setPending(false);
    if (!result.ok) {
      setError(result.message);
      return false;
    }
    settled(result.view);
    if (result.view.flags.minorReport?.reportedAt !== undefined) onFinished(result.view);
    await client.invalidateQueries({ queryKey: ageCasesKey(creatorId) });
    return true;
  };
  const step = (name: 'decide' | 'blocked' | 'reported'): void =>
    void act(() => reportMinor(creatorId, item.fanId, name));
  const lift = (reason: string): Promise<boolean> =>
    act(() => setFanFlag(creatorId, item.fanId, { flag: 'ageConfirmedAt', set: true, reason }));

  const red = isRed(item.flags);
  return (
    <section className={`mc-card${red ? '' : ' mc-amber'}`}>
      {stage === 'strong' || stage === 'doubt' ? <Facts creatorId={creatorId} item={item} /> : null}
      {stage === 'request' ? <Request item={item} zone={zone} /> : null}
      {stage === 'blocking' || stage === 'reporting' || stage === 'done' ? (
        <Guide item={item} stage={stage} zone={zone} pending={pending} step={step} onClose={onClose} />
      ) : why ? (
        <Why
          stage={stage}
          pseudo={item.pseudo}
          pending={pending}
          onCancel={() => {
            setWhy(false);
          }}
          onConfirm={(reason) => void lift(reason)}
        />
      ) : (
        <Actions stage={stage} pending={pending}>
          {stage === 'strong' ? (
            <>
              <button
                type="button"
                className="nv-btn nv-btn--neon"
                disabled={pending}
                onClick={() => {
                  step('decide');
                }}
              >
                Bloquer et signaler
              </button>
              <button
                type="button"
                className="nv-btn nv-btn--soft"
                disabled={pending}
                onClick={() => {
                  setWhy(true);
                }}
              >
                Réactiver
              </button>
            </>
          ) : stage === 'doubt' ? (
            <>
              <button
                type="button"
                className="nv-btn nv-btn--soft"
                disabled={pending}
                onClick={() => {
                  setWhy(true);
                }}
              >
                Réactiver
              </button>
              <button
                type="button"
                className="nv-btn nv-btn--plain"
                disabled={pending}
                onClick={() => {
                  step('decide');
                }}
              >
                C’est un mineur
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                className="nv-btn nv-btn--soft"
                disabled={pending}
                onClick={() => void act(() => decideLift(creatorId, item.fanId, true))}
              >
                Valider la levée
              </button>
              <button
                type="button"
                className="nv-btn nv-btn--plain"
                disabled={pending}
                onClick={() => void act(() => decideLift(creatorId, item.fanId, false))}
              >
                Refuser
              </button>
            </>
          )}
        </Actions>
      )}
      {error === null ? null : (
        <p className="nv-note nv-note--danger" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}

const ACTIONS_NOTE: Partial<Record<CaseStage, string>> = {
  strong: '« Réactiver » si c’est un adulte. Sinon, bloque et signale. Personne ne lui écrit en attendant.',
  doubt: '« C’est un mineur » ouvre le guide pour le bloquer et le signaler.',
  request: 'Le chatteur ne lève jamais seul\u00a0: ta réponse est gardée.',
};

function Actions({
  stage,
  pending,
  children,
}: {
  stage: CaseStage;
  pending: boolean;
  children: ReactNode;
}): JSX.Element {
  return (
    <div className="mc-acts" aria-busy={pending}>
      {children}
      <p className="mc-quiet">{ACTIONS_NOTE[stage]}</p>
    </div>
  );
}

/** What Impera read, in shapes, and what it did on its own (scene 1). His words stay in the conversation. */
function Facts({ creatorId, item }: { creatorId: string; item: AgeCase }): JSX.Element {
  const zone = readerZone();
  const disputed = item.flags.ageDisputed;
  const alert = disputed?.alert;
  const link = conversationLink(item, creatorId);
  const strong = disputed?.strong === true;
  const weak = isWeak(item.flags);
  const done = [
    'Lyah ne lui écrit plus',
    'Sourdine\u00a0: plus aucun envoi depuis Impera',
    'Script arrêté, ventes gelées',
  ];
  return (
    <div className={weak ? undefined : 'mc-cols'}>
      <div>
        <p className="mc-sec">Ce qu’Impera a relevé</p>
        <ul className="mc-facts">
          <li>
            <span className={`mc-ic mc-ic--${strong ? 'bad' : 'warn'}`}>
              <Icon d={ICONS.age} />
            </span>
            <span>
              {REASON_LINES[alert?.reason ?? 'team']}
              {alert?.at === undefined ? null : <small>{whenOf(alert.at, zone)}</small>}
            </span>
          </li>
          {alert?.readLate === true && disputed !== undefined ? (
            <li>
              <span className="mc-ic mc-ic--warn">
                <Icon d={ICONS.hist} />
              </span>
              <span>
                {`Relevé par Impera le ${whenOf(disputed.since, zone)}, dans l’historique`}
                <small>à la lecture des anciennes conversations</small>
              </span>
            </li>
          ) : null}
        </ul>
        <p className="mc-quiet mc-gap">
          Ses mots ne sont jamais recopiés ici.{' '}
          {link === null ? null : (
            <Link to="/suivi" search={link} className="mc-link" onClick={showAlertingMessage}>
              Voir le message
            </Link>
          )}
        </p>
      </div>
      {/* A mere suspicion cut nothing: his banner says it all already (Design, 24/12). */}
      {weak ? null : (
        <div>
          <p className="mc-sec">
            {disputed === undefined
              ? 'Déjà fait par Impera'
              : `Déjà fait par Impera, ${whenOf(disputed.since, zone)}`}
          </p>
          <ul className="mc-facts">
            {done.map((line) => (
              <li key={line}>
                <span className="mc-ic mc-ic--ok">
                  <Icon d={ICONS.ok} />
                </span>
                <span>{line}</span>
              </li>
            ))}
          </ul>
          <p className="mc-quiet mc-gap">
            {strong
              ? 'Tout cela se défait d’un geste. Bloquer et signaler, non.'
              : 'Les chatteurs ne lui écrivent pas non plus.'}
          </p>
        </div>
      )}
    </div>
  );
}

/** A chatter's request: his reason, as he wrote it (scene 15). */
function Request({ item, zone }: { item: AgeCase; zone: string }): JSX.Element | null {
  const request = item.flags.ageLiftRequest;
  if (request === undefined) return null;
  return (
    <div className="mc-ask">
      <span>{`« ${request.reason} »`}</span>
      <small>{`La raison écrite par ${item.requestedByName ?? 'un chatteur'}, ${whenOf(request.at, zone)}`}</small>
    </div>
  );
}

/** « Fausse alerte » or « Lever le doute »: the reason is written first, the button stays off without it (scene 2). */
function Why({
  stage,
  pseudo,
  pending,
  onCancel,
  onConfirm,
}: {
  stage: CaseStage;
  pseudo: string;
  pending: boolean;
  onCancel: () => void;
  onConfirm: (reason: string) => void;
}): JSX.Element {
  const [reason, setReason] = useState('');
  const strong = stage === 'strong';
  const empty = reason.trim() === '';
  return (
    <div className="mc-why">
      <h3 className="nv-h3">{'Réactiver\u00a0: pourquoi\u00a0?'}</h3>
      <p>
        {strong
          ? `Tu confirmes que ${pseudo} est majeur. La sourdine tombe, Lyah et les ventes reprennent. Ta raison, ton nom et l’heure sont gardés.`
          : `Tu confirmes que ${pseudo} est majeur. Lyah et les chatteurs peuvent lui réécrire. Ta raison, ton nom et l’heure sont gardés.`}
      </p>
      <label className="nv-field">
        <span className="nv-field__label">Ta raison</span>
        <textarea
          // The button is gone once clicked: the keyboard lands where the next step is.
          autoFocus
          className="nv-field__control"
          rows={3}
          maxLength={500}
          value={reason}
          disabled={pending}
          placeholder={
            strong ? 'Ex. : il parlait de son fils, pas de lui' : 'Ex. : sa fiche affiche un âge vérifié'
          }
          onChange={(event) => {
            setReason(event.target.value);
          }}
        />
      </label>
      {empty ? (
        <span className="mc-need">Raison obligatoire&nbsp;: sans elle, le bouton reste éteint.</span>
      ) : null}
      <div className="mc-r">
        <button
          type="button"
          className="nv-btn nv-btn--soft"
          disabled={pending || empty}
          onClick={() => {
            onConfirm(reason.trim());
          }}
        >
          Il est majeur, réactiver
        </button>
        <button type="button" className="nv-btn nv-btn--plain" disabled={pending} onClick={onCancel}>
          Annuler
        </button>
      </div>
    </div>
  );
}

/**
 * After « Bloquer et signaler »: three steps, one active at a time, each ticked by hand since Impera cannot see what
 * happens in Reveal (scenes 3 to 5).
 */
function Guide({
  item,
  stage,
  zone,
  pending,
  step,
  onClose,
}: {
  item: AgeCase;
  stage: 'blocking' | 'reporting' | 'done';
  zone: string;
  pending: boolean;
  step: (name: 'blocked' | 'reported') => void;
  onClose: () => void;
}): JSX.Element {
  const report = item.flags.minorReport;
  const [copied, setCopied] = useState<boolean | null>(null);
  const message = supportMessage(item, new Date());
  const copy = (): void => {
    navigator.clipboard.writeText(message).then(
      () => {
        setCopied(true);
      },
      () => {
        setCopied(false);
      },
    );
  };
  return (
    <>
      <ol className="mc-steps">
        <li className={`mc-step ${stage === 'blocking' ? 'is-now' : 'is-done'}`}>
          <span className="mc-step__n">{stage === 'blocking' ? '1' : <Icon d={ICONS.ok} />}</span>
          <div>
            <h3 className="nv-h3">Bloque-le dans Reveal</h3>
            {stage === 'blocking' ? (
              <>
                <p>
                  Le blocage se fait dans la messagerie de Reveal, depuis sa conversation. C’est le seul vrai
                  verrou&nbsp;: une fois bloqué, plus personne ne peut lui écrire, même par un envoi groupé.
                </p>
                <div className="mc-r">
                  <button
                    type="button"
                    className="nv-btn nv-btn--neon"
                    disabled={pending}
                    onClick={() => {
                      step('blocked');
                    }}
                  >
                    C’est bloqué
                  </button>
                </div>
              </>
            ) : report?.blockedAt === undefined ? null : (
              <span className="mc-done">{`Fait ${whenOf(report.blockedAt, zone)}`}</span>
            )}
          </div>
        </li>
        <li
          className={`mc-step ${stage === 'blocking' ? 'is-later' : stage === 'reporting' ? 'is-now' : 'is-done'}`}
        >
          <span className="mc-step__n">{stage === 'done' ? <Icon d={ICONS.ok} /> : '2'}</span>
          <div>
            <h3 className="nv-h3">Signale-le au support de Reveal</h3>
            {stage === 'blocking' ? (
              <p>
                Reveal n’a pas de bouton pour signaler&nbsp;: le message est déjà prêt, tu n’auras qu’à le
                copier.
              </p>
            ) : stage === 'reporting' ? (
              <>
                <p>
                  Reveal n’a pas de bouton pour signaler&nbsp;: seul son support le reçoit. Le message est
                  prêt, tu le copies et tu l’envoies.
                </p>
                <div className="mc-msg">{message}</div>
                <div className="mc-r">
                  <button type="button" className="nv-btn nv-btn--neon" onClick={copy}>
                    <Icon d={ICONS.copy} />
                    {copied === true ? 'Copié' : 'Copier le message'}
                  </button>
                  <button
                    type="button"
                    className="nv-btn nv-btn--soft"
                    disabled={pending}
                    onClick={() => {
                      step('reported');
                    }}
                  >
                    C’est envoyé
                  </button>
                  {copied === false ? (
                    <span className="mc-need" role="status">
                      La copie a échoué&nbsp;: sélectionne le texte à la main.
                    </span>
                  ) : null}
                </div>
              </>
            ) : report?.reportedAt === undefined ? null : (
              <span className="mc-done">{`Fait ${whenOf(report.reportedAt, zone)}`}</span>
            )}
          </div>
        </li>
        {stage === 'done' ? null : (
          <li className="mc-step is-later">
            <span className="mc-step__n">3</span>
            <div>
              <h3 className="nv-h3">C’est gardé</h3>
              <p>
                La date et ton nom s’inscrivent sur sa fiche. La conversation n’est jamais supprimée&nbsp;:
                elle sert de preuve.
              </p>
            </div>
          </li>
        )}
      </ol>
      {stage === 'done' && report?.reportedAt !== undefined ? (
        <>
          <div className="mc-trace">
            <span className="mc-ic mc-ic--ok">
              <Icon d={ICONS.ok} />
            </span>
            <span>
              <b>{`Bloqué et signalé ${whenOf(report.reportedAt, zone)}.`}</b> La conversation est gardée
              comme preuve, jamais supprimée.
            </span>
          </div>
          <div className="mc-r">
            <p className="mc-quiet">
              Quand c’est un manager qui tranche, le propriétaire est prévenu aussitôt.
            </p>
            <button type="button" className="nv-btn nv-btn--plain nv-btn--sm" onClick={onClose}>
              Fermer
            </button>
          </div>
        </>
      ) : null}
    </>
  );
}
