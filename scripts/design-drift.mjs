#!/usr/bin/env node
// Nuit pro (ADR 0179) guard: counts hard-coded values in the screens' CSS
// (apps/web/src/**/*.css) that should come from a design-system token.
// Warns only: exits 0 unless --strict is passed (turned on once every screen is migrated).
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const SCREENS = join(ROOT, 'apps/web/src');

const ALLOWED_WEIGHTS = new Set(['400', '500', '600', 'inherit', 'normal']);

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

function cssFiles(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return cssFiles(path);
    return name.endsWith('.css') ? [path] : [];
  });
}

function main() {
  const strict = process.argv.includes('--strict');
  const verbose = process.argv.includes('--files');
  const totals = Object.fromEntries(RULES.map((r) => [r.id, 0]));
  const perFile = [];
  for (const file of cssFiles(SCREENS)) {
    const hits = scan(readFileSync(file, 'utf8'));
    for (const h of hits) totals[h.rule] += 1;
    if (hits.length) perFile.push([relative(ROOT, file), hits.length]);
  }
  const sum = Object.values(totals).reduce((a, b) => a + b, 0);
  console.log(`design:drift : ${sum} valeur(s) écrites en dur dans le CSS des écrans (Nuit pro, ADR 0179)`);
  for (const rule of RULES) console.log(`  ${String(totals[rule.id]).padStart(5)}  ${rule.label}`);
  if (verbose) {
    perFile.sort((a, b) => b[1] - a[1]);
    for (const [file, n] of perFile) console.log(`  ${String(n).padStart(5)}  ${file}`);
  }
  if (strict && sum > 0) process.exitCode = 1;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
