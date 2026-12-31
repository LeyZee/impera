import type { JSX } from 'react';

import { Icon } from '@/shell/Icon';

/** Reveal's own site, in another tab: a person schedules, checks and deletes there (ADR 0205 § 2). */
const REVEAL = 'https://reveal.me/';

export function OpenReveal({
  lit = false,
  label = 'Ouvrir Reveal',
  onOpen,
}: {
  lit?: boolean;
  label?: string;
  /** Told that it opened: what a person saw there is asked next. */
  onOpen?: () => void;
}): JSX.Element {
  return (
    <a
      className={`nv-btn ${lit ? 'nv-btn--neon' : 'nv-btn--soft'} rl-reveal`}
      href={REVEAL}
      target="_blank"
      rel="noopener noreferrer"
      onClick={onOpen}
    >
      {label}
      <Icon name="openOutside" />
    </a>
  );
}
