import type { AgencyInsights } from '@impera/contracts';
import type { JSX } from 'react';

/** The day's sales hour by hour, the best three hours in ink: a drawing beside its words, for the eye alone. */
export function HourBars({ hours, best }: { hours: AgencyInsights['hours']; best: number }): JSX.Element {
  const sums = Array.from({ length: 24 }, (_, hour) => hours.reduce((sum, row) => sum + (row[hour] ?? 0), 0));
  const most = Math.max(1, ...sums);
  return (
    <span className="cnl-hours" aria-hidden="true">
      {sums.map((cents, hour) => (
        <span
          key={hour}
          className="cnl-crew__day"
          data-best={hour >= best && hour < best + 3}
          style={{ '--_h': Math.max(0.05, cents / most), '--_i': hour }}
        />
      ))}
    </span>
  );
}
