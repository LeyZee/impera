import type { Release, ReleaseId, ReleasePart, ReleasePartKind } from '@impera/contracts';
import { Link } from '@tanstack/react-router';
import { useRef, useState, type JSX } from 'react';

import { EditPartDialog } from './EditPartDialog';
import { DownloadMedia, PartPicture, useSeveralFiles } from './ReleaseMedia';
import { OneRelease, type ReleaseHome } from './ReleasePage';
import { sayReleasePart, useReleaseGesture } from './api';
import { announcesPost, isScheduled, PART_WORDS, stepsOf, typeset } from './model';
import './releases.css';

import { clockAt, dayOf, longDay, readerZone } from '@/scheduling/time';
import { useNow } from '@/scheduling/useNow';
import { CopyButton } from '@/shell/CopyButton';
import { Icon } from '@/shell/Icon';
import { OpenReveal } from '@/shell/OpenReveal';
import { Page, PageHeader } from '@/shell/layout';

/** Where each part is scheduled in Reveal's own menus. */
const WHERE: Readonly<Record<ReleasePartKind, string>> = {
  story: 'Dans Reveal : Stories, puis Programmer',
  post: 'Dans Reveal : Publications, puis Programmer',
  mass_dm: 'Dans Reveal : Mass DM, puis Nouveau',
};

/**
 * « Programmer dans Reveal » (« OK maquette », Charles, 24/12): one part at a time, her files to take, the text to copy,
 * what to set, then « Je l’ai programmé ». Impera sends nothing: a person does it there, and says so here.
 */
export function SchedulePage({
  releaseId,
  home,
  step,
  onStep,
}: {
  releaseId: ReleaseId;
  home: ReleaseHome;
  /** The part of the address; the first one left when it names none. */
  step: ReleasePartKind | null;
  onStep: (step: ReleasePartKind | null) => void;
}): JSX.Element {
  return (
    <Page>
      <OneRelease releaseId={releaseId} home={home}>
        {(release) => <Guided release={release} step={step} onStep={onStep} />}
      </OneRelease>
    </Page>
  );
}

function Guided({
  release,
  step,
  onStep,
}: {
  release: Release;
  step: ReleasePartKind | null;
  onStep: (step: ReleasePartKind | null) => void;
}): JSX.Element {
  const zone = readerZone();
  const steps = stepsOf(release);
  const asked = steps.find((part) => part.kind === step) ?? null;
  const shown =
    asked !== null && !isScheduled(asked) ? asked : (steps.find((part) => !isScheduled(part)) ?? null);
  return (
    <>
      <PageHeader
        eyebrow={
          <Link
            to="/sorties/$releaseId"
            params={{ releaseId: release.id }}
            className="nv-btn nv-btn--plain nv-btn--sm"
          >
            <Icon name="back" />
            Sortie
          </Link>
        }
        title="Programmer dans Reveal"
        lead={`${release.creatorName}, ${release.title}`}
      />
      <div className="rl-guided">
        {steps.length === 0 ? null : (
          <ol className="rl-rail" data-count={steps.length}>
            {steps.map((part) => (
              <li key={part.kind}>
                <button
                  type="button"
                  className="rl-rail__step"
                  aria-current={part.kind === shown?.kind ? 'step' : undefined}
                  data-done={isScheduled(part) || undefined}
                  disabled={isScheduled(part)}
                  onClick={() => {
                    onStep(part.kind);
                  }}
                >
                  <Icon name={isScheduled(part) ? 'done' : PART_WORDS[part.kind].icon} size={20} />
                  <span className="rl-rail__name">{PART_WORDS[part.kind].name}</span>
                  <span className="rl-rail__hour nv-num">{clockAt(part.at, zone)}</span>
                  {isScheduled(part) ? <span className="sr-only">déjà fait</span> : null}
                </button>
              </li>
            ))}
          </ol>
        )}
        {shown === null ? (
          <Finished release={release} steps={steps} />
        ) : (
          <Step
            key={shown.kind}
            release={release}
            part={shown}
            zone={zone}
            onDone={() => {
              onStep(null);
            }}
          />
        )}
      </div>
    </>
  );
}

