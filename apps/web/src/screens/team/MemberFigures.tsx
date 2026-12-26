import type { CommissionPreset, ShiftReportList, TeamMember } from '@impera/contracts';
import { useRef, useState, type JSX, type KeyboardEvent } from 'react';

import { formatRate, longDay } from './model';

import { cn } from '@/lib/utils';
import { useReportsOf, useSchedulingSettings } from '@/reports/api';
import { linesOf, periodAt, previousPeriod } from '@/reports/model';
import { addDays, dayOf, shortDay } from '@/scheduling/time';
import { useNow } from '@/scheduling/useNow';
import { euros } from '@/screens/dashboard/agency/view';
import { COLUMN_STEPS, useLit } from '@/shell/figures/figures';
import { useFloatingTip } from '@/shell/figures/tip';

/** How many days of what he declared his record shows. */
const DAYS = 14;

export interface MemberWork {
  /** His shifts over in the fortnight running now, and those among them that have their report. */
  readonly over: number;
  readonly reported: number;
  /** What he declared for the shifts of each of the last days, the oldest first, in minor units. */
  readonly days: readonly { readonly day: string; readonly minor: number }[];
}

/** What a member's reports say of his last days: counted by the day his shift started, in the agency's zone. */
export function memberWork(list: ShiftReportList, memberId: string, now: Date, zone: string): MemberWork {
  const today = dayOf(now, zone);
  const days = new Map(Array.from({ length: DAYS }, (_, i) => [addDays(today, i + 1 - DAYS), 0]));
  const period = periodAt(now, zone);
  let over = 0;
  let reported = 0;
  for (const { shift, report, corrections } of linesOf(list)) {
    if (shift.memberId !== memberId) continue;
    const day = dayOf(shift.startsAt, zone);
    if (new Date(shift.endsAt).getTime() <= now.getTime() && day >= period) {
      over += 1;
      if (report !== null) reported += 1;
    }
    if (report === null) continue;
    const before = days.get(day);
    if (before === undefined) continue;
    const declared = [report, ...corrections]
      .filter((one) => one.status !== 'rejected')
      .reduce((sum, one) => sum + one.amount.amountMinor, 0);
    days.set(day, before + declared);
  }
  return { over, reported, days: [...days].map(([day, minor]) => ({ day, minor })) };
}

/**
 * How a member does, at the top of his record: what he sold this month, his rate, his reports of the fortnight, and
 * what he declared day by day. A figure that cannot be read takes no place.
 */
