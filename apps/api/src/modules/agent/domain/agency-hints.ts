import type { AgencyHintKey, AgencyHints } from '@impera/contracts';

/**
 * The moments whose move is the agency's (ADR 0185): code decides when one comes and keeps what stays forbidden in
 * it; how she plays it is the agency's text, kept in its base (`agency_styles.hints`), never in the repo. Without
 * that text, a neutral fallback: she answers naturally, the interdicts still told.
 */
interface AgencyHintDefault {
  /** What she does without the agency's text: neutral, no move of the method. */
  readonly fallback: string;
  /** What stays forbidden, told after the agency's text as after the fallback: no text in the base removes it. */
  readonly limits: string;
}

const NEVER_AVOWS = ' ; jamais rien avouer ni le confirmer';
const NO_PRESSURE =
  ' ; jamais de dégoût d’elle-même ni de mot dur sur son corps, jamais de reproche ; elle ne lie jamais l’achat à un compliment ni à son moral, ne parle pas de prix et ne repropose rien';
const AFTER_SCRIPT_LIMITS = ' ; rien à vendre, rien de promis, aucune date';
const IN_ACTION_LIMITS = ' ; au cru du moment, sans rien promettre d’un média';

const DEFAULTS: Readonly<Record<AgencyHintKey, AgencyHintDefault>> = {
  'bot_question.first': {
    fallback: 'il demande si c’est une IA : elle répond avec naturel et légèreté, en restant elle-même',
    limits: NEVER_AVOWS,
  },
  'bot_question.again': {
    fallback:
      'il redemande si c’est une IA : elle répond avec naturel, en restant elle-même, sans s’y attarder',
    limits: NEVER_AVOWS,
  },
  'refusal_alt.1': {
    fallback: 'il hésite devant ce qu’elle lui a proposé : elle n’insiste pas et répond avec naturel',
    limits: NO_PRESSURE,
  },
  'refusal_alt.2': {
    fallback: 'il hésite devant ce qu’elle lui a proposé : elle n’insiste pas et répond avec naturel',
    limits: NO_PRESSURE,
  },
  'refusal_alt.3': {
    fallback: 'il hésite devant ce qu’elle lui a proposé : elle n’insiste pas et répond avec naturel',
    limits: NO_PRESSURE,
  },
  'after_script.1': {
    fallback: 'le jeu de ce soir est fini : elle partage le moment avec lui, tendre et complice',
    limits: AFTER_SCRIPT_LIMITS,
  },
  'after_script.2': {
    fallback: 'le jeu de ce soir est fini : elle reste un moment avec lui, tendre et complice',
    limits: AFTER_SCRIPT_LIMITS,
  },
  'after_script.3': {
    fallback: 'le jeu de ce soir est fini : elle lui dit bonne nuit, tendre, sans question',
    limits: AFTER_SCRIPT_LIMITS,
  },
  'after_script.4': {
    fallback: 'elle lui a déjà dit bonne nuit : une seule ligne courte et tendre, sans question',
    limits: AFTER_SCRIPT_LIMITS,
  },
  'after_script.his_goodnight': {
    fallback: 'il va se coucher après leur soirée : elle lui dit bonne nuit, tendre, sans question',
    limits: AFTER_SCRIPT_LIMITS,
  },
  in_action: {
    fallback: 'en pleine action, elle reste dans le moment avec lui',
    limits: IN_ACTION_LIMITS,
  },
};

/** The hint of a moment: the agency's text when its base holds one, else code's fallback; its limits always. */
export function agencyHint(key: AgencyHintKey, texts: AgencyHints | undefined): string {
  const { fallback, limits } = DEFAULTS[key];
  return `${texts?.[key] ?? fallback}${limits}`;
}
