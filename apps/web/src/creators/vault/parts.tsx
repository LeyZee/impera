import type { CreatorId, PlatformAccountId, VaultMediaView } from '@impera/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState, type JSX } from 'react';

import { reviewVaultDescription, vaultChoicesKey, vaultPreviewUrl } from './api';
import { descriptionLine, type MediaChoice } from './choice';
import { durationLine, mediaKindLine, suggestedLine, uploadedLine, waveOf } from './model';
import { previewOf } from './preview';

import { Dialog } from '@/shell/Dialog';
import { Icon } from '@/shell/Icon';

/*
 * The pieces of her vault's screen: a media's sheet, its pictures (the platform's blur, the sharp small one read on a
 * gesture), a voice note's drawn wave, and the icons.
 */

/**
 * One media's sheet, over the page (the app's own `Dialog`: a sheet from the bottom on a phone, a panel on a computer):
 * its sharp small picture, what it is, when it came, Reveal's own text and range, and the way to the one before or after
 * (the arrows of the keyboard too).
 */
export function MediaSheet({
  creatorId,
  platformAccountId,
  media,
  rank,
  count,
  choice,
  onStep,
  onClose,
}: {
  creatorId: CreatorId;
  /** The account its folder is read from: a description is reviewed under it. */
  platformAccountId: PlatformAccountId;
  media: VaultMediaView;
  rank: number;
  count: number;
  /** Imported or not, and its description (ADR 0145 § 5). */
  choice: MediaChoice;
  onStep: (by: -1 | 1) => void;
  onClose: () => void;
}): JSX.Element {
  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'ArrowLeft') onStep(-1);
      if (event.key === 'ArrowRight') onStep(1);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
    };
  }, [onStep]);
  const described = descriptionLine(choice);
  // What became of the sharp picture of this media: the note says it was read only once it was (PRO1-10).
  const [sharp, setSharp] = useState<{ readonly id: string; readonly state: SharpState } | null>(null);
  const sharpState = sharp?.id === media.platformMediaId ? sharp.state : 'loading';

  return (
    <Dialog
      title={mediaKindLine(media)}
      lead={uploadedLine(media.uploadedAt)}
      className="vx-dialog"
      onClose={onClose}
    >
      <div className="vx-sheet">
        <div
          key={media.platformMediaId}
          className={`vx-sheet__preview vx-tile--${media.kind}${media.removed ? ' vx-tile--removed' : ''}`}
        >
          {media.kind === 'audio' ? (
            <VoiceFace seed={media.platformMediaId} bars={28} />
          ) : (
            <>
              <Preview hash={media.blurhash} />
              <Sharp
                creatorId={creatorId}
                media={media}
                onState={(state) => {
                  setSharp({ id: media.platformMediaId, state });
                }}
              />
            </>
          )}
          {media.kind !== 'image' && media.durationSeconds !== null ? (
            <span className="vx-tile__time nv-num" aria-hidden="true">
              {durationLine(media.durationSeconds)}
            </span>
          ) : null}
          {media.removed ? (
            <span className="vx-tile__gone" aria-hidden="true">
              <GoneIcon />
              Retiré
            </span>
          ) : null}
        </div>
        <div className="vx-sheet__steps">
          <button
            type="button"
            className="nv-btn nv-btn--soft nv-btn--sm vx-sheet__step"
            aria-label="Média précédent"
            disabled={rank <= 1}
            onClick={() => {
              onStep(-1);
            }}
          >
            <span className="vx-sheet__back" aria-hidden="true">
              <ChevronIcon />
            </span>
          </button>
          <span className="ps-muted nv-num">
            {rank} sur {count}
          </span>
          <button
            type="button"
            className="nv-btn nv-btn--soft nv-btn--sm vx-sheet__step"
            aria-label="Média suivant"
            disabled={rank >= count}
            onClick={() => {
              onStep(1);
            }}
          >
            <span aria-hidden="true">
              <ChevronIcon />
            </span>
          </button>
        </div>
        {media.removed ? (
          <p className="vx-sheet__gone">Retiré de Reveal : gardé ici avec ses descriptions.</p>
        ) : null}
        <dl className="vx-sheet__facts">
          <div className="vx-sheet__fact">
            <dt className="nv-eyebrow">Dans Impera</dt>
            <dd className="vx-sheet__state">
              <span className={`vp-badge${choice.imported ? ' vp-badge--in' : ''}`}>
                {choice.imported ? <CheckIcon /> : null}
                {choice.imported ? 'Importé' : 'Non importé'}
              </span>
              {choice.description === 'described' ? (
                <span className="vp-badge vp-badge--described">
                  <SparkIcon />
                  {choice.validated ? 'Description validée' : 'Décrit'}
                </span>
              ) : (
                <span className={`vx-sheet__said vx-sheet__said--${described.tone}`}>{described.text}</span>
              )}
            </dd>
          </div>
          {choice.description === 'described' && choice.excerpt !== null ? (
            <div className="vx-sheet__fact">
              <dt className="nv-eyebrow">Sa description, pour Lyah</dt>
              <dd className="vx-sheet__excerpt">
                {choice.descriptionId === null ? (
                  choice.excerpt
                ) : (
                  <DescriptionReview
                    key={choice.descriptionId}
                    creatorId={creatorId}
                    platformAccountId={platformAccountId}
                    platformMediaId={media.platformMediaId}
                    choice={choice}
                  />
                )}
              </dd>
            </div>
          ) : null}
          <div className="vx-sheet__fact">
            <dt className="nv-eyebrow">Texte de Reveal</dt>
            <dd>{media.platformDescription ?? <span className="ps-muted">Aucun texte dans Reveal.</span>}</dd>
          </div>
          {media.suggestedPriceMinor === null ? null : (
            <div className="vx-sheet__fact">
              <dt className="nv-eyebrow">Prix suggéré par Reveal</dt>
              <dd className="nv-num">{suggestedLine(media.suggestedPriceMinor)}</dd>
            </div>
          )}
        </dl>
        {media.kind === 'audio' || media.removed || sharpState === 'loading' ? null : (
          <p className="vx-note">
            {sharpState === 'shown'
              ? 'Image lue dans Reveal à l’instant, jamais gardée par Impera.'
              : 'Aperçu indisponible : sa session Reveal n’est pas lisible.'}
          </p>
        )}
      </div>
    </Dialog>
  );
}

