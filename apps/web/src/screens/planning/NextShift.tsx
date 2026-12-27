import type { Shift } from '@impera/contracts';
import type { JSX } from 'react';

import { phaseOf } from '@/scheduling/model';
import { clockAt, dayOf, dayWordOf, longDay, rangeAt } from '@/scheduling/time';
import { Answer } from '@/shell/answer/Answer';

/**
 * What a chatter opens Planning for: his next shift, large, where and until when, and the way to hand it over. Under
 * way, it says until when he holds it, with nothing to offer; not taken yet, that his post waits (recette 25/12).
 */
export function NextShift({
  shift,
  creatorName,
  offeredTo,
  zone,
  today,
  now,
  onSwap,
}: {
  shift: Shift;
  creatorName: string | undefined;
  /** The colleagues an open proposal of this shift waits on. */
  offeredTo: readonly string[];
  zone: string;
  today: string;
  now: Date;
  onSwap: () => void;
}): JSX.Element {
  const at = creatorName ?? 'une créatrice';
  const end = clockAt(shift.endsAt, zone);
  if (phaseOf(shift, now) === 'live') {
    return (
      <Answer
        label={shift.checkedInAt === null ? 'Ton poste est à prendre' : 'Tu es en poste'}
        value={`Jusqu’à ${end}`}
      >
        Chez {at}
      </Answer>
    );
  }
  return (
    <Answer
      label="Ton prochain shift"
      value={`${dayWordOf(shift.startsAt, zone, today)}, ${clockAt(shift.startsAt, zone)}`}
      action={
        <button
          type="button"
          className="nv-btn nv-btn--soft"
          aria-label={`L’échanger, ton shift du ${longDay(dayOf(shift.startsAt, zone))}, ${rangeAt(shift.startsAt, shift.endsAt, zone)}`}
          onClick={onSwap}
        >
          L’échanger
        </button>
      }
    >
      Chez {at}, jusqu’à {end}
      {offeredTo.length === 0 ? null : `. Proposé à ${offeredTo.join(', ')}, sans réponse pour l’instant`}
    </Answer>
  );
}
