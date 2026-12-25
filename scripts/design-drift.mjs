#!/usr/bin/env node
// Nuit pro (ADR 0179) guard: counts hard-coded values in the screens' CSS
// (apps/web/src/**/*.css) that should come from a design-system token.
// A ratchet: `--check` (run by `pnpm check`) fails when a count rises above
// scripts/design-drift.baseline.json; `--update` lowers the baseline after a lot. `--strict` fails on anything
// left, and replaces `--check` once every count is at zero.
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const SCREENS = join(ROOT, 'apps/web/src');
const BASELINE = join(ROOT, 'scripts/design-drift.baseline.json');
// Where a drawing is allowed: the shell's own bricks (navigation gestures, art, figures).
const DRAWING_HOME = join(SCREENS, 'shell');

const ALLOWED_WEIGHTS = new Set(['400', '500', '600', 'inherit', 'normal']);
/** A left edge that only separates: the hairline, the plate's edge, nothing. */
const NEUTRAL_EDGE = /^(0|none|transparent|var\(--nv-(hairline|plate-edge)\))$/;
/** The design system's own stylesheet: read for the left bars only, its values being its tokens' home. */
const COMPONENTS = join(ROOT, 'packages/design-system/src/styles/components.css');

/** Each rule: a name and a function that returns the offending values of one declaration. */
export const RULES = [
  {
    id: 'font-size',
    label: 'taille de texte écrite en dur',
    test: (prop, value) => prop === 'font-size' && /\d(px|rem|em)\b/.test(value) && !value.includes('var('),
  },
  {
    id: 'font-weight',
    label: 'graisse hors 400, 500, 600',
    test: (prop, value) => prop === 'font-weight' && !value.includes('var(') && !ALLOWED_WEIGHTS.has(value),
  },
  {
    id: 'radius',
    label: 'rayon écrit en dur',
    test: (prop, value) =>
      /^border(-[a-z]+)*-radius$/.test(prop) && /\d(px|rem)\b/.test(value) && !value.includes('var('),
  },
  {
    id: 'spacing',
    label: 'espace hors de la grille de 4',
    test: (prop, value) =>
      /^(padding|margin|gap|row-gap|column-gap|inset)(-[a-z]+)*$/.test(prop) &&
      [...value.matchAll(/(-?\d*\.?\d+)px\b/g)].some(([, n]) => Number(n) % 4 !== 0),
  },
  {
    id: 'color',
    label: 'couleur écrite en dur',
    test: (prop, value) =>
      !prop.startsWith('--') && /#[0-9a-f]{3,8}\b|\brgba?\(\s*\d|\bhsla?\(\s*\d/i.test(value),
  },
  {
    id: 'shadow',
    label: 'ombre écrite en dur',
    test: (prop, value) => prop === 'box-shadow' && value !== 'none' && !/^var\([^)]*\)$/.test(value.trim()),
  },
  {
    id: 'left-bar',
    label: 'barre colorée à gauche',
    // A left edge that is not the hairline: a coloured border (a token, a raw colour or a local variable), a border
    // of 2 px or more, or an inset shadow drawn on the left. Whatever the selector, a pseudo-element's too.
    test: (prop, value) =>
      (/^border-(left|inline-start)(-color)?$/.test(prop) &&
        !NEUTRAL_EDGE.test(value.replace(/^1px solid /, '')) &&
        // A tick drawn with two borders in the ground's colour is a drawing, not a bar.
        !value.includes('var(--nv-void)')) ||
      (prop === 'box-shadow' && /\binset\s+[2-9]\d*px\s+0(px)?\s/.test(value)),
  },
  {
    id: 'blur',
    label: 'flou (verre) dans un écran',
    test: (prop) => prop === 'backdrop-filter' || prop === '-webkit-backdrop-filter',
  },
];

/** Returns the hits of one CSS source: [{ rule, line }]. Comments are ignored. */
export function scan(css) {
  const hits = [];
  const clean = css.replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, ' '));
  const lines = clean.split('\n');
  lines.forEach((text, index) => {
    for (const m of text.matchAll(/(?:^|[;{\s])(-{0,2}[a-z][a-z-]*)\s*:\s*([^;{}]+)/gi)) {
      const prop = m[1].toLowerCase();
      const value = m[2].trim();
      for (const rule of RULES) if (rule.test(prop, value)) hits.push({ rule: rule.id, line: index + 1 });
    }
  });
  return hits;
}

