import type { WelcomeAtPlatform, WelcomeGesture, WelcomeStep } from '@impera/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { useRef, useState, type JSX, type ReactNode } from 'react';

import { arrivalKey, askWelcome, welcomeKey } from './api';
import { delayWords, slotTitle } from './model';
import {
  beforeWords,
  changesBetween,
  outcomeWords,
  severalAtOnce,
  stepMediaWords,
  targetOf,
  type Change,
  type ChangeKind,
} from './welcome';

import { Dialog } from '@/shell/Dialog';
import { Icon } from '@/shell/Icon';

interface WindowProps {
  readonly welcome: WelcomeAtPlatform;
  readonly onClose: () => void;
  /** Written and read again there: it is in place. */
  readonly onDone: () => void;
}

/**
 * One gesture on her welcome, asked with the two chains the person has before their eyes: the server writes only if
 * they are still true. The same gesture tried again after a lost answer keeps its id, so it is never written twice.
 */
function useGesture({ welcome, onClose, onDone }: WindowProps): {
  readonly busy: WelcomeGesture | null;
  readonly said: string | null;
  readonly ask: (gesture: WelcomeGesture) => void;
} {
  const client = useQueryClient();
  const [busy, setBusy] = useState<WelcomeGesture | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const lost = useRef<{ readonly id: string; readonly asked: string } | null>(null);

  const run = async (gesture: WelcomeGesture): Promise<void> => {
    const chains = { gesture, current: welcome.current ?? [], target: [...targetOf(welcome, gesture)] };
    const asked = JSON.stringify(chains);
    const id = lost.current?.asked === asked ? lost.current.id : crypto.randomUUID();
    setBusy(gesture);
    setSaid(null);
    const answer = await askWelcome(welcome.creatorId, { id, ...chains });
    lost.current = answer === null ? { id, asked } : null;
    if (answer !== null) {
      client.setQueryData(welcomeKey(welcome.creatorId), answer.welcome);
      void client.invalidateQueries({ queryKey: arrivalKey(welcome.creatorId), exact: true });
    }
    setBusy(null);
    const words = outcomeWords(answer?.outcome ?? 'lost');
    if (words !== null) {
      setSaid(words);
      return;
    }
    if (answer?.outcome === 'done') onDone();
    onClose();
  };
  return {
    busy,
    said,
    ask: (gesture) => {
      if (busy === null) void run(gesture);
    },
  };
}

function Foot({ said, children }: { said: string | null; children: ReactNode }): JSX.Element {
  return (
    <>
      {said === null ? null : (
        <p className="tm-warn nv-swap" role="alert">
          {said}
        </p>
      )}
      <div className="tm-dialog__foot arr-windowfoot">{children}</div>
    </>
  );
}

function Ask({
  label,
  doing,
  main = true,
  busy,
  off = false,
  onAsk,
}: {
  label: string;
  doing: string;
  /** Two gestures of the same weight are both quiet. */
  main?: boolean;
  /** This gesture is under way. */
  busy: boolean;
  off?: boolean;
  onAsk: () => void;
}): JSX.Element {
  return (
    <button
      type="button"
      className={`nv-btn ${main ? 'nv-btn--neon' : 'nv-btn--soft'}`}
      disabled={busy || off}
      aria-busy={busy}
      onClick={onAsk}
    >
      {busy ? <i className="arr-turn" aria-hidden="true" /> : null}
      {busy ? doing : label}
    </button>
  );
}

const KINDS: Readonly<Record<ChangeKind, string>> = {
  new: 'Nouveau',
  changed: 'Changé',
  removed: 'Retiré',
  same: 'Ne change pas',
};

const when = (step: WelcomeStep): string => delayWords(step.delaySeconds) ?? 'Sans délai';

