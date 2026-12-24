import { RELEASE_TEXT_MAX, type HerRelease, type HerReleasePart } from '@impera/contracts';
import { useId, useState, type JSX } from 'react';

import { HerPicture } from './ReleaseMedia';
import { sendHerWords, useHerReleaseGesture, useHerReleases, withdrawHerPart } from './api';
import { herLineOf, herNote, isCurrent, PART_WORDS, releaseTitle, typeset, withdrawalWords } from './model';
import './releases.css';

import { useGrowingArea } from '@/lib/growing-area';
import { clockAt, readerZone } from '@/scheduling/time';
import { useNow } from '@/scheduling/useNow';
import { Dialog } from '@/shell/Dialog';

/**
 * What the agency makes of her session, in her Contenu (« OK maquette », Charles, 24/12): her story, her post, her
 * message, their hours, and two gestures: say it her way, or take it back. Nothing while no release is prepared; the
 * page around it says a server that does not answer.
 */
export function HerReleases(): JSX.Element | null {
  const now = useNow();
  const zone = readerZone();
  const releases = useShownReleases();
  if (releases.length === 0) return null;
  return (
    <>
      {releases.map((release) => (
        <HerCard key={release.id} release={release} zone={zone} now={now} />
      ))}
    </>
  );
}

function useShownReleases(): readonly HerRelease[] {
  const now = useNow();
  return (useHerReleases().data ?? []).filter((release) => isCurrent(release, readerZone(), now));
}

/** The drops the cards above already show, with their own « Retirer »: « En route » leaves them out. */
export function useReleasedDrops(): ReadonlySet<string> {
  return new Set(useShownReleases().flatMap((release) => release.parts.map((part) => part.media.dropId)));
}

function HerCard({ release, zone, now }: { release: HerRelease; zone: string; now: Date }): JSX.Element {
  const title = useId();
  const [open, setOpen] = useState<{
    readonly what: 'words' | 'withdraw';
    readonly part: HerReleasePart;
  } | null>(null);
  const close = (): void => {
    setOpen(null);
  };
  return (
    <section className="nv-plate nv-plate--pad rl-hers" aria-labelledby={title}>
      <h2 id={title} className="nv-h2">
        {releaseTitle(release, zone, now)}
      </h2>
      <p className="rl-note">{herNote(release, now)}</p>
      <ul className="rl-hers__list">
        {release.parts.map((part) => {
          const line = herLineOf(part, zone, now);
          const words = PART_WORDS[part.kind];
          const yours = words.yours.toLocaleLowerCase('fr');
          return (
            <li key={part.kind} data-out={line.out || undefined}>
              <HerPicture part={part} />
              <div className="rl-hers__body">
                <h3 className="nv-h3 nv-num">{`${words.yours}, ${clockAt(part.at, zone)}`}</h3>
                {line.asked === null ? null : <p data-tone="warn">{line.asked}</p>}
                <p>{typeset(line.text)}</p>
                {part.herWords === null || !line.canReword ? null : (
                  <p>{typeset(`Tes mots, envoyés à l’agence : « ${part.herWords} »`)}</p>
                )}
              </div>
              {line.canReword || line.canWithdraw ? (
                <div className="rl-hers__acts">
                  {line.canReword ? (
                    <button
                      type="button"
                      className="nv-btn nv-btn--soft"
                      aria-label={`Je dirais ${yours} autrement`}
                      onClick={() => {
                        setOpen({ what: 'words', part });
                      }}
                    >
                      Je dirais autrement
                    </button>
                  ) : null}
                  {line.canWithdraw ? (
                    <button
                      type="button"
                      className="nv-btn nv-btn--plain"
                      aria-label={`Retirer ${yours}`}
                      onClick={() => {
                        setOpen({ what: 'withdraw', part });
                      }}
                    >
                      Retirer
                    </button>
                  ) : null}
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
      {open === null ? null : open.what === 'words' ? (
        <WordsDialog release={release} part={open.part} onClose={close} />
      ) : (
        <WithdrawDialog release={release} part={open.part} onClose={close} />
      )}
    </section>
  );
}

interface GestureProps {
  readonly release: HerRelease;
  readonly part: HerReleasePart;
  readonly onClose: () => void;
}

/** « Tu dirais ça comment ? »: her words go to the agency, which reads them before anything changes. */
function WordsDialog({ release, part, onClose }: GestureProps): JSX.Element {
  const [text, setText] = useState(part.herWords ?? part.text);
  const area = useGrowingArea(text);
  const { busy, refusal, run } = useHerReleaseGesture();
  const said = text.trim();
  const ready = said !== '' && said !== (part.herWords ?? part.text);
  return (
    <Dialog title="Tu dirais ça comment ?" busy={busy} onClose={onClose}>
      <form
        className="rl-edit"
        onSubmit={(event) => {
          event.preventDefault();
          if (!ready) return;
          void run(() => sendHerWords(release.id, part.kind, said)).then((sent) => {
            if (sent) onClose();
          });
        }}
      >
        <textarea
          ref={area}
          className="nv-field__control nv-glass grow-area"
          aria-label="Tes mots"
          rows={4}
          maxLength={RELEASE_TEXT_MAX}
          value={text}
          disabled={busy}
          data-autofocus
          onChange={(event) => {
            setText(event.target.value);
          }}
        />
        <p className="rl-note">
          {part.state === 'scheduled'
            ? 'C’est déjà programmé : l’agence relit tes mots, puis doit les changer à la main dans Reveal.'
            : 'L’agence relit tes mots avant de programmer.'}
        </p>
        <Refusal text={refusal} />
        <div className="tm-dialog__foot">
          <button type="button" className="nv-btn nv-btn--plain" disabled={busy} onClick={onClose}>
            Fermer
          </button>
          <button type="submit" className="nv-btn nv-btn--neon" disabled={!ready || busy} aria-busy={busy}>
            Envoyer
          </button>
        </div>
      </form>
    </Dialog>
  );
}

function WithdrawDialog({ release, part, onClose }: GestureProps): JSX.Element {
  const { busy, refusal, run } = useHerReleaseGesture();
  const words = withdrawalWords(release, part);
  return (
    <Dialog
      title={`Retirer ${PART_WORDS[part.kind].yours.toLocaleLowerCase('fr')} ?`}
      busy={busy}
      onClose={onClose}
    >
      <p className="rl-dialog__text">{words.effect}</p>
      <p className="rl-note">{words.then}</p>
      <Refusal text={refusal} />
      <div className="tm-dialog__foot">
        <button
          type="button"
          className="nv-btn nv-btn--plain"
          disabled={busy}
          data-autofocus
          onClick={onClose}
        >
          Garder
        </button>
        <button
          type="button"
          className="nv-btn nv-btn--neon"
          disabled={busy}
          aria-busy={busy}
          onClick={() => {
            void run(() => withdrawHerPart(release.id, part.kind)).then((done) => {
              if (done) onClose();
            });
          }}
        >
          Demander le retrait
        </button>
      </div>
    </Dialog>
  );
}

function Refusal({ text }: { text: string | null }): JSX.Element | null {
  return text === null ? null : (
    <p className="nv-note nv-note--warn" role="alert">
      {text}
    </p>
  );
}
