import { attachGlassLight, countUp } from '@impera/design-system';
import { useLayoutEffect, useRef, type JSX, type ReactNode } from 'react';

import type { Tone } from './model';

declare module 'react' {
  // The design system is driven by CSS variables (--nv-i, --nv-w, --_c…): let `style` carry them, typed.
  // eslint-disable-next-line @typescript-eslint/consistent-indexed-object-style -- merging into React's interface needs a member.
  interface CSSProperties {
    [variable: `--${string}`]: string | number | undefined;
  }
}

export const TONE_COLOR: Record<Tone, string> = {
  ok: 'var(--nv-success)',
  warn: 'var(--nv-warning)',
  bad: 'var(--nv-danger)',
  idle: 'var(--nv-ink-faint)',
};

/** Ref callback: the glass light follows the pointer, the 110px halo fades in (`is-lit`). */
export function lightUp(element: HTMLElement | null): (() => void) | undefined {
  return element === null ? undefined : attachGlassLight(element);
}

/** A number that counts to its value, from the one on screen when it changes (never from zero again). */
export function CountUp({
  value,
  format,
  className,
}: {
  value: number;
  format: (value: number) => string;
  className?: string;
}): JSX.Element {
  const ref = useRef<HTMLSpanElement>(null);
  const shown = useRef(0);
  useLayoutEffect(() => {
    const element = ref.current;
    if (element === null) return undefined;
    const from = shown.current;
    shown.current = value;
    return countUp(element, value, format, { from, durationMs: 900 });
  }, [value, format]);
  // Written by the effect only: React never owns this text, so a count in flight is never overwritten.
  return <span className={className} ref={ref} />;
}

export function Chevron({ className }: { className: string }): JSX.Element {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <path d="M9 6l6 6-6 6" />
    </svg>
  );
}

/** A section of the screen: an eyebrow title, its one-line reading guide, and an optional control. */
export function Section({
  title,
  sub,
  control,
  index,
  children,
}: {
  title: string;
  sub: string;
  control?: ReactNode;
  index: number;
  children: ReactNode;
}): JSX.Element {
  return (
    <section className="db-sect nv-enter" style={{ '--nv-i': index }}>
      <div className="db-sect__head">
        <h2 className="nv-h2">
          {title}
          <span className="db-sect__sub">{sub}</span>
        </h2>
        {control}
      </div>
      {children}
    </section>
  );
}