/** « 4 heures après, vidéo, 12 s »: what the message was before. */
const wasWords = (step: WelcomeStep): string => {
  const media = stepMediaWords(step.media);
  const words = when(step).toLocaleLowerCase('fr');
  return media === null ? words : `${words}, ${media.toLocaleLowerCase('fr')}`;
};

function Changes({ changes, back = false }: { changes: readonly Change[]; back?: boolean }): JSX.Element {
  return (
    <ul className="wl-list arr-changes">
      {changes.map(({ slot, kind, step, before }) => {
        const media = stepMediaWords(step.media);
        return (
          <li key={slot} data-kind={kind}>
            <span className="arr-changes__head">
              {slotTitle(slot)}
              <small>{back && kind === 'new' ? 'Remis' : KINDS[kind]}</small>
            </span>
            {kind === 'same' ? null : (
              <>
                <span className="arr-changes__when nv-num">
                  {when(step)}
                  {media === null ? null : (
                    <span className="arr-step__media">
                      <Icon name={step.media?.kind ?? 'photo'} size={16} />
                      {media}
                    </span>
                  )}
                </span>
                <p>{step.text}</p>
                {before === null ? null : (
                  <p className="arr-changes__before nv-num">
                    Avant, {wasWords(before)}
                    {'\u00a0'}: {before.text}
                  </p>
                )}
              </>
            )}
          </li>
        );
      })}
    </ul>
  );
}

const TrialStops = (): JSX.Element => <p className="arr-warn">L’essai s’arrête sans réponse.</p>;

/** Everything that changes for a new subscriber, then one gesture for all of it. */
export function PutDialog({ inTrial, ...props }: WindowProps & { readonly inTrial: boolean }): JSX.Element {
  const { welcome, onClose } = props;
  const { busy, said, ask } = useGesture(props);
  const changes = changesBetween(welcome.current ?? [], welcome.next);
  return (
    <Dialog title="Mettre en place" busy={busy !== null} onClose={onClose}>
      <Changes changes={changes} back={welcome.cut} />
      <div className="arr-notes">
        <p>Un nouvel abonné qui n’écrit pas les reçoit, médias compris, gratuitement.</p>
        {severalAtOnce(changes) && !welcome.cut ? (
          <p>Plusieurs changements à la fois{'\u00a0'}: l’essai ne dira pas lequel a marché.</p>
        ) : null}
        {inTrial ? <p className="arr-warn">L’essai repart de zéro.</p> : null}
      </div>
      <Foot said={said}>
        <button type="button" className="nv-btn nv-btn--plain" disabled={busy !== null} onClick={onClose}>
          Annuler
        </button>
        <Ask
          label="Mettre en place"
          doing="Mise en place…"
          busy={busy !== null}
          off={changes.every((one) => one.kind === 'same')}
          onAsk={() => {
            ask('put');
          }}
        />
      </Foot>
    </Dialog>
  );
}

/** Somebody changed her welcome in Reveal: the messages that differ, side by side, and one choice for all of it. */
export function DifferenceDialog(props: WindowProps): JSX.Element {
  const { welcome, onClose } = props;
  const { busy, said, ask } = useGesture(props);
  const there = welcome.current ?? [];
  const moved = changesBetween(welcome.told, there).filter((one) => one.kind !== 'same');
  return (
    <Dialog title="Changé dans Reveal" busy={busy !== null} onClose={onClose}>
      <div className="arr-diff">
        {moved.map(({ slot }) => (
          <section key={slot}>
            <h3 className="nv-h3">{slotTitle(slot)}</h3>
            <div className="arr-diff__sides">
              <Side title="Dans Reveal" step={there.find((one) => one.slot === slot)} none="Supprimé" />
              <Side
                title="Dans Impera"
                step={welcome.told.find((one) => one.slot === slot)}
                none="N’existe pas ici"
              />
            </div>
          </section>
        ))}
      </div>
      {welcome.mayPut ? (
        <Foot said={said}>
          <Ask
            label="Garder l’accueil de Reveal"
            doing="On le garde…"
            main={false}
            busy={busy === 'keep'}
            off={busy !== null}
            onAsk={() => {
              ask('keep');
            }}
          />
          <Ask
            label="Remettre celui d’Impera"
            doing="Mise en place…"
            main={false}
            busy={busy === 'restore'}
            off={busy !== null}
            onAsk={() => {
              ask('restore');
            }}
          />
        </Foot>
      ) : null}
    </Dialog>
  );
}

