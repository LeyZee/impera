import type { CreatorAgenda } from '@impera/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { useState, type JSX } from 'react';

import { AGENDA_KEY, archiveAvailability, NOT_SENT } from './api';
import { DISPO_TITLES, type DayWindow } from './model';

import { clockOf } from '@/scheduling/time';
import { Icon } from '@/shell/Icon';

/*
 * Her dispos of a day, under its Programme, each with a way to take it back (the week list of ADR 0140, avenant du
 * 10/12/2026, has no hour grid any more). The end of a dispo started the day before is taken back on that day.
 */

/** The end of yesterday's dispo, shown on this day after midnight: it has no dispo of its own to take back. */
const isCarried = (window: DayWindow): boolean => window.id.endsWith(':carried');

export function DayDispos({
  windows,
  agenda,
}: {
  windows: readonly DayWindow[];
  agenda: CreatorAgenda;
}): JSX.Element | null {
  const own = windows.filter((window) => !isCarried(window));
  if (own.length === 0) return null;
  return (
    <ul className="ag-dispos" aria-label="Tes dispos ce jour">
      {own.map((window) => (
        <Dispo
          key={window.id}
          window={window}
          weekly={agenda.availabilities.some(
            (availability) => availability.id === window.id && availability.when.kind === 'weekly',
          )}
        />
      ))}
    </ul>
  );
}

function Dispo({ window, weekly }: { window: DayWindow; weekly: boolean }): JSX.Element {
  const client = useQueryClient();
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const hours = `${clockOf(window.start)} – ${clockOf(window.end % 1440)}`;
  return (
    <li className="ag-dispos__line" data-opens-to={window.opensTo}>
      <span className="ag-dispos__what">
        {DISPO_TITLES[window.opensTo]} <span className="nv-num">{hours}</span>
        {weekly ? <span className="ag-dispos__every"> · chaque semaine</span> : null}
      </span>
      {confirm ? (
        <span className="ag-dispos__confirm">
          <span>{weekly ? 'Retirer pour toutes les semaines ?' : 'Retirer cette dispo ?'}</span>
          <button
            type="button"
            className="nv-btn nv-btn--soft nv-btn--destructive nv-btn--sm"
            disabled={busy}
            aria-busy={busy}
            onClick={() => {
              setBusy(true);
              setError(null);
              void archiveAvailability(window.id).then(async (outcome) => {
                setBusy(false);
                if (outcome.kind === 'ok') {
                  setConfirm(false);
                  await client.invalidateQueries({ queryKey: AGENDA_KEY });
                } else setError(outcome.kind === 'refused' ? NOT_SENT.failed : NOT_SENT[outcome.kind]);
              });
            }}
          >
            Retirer
          </button>
          <button
            type="button"
            className="nv-btn nv-btn--plain nv-btn--sm"
            disabled={busy}
            onClick={() => {
              setConfirm(false);
              setError(null);
            }}
          >
            Garder
          </button>
        </span>
      ) : (
        <button
          type="button"
          className="nv-btn nv-btn--plain nv-btn--sm ag-dispos__remove"
          aria-label={`Retirer la dispo de ${hours}`}
          onClick={() => {
            setConfirm(true);
          }}
        >
          <Icon name="close" />
        </button>
      )}
      {error === null ? null : (
        <p className="tm-hint tm-hint--error" role="alert">
          {error}
        </p>
      )}
    </li>
  );
}
