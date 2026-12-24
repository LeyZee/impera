import { useState, type JSX } from 'react';

import { MyReviewCard } from './MyReviewCard';
import { useMyShiftReview, type ReviewedShift } from './api';

import { Select } from '@/shell/Select';
import { Failure, SkeletonCard } from '@/shell/states';

/** « mardi 22 décembre, 19 h 40 », in his zone: two shifts of one day differ by their hour. */
function startOfShift(iso: string, zone: string, form: 'long' | 'short'): string {
  const at = new Date(iso);
  const day = new Intl.DateTimeFormat('fr-FR', {
    timeZone: zone,
    weekday: form,
    day: 'numeric',
    month: form,
  }).format(at);
  const hour = new Intl.DateTimeFormat('fr-FR', { timeZone: zone, hour: 'numeric', minute: '2-digit' })
    .format(at)
    .replace(':', ' h ');
  return `${day}, ${hour}`;
}

/** One shift's points; its read may fail or lag behind the list. */
function Opened({
  shift,
  zone,
  named,
}: {
  shift: ReviewedShift;
  zone: string;
  /** The list above already says which shift it is. */
  named: boolean;
}): JSX.Element {
  const read = useMyShiftReview(shift);
  if (read.data === undefined) {
    return read.isError ? <Failure onRetry={() => void read.refetch()} /> : <SkeletonCard lines={4} />;
  }
  return (
    <MyReviewCard
      shift={shift}
      zone={zone}
      label={named ? null : `Shift du ${startOfShift(shift.startsAt, zone, 'long')}`}
    />
  );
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
  const several = shifts.length > 1;
  return (
    <div className="mb-flow">
      {several ? (
        <div className="mb-pick">
          <Select
            ariaLabel="Shift"
            search="never"
            listWidth="options"
            value={shift.id}
            options={shifts.map((s) => ({
              value: s.id,
              // The name last: too long for a phone, it is what the field cuts.
              label: `${startOfShift(s.startsAt, zone, 'short')} · ${s.creatorName}`,
            }))}
            onChange={setPicked}
          />
        </div>
      ) : null}
      <Opened key={shift.id} shift={shift} zone={zone} named={several} />
    </div>
  );
}

/**
 * The same under the review of a period, folded: at the foot of a long page, a fault must not count as explained
 * before he has opened it (§ 29).
 */
export function FoldedShiftReviews({
  shifts,
  zone,
}: {
  shifts: readonly ReviewedShift[];
  zone: string;
}): JSX.Element | null {
  const [open, setOpen] = useState(false);
  if (shifts.length === 0) return null;
  return (
    <details
      className="nv-disclosure nv-disclosure--flush"
      open={open}
      onToggle={(event) => {
        setOpen(event.currentTarget.open);
      }}
    >
      <summary>
        <span className="nv-disclosure__title">Shift par shift</span>
        <span className="nv-disclosure__sum">
          {shifts.length === 1 ? '1 shift' : `${String(shifts.length)} shifts`}
        </span>
      </summary>
      <div className="nv-disclosure__body">{open ? <ShiftReviews shifts={shifts} zone={zone} /> : null}</div>
    </details>
  );
}
