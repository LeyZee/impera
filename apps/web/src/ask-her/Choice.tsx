import { useRef, type JSX, type KeyboardEvent } from 'react';

/** One of two, in a segmented field: arrows move it, like every choice of the app. `null` while nothing is chosen. */
export function Choice<T extends string>({
  label,
  bare = false,
  options,
  value,
  onChange,
}: {
  label: string;
  /** Its label is only heard: what it chooses says itself. */
  bare?: boolean;
  options: readonly (readonly [T, string])[];
  value: T | null;
  onChange: (value: T) => void;
}): JSX.Element {
  const group = useRef<HTMLDivElement>(null);
  const index = options.findIndex(([key]) => key === value);
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
    if (step === undefined) return;
    event.preventDefault();
    const next = (Math.max(index, 0) + step + options.length) % options.length;
    const chosen = options[next];
    if (chosen === undefined) return;
    onChange(chosen[0]);
    group.current?.querySelectorAll('button')[next]?.focus();
  };
  return (
    <div className="ah-choice">
      {bare ? null : (
        <span className="ah-label" aria-hidden="true">
          {label}
        </span>
      )}
      <div
        ref={group}
        className="nv-seg ah-seg"
        role="radiogroup"
        aria-label={label}
        style={{ '--nv-seg-count': options.length, '--nv-seg-index': Math.max(index, 0) }}
        onKeyDown={onKeyDown}
      >
        {index === -1 ? null : <span className="nv-seg__thumb" aria-hidden="true" />}
        {options.map(([key, words], at) => (
          <button
            key={key}
            type="button"
            role="radio"
            className="nv-seg__opt"
            aria-checked={key === value}
            tabIndex={at === Math.max(index, 0) ? 0 : -1}
            onClick={() => {
              onChange(key);
            }}
          >
            {words}
          </button>
        ))}
      </div>
    </div>
  );
}