/**
 * A media's description on its sheet, whole, and the person's say on it (REV-02): « Valider la description » as it is,
 * or « Corriger » it and validate the words written. A script made of her vault asks this of each of its media before
 * it can be « Prêt pour Reveal ». One gesture at a time: a second click while one goes asks nothing.
 */
function DescriptionReview({
  creatorId,
  platformAccountId,
  platformMediaId,
  choice,
}: {
  creatorId: CreatorId;
  platformAccountId: PlatformAccountId;
  platformMediaId: string;
  choice: MediaChoice;
}): JSX.Element {
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const text = choice.detailed ?? choice.excerpt ?? '';
  const descriptionId = choice.descriptionId;
  if (descriptionId === null) return <>{text}</>;

  const send = async (detailed: string | null): Promise<void> => {
    if (busy) return;
    setBusy(true);
    setSaid(null);
    const answer = await reviewVaultDescription(
      creatorId,
      platformMediaId,
      detailed === null
        ? { kind: 'validate', platformAccountId, descriptionId }
        : { kind: 'correct', platformAccountId, descriptionId, detailed },
    );
    setBusy(false);
    if (answer === 'stale') {
      setSaid('Cette description a changé entre-temps : relis la nouvelle avant de la valider.');
      void queryClient.invalidateQueries({ queryKey: vaultChoicesKey(creatorId) });
      return;
    }
    if (answer === null) {
      setSaid('Rien n’a été enregistré : le serveur ne répond pas. Réessaie dans un instant.');
      return;
    }
    queryClient.setQueryData(vaultChoicesKey(creatorId), answer);
    setDraft(null);
  };

  if (draft !== null) {
    const empty = draft.trim() === '';
    return (
      <form
        className="vx-review"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          if (!empty) void send(draft.trim());
        }}
      >
        <label className="nv-field">
          <span className="nv-field__label">Sa description corrigée</span>
          <textarea
            className="nv-field__control nv-glass vx-review__text"
            rows={5}
            maxLength={6000}
            value={draft}
            onChange={(event) => {
              setDraft(event.target.value);
            }}
          />
        </label>
        {empty ? <p className="vx-review__said">Écris ce que l’on voit sur ce média.</p> : null}
        <div className="vx-review__actions">
          <button type="submit" className="nv-btn nv-btn--neon nv-btn--sm" disabled={busy || empty}>
            Enregistrer et valider
          </button>
          <button
            type="button"
            className="nv-btn nv-btn--soft nv-btn--sm"
            disabled={busy}
            onClick={() => {
              setDraft(null);
              setSaid(null);
            }}
          >
            Annuler
          </button>
        </div>
        {said === null ? null : (
          <p className="vx-review__said vx-review__said--warn" role="alert">
            {said}
          </p>
        )}
      </form>
    );
  }

  return (
    <div className="vx-review">
      <span>{text}</span>
      {choice.validated ? (
        <span className="vx-review__said">Validée : les scripts peuvent la lire.</span>
      ) : (
        <span className="vx-review__said">
          À valider : un script ne peut pas passer « Prêt pour Reveal » sans elle.
        </span>
      )}
      <div className="vx-review__actions">
        {choice.validated ? null : (
          <button
            type="button"
            className="nv-btn nv-btn--neon nv-btn--sm"
            disabled={busy}
            onClick={() => void send(null)}
          >
            Valider la description
          </button>
        )}
        <button
          type="button"
          className="nv-btn nv-btn--soft nv-btn--sm"
          disabled={busy}
          onClick={() => {
            setDraft(text);
            setSaid(null);
          }}
        >
          Corriger
        </button>
      </div>
      {said === null ? null : (
        <p className="vx-review__said vx-review__said--warn" role="alert">
          {said}
        </p>
      )}
    </div>
  );
}

