import { configure } from '@testing-library/dom';
import { afterEach } from 'vitest';

/*
 * How long `findBy…` and `waitFor` wait before they fail. The library's 1 s is spent by a loaded machine (the pre-push
 * runs the web and the API suites side by side on a laptop) before the screen has rendered, and a right screen fails.
 * Waiting longer changes no assertion: a screen that never shows what is asked still fails, only later.
 */
configure({ asyncUtilTimeout: 5_000 });

/* jsdom lays nothing out and has no `scrollIntoView`: the design system's list keeps its active choice in view with it. */
if (typeof Element !== 'undefined') Element.prototype.scrollIntoView = (): void => undefined;

/*
 * jsdom has no `ResizeObserver` and no `matchMedia`: a screen that watches its size or a media query would write a
 * React error on every test that draws it (CODE-09). A test that needs a given answer stubs its own.
 */
if (typeof window !== 'undefined') {
  if (typeof window.ResizeObserver === 'undefined') {
    window.ResizeObserver = class {
      observe = (): undefined => undefined;
      unobserve = (): undefined => undefined;
      disconnect = (): undefined => undefined;
    };
  }
  if (typeof window.matchMedia !== 'function') {
    window.matchMedia = (query: string): MediaQueryList => {
      const list = new EventTarget();
      return Object.assign(list, {
        matches: false,
        media: query,
        onchange: null,
        addListener: (): void => undefined,
        removeListener: (): void => undefined,
      });
    };
  }
}

/*
 * A `<form>` inside another `<form>` is not HTML: the browser drops the inner one, so its « Confirmer » submits the
 * outer form natively and reloads the page (recette L08-D01, a `PasswordPrompt` drawn inside a creation form). React
 * only writes an error about it; here that error fails the test that drew it, whatever the screen.
 */
const nestingErrors: string[] = [];
// eslint-disable-next-line no-console -- the setup listens to React's own errors, it writes nothing of its own
const writeError = console.error.bind(console);
// eslint-disable-next-line no-console -- the same: every error still goes out as before
console.error = (...args: unknown[]): void => {
  // React's own words: (« In HTML, %s cannot be a descendant of <%s>… », '<form>', 'form', the component stack).
  if (typeof args[0] === 'string' && args[0].includes('cannot be a descendant of') && args[1] === '<form>') {
    nestingErrors.push(args.map((arg) => String(arg)).join(' '));
  }
  writeError(...args);
};
afterEach(() => {
  const found = nestingErrors.splice(0);
  if (found.length > 0)
    throw new Error(`Formulaire imbriqué dans un autre formulaire :\n${found.join('\n')}`);
});
