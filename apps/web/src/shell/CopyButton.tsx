import { useEffect, useState, type JSX, type RefObject } from 'react';

/** How long « Copié » or the fallback stays on the button before its label comes back. */
const COPY_FEEDBACK_MS = 3_000;

/**
 * Copies `text`. Where the browser refuses (some in-app browsers, a page without focus), the text on screen (`shown`)
 * is selected instead and the button says to copy it by hand: the person never believes a copy that did not happen.
 */
export function CopyButton({
  text,
  label,
  copiedLabel = 'Copié',
  shown,
}: {
  text: string;
  label: string;
  /** What the button says for a moment once the copy happened. */
  copiedLabel?: string;
  shown: RefObject<HTMLElement | null>;
}): JSX.Element {
  const [state, setState] = useState<'idle' | 'copied' | 'selected'>('idle');
  useEffect(() => {
    if (state === 'idle') return undefined;
    const timer = setTimeout(() => {
      setState('idle');
    }, COPY_FEEDBACK_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [state]);
  return (
    <button
      type="button"
      className="nv-btn nv-btn--soft nv-btn--sm self-start"
      aria-live="polite"
      onClick={() => {
        const refused = () => {
          if (shown.current !== null) window.getSelection()?.selectAllChildren(shown.current);
          setState('selected');
        };
        try {
          navigator.clipboard.writeText(text).then(() => {
            setState('copied');
          }, refused);
        } catch {
          refused();
        }
      }}
    >
      {state === 'copied' ? copiedLabel : state === 'selected' ? 'Sélectionné : copie-le à la main' : label}
    </button>
  );
}