export function MemberFigures({
  member,
  sold,
  preset,
  ahead,
  reserved,
}: {
  member: TeamMember;
  /** His sales of the month in the register, in euro cents; null when they cannot be read. */
  sold: number | null;
  preset: CommissionPreset | undefined;
  /** The rate set ahead of its start (Équipe, #318). */
  ahead: { readonly rateBps: number; readonly effectiveFrom: string } | null;
  /** A colleague manager's rate and share are the owner's alone: no figure at all, rather than one that says so. */
  reserved: boolean;
}): JSX.Element | null {
  const now = useNow();
  const settings = useSchedulingSettings();
  const zone = settings.data?.timeZone;
  const period = zone === undefined ? null : periodAt(now, zone);
  const gone = member.status === 'left';
  const reads = member.teamRole === 'chatter' && !gone && period !== null;
  const reports = useReportsOf(reads ? [previousPeriod(period), period] : []);
  const work =
    reports.list === null || zone === undefined ? null : memberWork(reports.list, member.id, now, zone);
  // A share counts for a manager only (pay ignores a chatter's): a manager who became a chatter shows none.
  const share = member.teamRole === 'manager' ? (member.commission?.teamShareBps ?? null) : null;
  const sells = sold !== null && (sold > 0 || (member.teamRole === 'chatter' && !gone));
  if (reserved && !sells && work === null) return null;
  return (
    <>
      <div className="tm-figures">
        {sells ? (
          <div className="tm-figure">
            <span className="nv-figure__label">Vendu ce mois-ci</span>
            <span className="tm-figure__value">{euros(sold)}</span>
          </div>
        ) : null}
        {reserved ? null : (
          <div className="tm-figure">
            <span className="nv-figure__label">Commission</span>
            {/* No rate yet is said in words, in muted ink: never a dash drawn at the size of a figure. */}
            {member.commission === null ? (
              <span className="tm-figure__value tm-figure__value--none">Pas encore de taux</span>
            ) : (
              <>
                <span className="tm-figure__value">{formatRate(member.commission.rateBps)}</span>
                <span className="tm-figure__note">
                  {`${preset === undefined ? 'Taux à la main' : preset.name} · depuis le ${longDay(member.commission.effectiveFrom)}`}
                </span>
              </>
            )}
            {ahead === null ? null : (
              <span className="tm-figure__note tm-figure__ahead">
                {formatRate(ahead.rateBps)} à partir du {longDay(ahead.effectiveFrom)}
              </span>
            )}
          </div>
        )}
        {share === null || reserved ? null : (
          <div className="tm-figure">
            <span className="nv-figure__label">Part de l’équipe</span>
            <span className="tm-figure__value">{formatRate(share)}</span>
            <span className="tm-figure__note">du net de l’équipe</span>
          </div>
        )}
        {work === null || work.over === 0 ? null : (
          <div className="tm-figure">
            <span className="nv-figure__label">Rapports rendus</span>
            <span className="tm-figure__value">
              {work.reported} sur {work.over}
            </span>
            <span className="tm-figure__note">cette quinzaine</span>
          </div>
        )}
      </div>
      {work === null || work.days.every((day) => day.minor === 0) ? null : <Days days={work.days} />}
    </>
  );
}

/** What he declared, one bar a day; the day under the hand comes forward and says its amount. */
export function Days({ days }: { days: MemberWork['days'] }): JSX.Element {
  const { lit, setLit } = useLit();
  const tip = useFloatingTip();
  const plot = useRef<HTMLDivElement>(null);
  // One stop of the keyboard, on the last day; the arrows go from day to day.
  const [current, setCurrent] = useState(days.length - 1);
  const most = Math.max(1, ...days.map((day) => day.minor));
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    const step =
      event.key === 'Home' ? -days.length : event.key === 'End' ? days.length : COLUMN_STEPS[event.key];
    if (step === undefined) return;
    event.preventDefault();
    const next = Math.min(Math.max(0, current + step), days.length - 1);
    setCurrent(next);
    plot.current?.querySelectorAll<HTMLButtonElement>('.tm-days__day')[next]?.focus();
  };
  return (
    <div className="tm-days">
      <div
        ref={plot}
        className={cn('tm-days__plot', lit !== null && 'is-lit')}
        role="group"
        aria-label="Déclaré par jour : flèches pour passer d’un jour à l’autre"
        data-readout=""
        onKeyDown={onKeyDown}
      >
        {days.map((day, index) => {
          const amount = day.minor === 0 ? 'Rien de déclaré' : euros(day.minor);
          const told = tip.bind({ title: shortDay(day.day), text: amount }, { above: true });
          return (
            <button
              key={day.day}
              type="button"
              tabIndex={index === current ? 0 : -1}
              aria-label={`${shortDay(day.day)} : ${amount}`}
              className={cn('tm-days__day', lit === index && 'is-on')}
              style={{ '--_h': `${String((day.minor / most) * 100)}%` }}
              onPointerEnter={(event) => {
                if (event.pointerType === 'mouse') setLit(index);
              }}
              onPointerMove={told.onPointerMove}
              onPointerDown={told.onPointerDown}
              onPointerLeave={(event) => {
                told.onPointerLeave(event);
                if (event.pointerType === 'mouse') setLit(null);
              }}
              onFocus={(event) => {
                setCurrent(index);
                setLit(index);
                told.onFocus(event);
              }}
              onBlur={() => {
                setLit(null);
                told.onBlur();
              }}
            />
          );
        })}
      </div>
      <p className="tm-hint">Déclaré par jour, {DAYS} derniers jours</p>
      {tip.element}
    </div>
  );
}
