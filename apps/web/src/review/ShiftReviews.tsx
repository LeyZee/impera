import { useState, type JSX } from 'react';

import { MyReviewCard } from './MyReviewCard';
import { useMyShiftReview, type ReviewedShift } from './api';

import { Failure, SkeletonCard } from '@/shell/states';

/** « mardi 22 décembre », in his zone. */
const dayOfShift = (iso: string, zone: string, weekday: 'long' | 'short'): string =>
  new Intl.DateTimeFormat('fr-FR', {
    timeZone: zone,
    weekday,
    day: 'numeric',
    month: weekday === 'long' ? 'long' : 'short',
  }).format(new Date(iso));

/** One shift's points; its read may fail or lag behind the list. */
function Opened({ shift, zone }: { shift: ReviewedShift; zone: string }): JSX.Element {
  const read = useMyShiftReview(shift);
  if (read.data === undefined) {
    return read.isError ? <Failure onRetry={() => void read.refetch()} /> : <SkeletonCard lines={4} />;
  }
  return (
    <MyReviewCard shift={shift} zone={zone} label={`Shift du ${dayOfShift(shift.startsAt, zone, 'long')}`} />
  );
}

/**
 * The points sent to him, shift by shift, in Moi › Mon bilan (ADR 0170 § 54): the latest opened, the others one press
 * away. A shift counts as read only once opened.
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
        <div className="mb-pick" role="group" aria-label="Shift">
          {shifts.map((s) => (
            <button
              key={s.id}
              type="button"
              className="nv-btn nv-btn--soft"
              aria-pressed={s.id === shift.id}
              onClick={() => {
                setPicked(s.id);
              }}
            >
              {s.creatorName} · {dayOfShift(s.startsAt, zone, 'short')}
            </button>
          ))}
        </div>
      ) : null}
      <Opened key={shift.id} shift={shift} zone={zone} />
    </>
  );
}
