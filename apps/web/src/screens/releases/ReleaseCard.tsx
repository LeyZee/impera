import type { Release, ReleasePart, ReleasePartKind, ReleaseSaying } from '@impera/contracts';
import { Link } from '@tanstack/react-router';
import { useId, useState, type JSX } from 'react';

import { EditPartDialog } from './EditPartDialog';
import { OpenReveal } from './OpenReveal';
import { PartPicture } from './ReleaseMedia';
import { approveRelease, sayReleasePart, useReleaseGesture, type Gesture } from './api';
import {
  announcesPost,
  approveLabel,
  askOf,
  asksNothing,
  mayReword,
  PART_WORDS,
  readersOf,
  statusOf,
  toggleAside,
  wordsOf,
  type ReleaseAsk,
} from './model';
import './releases.css';

import { useCreators } from '@/creators/api';
import { clockAt } from '@/scheduling/time';
import { Avatar } from '@/shell/Avatar';
import { Dialog } from '@/shell/Dialog';
import { Icon } from '@/shell/Icon';
import { UrgentTag } from '@/shell/WaitLine';

/**
 * A release on one card (« OK maquette », Charles, 24/12): where it stands, the one gesture it asks for, and its three
 * parts side by side. The same card in Diffusion for the owner and behind « À toi » for the manager.
 */
export function ReleaseCard({
  release,
  zone,
  now,
  lit = true,
}: {
  release: Release;
  zone: string;
  now: Date;
  /** Its gesture is the screen's one neon; false when a card above already has it. */
  lit?: boolean;
}): JSX.Element {
  const title = useId();
  const [aside, setAside] = useState<ReadonlySet<ReleasePartKind>>(() => new Set());
  const [editing, setEditing] = useState<ReleasePartKind | null>(null);
  const gesture = useReleaseGesture();
  const tint = useCreators().data?.find((one) => one.id === release.creatorId)?.tint ?? null;
  const words = wordsOf(release, zone, now);
  const ask = askOf(release, now);
  const waiting = release.parts.filter((part) => part.state === 'to_review').map((part) => part.kind);
  const edited = release.parts.find((part) => part.kind === editing);
  const dropsPost = announcesPost(release.audience) && aside.has('post') && aside.has('mass_dm');
  return (
    <section className="nv-plate nv-plate--pad rl-card" aria-labelledby={title}>
      <header className="rl-head">
        <Avatar kind="creator" name={release.creatorName} size={44} tint={tint} />
        <div className="rl-head__words">
          <h2 id={title} className="nv-h2 nv-num">
            {words.title}
            {words.tone === 'urgent' ? <UrgentTag /> : null}
          </h2>
          <p className="nv-num" data-tone={words.tone === 'warn' ? 'warn' : undefined}>
            {words.detail}
          </p>
        </div>
        <Asked
          release={release}
          ask={ask}
          lit={lit}
          chosen={waiting.filter((kind) => !aside.has(kind))}
          gesture={gesture}
          onNewHour={setEditing}
        />
      </header>
      {gesture.refusal === null ? null : (
        <p className="nv-note nv-note--warn" role="alert">
          {gesture.refusal}
        </p>
      )}
      <ul className="rl-parts" data-count={release.parts.length}>
        {release.parts.map((part) => (
          <Part
            key={part.kind}
            release={release}
            part={part}
            zone={zone}
            now={now}
            aside={part.state === 'to_review' && aside.has(part.kind)}
            busy={gesture.busy}
            onAside={() => {
              setAside((was) => toggleAside(release.audience, waiting, was, part.kind));
            }}
            onEdit={() => {
              setEditing(part.kind);
            }}
          />
        ))}
      </ul>
      {dropsPost ? (
        <p className="rl-note" role="status">
          Sans post, le Mass DM n’a rien à annoncer. Il est écarté aussi.
        </p>
      ) : null}
      {edited === undefined ? null : (
        <EditPartDialog
          release={release}
          part={edited}
          zone={zone}
          now={now}
          onClose={() => {
            setEditing(null);
          }}
        />
      )}
    </section>
  );
}

