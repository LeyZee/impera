import { useEffect, useRef, useState, type JSX } from 'react';

import { Icon } from '@/shell/Icon';

const SHOWN_MS = 3_000;

type Copied = 'idle' | 'copied' | 'selected';

/** Copies, or selects the words on screen where the browser refuses: nobody believes a copy that did not happen. */
export function useCopy(
  text: string,
  shown: { readonly current: HTMLElement | null },
): { state: Copied; copy: () => Promise<void> } {
  const [state, setState] = useState<Copied>('idle');
  useEffect(() => {
    if (state === 'idle') return undefined;
    const timer = setTimeout(() => {
      setState('idle');
    }, SHOWN_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [state]);
  const copy = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(text);
      setState('copied');
    } catch {
      if (shown.current !== null) window.getSelection()?.selectAllChildren(shown.current);
      setState('selected');
    }
  };
  return { state, copy };
}

export const COPIED_WORDS = {
  copied: 'Copié, colle-le dans Reveal',
  selected: 'Sélectionné : copie-le à la main',
} as const;

/** A whole line that copies itself. */
export function CopyWords({ text }: { text: string }): JSX.Element {
  const words = useRef<HTMLSpanElement>(null);
  const { state, copy } = useCopy(text, words);
  return (
    <button type="button" className="ah-row" onClick={() => void copy()}>
      <span>
        <span ref={words}>{text}</span>
        {state === 'idle' ? null : <small role="status">{COPIED_WORDS[state]}</small>}
      </span>
      <Icon name={state === 'copied' ? 'ok' : 'copy'} label={`Copier : ${text}`} />
    </button>
  );
}