function Step({
  release,
  part,
  zone,
  onDone,
}: {
  release: Release;
  part: ReleasePart;
  zone: string;
  onDone: () => void;
}): JSX.Element {
  const now = useNow();
  const text = useRef<HTMLParagraphElement>(null);
  const [editing, setEditing] = useState(false);
  const { busy, refusal, run } = useReleaseGesture();
  const several = useSeveralFiles(release.creatorId, part);
  const words = PART_WORDS[part.kind];
  const past = Date.parse(part.at) <= now.getTime();
  return (
    <section className="nv-plate nv-plate--pad rl-step" aria-labelledby="rl-step-title">
      <header className="rl-step__head">
        <h2 id="rl-step-title" className="nv-h2">{`Programme ${words.the}`}</h2>
        <p className="rl-note">{WHERE[part.kind]}</p>
      </header>
      <div className="rl-step__media">
        <PartPicture creatorId={release.creatorId} part={part} />
        <DownloadMedia creatorId={release.creatorId} part={part} />
      </div>
      <div className="rl-step__body">
        <div className="rl-copy">
          <p ref={text}>{typeset(part.text)}</p>
          <CopyButton text={part.text} label="Copier" shown={text} />
        </div>
        <dl className="rl-set">
          {settingsOf(release, part, zone, several).map(([name, value]) => (
            <div key={name}>
              <dt>{name}</dt>
              <dd className="nv-num">{value}</dd>
            </div>
          ))}
        </dl>
        {past ? (
          <p className="nv-note nv-note--warn">
            {part.state === 'not_online'
              ? 'Choisis un autre moment avant de re-programmer.'
              : 'Son heure est passée : choisis-en une autre avant de programmer.'}
          </p>
        ) : null}
        {refusal === null ? null : (
          <p className="nv-note nv-note--warn" role="alert">
            {refusal}
          </p>
        )}
        <div className="rl-step__acts">
          <Link to="/sorties/$releaseId" params={{ releaseId: release.id }} className="nv-btn nv-btn--plain">
            Plus tard
          </Link>
          <OpenReveal />
          {past ? (
            <button
              type="button"
              className="nv-btn nv-btn--neon"
              onClick={() => {
                setEditing(true);
              }}
            >
              Choisir un autre moment
            </button>
          ) : (
            <button
              type="button"
              className="nv-btn nv-btn--neon"
              disabled={busy}
              aria-busy={busy}
              onClick={() => {
                void run(() => sayReleasePart(release, part.kind, 'scheduled')).then((done) => {
                  if (done) onDone();
                });
              }}
            >
              {`Je l’ai ${words.feminine ? 'programmée' : 'programmé'}`}
            </button>
          )}
        </div>
      </div>
      {editing ? (
        <EditPartDialog
          release={release}
          part={part}
          zone={zone}
          now={now}
          onClose={() => {
            setEditing(false);
          }}
        />
      ) : null}
    </section>
  );
}

/** What to set in Reveal, line by line. */
function settingsOf(
  release: Release,
  part: ReleasePart,
  zone: string,
  several: boolean,
): readonly (readonly [string, string])[] {
  const fans = announcesPost(release.audience);
  const when = [
    ['Jour', longDay(dayOf(part.at, zone))],
    [
      'Heure',
      `${clockAt(part.at, zone)}${part.kind === 'mass_dm' && fans && release.parts.some((one) => one.kind === 'post') ? ', après le post' : ''}`,
    ],
  ] as const;
  switch (part.kind) {
    case 'story':
      return [...when, ['Visible par', 'tout le monde']];
    case 'post':
      return [
        ...when,
        ['Visible par', fans ? 'ses abonnés seulement' : 'tout le monde'],
        ...(several ? ([['Ordre', 'celui des fichiers']] as const) : []),
      ];
    case 'mass_dm':
      return [
        ...when,
        ['Pour', fans ? 'Abonnés et Anciens abonnés' : 'Intéressés (Visiteurs) seulement'],
        ['Prix', 'laisse vide, il est gratuit'],
      ];
  }
}

/** Nothing left to schedule: what Impera asks next. */
function Finished({ release, steps }: { release: Release; steps: readonly ReleasePart[] }): JSX.Element {
  const planned = steps.filter((part) => part.state === 'scheduled');
  return (
    <section className="nv-plate nv-plate--pad rl-end">
      <div>
        <h2 className="nv-h2">
          {release.parts.some((part) => part.state === 'to_review')
            ? 'Elle attend d’abord un oui'
            : 'C’est tout pour cette sortie'}
        </h2>
        {planned.length === 0 ? null : (
          <p className="rl-note">
            {`Une fois ${planned.length > 1 ? 'les heures passées' : 'l’heure passée'}, Impera te demandera si c’est bien sorti.`}
          </p>
        )}
      </div>
      <Link to="/sorties/$releaseId" params={{ releaseId: release.id }} className="nv-btn nv-btn--soft">
        Voir la sortie
      </Link>
    </section>
  );
}