const WITH = { photo: 'avec une photo', video: 'avec une vidéo', voice: 'avec un vocal' } as const;

function Side({
  title,
  step,
  none,
}: {
  title: string;
  step: WelcomeStep | undefined;
  none: string;
}): JSX.Element {
  const kind = step?.media?.kind ?? null;
  return (
    <section>
      <h4>{title}</h4>
      <small className="nv-num">
        {step === undefined
          ? none
          : `${when(step)}, ${step.media === null ? 'sans média' : kind === null ? 'avec un média' : WITH[kind]}`}
      </small>
      {step === undefined ? null : <p>{step.text}</p>}
    </section>
  );
}

/** Two ways out, each confirmed on its own words. */
export function StopDialog({ inTrial, ...props }: WindowProps & { readonly inTrial: boolean }): JSX.Element {
  const { welcome, onClose } = props;
  const { busy, said, ask } = useGesture(props);
  const [chosen, setChosen] = useState<'before' | 'cut' | null>(null);
  const { before } = welcome;
  const back = (
    <button
      type="button"
      className="nv-btn nv-btn--plain"
      disabled={busy !== null}
      onClick={() => {
        setChosen(null);
      }}
    >
      Retour
    </button>
  );
  if (chosen === 'before' && before !== null)
    return (
      <Dialog title="Remettre l’accueil d’avant" busy={busy !== null} onClose={onClose}>
        <Changes changes={changesBetween(welcome.current ?? [], before.steps)} />
        <div className="arr-notes">
          <p>Les messages retirés restent ici, en brouillon.</p>
          {inTrial ? <TrialStops /> : null}
        </div>
        <Foot said={said}>
          {back}
          <Ask
            label="Le remettre"
            doing="Mise en place…"
            busy={busy !== null}
            onAsk={() => {
              ask('before');
            }}
          />
        </Foot>
      </Dialog>
    );
  if (chosen === 'cut')
    return (
      <Dialog title="Couper l’accueil" busy={busy !== null} onClose={onClose}>
        <p className="arr-said">
          Un nouvel abonné ne recevra plus aucun message. Les phrases au choix restent.
        </p>
        <div className="arr-notes">
          <p>Tes messages sont gardés ici, en brouillon.</p>
          {inTrial ? <TrialStops /> : null}
        </div>
        <Foot said={said}>
          {back}
          <Ask
            label="Couper"
            doing="On coupe…"
            busy={busy !== null}
            onAsk={() => {
              ask('cut');
            }}
          />
        </Foot>
      </Dialog>
    );
  const ways = [
    ...(before === null
      ? []
      : [{ id: 'before', title: 'Remettre l’accueil d’avant', detail: beforeWords(before) } as const]),
    {
      id: 'cut',
      title: 'Couper l’accueil',
      detail: 'Un nouvel abonné ne reçoit plus aucun message',
    } as const,
  ];
  return (
    <Dialog title="Arrêter ou revenir en arrière" onClose={onClose}>
      <ul className="wl-list">
        {ways.map((way) => (
          <li key={way.id}>
            <button
              type="button"
              className="wl-row"
              onClick={() => {
                setChosen(way.id);
              }}
            >
              <span className="wl-text">
                <span className="wl-title">{way.title}</span>
                <span className="wl-detail nv-num">{way.detail}</span>
              </span>
              <Icon name="next" className="wl-go" />
            </button>
          </li>
        ))}
      </ul>
    </Dialog>
  );
}
