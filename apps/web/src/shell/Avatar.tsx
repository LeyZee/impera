import type { CreatorTint } from '@impera/contracts';
import { useId, type JSX } from 'react';

import { ICONS } from './icons';
import './avatar.css';

/** Who the avatar stands for. Only Lyah has a face (`mascot/`): a creator has her tint, the team has its trade. */
export type AvatarKind = 'creator' | 'chatter' | 'manager';

/** Below this size, a creator's laurels give way to her initial alone. */
export const CREATOR_WREATH_MIN = 40;
/** Below this size, a chatter's or a manager's initials give way to the icon of the trade alone. */
export const TEAM_INITIALS_MIN = 32;

const STEMS = ['M45.6 85.7A36 36 0 0 1 34.8 17.4', 'M54.4 85.7A36 36 0 0 0 65.2 17.4'] as const;
/** The laurel's leaves, from the bottom up each side, then the tip of each branch (validated 04/12/2026). */
const LEAVES = [
  'translate(45.6 85.7) rotate(229.0) scale(1.08)',
  'translate(35.7 83.0) rotate(161.4) scale(1.04)',
  'translate(26.9 77.6) rotate(261.9) scale(1.00)',
  'translate(20.0 70.0) rotate(194.3) scale(0.95)',
  'translate(15.6 60.7) rotate(294.8) scale(0.91)',
  'translate(14.0 50.5) rotate(227.2) scale(0.87)',
  'translate(15.3 40.3) rotate(327.7) scale(0.83)',
  'translate(19.5 30.9) rotate(260.1) scale(0.78)',
  'translate(26.2 23.0) rotate(360.6) scale(0.74)',
  'translate(34.8 17.4) rotate(293.0) scale(0.70)',
  'translate(34.8 17.4) rotate(335.0) scale(0.70)',
  'translate(54.4 85.7) rotate(-49.0) scale(1.08)',
  'translate(64.3 83.0) rotate(18.6) scale(1.04)',
  'translate(73.1 77.6) rotate(-81.9) scale(1.00)',
  'translate(80.0 70.0) rotate(-14.3) scale(0.95)',
  'translate(84.4 60.7) rotate(-114.8) scale(0.91)',
  'translate(86.0 50.5) rotate(-47.2) scale(0.87)',
  'translate(84.7 40.3) rotate(-147.7) scale(0.83)',
  'translate(80.5 30.9) rotate(-80.1) scale(0.78)',
  'translate(73.8 23.0) rotate(-180.6) scale(0.74)',
  'translate(65.2 17.4) rotate(-113.0) scale(0.70)',
  'translate(65.2 17.4) rotate(-155.0) scale(0.70)',
] as const;
const LEAF = 'M0 0C3 -4.6 8.5 -4.8 12.5 0C8.5 4.8 3 4.6 0 0Z';

/** Her initial, or theirs: the first letter of up to two words of the name, never a digit or a sign alone. */
export function initialsOf(name: string, count: 1 | 2): string {
  const firsts = name
    .trim()
    .split(/\s+/u)
    .map((word) => /\p{L}/u.exec(word)?.[0] ?? '')
    .filter((letter) => letter !== '');
  const letters = firsts.length > 1 ? [firsts[0], firsts.at(-1)] : firsts.slice(0, 1);
  return letters.slice(0, count).join('').toLocaleUpperCase('fr-FR');
}

/**
 * The one avatar of Impera (Charles, 04/12/2026). A creator: a medallion in her tint, a laurel crown open at the top
 * tied with a ribbon, her initial in the name's face; under {CREATOR_WREATH_MIN} px her initial alone. A chatter or a
 * manager: a neutral rounded square, no tint, the initials, and the icon of the trade in a medallion at the corner
 * (the flaming quill, the laurels); under {TEAM_INITIALS_MIN} px the icon alone, the name being always beside it.
 * Decorative unless `label` is given.
 */
export function Avatar({
  kind,
  name,
  size,
  tint = null,
  label,
  className,
}: {
  readonly kind: AvatarKind;
  readonly name: string;
  readonly size: number;
  /** Her tint, 1 to 8 (`--nv-identity-*`, Rose to Prune); none yet, the neutral one. */
  readonly tint?: CreatorTint | null;
  readonly label?: string;
  readonly className?: string;
}): JSX.Element {
  const id = useId().replace(/[^a-zA-Z0-9_-]/gu, '');
  const classes = ['avatar', `avatar--${kind === 'creator' ? 'creator' : 'team'}`, className]
    .filter(Boolean)
    .join(' ');
  const a11y = label === undefined ? { 'aria-hidden': true } : { role: 'img', 'aria-label': label };
  if (kind === 'creator') {
    const full = size >= CREATOR_WREATH_MIN;
    return (
      <svg
        className={classes}
        width={size}
        height={size}
        viewBox="0 0 100 100"
        data-tint={tint ?? 'none'}
        data-full={full}
        focusable="false"
        {...a11y}
      >
        <defs>
          <radialGradient id={`${id}-ground`} cx="38%" cy="30%" r="80%">
            <stop offset="0" className="avatar__ground-a" />
            <stop offset="1" className="avatar__ground-b" />
          </radialGradient>
          <linearGradient id={`${id}-leaf`} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" className="avatar__leaf-a" />
            <stop offset="1" className="avatar__leaf-b" />
          </linearGradient>
        </defs>
        <circle cx="50" cy="50" r="48" className="avatar__disc" fill={`url(#${id}-ground)`} />
        {full ? (
          <>
            <circle cx="50" cy="50" r="44.5" className="avatar__inner-rim" />
            {STEMS.map((d) => (
              <path key={d} d={d} className="avatar__stem" />
            ))}
            {LEAVES.map((transform) => (
              <path key={transform} d={LEAF} transform={transform} fill={`url(#${id}-leaf)`} />
            ))}
            <path d="M50 86C44 80 37 81 38 86C39 91 45 90 50 86Z" className="avatar__bow" />
            <path d="M50 86C56 80 63 81 62 86C61 91 55 90 50 86Z" className="avatar__bow" />
            <path d="M48.5 87L45 96M51.5 87L55 96" className="avatar__ribbon" />
            <circle cx="50" cy="86.3" r="2.6" className="avatar__knot" />
          </>
        ) : null}
        {/* In the laurels, an initial that stands clear of the leaves, its capital centred in the crown (Charles 10/12:
            a wide « M » touched them and read off-centre). */}
        <text x="50" y={full ? 61 : 70} fontSize={full ? 34 : 58} className="avatar__initial">
          {initialsOf(name, 1)}
        </text>
      </svg>
    );
  }
  const Trade = ICONS[kind];
  const initials = size >= TEAM_INITIALS_MIN;
  return (
    <svg className={classes} width={size} height={size} viewBox="0 0 100 100" focusable="false" {...a11y}>
      <defs>
        <linearGradient id={`${id}-ground`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" className="avatar__ground-a" />
          <stop offset="1" className="avatar__ground-b" />
        </linearGradient>
      </defs>
      <rect x="4" y="4" width="92" height="92" rx="28" className="avatar__disc" fill={`url(#${id}-ground)`} />
      {initials ? (
        <>
          <text x="46" y="58" fontSize="34" className="avatar__initials">
            {initialsOf(name, 2)}
          </text>
          <circle cx="78" cy="78" r="21" className="avatar__medal" />
          <Trade x={66} y={66} width={24} height={24} strokeWidth={2.6} className="avatar__trade" />
        </>
      ) : (
        <Trade x={20} y={20} width={60} height={60} strokeWidth={2.4} className="avatar__trade" />
      )}
    </svg>
  );
}
