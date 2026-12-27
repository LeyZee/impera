import type { CreatorOnDuty, CreatorOnDutyList } from '@impera/contracts';
import type { JSX } from 'react';

import { useCreatorOnDuty } from '@/scheduling/api';
import { clockAt, dayOf, dayWordOf, rangeAt, readerZone, untilOf } from '@/scheduling/time';
import { NextCard } from '@/shell/NextCard';
import { WaitText } from '@/shell/WaitLine';
import { Skeleton, SkeletonCard } from '@/shell/states';

import './her-day.css';

/**
 * « Tes fans », beside what waits on her: who is on shift for her now, in large, then who follows (CREA-26). Her team by
 * its display name alone (ADR 0023), never whether the agent writes too (ADR 0021): with nobody on shift, the card
 * says only that.
 */
export function HerFans({ now, today }: { now: Date; today: string }): JSX.Element | null {
  const onDuty = useCreatorOnDuty();
  // The page says the server is silent, once (ETA-05).
  if (onDuty.isError) return null;
  // No network and nothing read yet: said in the card, never an endless skeleton (recette L04-12).
  if (onDuty.data === undefined)
    return onDuty.fetchStatus === 'paused' ? (
      <NextCard title="Tes fans" lead="Pas de réseau" note="Tu verras qui leur répond dès qu’il revient." />
    ) : (
      <Skeleton label="Chargement de qui répond à tes fans…">
        <SkeletonCard lines={2} />
      </Skeleton>
    );
  return <Read list={onDuty.data} now={now} today={today} />;
}

function Read({ list, now, today }: { list: CreatorOnDutyList; now: Date; today: string }): JSX.Element {
  const zone = readerZone();
  const { current, next } = list;
  const handles = new Set([...current, ...next].map((shift) => shift.handle)).size > 1;
  const at = (shift: CreatorOnDuty): string => (handles ? ` sur @${shift.handle}` : '');
  const day = (shift: CreatorOnDuty): string => dayWordOf(shift.startsAt, zone, today);
  const until = (shift: CreatorOnDuty): string => `jusqu’à ${clockAt(shift.endsAt, zone)}`;
  const [first] = current;
  const [coming, ...later] = next;
  // Nobody now: who starts is said in large, never twice.
  const after = first === undefined ? later : next;
  const lead =
    first === undefined
      ? 'Personne en poste'
      : current.length === 1
        ? `${first.displayName} leur répond`
        : `${String(current.length)} personnes leur répondent`;
  const note =
    first !== undefined
      ? current.length === 1
        ? `${capital(until(first))}${at(first)}`
        : current.map((shift) => `${shift.displayName} ${until(shift)}${at(shift)}`).join(', ')
      : coming === undefined
        ? 'Personne n’est prévu dans les prochaines 24 heures.'
        : `${coming.displayName} arrive ${dayOf(coming.startsAt, zone) === today ? '' : `${day(coming).toLowerCase()} `}à ${clockAt(coming.startsAt, zone)} (${untilOf(new Date(coming.startsAt).getTime() - now.getTime())}), ${until(coming)}${at(coming)}`;
  return (
    <NextCard title="Tes fans" lead={lead} note={note}>
      {after.length === 0 ? null : (
        <ul className="wl-list" aria-label="Ensuite">
          {after.map((shift) => (
            <li key={`${shift.handle}-${shift.startsAt}`} className="wl-row">
              <WaitText
                title={shift.displayName}
                detail={`${day(shift)}, ${rangeAt(shift.startsAt, shift.endsAt, zone)}${at(shift)}`}
              />
            </li>
          ))}
        </ul>
      )}
    </NextCard>
  );
}

const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);
