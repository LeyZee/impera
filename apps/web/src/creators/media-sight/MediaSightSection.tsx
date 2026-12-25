import { useQueryClient } from '@tanstack/react-query';
import { useState, type JSX } from 'react';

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
    note: 'Vocal, média verrouillé, trop lourd ou illisible : toujours un chatteur. Chaque média regardé compte dans ton plafond IA du jour.',
  },
  off: {
    state: 'Elle ne les voit pas',
    does: 'Quand un fan en envoie une, elle s’arrête et un chatteur doit répondre.',
    note: 'Si tu l’allumes, chaque photo ou vidéo regardée compte dans ton plafond IA du jour.',
  },
} as const;

/**
 * Créatrices › sa fiche › Lyah › « Selon le fan », the owner's alone: whether Lyah looks at what a fan sends (ADR 0199).
 * It saves at once, without a save bar, and shows the stored state: a refused change leaves the switch where it was.
 */
export function MediaSightSection({ creatorId }: { creatorId: string }): JSX.Element {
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
    <section className="nv-plate cc-card" aria-labelledby="ms-title">
      <div className="cc-row ms-row" data-on={on ? 'true' : 'false'}>
        <span className="cc-row__icon">
          <Icon name="photo" size={20} />
        </span>
        <div className="cc-row__words">
          <div className="cc-row__title">
            <h3 id="ms-title" className="nv-h3 cc-title">
              {TITLE}
            </h3>
            <span className="cc-state">{words.state}</span>
          </div>
          <p className="cc-muted ms-does">{words.does}</p>
          <p className="cc-muted">{words.note}</p>
        </div>
        <input
          type="checkbox"
          role="switch"
          className="nv-switch"
          checked={on}
          disabled={busy}
          aria-label={`${TITLE} : ${words.state.toLocaleLowerCase('fr-FR')}`}
          onChange={(event) => void toggle(event.target.checked)}
        />
      </div>
      {failed === null ? null : (
        <p className="cc-failed" role="alert">
          Rien n’a changé. {failed}
        </p>
      )}
    </section>
  );
}
