import type { JSX } from 'react';

import { Icon } from '@/shell/Icon';

/** Reveal's own site, in another tab: a person schedules, checks and deletes there (ADR 0205 § 2). */
const REVEAL = 'https://reveal.me/';

export function OpenReveal({
  lit = false,
  label = 'Ouvrir Reveal',
}: {
  lit?: boolean;
  label?: string;
}): JSX.Element {
  return (
    <a
      className={`nv-btn ${lit ? 'nv-btn--neon' : 'nv-btn--soft'} rl-reveal`}
      href={REVEAL}
      target="_blank"
      rel="noopener noreferrer"
    >
      {label}
      <Icon name="openOutside" />
    </a>
  );
}
