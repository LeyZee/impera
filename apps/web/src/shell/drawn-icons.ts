import { createLucideIcon } from 'lucide-react';

/**
 * The two icons Impera draws itself, on Lucide's grid (24 px, round caps) so they sit in the dictionary beside the
 * others (`icons.ts`). Charles chose them on 04/12/2026 for the team's avatars: a chatter's trade, a manager's role.
 */

/** A quill whose vane rises into three flames: he writes, and it burns. */
export const FlamingQuill = createLucideIcon('flaming-quill', [
  [
    'path',
    {
      d: 'M5.4 18.6C4.4 13.7 6.3 9.6 9.5 7.6 9.2 5.6 9.7 3.8 11 2.4c.4 2 1.4 3.2 2.8 3.6C13.7 3.9 14.6 2 16.4.9c-.2 2.3.6 4 2.2 4.9.6-1 .8-2.1.7-3.3 1.9 1.9 2.7 4.4 2.3 7.2-.8 5.2-6.4 9.4-16.2 8.9z',
      transform: 'translate(12 12) scale(0.9) translate(-12 -11.2)',
      key: 'vane',
    },
  ],
  [
    'path',
    { d: 'M2.6 21.4 13 11', transform: 'translate(12 12) scale(0.9) translate(-12 -11.2)', key: 'shaft' },
  ],
]);

/** Two laurel branches open at the top, as on the agency's logo: full leaves, so they hold at 16 px. */
export const Laurels = createLucideIcon('laurels', [
  ['path', { d: 'M10.6 21C6.2 19.9 3.6 15.6 4.2 10.7 4.5 8.2 5.6 6.1 7.2 4.6', key: 'stem-l' }],
  [
    'path',
    {
      d: 'M10.6 21C6.2 19.9 3.6 15.6 4.2 10.7 4.5 8.2 5.6 6.1 7.2 4.6',
      transform: 'translate(24 0) scale(-1 1)',
      key: 'stem-r',
    },
  ],
  [
    'path',
    {
      d: 'M8.00 20.10Q5.59 19.45 4.40 22.00Q7.17 22.46 8.00 20.10z',
      fill: 'currentColor',
      stroke: 'none',
      key: 'leaf-l0',
    },
  ],
  [
    'path',
    {
      d: 'M8.00 20.10Q5.59 19.45 4.40 22.00Q7.17 22.46 8.00 20.10z',
      fill: 'currentColor',
      stroke: 'none',
      transform: 'translate(24 0) scale(-1 1)',
      key: 'leaf-r0',
    },
  ],
  [
    'path',
    {
      d: 'M5.40 17.20Q3.87 15.33 1.60 16.80Q3.51 18.71 5.40 17.20z',
      fill: 'currentColor',
      stroke: 'none',
      key: 'leaf-l1',
    },
  ],
  [
    'path',
    {
      d: 'M5.40 17.20Q3.87 15.33 1.60 16.80Q3.51 18.71 5.40 17.20z',
      fill: 'currentColor',
      stroke: 'none',
      transform: 'translate(24 0) scale(-1 1)',
      key: 'leaf-r1',
    },
  ],
  [
    'path',
    {
      d: 'M4.30 12.60Q3.64 10.33 1.00 10.60Q1.99 13.07 4.30 12.60z',
      fill: 'currentColor',
      stroke: 'none',
      key: 'leaf-l2',
    },
  ],
  [
    'path',
    {
      d: 'M4.30 12.60Q3.64 10.33 1.00 10.60Q1.99 13.07 4.30 12.60z',
      fill: 'currentColor',
      stroke: 'none',
      transform: 'translate(24 0) scale(-1 1)',
      key: 'leaf-r2',
    },
  ],
  [
    'path',
    {
      d: 'M4.90 8.40Q5.06 6.14 2.60 5.40Q2.67 7.96 4.90 8.40z',
      fill: 'currentColor',
      stroke: 'none',
      key: 'leaf-l3',
    },
  ],
  [
    'path',
    {
      d: 'M4.90 8.40Q5.06 6.14 2.60 5.40Q2.67 7.96 4.90 8.40z',
      fill: 'currentColor',
      stroke: 'none',
      transform: 'translate(24 0) scale(-1 1)',
      key: 'leaf-r3',
    },
  ],
  [
    'path',
    {
      d: 'M7.20 4.60Q9.43 4.49 9.80 2.00Q7.31 2.37 7.20 4.60z',
      fill: 'currentColor',
      stroke: 'none',
      key: 'leaf-l4',
    },
  ],
  [
    'path',
    {
      d: 'M7.20 4.60Q9.43 4.49 9.80 2.00Q7.31 2.37 7.20 4.60z',
      fill: 'currentColor',
      stroke: 'none',
      transform: 'translate(24 0) scale(-1 1)',
      key: 'leaf-r4',
    },
  ],
]);
