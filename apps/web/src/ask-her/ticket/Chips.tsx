import type { JSX } from 'react';

/** One answer among a few, each a touch away. */
export function Chips<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly (readonly [T, string])[];
  value: T | undefined;
  onChange: (value: T) => void;
}): JSX.Element {
  return (
    <div className="at-chips" role="group" aria-label={label}>
      {options.map(([key, words]) => (
        <button
          key={key}
          type="button"
          className="nv-chip at-chip"
          aria-pressed={key === value}
          onClick={() => {
            onChange(key);
          }}
        >
          {words}
        </button>
      ))}
    </div>
  );
}
