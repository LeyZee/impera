import type { JSX } from 'react';

/** What a planning shows, one of two views: the segment of the Dashboard's periods, its thumb under the one chosen. */
export function ViewChoice<Id extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly { readonly id: Id; readonly label: string }[];
  value: Id;
  onChange: (id: Id) => void;
}): JSX.Element {
  return (
    <div
      className="nv-seg"
      role="radiogroup"
      aria-label={label}
      style={{
        '--nv-seg-count': options.length,
        '--nv-seg-index': options.findIndex((one) => one.id === value),
      }}
    >
      <span className="nv-seg__thumb" aria-hidden="true" />
      {options.map((one) => (
        <button
          key={one.id}
          type="button"
          role="radio"
          className="nv-seg__opt"
          aria-checked={one.id === value}
          onClick={() => {
            onChange(one.id);
          }}
        >
          {one.label}
        </button>
      ))}
    </div>
  );
}
