import { playOnce } from '@impera/design-system';
import { useRef, type JSX } from 'react';

import { NavIcon } from './NavIcon';
import { setMediaBlur, useMediaBlur } from './media-blur';

/**
 * « Flou des médias » (SC-04 lot c4): her photos and videos blurred on every screen of the agency, or shown as they
 * are. An eye crossed out while they are blurred, open when they are not. Beside the brand on a computer, in « Plus » on
 * the phone (its bar has no room); one choice of this browser either way (`media-blur.ts`).
 */
export function MediaBlurToggle({ variant }: { variant: 'icon' | 'sheet' }): JSX.Element {
  const blurred = useMediaBlur();
  const icon = useRef<HTMLSpanElement>(null);
  const state = blurred ? 'Floutés' : 'Nets';
  if (variant === 'icon')
    // Beside the brand (maquette du 10/12, Design 10/12): an eye alone, a toggle button. Pressed = blurred, a quiet
    // crossed-out eye; not pressed = her media shown, the open eye in full ink on a ground, so it is never missed.
    return (
      <button
        type="button"
        aria-pressed={blurred}
        aria-label="Flou des médias"
        className="nv-rail__tool nv-rail__blur-tool"
        data-on={blurred}
        title={
          blurred
            ? 'Ses photos et vidéos sont floutées. Clique pour les voir nettes.'
            : 'Ses photos et vidéos sont nettes. Clique pour les flouter.'
        }
        onClick={() => {
          setMediaBlur(!blurred);
          const svg = icon.current?.querySelector('svg');
          if (svg !== null && svg !== undefined) playOnce(svg, 'is-playing');
        }}
      >
        <span className="nv-rail__blur-icon" ref={icon} aria-hidden="true">
          <NavIcon name={blurred ? 'eye-off' : 'eye'} />
        </span>
      </button>
    );
  return (
    <button
      type="button"
      role="switch"
      aria-checked={blurred}
      aria-label="Flou des médias"
      className="nv-more__item nv-more__blur"
      data-on={blurred}
      title={
        blurred
          ? 'Ses photos et vidéos sont floutées. Clique pour les voir nettes.'
          : 'Ses photos et vidéos sont nettes. Clique pour les flouter.'
      }
      onClick={() => {
        setMediaBlur(!blurred);
        const svg = icon.current?.querySelector('svg');
        if (svg !== null && svg !== undefined) playOnce(svg, 'is-playing');
      }}
    >
      <span className="nv-rail__blur-icon" ref={icon} aria-hidden="true">
        <NavIcon name={blurred ? 'eye-off' : 'eye'} />
      </span>
      <span className="nv-rail__blur-label" aria-hidden="true">
        Flou des médias
      </span>
      <span className="nv-rail__blur-state nv-swap" key={state} aria-hidden="true">
        {state}
      </span>
    </button>
  );
}
