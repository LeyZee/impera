import { z } from 'zod';

/**
 * The agency's own words for a moment code recognises (ADR 0182): how she goes about it, which is the agency's method
 * and never the repo's. Code decides when a moment comes and what stays forbidden in it; the agency's text, kept with
 * its base style (ADR 0173), says how she plays it. A key without text: code's neutral fallback.
 *
 * The keys name a moment, never the way she answers it (Sécurité, 04/12): a telling key would say the method again.
 */
export const AGENCY_HINT_KEYS = [
  /** He asks whether she is an AI, the first time. */
  'bot_question.first',
  /** He asks it again. */
  'bot_question.again',
  /** In the place of insisting after his no to a paid step, one of three moves, each said once to a fan. */
  'refusal_alt.1',
  'refusal_alt.2',
  'refusal_alt.3',
  /** After a script he took to its end, the moves of her answers, in order. */
  'after_script.1',
  'after_script.2',
  'after_script.3',
  'after_script.4',
  /** After a script he took to its end, he says goodnight first. */
  'after_script.his_goodnight',
  /** In the frank action of a sexting. */
  'in_action',
] as const;
export const AgencyHintKeySchema = z.enum(AGENCY_HINT_KEYS);
export type AgencyHintKey = z.infer<typeof AgencyHintKeySchema>;

/** One text, in French, as long as a hint may be: the voice reads it as one line of its brief. */
export const AGENCY_HINT_MAX = 1_200;

const AgencyHintTextSchema = z.string().trim().min(1).max(AGENCY_HINT_MAX);

/** The texts the owner wrote, each optional; written whole, read key by key (`readAgencyHints`). */
export const AgencyHintsSchema = z.partialRecord(AgencyHintKeySchema, AgencyHintTextSchema);
export type AgencyHints = z.infer<typeof AgencyHintsSchema>;

/**
 * A stored value read key by key: a key no longer known, or a text that no longer reads, counts as none (its moment
 * falls back on code's), never as a failure of the draft.
 */
export function readAgencyHints(stored: unknown): AgencyHints {
  if (typeof stored !== 'object' || stored === null || Array.isArray(stored)) return {};
  const hints: AgencyHints = {};
  for (const [key, value] of Object.entries(stored)) {
    const known = AgencyHintKeySchema.safeParse(key);
    const text = AgencyHintTextSchema.safeParse(value);
    if (known.success && text.success) hints[known.data] = text.data;
  }
  return hints;
}
