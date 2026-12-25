import type { CreatorOnDuty } from '@impera/contracts';
import { useState, type JSX } from 'react';

import { Row, Rows } from '../parts';

import { initialOf } from '@/lib/utils';
import { useCreatorOnDuty } from '@/scheduling/api';
import { clockAt, dayOf, dayWordOf, rangeAt, readerZone } from '@/scheduling/time';
import { Dialog } from '@/shell/Dialog';

/** The line itself: who is on shift now, else who comes next, else that nobody is planned. */
function wordsOf(current: readonly CreatorOnDuty[], next: readonly CreatorOnDuty[], today: string): string {
  const zone = readerZone();
  const [first] = current;
  if (first !== undefined)
    return current.length === 1
      ? `${first.displayName} répond à tes fans`
      : `${String(current.length)} personnes répondent à tes fans`;
  const [coming] = next;
  if (coming === undefined) return 'Personne en poste pour l’instant';
  const when =
    dayOf(coming.startsAt, zone) === today ? '' : `${dayWordOf(coming.startsAt, zone, today).toLowerCase()} `;
  return `${coming.displayName} arrive ${when}à ${clockAt(coming.startsAt, zone)}`;
}

const Face = ({ name, live }: { name: string; live: boolean }): JSX.Element => (
  <span className="hp-mark hp-face" data-live={live || undefined} aria-hidden="true">
    {initialOf(name)}
  </span>
);

/**
 * Who answers her fans, in one line that opens who follows. Her team by its display name alone (ADR 0023), never
 * whether the agent writes too (ADR 0021). Not read: nothing here, the page says the server is silent.
 */
export function FansLine({ now, today }: { now: Date; today: string }): JSX.Element | null {
  const { data } = useCreatorOnDuty();
  const [open, setOpen] = useState(false);
  if (data === undefined) return null;
  const { current, next } = data;
  const zone = readerZone();
  const several = new Set([...current, ...next].map((shift) => shift.handle)).size > 1;
  const at = (shift: CreatorOnDuty): string | null => (several ? `@${shift.handle}` : null);
  const face = current[0] ?? next[0];
  return (
    <>
      <Rows label="Tes fans">
        <Row
          {...(face === undefined
            ? { icon: 'fans' as const }
            : { mark: <Face name={face.displayName} live={current.length > 0} /> })}
          title={wordsOf(current, next, today)}
          onOpen={() => {
            setOpen(true);
          }}
        />
      </Rows>
      {open ? (
        <Dialog
          title="Qui répond à tes fans"
          onClose={() => {
            setOpen(false);
          }}
        >
          {current.length + next.length === 0 ? (
            <p className="hp-quiet">Personne n’est prévu dans les prochaines 24 heures.</p>
          ) : (
            <Rows>
              {current.map((shift) => (
                <Row
                  key={`${shift.handle}-${shift.startsAt}`}
                  mark={<Face name={shift.displayName} live />}
                  title={shift.displayName}
                  detail={at(shift)}
                  end={`jusqu’à ${clockAt(shift.endsAt, zone)}`}
                />
              ))}
              {next.map((shift) => (
                <Row
                  key={`${shift.handle}-${shift.startsAt}`}
                  mark={<Face name={shift.displayName} live={false} />}
                  title={shift.displayName}
                  detail={at(shift)}
                  end={`${dayOf(shift.startsAt, zone) === dayOf(now, zone) ? '' : `${dayWordOf(shift.startsAt, zone, today).toLowerCase()}, `}${rangeAt(shift.startsAt, shift.endsAt, zone)}`}
                />
              ))}
            </Rows>
          )}
        </Dialog>
      ) : null}
    </>
  );
}
