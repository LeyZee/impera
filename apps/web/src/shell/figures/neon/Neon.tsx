import { useEffect, useState, type JSX, type ReactNode } from 'react';

import { BRAID, braid, LAUREL, RED_STRAND, RING_BOX, ROSE_STRAND, type Strand } from './geometry';

import './neon.css';

/*
 * The brand's light on what is accomplished (« Enlacés », Charles, 25/12): the ring of two tubes and the braid of a
 * streak. The halo is strokes laid over one another, never a filter nor a blur, so a phone draws it for nothing; only
 * the opacity and the length of a stroke ever move. The rule of use is docs/design/nuit-pro.md, « Le canal ».
 */

/** The halo's strokes: how many times the tube's width, and how strong. */
const HALO = [
  [8, 0.045],
  [6, 0.06],
  [4.4, 0.085],
  [3, 0.14],
  [2, 0.24],
] as const;

/** Every path is measured as 100 long: a dash is then a share of it, whatever its true length. */
const dashOf = (part: number): string => (part >= 1 ? '101 300' : `${(part * 100).toFixed(2)} 300`);

/** The light of a tube, over its glass: the halo, the tube, its white heart. `part` is how much of it is lit. */
function Light({ d, part = 1 }: { d: string; part?: number }): JSX.Element {
  const dash = dashOf(part);
  return (
    <>
      {HALO.map(([times, strength]) => (
        <path
          key={times}
          className="neon__halo"
          d={d}
          pathLength={100}
          strokeDasharray={dash}
          style={{ '--_k': times, '--_o': strength }}
        />
      ))}
      <path className="neon__tube" d={d} pathLength={100} strokeDasharray={dash} />
      <path className="neon__heart" d={d} pathLength={100} strokeDasharray={dash} />
    </>
  );
}

function StrandLight({ of, share, rose }: { of: Strand; share: number; rose?: boolean }): JSX.Element {
  return (
    <g className={rose === true ? 'neon__strand neon__strand--rose' : 'neon__strand'}>
      <path className="neon__glass" d={of.d} />
      {share === 0 ? null : <Light d={of.d} part={of.reach(share)} />}
    </g>
  );
}

/** The logo's laurel. `handed` when the tubes have just closed: it waits for them; a ring found full opens at once. */
function Laurel({ handed }: { handed: boolean }): JSX.Element {
  // Said once, as it opens: the ring stops being just fed while its last leaves still light.
  const [waits] = useState(handed);
  return (
    <g className="neon-ring__laurel" data-handed={waits ? '' : undefined}>
      {LAUREL.map((d, row) => (
        <g key={d} style={{ '--_i': row }}>
          <Light d={d} />
        </g>
      ))}
    </g>
  );
}

/** How long the ring that was just fed keeps its halo. */
const FED_MS = 1100;

/** True for a moment each time the share goes up. */
function useJustFed(share: number): boolean {
  const [before, setBefore] = useState(share);
  const [fed, setFed] = useState(false);
  if (share !== before) {
    setBefore(share);
    setFed(share > before);
  }
  useEffect(() => {
    if (!fed) return;
    const timer = setTimeout(() => {
      setFed(false);
    }, FED_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [fed, share]);
  return fed;
}

/**
 * A ring of the brand: two tubes held in one circle, lit clockwise from the top, whose ends stay face to face. Full, the
 * tubes go out and the logo's laurel opens in their place. What it counts sits in its middle, in ink (`children`), and
 * `label` says it to a screen reader. Its size is the screen's, by `className`. Fed, it surges once and settles.
 *
 * `glow` keeps one light a screen: `always` for the one ring a screen is about, `full` for rings side by side (a halo
 * once full, and a moment on the one just fed), `never` where a curve already holds the light.
 */
export function NeonRing({
  share,
  label,
  glow,
  className,
  children,
}: {
  share: number;
  label: string;
  glow: 'always' | 'full' | 'never';
  className?: string;
  children?: ReactNode;
}): JSX.Element {
  const part = Number.isFinite(share) ? Math.min(1, Math.max(0, share)) : 0;
  const full = part === 1;
  const fed = useJustFed(part);
  const shines = glow === 'always' || (glow === 'full' && (full || fed));
  return (
    <div
      className={className === undefined ? 'neon-ring' : `neon-ring ${className}`}
      role="img"
      aria-label={label}
      data-full={full ? '' : undefined}
      data-glow={shines ? '' : undefined}
      data-fed={fed && glow !== 'never' ? '' : undefined}
    >
      <svg viewBox={`0 0 ${String(RING_BOX)} ${String(RING_BOX)}`} aria-hidden="true">
        <g className="neon-ring__pair">
          <StrandLight of={ROSE_STRAND} share={part} rose />
          <StrandLight of={RED_STRAND} share={part} />
        </g>
        {full ? <Laurel handed={fed} /> : null}
      </svg>
      <span className="neon-ring__middle" aria-hidden="true">
        {children}
      </span>
    </div>
  );
}

/** A link of the braid: how much of it is lit, or a day of rest the streak forgave. */
export type BraidLink = { readonly lit: number } | 'rest';

/** A streak as a braid that widens toward its medal, which stands at its end (the caller's). */
export function StreakBraid({ links, label }: { links: readonly BraidLink[]; label: string }): JSX.Element {
  const next = links.findIndex((link) => link !== 'rest' && link.lit < 1);
  return (
    <svg
      className="neon-braid"
      viewBox={`0 0 ${String(BRAID.width)} ${String(BRAID.height)}`}
      role="img"
      aria-label={label}
      data-many={links.length > 10 ? '' : undefined}
    >
      {braid(links.length).map(({ red, rose }, i) => {
        const link = links[i];
        if (link === undefined) return null;
        const lit = link === 'rest' ? 0 : link.lit;
        return (
          <g
            key={red}
            className="neon-braid__link"
            data-state={link === 'rest' ? 'rest' : i === next ? 'next' : undefined}
            style={{ '--_i': i }}
          >
            <g className="neon__strand neon__strand--rose">
              <path className="neon__glass" d={rose} />
              {lit === 0 ? null : <Light d={rose} part={lit} />}
            </g>
            <g className="neon__strand">
              <path className="neon__glass" d={red} />
              {lit === 0 ? null : <Light d={red} part={lit} />}
            </g>
          </g>
        );
      })}
    </svg>
  );
}
