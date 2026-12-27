import { useQueryClient } from '@tanstack/react-query';
import { useId, useState, type JSX } from 'react';

import '../copilot/copilot.css';

import { mediaSightQueryKey, mediaSightWords, saveMediaSight, useMediaSight } from './api';
import './media-sight.css';

import { Icon } from '@/shell/Icon';

const TITLE = 'Photos et vidéos des fans';

/** What each state means for him, then what it costs or leaves to a chatter (maquette validée le 25/12). */
const WORDS = {
  on: {
    state: 'Elle les voit',
    does: 'Elle regarde ce qu’il envoie, puis prépare sa réponse.',
    note: 'Chaque média analysé compte dans ton plafond IA du jour.',
  },
  off: {
    state: 'Elle ne les voit pas',
    does: 'Quand un fan envoie une photo ou une vidéo, Lyah s’arrête et un chatteur doit répondre.',
    note: 'Si tu actives la vision, chaque média analysé compte dans ton plafond IA du jour.',
  },
} as const;

/**
 * Créatrices › sa fiche › Lyah › « Selon le fan », the owner's alone: whether Lyah looks at what a fan sends (ADR 0199).
 * It saves at once, without a save bar, and shows the stored state: a refused change leaves the switch where it was.
 */
export function MediaSightSection({ creatorId }: { creatorId: string }): JSX.Element {
  const id = useId();
  const query = useMediaSight(creatorId);
  const client = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);

  if (query.data === undefined) {
    return query.isError ? (
      <section className="nv-plate cc-card" aria-label={TITLE}>
        <p className="nv-h3 cc-title">Ce réglage ne se charge pas</p>
        <p className="cc-muted">{mediaSightWords(query.error)}</p>
        <button
          type="button"
          className="nv-btn nv-btn--soft cc-self-start"
          onClick={() => void query.refetch()}
        >
          Réessayer
        </button>
      </section>
    ) : (
      <section className="nv-plate cc-card cc-skeleton ms-skeleton" aria-busy="true" aria-label={TITLE} />
    );
  }

  const on = query.data.enabled;
  const words = on ? WORDS.on : WORDS.off;
  const toggle = async (enabled: boolean): Promise<void> => {
    setBusy(true);
    setFailed(null);
    try {
      client.setQueryData(mediaSightQueryKey(creatorId), await saveMediaSight(creatorId, enabled));
    } catch (error) {
      setFailed(mediaSightWords(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="nv-plate cc-card" aria-labelledby={id}>
      <div className="cc-row ms-row" data-on={on ? 'true' : 'false'}>
        <span className="cc-row__icon">
          <Icon name="photo" size={20} />
        </span>
        <div className="cc-row__words">
          <div className="cc-row__title">
            <h3 id={id} className="nv-h3 cc-title">
              {TITLE}
            </h3>
            <span className="cc-state">{words.state}</span>
          </div>
        </div>
        <input
          type="checkbox"
          role="switch"
          className="nv-switch"
          aria-describedby={`${id}-details`}
          checked={on}
          disabled={busy}
          aria-label={`${TITLE} : ${words.state.toLocaleLowerCase('fr-FR')}`}
          onChange={(event) => void toggle(event.target.checked)}
        />
      </div>
      <div id={`${id}-details`} className="ms-details">
        <p>{words.does}</p>
        {on ? (
          <p className="cc-muted">
            Un chatteur prend le relais pour un vocal ou un média verrouillé, trop lourd ou illisible.
          </p>
        ) : null}
        <p className="ms-cost">
          <strong>Budget IA</strong> · {words.note}
        </p>
        <p className="cc-muted" role="status">
          {busy ? 'Enregistrement…' : 'Le changement s’enregistre immédiatement.'}
        </p>
      </div>
      {failed === null ? null : (
        <p className="cc-failed" role="alert">
          Rien n’a changé. {failed}
        </p>
      )}
    </section>
  );
}
