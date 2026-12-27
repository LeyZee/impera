import type { GestureDone, PanelScreen } from './view';

/** How long « Refusé… » or « Texte copié… » stays once the draft is gone from the CRM (recette du 16/11, EXT-23). */
export const DONE_KEPT_MS = 30_000;

/**
 * What the panel draws, as a key: an answer with the same key leaves the panel as it is, under his eyes (§ 10). The text
 * being typed is left out, it lives in its field (EXT-01); the clock counts by the minute, so « il y a 3 min »
 * follows it without a redraw every 5 s (EXT-15).
 */
export function drawnKey(screen: PanelScreen): string {
  const drawn =
    screen.kind === 'conversation'
      ? {
          ...screen,
          ...(screen.draft.kind === 'ready' ? { draft: { ...screen.draft, text: null } } : {}),
          sheet: {
            ...screen.sheet,
            form: screen.sheet.form === null ? null : { ...screen.sheet.form, texts: null },
            note: screen.sheet.note === null ? null : { ...screen.sheet.note, text: null },
          },
        }
      : screen;
  return JSON.stringify(drawn, (name, value: unknown) =>
    name === 'now' ? (typeof value === 'string' ? value.slice(0, 16) : undefined) : value,
  );
}

/** Draws the panel, and only when what it says changed. */
export interface Painter {
  readonly show: (next: PanelScreen) => void;
  /** What was drawn is no longer there: the next `show` draws, whatever it says. */
  readonly forget: () => void;
}

export function createPainter(
  paint: (screen: PanelScreen) => void,
  drawer: { readonly isOpen: () => boolean; readonly leave: () => void },
): Painter {
  let drawn = '';
  return {
    show: (next) => {
      if (drawer.isOpen()) {
        // Behind the drawer the panel keeps up without drawing; a CRM that misses one answer never takes his words away.
        if (next.kind === 'conversation' || next.kind === 'down') return;
        drawer.leave();
      }
      const key = drawnKey(next);
      if (key === drawn) return;
      drawn = key;
      paint(next);
    },
    forget: () => {
      drawn = '';
    },
  };
}

/**
 * Whether what a gesture left is still said once its draft is gone from the CRM (refused, or sent and reconciled): a
 * while, and as long as bubbles are left to copy, so the chatter reads it and finishes (EXT-23).
 */
export function keepsDone(done: GestureDone, doneAt: number, now: number): boolean {
  if (done.outcome === 'placed' && done.copied < done.bubbles.length) return true;
  return now - doneAt < DONE_KEPT_MS;
}
