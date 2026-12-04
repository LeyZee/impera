import type { JSX } from 'react';

import { ICONS, type IconName } from './icons';

/**
 * An icon of the dictionary, on the Nuit pro grid: 16 or 20 px, stroke 1.6, the colour of its text.
 * Decorative unless `label` is given, which makes it an image with that name.
 */
export function Icon({
  name,
  size = 16,
  label,
  className,
}: {
  readonly name: IconName;
  readonly size?: 16 | 20;
  readonly label?: string;
  readonly className?: string;
}): JSX.Element {
  const Glyph = ICONS[name];
  return (
    <Glyph
      className={className === undefined ? 'nv-icon' : `nv-icon ${className}`}
      width={size}
      height={size}
      strokeWidth={1.6}
      nonScalingStroke
      aria-hidden={label === undefined ? true : undefined}
      aria-label={label}
      role={label === undefined ? undefined : 'img'}
      focusable="false"
    />
  );
}
