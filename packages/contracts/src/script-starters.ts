import { z } from 'zod';

import { SCRIPT_COLOR_PRESETS, ScriptStructureBodySchema } from './scripts';

/**
 * Structures de départ (ADR 0064 § 4, as amended by ADR 0179): what the workshop offers to duplicate. They are the
 * agency's own structures, marked by the owner on the screen and read from the database: the repository ships none,
 * because a structure is the agency's method (CLAUDE.md, rule 8 bis). Duplicating one is an ordinary POST of its body
 * under a new id.
 */
export const ScriptStarterSchema = z.strictObject({
  /** The structure it is read from. */
  key: z.string().min(1),
  body: ScriptStructureBodySchema,
});
export type ScriptStarter = z.infer<typeof ScriptStarterSchema>;

export const ScriptStarterListSchema = z.object({ starters: z.array(ScriptStarterSchema) });
export type ScriptStarterList = z.infer<typeof ScriptStarterListSchema>;

/** Marks a structure of the library as a structure de départ, or takes the mark off. */
export const SetScriptStarterBodySchema = z.strictObject({ starter: z.boolean() });
export type SetScriptStarterBody = z.infer<typeof SetScriptStarterBodySchema>;

const slots = [
  { kind: 'image', optional: false, hint: null },
  { kind: 'video', optional: false, hint: null, minSeconds: 10, maxSeconds: 20 },
] as const;

/**
 * An invented structure for the tests, and nothing else: neutral names and made-up numbers, never the agency's
 * (CLAUDE.md, rule 8 bis). Four stages, the first offered in two series, a bridge before the third and the fourth.
 */
export const EXAMPLE_SCRIPT_STRUCTURE = ScriptStructureBodySchema.parse({
  name: 'Structure d’exemple',
  moment: 'both',
  color: SCRIPT_COLOR_PRESETS[0].color,
  reservedCreatorId: null,
  segments: [
    {
      kind: 'stage',
      key: 'premiere',
      name: 'Première',
      intention: 'Une intention inventée pour les tests',
      access: 'free',
      mood: null,
      mediaSlots: slots,
      variants: [
        { letter: 'A', hint: 'Une série' },
        { letter: 'B', hint: 'Une autre série' },
      ],
    },
    {
      kind: 'stage',
      key: 'deuxieme',
      name: 'Deuxième',
      intention: 'Une intention inventée pour les tests',
      access: 'paid',
      mood: null,
      mediaSlots: slots,
      variants: [],
    },
    {
      kind: 'bridge',
      key: 'pont-deuxieme-troisieme',
      from: 'deuxieme',
      to: 'troisieme',
      teaser: 'Un pont inventé pour les tests',
      mediaSlots: [{ kind: 'image', optional: false, hint: null }],
    },
    {
      kind: 'stage',
      key: 'troisieme',
      name: 'Troisième',
      intention: 'Une intention inventée pour les tests',
      access: 'paid',
      mood: null,
      mediaSlots: slots,
      variants: [],
    },
    {
      kind: 'bridge',
      key: 'pont-troisieme-quatrieme',
      from: 'troisieme',
      to: 'quatrieme',
      teaser: 'Un pont inventé pour les tests',
      mediaSlots: [{ kind: 'image', optional: false, hint: null }],
    },
    {
      kind: 'stage',
      key: 'quatrieme',
      name: 'Quatrième',
      intention: 'Une intention inventée pour les tests',
      access: 'paid',
      mood: null,
      mediaSlots: slots,
      variants: [],
    },
  ],
});
