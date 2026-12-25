import type { JSX } from 'react';

/** What he wants, box by box, as she reads it. */
export function TicketBrief({
  lines,
}: {
  lines: readonly { readonly label: string; readonly value: string }[];
}): JSX.Element {
  return (
    <dl className="at-brief">
      {lines.map(({ label, value }) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}
