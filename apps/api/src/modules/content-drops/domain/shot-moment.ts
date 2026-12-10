import type { ScriptMoment, ShotMoment } from '@impera/contracts';

/**
 * The moment a script is shot as, fixed when it is asked (SC-03): a structure of day, of night, or of both (« jour et
 * nuit ») is shot as itself. A polyvalent script, whose light gives away neither day nor night, plays at any hour: the
 * agency aims for them (méthode § 2.3, since 20/11; Charles, 10/12), so a « both » structure no longer alternates
 * between a day and a night script (« ok alternance » 06/11, replaced). Never asked of anyone: the folder, its cards
 * and its archive follow it.
 */
export function shotMoment(structure: ScriptMoment): ShotMoment {
  return structure;
}
