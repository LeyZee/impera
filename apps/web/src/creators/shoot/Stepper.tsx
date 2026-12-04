import type { JSX } from 'react';

/**
 * A counter: two round buttons and its figure, never a native field (`nv-stepper`, born on Notifications'
 * `nv-notif__stepper`). `label` names it to a screen reader; `unit` follows the figure. `null`: nothing chosen yet, a
 * dash; « plus » chooses its lowest value (recette L08-B03).
 */
export function Stepper({
  label,
  value,
  min,
  max,
  step = 1,
  unit,
  disabled = false,
  onChange,
}: {
  label: string;
  value: number | null;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  disabled?: boolean;
  onChange: (value: number) => void;
}): JSX.Element {
  return (
    <span className="nv-stepper" role="group" aria-label={label}>
      <button
        type="button"
        className="nv-btn nv-btn--soft nv-btn--sm"
        aria-label={`${label} : moins`}
        disabled={disabled || value === null || value <= min}
        onClick={() => {
          if (value !== null) onChange(Math.max(min, value - step));
        }}
      >
        −
      </button>
      <output className="nv-num" aria-live="polite">
        {value ?? '—'}
      </output>
      <button
        type="button"
        className="nv-btn nv-btn--soft nv-btn--sm"
        aria-label={`${label} : plus`}
        disabled={disabled || (value !== null && value >= max)}
        onClick={() => {
          onChange(value === null ? min : Math.min(max, value + step));
        }}
      >
        +
      </button>
      {unit === undefined || unit === '' ? null : <small className="nv-stepper__unit">{unit}</small>}
    </span>
  );
}