/** The one gesture the release asks for now; none once everything is said. */
function Asked({
  release,
  ask,
  lit,
  chosen,
  gesture,
  onNewHour,
}: {
  release: Release;
  ask: ReleaseAsk;
  lit: boolean;
  chosen: readonly ReleasePartKind[];
  gesture: Gesture<Release>;
  onNewHour: (part: ReleasePartKind) => void;
}): JSX.Element | null {
  const [denying, setDenying] = useState(false);
  const main = `nv-btn ${lit ? 'nv-btn--neon' : 'nv-btn--soft'}`;
  const say = (part: ReleasePartKind, said: ReleaseSaying): Promise<boolean> =>
    gesture.run(() => sayReleasePart(release, part, said));
  switch (ask.kind) {
    case 'none':
      return null;
    case 'review':
      return (
        <div className="rl-acts">
          <button
            type="button"
            className={chosen.length === 0 ? 'nv-btn nv-btn--soft' : main}
            disabled={gesture.busy}
            aria-busy={gesture.busy}
            onClick={() => {
              void gesture.run(() => approveRelease(release, chosen));
            }}
          >
            {approveLabel(chosen)}
          </button>
        </div>
      );
    case 'schedule':
      return (
        <div className="rl-acts">
          <Link
            to="/sorties/$releaseId/programmer"
            params={{ releaseId: release.id }}
            search={{ etape: ask.part }}
            className={main}
          >
            {ask.resumed ? resumeWords(ask.part) : 'Programmer dans Reveal'}
          </Link>
        </div>
      );
    case 'new_hour':
      return (
        <div className="rl-acts">
          <button
            type="button"
            className={main}
            onClick={() => {
              onNewHour(ask.part);
            }}
          >
            Choisir un autre moment
          </button>
        </div>
      );
    case 'delete':
      return (
        <div className="rl-acts">
          <button
            type="button"
            className="nv-btn nv-btn--soft"
            disabled={gesture.busy}
            aria-busy={gesture.busy}
            onClick={() => {
              void gesture.run(() => sayRemoved(release, ask.parts));
            }}
          >
            C’est supprimé
          </button>
          <OpenReveal lit={lit} />
        </div>
      );
    case 'confirm': {
      const { part } = ask;
      return (
        <div className="rl-acts">
          <button
            type="button"
            className="nv-btn nv-btn--soft"
            disabled={gesture.busy}
            onClick={() => {
              setDenying(true);
            }}
          >
            Non
          </button>
          <button
            type="button"
            className="nv-btn nv-btn--soft"
            disabled={gesture.busy}
            aria-busy={gesture.busy}
            onClick={() => {
              void say(part, 'online');
            }}
          >
            Oui
          </button>
          <OpenReveal lit={lit} />
          {denying ? (
            <NotOut
              release={release}
              part={part}
              gesture={gesture}
              onClose={() => {
                setDenying(false);
              }}
            />
          ) : null}
        </div>
      );
    }
  }
}

const resumeWords = (part: ReleasePartKind): string =>
  part === 'story' ? 'Reprendre à la story' : `Reprendre au ${PART_WORDS[part].name}`;

/** Every part named, deleted in Reveal: said one after the other, the release as the last one left it. */
async function sayRemoved(release: Release, parts: readonly ReleasePartKind[]): Promise<Release> {
  let after = release;
  for (const part of parts) after = await sayReleasePart(release, part, 'removed');
  return after;
}

/** « Non »: what it means, before it is said, since the Mass DM that announces the post must then be stopped. */
function NotOut({
  release,
  part,
  gesture,
  onClose,
}: {
  release: Release;
  part: ReleasePartKind;
  gesture: Gesture<Release>;
  onClose: () => void;
}): JSX.Element {
  const { the, feminine } = PART_WORDS[part];
  const message = release.parts.find((one) => one.kind === 'mass_dm');
  const stops =
    part === 'post' &&
    announcesPost(release.audience) &&
    message?.state === 'scheduled' &&
    !message.unconfirmed;
  return (
    <Dialog
      title={
        part === 'mass_dm'
          ? 'Le Mass DM n’est pas parti ?'
          : `${feminine ? 'La story' : 'Le post'} n’est pas ${feminine ? 'sortie' : 'sorti'} ?`
      }
      busy={gesture.busy}
      onClose={onClose}
    >
      <p className="rl-dialog__text">
        {stops
          ? 'Supprime d’abord le Mass DM dans Reveal : il annoncerait un post que personne ne voit. Tu choisis ensuite un autre soir pour les deux.'
          : `Tu choisis ensuite un autre moment, puis tu re-programmes ${the} dans Reveal.`}
      </p>
      <div className="tm-dialog__foot">
        <button type="button" className="nv-btn nv-btn--plain" disabled={gesture.busy} onClick={onClose}>
          Fermer
        </button>
        <button
          type="button"
          className="nv-btn nv-btn--neon"
          data-autofocus
          disabled={gesture.busy}
          aria-busy={gesture.busy}
          onClick={() => {
            // Closed first: a refusal is said on the card, under this window.
            onClose();
            void gesture.run(() => sayReleasePart(release, part, 'not_online'));
          }}
        >
          {`Non, pas ${part === 'mass_dm' ? 'parti' : feminine ? 'sortie' : 'sorti'}`}
        </button>
      </div>
    </Dialog>
  );
}