/** Hand-made markup in a screen's TSX: a drawn `<svg>`, a native `<select>`. */
export const MARKUP_RULES = [
  { id: 'svg', label: 'dessin SVG dans un écran (icône ou graphique hors briques)', pattern: /<svg\b/g },
  { id: 'native-select', label: 'sélecteur natif', pattern: /<select\b/g },
  {
    id: 'native-control',
    label: 'contrôle natif (case, bouton radio, date, heure, curseur)',
    // The system's own box and switch are bricks (`nv-check`, `nv-switch`), not the browser's.
    pattern:
      /<input\b(?![^>]*\bnv-(?:check|switch)\b)[^>]*\btype=["'](checkbox|radio|date|time|datetime-local|range)["']/g,
  },
];

export function scanMarkup(tsx) {
  return MARKUP_RULES.flatMap((rule) => [...tsx.matchAll(rule.pattern)].map(() => ({ rule: rule.id })));
}

function files(dir, keep) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return files(path, keep);
    return keep(name) ? [path] : [];
  });
}

/**
 * Class names a stylesheet defines (state classes `is-`/`has-` and the design system's `nv-` aside).
 * Two screen stylesheets defining the same class collide: whichever loads last wins on both screens.
 */
export function definedClasses(css) {
  const selectors = css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\{[^{}]*\}/g, '{}');
  const names = new Set();
  for (const m of selectors.matchAll(/\.(-?[a-z_][\w-]*)/gi))
    if (!/^(nv|is|has)-/.test(m[1])) names.add(m[1]);
  return names;
}

/** Class names defined by more than one stylesheet: [{ name, files }]. */
export function sharedClasses(sheets) {
  const owners = new Map();
  for (const [file, css] of sheets)
    for (const name of definedClasses(css)) owners.set(name, [...(owners.get(name) ?? []), file]);
  return [...owners].filter(([, owned]) => owned.length > 1).map(([name, owned]) => ({ name, files: owned }));
}

/** Counts that rose above the baseline: [{ id, was, now }]. A rule missing from the baseline counts as 0. */
export function rises(baseline, totals) {
  return Object.entries(totals)
    .filter(([id, now]) => now > (baseline[id] ?? 0))
    .map(([id, now]) => ({ id, was: baseline[id] ?? 0, now }));
}

function main() {
  const strict = process.argv.includes('--strict');
  const check = process.argv.includes('--check');
  const update = process.argv.includes('--update');
  const verbose = process.argv.includes('--files');
  const all = [
    ...RULES,
    ...MARKUP_RULES,
    { id: 'shared-class', label: 'classe CSS définie par deux feuilles (préfixe partagé)' },
  ];
  const totals = Object.fromEntries(all.map((r) => [r.id, 0]));
  const perFile = [];
  for (const file of files(SCREENS, (n) => n.endsWith('.css'))) {
    const hits = scan(readFileSync(file, 'utf8'));
    for (const h of hits) totals[h.rule] += 1;
    if (hits.length) perFile.push([relative(ROOT, file), hits.length]);
  }
  for (const hit of scan(readFileSync(COMPONENTS, 'utf8')))
    if (hit.rule === 'left-bar') totals['left-bar'] += 1;
  const sheets = files(SCREENS, (n) => n.endsWith('.css')).map((f) => [
    relative(ROOT, f),
    readFileSync(f, 'utf8'),
  ]);
  const shared = sharedClasses(sheets);
  totals['shared-class'] = shared.length;
  if (verbose) for (const c of shared) console.log(`  classe partagée .${c.name} : ${c.files.join(', ')}`);
  const isScreenTsx = (n) => n.endsWith('.tsx') && !n.endsWith('.test.tsx');
  for (const file of files(SCREENS, isScreenTsx)) {
    if (file.startsWith(DRAWING_HOME)) continue;
    const hits = scanMarkup(readFileSync(file, 'utf8'));
    for (const h of hits) totals[h.rule] += 1;
    if (hits.length) perFile.push([relative(ROOT, file), hits.length]);
  }
  const sum = Object.values(totals).reduce((a, b) => a + b, 0);
  console.log(`design:drift : ${sum} écart(s) au design system dans les écrans (Nuit pro, ADR 0179)`);
  for (const rule of all) console.log(`  ${String(totals[rule.id]).padStart(5)}  ${rule.label}`);
  if (verbose) {
    perFile.sort((a, b) => b[1] - a[1]);
    for (const [file, n] of perFile) console.log(`  ${String(n).padStart(5)}  ${file}`);
  }
  if (update) {
    writeFileSync(BASELINE, `${JSON.stringify(totals, null, 2)}\n`);
    console.log(`Cliquet abaissé : ${relative(ROOT, BASELINE)}`);
  }
  if (check) {
    const baseline = JSON.parse(readFileSync(BASELINE, 'utf8'));
    const up = rises(baseline, totals);
    for (const r of up)
      console.error(
        `design:drift : « ${r.id} » monte de ${r.was} à ${r.now}. Utilise un jeton ou une brique du design system.`,
      );
    if (up.length) process.exitCode = 1;
    else if (Object.entries(baseline).some(([id, n]) => totals[id] < n))
      console.log('Ça baisse : lance `pnpm design:drift --update` pour abaisser le cliquet.');
  }
  if (strict && sum > 0) process.exitCode = 1;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
