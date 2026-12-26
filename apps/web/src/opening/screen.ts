/**
 * The opening screen, from the app's side: index.html already shows it (page.ts), the app only says when it is no longer
 * needed. Several steps of the opening may ask for it one after the other (the session read, then the backup codes
 * looked up): as long as one holds it, it stays and its light goes on, without starting over.
 */

/** A little over its fade (opening.css), after which it leaves the page: no link to tab to, nothing left to read out. */
const FADE_MS = 260;

let holders = 0;
/** Kept once out of the page: a step after the sign-in may ask for it again. */
let kept: HTMLElement | null = null;
let leaving: ReturnType<typeof setTimeout> | null = null;

/** Lets go of the screen when nothing holds it. The app calls it once shown, whatever it opened on. */
export function settleOpening(): void {
  const screen = document.getElementById('opening');
  if (holders > 0 || screen === null || leaving !== null) return;
  kept = screen;
  screen.dataset['ready'] = '';
  leaving = setTimeout(() => {
    leaving = null;
    screen.remove();
  }, FADE_MS);
}

/** Holds the screen while the app has nothing to show yet; the function given back lets go of it. */
export function holdOpening(): () => void {
  holders += 1;
  if (leaving !== null) clearTimeout(leaving);
  leaving = null;
  const screen = document.getElementById('opening') ?? kept;
  if (screen !== null) {
    delete screen.dataset['ready'];
    if (!screen.isConnected) document.body.prepend(screen);
  }
  return () => {
    holders -= 1;
    // After the step that follows had its turn to hold it.
    queueMicrotask(settleOpening);
  };
}
