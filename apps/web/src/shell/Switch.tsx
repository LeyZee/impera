import type { JSX } from 'react';

/**
 * The switch, one brick (Nuit pro, « Contrôles et bords »): green when on, the keyboard's space turns it. A screen
 * takes it from here rather than writing its own `<input>`; `label` names it when no `<label>` around it does.
 */
export function Switch({
  checked,
  onChange,
  label,
  disabled = false,
}: {
  readonly checked: boolean;
  readonly onChange: (checked: boolean) => void;
  readonly label?: string;
  readonly disabled?: boolean;
}): JSX.Element {
  return (
    <input
      type="checkbox"
      role="switch"
      className="nv-switch"
      aria-label={label}
      checked={checked}
      disabled={disabled}
      onChange={(event) => {
        onChange(event.target.checked);
      }}
    />
  );
}