function Part({
  release,
  part,
  zone,
  now,
  aside,
  busy,
  onAside,
  onEdit,
}: {
  release: Release;
  part: ReleasePart;
  zone: string;
  now: Date;
  /** Left out of the yes about to be given. */
  aside: boolean;
  busy: boolean;
  onAside: () => void;
  onEdit: () => void;
}): JSX.Element {
  const words = PART_WORDS[part.kind];
  const status = statusOf(release, part, now);
  const out = aside || part.state === 'set_aside' || part.state === 'removed' || part.state === 'removal_due';
  const quiet = asksNothing(part);
  const [open, setOpen] = useState(false);
  const trial = part.kind === 'mass_dm' && !announcesPost(release.audience);
  const rewords = part.herWords !== null && mayReword(part);
  return (
    <li className="rl-part" data-out={out || undefined} data-shut={(quiet && !open && !rewords) || undefined}>
      <header className="rl-part__head">
        <Icon name={words.icon} size={20} />
        <h3 className="nv-h3 rl-part__name">
          {words.name}
          {trial ? <span className="rl-trial">Essai</span> : null}
        </h3>
        <time className="nv-num" dateTime={part.at}>
          {clockAt(part.at, zone)}
        </time>
        {quiet && !rewords ? (
          <button
            type="button"
            className="rl-part__fold"
            aria-expanded={open}
            aria-label={`Voir ${words.the}`}
            onClick={() => {
              setOpen((was) => !was);
            }}
          >
            <Icon name="expand" />
          </button>
        ) : null}
      </header>
      <PartPicture creatorId={release.creatorId} part={part} />
      <p className="rl-part__text" data-bubble={part.kind === 'mass_dm' || undefined}>
        {part.text}
      </p>
      <p className="rl-part__who">
        <Icon name="fans" />
        {readersOf(release.audience, part.kind)}
      </p>
      <div className="rl-part__foot">
        {status === null ? null : (
          <p className="rl-status" data-tone={status.tone ?? undefined}>
            <Icon name={status.icon} />
            {status.text}
          </p>
        )}
        {rewords ? (
          <p className="rl-status" data-tone="warn">{`${release.creatorName} le dirait autrement`}</p>
        ) : null}
        {part.state === 'to_review' ? (
          <div className="rl-part__acts">
            {aside ? (
              <button type="button" className="nv-btn nv-btn--soft" disabled={busy} onClick={onAside}>
                Remettre
              </button>
            ) : (
              <>
                <button
                  type="button"
                  className="nv-btn nv-btn--soft"
                  disabled={busy}
                  aria-label={`Retoucher ${words.the}`}
                  onClick={onEdit}
                >
                  Retoucher
                </button>
                <button
                  type="button"
                  className="nv-btn nv-btn--plain"
                  disabled={busy}
                  aria-label={`Écarter ${words.the}`}
                  onClick={onAside}
                >
                  Écarter
                </button>
              </>
            )}
          </div>
        ) : mayReword(part) && !part.unconfirmed ? (
          <button
            type="button"
            className="nv-btn nv-btn--plain rl-part__edit"
            aria-label={`Retoucher ${words.the}`}
            onClick={onEdit}
          >
            Retoucher
          </button>
        ) : null}
      </div>
    </li>
  );
}