/** A voice note's face: the theme's surface and a drawn wave (`waveOf`), never a grey blur that reads as disabled. */
export function VoiceFace({ seed, bars }: { seed: string; bars: number }): JSX.Element {
  const wave = waveOf(seed, bars);
  return (
    <span className="vx-voice" aria-hidden="true">
      <svg className="vx-voice__wave" viewBox={`0 0 ${String(bars * 4)} 20`} preserveAspectRatio="none">
        {wave.map((height, at) => (
          <rect
            key={at}
            x={at * 4 + 1}
            y={10 - height * 9}
            width="2"
            height={height * 18}
            rx="1"
            style={{ animationDelay: `${String(at * 40)}ms` }}
          />
        ))}
      </svg>
    </span>
  );
}

/**
 * The sharp small picture over the blurred one (ADR 0138), faded in once loaded; on any failure it stays hidden and
 * the blur shows. Never for a voice note nor a media Reveal removed: there is no picture to read.
 */
type SharpState = 'loading' | 'shown' | 'failed';

export function Sharp({
  creatorId,
  media,
  onState,
}: {
  creatorId: CreatorId;
  media: Pick<VaultMediaView, 'kind' | 'removed' | 'platformMediaId'>;
  /** Told once the picture is read or failed. */
  onState?: (state: SharpState) => void;
}): JSX.Element | null {
  const [state, setState] = useState<SharpState>('loading');
  if (media.kind === 'audio' || media.removed || state === 'failed') return null;
  return (
    <img
      className="vx-sharp"
      data-state={state}
      src={vaultPreviewUrl(creatorId, media.platformMediaId)}
      alt=""
      aria-hidden="true"
      draggable={false}
      decoding="async"
      onLoad={() => {
        setState('shown');
        onState?.('shown');
      }}
      onError={() => {
        setState('failed');
        onState?.('failed');
      }}
    />
  );
}

/** The platform's blurred preview, or the kind's own colour when it gave none. */
export function Preview({ hash }: { hash: string | null }): JSX.Element {
  const src = hash === null ? null : previewOf(hash);
  return src === null ? (
    <span className="vx-preview vx-preview--none" aria-hidden="true" />
  ) : (
    <img className="vx-preview" src={src} alt="" aria-hidden="true" draggable={false} />
  );
}

export function EyeIcon({ open }: { open: boolean }): JSX.Element {
  return <Icon name={open ? 'hidden' : 'shown'} />;
}

export function FolderIcon(): JSX.Element {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M3.5 7.5a2 2 0 0 1 2-2h4l2 2h7a2 2 0 0 1 2 2v7.5a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2Z" />
    </svg>
  );
}

export function ChevronIcon(): JSX.Element {
  return <Icon name="next" />;
}

/** No longer in Reveal: a cloud struck through. */
export function GoneIcon(): JSX.Element {
  return (
    <svg className="vx-gone" viewBox="0 0 16 16" aria-hidden="true">
      <path d="M4.6 12.2h6.6a2.8 2.8 0 0 0 .5-5.6 4 4 0 0 0-7.6-.9A3.3 3.3 0 0 0 4.6 12.2Z" />
      <path d="m2.5 2.5 11 11" />
    </svg>
  );
}

export function SyncIcon(): JSX.Element {
  return (
    <svg className="vx-sync__icon" viewBox="0 0 16 16" aria-hidden="true">
      <path d="M13 6.5A5.2 5.2 0 0 0 3.6 5M3 9.5a5.2 5.2 0 0 0 9.4 1.5" />
      <path d="M3.3 2.6 3.6 5l2.4-.3M12.7 13.4l-.3-2.4-2.4.3" />
    </svg>
  );
}

export function CheckIcon(): JSX.Element {
  return <Icon name="done" className="vp-icon" />;
}

/** The AI's mark: a spark of four points, the agent's colour wherever it describes. */
export function SparkIcon(): JSX.Element {
  return <Icon name="lyah" className="vp-icon" />;
}

export function SelectIcon(): JSX.Element {
  return (
    <svg className="vp-icon" viewBox="0 0 16 16" aria-hidden="true">
      <rect x="2.2" y="2.2" width="11.6" height="11.6" rx="3.2" />
      <path d="m5.2 8.2 2 2 3.8-4.2" />
    </svg>
  );
}

export function CloseIcon(): JSX.Element {
  return <Icon name="close" className="vp-icon" />;
}
