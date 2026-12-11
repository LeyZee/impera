import type { PersonaVersionSummary } from '@impera/contracts';
import { useState, type JSX } from 'react';

const WHEN = new Intl.DateTimeFormat('fr-FR', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

/** How many of the newest versions the list shows before « Voir les N plus anciennes ». */
const KEPT_IN_VIEW = 3;

/** « 3 versions · active : 0.1.0 »: what the fold holds, without opening it. */
function versionsSum(versions: readonly PersonaVersionSummary[]): string {
  const active = versions.find((v) => v.isActive);
  return `${String(versions.length)} versions · ${active === undefined ? 'aucune active' : `active : ${active.version}`}`;
}

/**
 * Her stored versions, folded under the head (recette AGT-07): a bad version made active is undone here, by putting an
 * older one back in service, never by typing it again. The newest one is activated from the head, where its content
 * shows; every older one offers « Réactiver la version N », which opens the same dialog as « Activer ». Nothing is
 * shown before she has two versions: the head says all of one.
 */
export function Versions({
  versions,
  canActivate,
  busy,
  onActivate,
}: {
  /** Newest first. */
  versions: readonly PersonaVersionSummary[];
  /** The owner, who alone chooses the version in force; a manager reads the list. */
  canActivate: boolean;
  /** A save or an activation is under way: no second one starts. */
  busy: boolean;
  onActivate: (version: PersonaVersionSummary) => void;
}): JSX.Element | null {
  const [all, setAll] = useState(false);
  if (versions.length < 2) return null;
  const newest = versions[0]?.id;
  // The three newest and the active one in view; the older ones folded, never deleted: each draft of Lyah, each test
  // and each rating keeps the version it was written with (Charles, 10/12: « ça cumule »).
  const shown = all
    ? versions
    : versions.filter((version, index) => index < KEPT_IN_VIEW || version.isActive);
  const older = versions.length - shown.length;
  return (
    <details className="nv-plate nv-disclosure ps-versions">
      <summary>
        <span className="nv-disclosure__title">Ses versions</span>
        <span className="nv-disclosure__sum">{versionsSum(versions)}</span>
      </summary>
      <div className="nv-disclosure__body">
        <p className="ps-muted ps-versions__lead">
          {canActivate
            ? 'Réactiver une version plus ancienne la remet en service pour tous ses fans. Rien n’est effacé : tu peux revenir à n’importe laquelle.'
            : 'Seul le propriétaire choisit la version avec laquelle Lyah écrit.'}
        </p>
        <ul className="ps-versions__list">
          {shown.map((version) => (
            <li key={version.id} className="ps-versions__item">
              <span className="ps-versions__name">Version {version.version}</span>
              <span className="ps-versions__when">{WHEN.format(new Date(version.createdAt))}</span>
              {version.isActive ? (
                <span className="nv-tag nv-tag--declared ps-versions__end">Active</span>
              ) : version.id === newest ? (
                <span className="ps-versions__end ps-versions__note">La plus récente</span>
              ) : canActivate ? (
                <button
                  type="button"
                  className="nv-btn nv-btn--soft nv-btn--sm ps-versions__end"
                  disabled={busy}
                  title="Elle redevient sa version active, à la place de celle d’aujourd’hui."
                  onClick={() => {
                    onActivate(version);
                  }}
                >
                  {`Réactiver la version ${version.version}`}
                </button>
              ) : null}
            </li>
          ))}
        </ul>
        {older > 0 ? (
          <button
            type="button"
            className="nv-btn nv-btn--plain nv-btn--sm ps-versions__more"
            onClick={() => {
              setAll(true);
            }}
          >
            {older > 1 ? `Voir les ${String(older)} plus anciennes` : 'Voir la plus ancienne'}
          </button>
        ) : null}
      </div>
    </details>
  );
}
