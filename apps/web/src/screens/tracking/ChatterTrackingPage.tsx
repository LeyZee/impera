import type { MyShift } from '@impera/contracts';
import { Link } from '@tanstack/react-router';
import type { ComponentProps, JSX } from 'react';

import { TrackingPage } from './TrackingPage';

import { MyAwayCard } from '@/scheduling/MyAwayCard';
import { useMyShifts } from '@/scheduling/api';
import { accessOpen, type MyAwayStatus } from '@/scheduling/model';
import '@/scheduling/scheduling.css';
import { addDays, clockAt, dayOf, longDay, readerZone } from '@/scheduling/time';
import { useNow } from '@/scheduling/useNow';
import { useMembers } from '@/screens/team/api';
import { Icon } from '@/shell/Icon';
import { Empty } from '@/shell/states';

/**
 * Suivi of a chatter (ADR 0025, EQ-13): during his shift, widened by the planning's margin, he reads every conversation
 * of the creator he is on, decides the agent's drafts and takes over (Charles, « go recos » of 05/11, reco 7). Outside
 * it, the page says so with his next shift, and only a conversation he holds stays listed, until he gives the hand back.
 * The window is the server's (`shiftCreatorIds`, `accessStartsAt`): the page only says it.
 */
export function ChatterTrackingPage({
  userId,
  away = null,
  ...props
}: Omit<ComponentProps<typeof TrackingPage>, 'offShift' | 'selfScope' | 'nothingListed'> & {
  /** Whose record gives the clock: his, as Aujourd'hui and Planning read it (recette CHAT-01). */
  userId: string;
  /** His status when he is away from the team (suspended, on leave…): said first and alone (CHAT-09). */
  away?: MyAwayStatus | null;
}): JSX.Element {
  const mine = useMyShifts();
  const now = useNow();
  // One clock with Aujourd'hui and Planning: his record's, the device's only while the record is not read (CHAT-01).
  const members = useMembers();
  const zone = members.data?.find((member) => member.userId === userId)?.timeZone ?? readerZone();
  const off = mine.data !== undefined && !accessOpen(mine.data, now);
  return (
    <TrackingPage
      {...props}
      selfScope
      nothingListed={<NothingListed />}
      offShift={
        away !== null
          ? () => <MyAwayCard status={away} />
          : off
            ? (holdsHandover: boolean) => (
                <OffShift next={mine.data.next} holdsHandover={holdsHandover} now={now} zone={zone} />
              )
            : undefined
      }
    />
  );
}

function OffShift({
  next,
  holdsHandover,
  now,
  zone,
}: {
  next: MyShift | null;
  holdsHandover: boolean;
  now: Date;
  zone: string;
}): JSX.Element {
  const sentence = holdsHandover
    ? 'Tu n’es plus en poste. La passation que tu as prise reste ici jusqu’à ce que tu rendes la main.'
    : next === null
      ? 'Aucun shift prévu. Tes conversations s’ouvriront avec le prochain.'
      : openingOf(next, now, zone);
  return (
    <div className="tr-off nv-swap" role="status">
      <Empty
        plate
        icon={<Icon name="message" size={20} />}
        title={sentence}
        action={
          <Link to="/planning" className="nv-btn nv-btn--soft">
            Voir mon planning
          </Link>
        }
      />
    </div>
  );
}

/** His access opens a little before his shift (the agency's margin): the hour of each, once when they are the same. */
function openingOf(next: MyShift, now: Date, zone: string): string {
  const opens = clockAt(next.accessStartsAt, zone);
  const starts = clockAt(next.startsAt, zone);
  const shift = opens === starts ? 'avec ton shift' : `pour ton shift de ${starts}`;
  return `Tes conversations s’ouvrent ${whenOf(next.accessStartsAt, now, zone)} à ${opens}, ${shift} chez ${next.creatorName}.`;
}

/** « aujourd’hui », « demain », « le jeudi 29 octobre ». */
function whenOf(instant: string, now: Date, zone: string): string {
  const today = dayOf(now, zone);
  const day = dayOf(instant, zone);
  if (day === today) return 'aujourd’hui';
  return day === addDays(today, 1) ? 'demain' : `le ${longDay(day)}`;
}

/**
 * On shift with nothing listed: no fan has written to his creator yet. What arrives here, what he does meanwhile, and
 * where his shift is said; never a blank (CHAT-14).
 */
function NothingListed(): JSX.Element {
  return (
    <Empty
      plate
      icon={<Icon name="message" size={20} />}
      title="Aucune conversation pour l’instant."
      action={
        <Link to="/aujourdhui" className="nv-btn nv-btn--soft">
          Voir mon shift
        </Link>
      }
    />
  );
}
