import { useState, type JSX } from 'react';

import { MyReviewCard } from './MyReviewCard';
import { useMyShiftReview, type ReviewedShift } from './api';

import { Select } from '@/shell/Select';
import { Failure, SkeletonCard } from '@/shell/states';

/** « mardi 22 décembre, 19 h 40 », in his zone: two shifts of one day differ by their hour. */
function startOfShift(iso: string, zone: string): string {
  const at = new Date(iso);
  const day = new Intl.DateTimeFormat('fr-FR', {
    timeZone: zone,
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(at);
  const hour = new Intl.DateTimeFormat('fr-FR', { timeZone: zone, hour: 'numeric', minute: '2-digit' })
    .format(at)
    .replace(':', ' h ');
  return `${day}, ${hour}`;
}

/** One shift's points; its read may fail or lag behind the list. */
function Opened({ shift, zone }: { shift: ReviewedShift; zone: string }): JSX.Element {
  const read = useMyShiftReview(shift);
  if (read.data === undefined) {
    return read.isError ? <Failure onRetry={() => void read.refetch()} /> : <SkeletonCard lines={4} />;
  }
  return <MyReviewCard shift={shift} zone={zone} label={`Shift du ${startOfShift(shift.startsAt, zone)}`} />;
}

/**
 * The points sent to him, shift by shift, in Moi › Mon bilan (ADR 0170 § 54): the latest opened, the others in a
 * list. A shift counts as read only once opened.
 */
export function ShiftReviews({
  shifts,
  zone,
}: {
  shifts: readonly ReviewedShift[];
  zone: string;
}): JSX.Element | null {
  const [picked, setPicked] = useState<string | null>(null);
  const shift = shifts.find((s) => s.id === picked) ?? shifts[0];
  if (shift === undefined) return null;
  return (
    <>
      {shifts.length > 1 ? (
        <div className="mb-pick">
          <Select
            ariaLabel="Shift"
            search="never"
            value={shift.id}
            options={shifts.map((s) => ({
              value: s.id,
              label: startOfShift(s.startsAt, zone),
              hint: s.creatorName,
            }))}
            onChange={setPicked}
          />
        </div>
      ) : null}
      <Opened key={shift.id} shift={shift} zone={zone} />
    </>
  );
}
