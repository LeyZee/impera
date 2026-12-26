/** Writes the opening screen into index.html (vite.config.ts): text in, text out, no file read here. */

const STYLESHEETS = /\s*<link\b[^>]*\brel="stylesheet"[^>]*>/gu;

/**
 * The page with the opening screen first in its body. The app's stylesheet goes right after it: in the head it would
 * hold back the first paint until its last byte, and the screen would show no sooner than the app. The app's module
 * still waits for that sheet before it runs, wherever it stands.
 */
export function withOpening(
  page: string,
  opening: { readonly markup: string; readonly css: string },
): string {
  const sheets = (page.match(STYLESHEETS) ?? []).map((sheet) => sheet.trim()).join('');
  const css = opening.css
    .replace(/\/\*[\s\S]*?\*\//gu, '')
    .replace(/\s+/gu, ' ')
    .trim();
  const markup = opening.markup
    .replace(/<!--[\s\S]*?-->/gu, '')
    .replace(/>\s+</gu, '><')
    .trim();
  // Its sheet lives inside it, and leaves the page with it.
  const screen = markup.replace(/^<div\b[^>]*>/u, (tag) => `${tag}<style>${css}</style>`);
  const written = page
    .replace(STYLESHEETS, '')
    .replace(/<body[^>]*>/u, (tag) => `${tag}\n    ${screen}${sheets}`);
  if (!written.includes(screen)) throw new Error('index.html : la balise <body> est introuvable.');
  return written;
}
