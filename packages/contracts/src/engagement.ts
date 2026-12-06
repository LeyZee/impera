import { z } from 'zod';

/*
 * The engagement mechanics of her public texts (ADR 0190): what makes people comment under a caption. The code picks
 * them, the model writes with the one it is given, and the code checks the caption against it. One list for every
 * platform: captions of Reels, of the Reveal feed and story, of the Telegram channel and of X.
 */

/** The closed list (ADR 0190 § 2). `charm` is the caption without a mechanic, kept so that she stays human. */
export const ENGAGEMENT_MECHANICS = [
  'choice',
  'you_decide',
  'hot_take',
  'deliberate_slip',
  'hidden_detail',
  'finish_sentence',
  'rating',
  'confession',
  'cliffhanger',
  'relatable',
  'charm',
] as const;
export const EngagementMechanicSchema = z.enum(ENGAGEMENT_MECHANICS);
export type EngagementMechanic = z.infer<typeof EngagementMechanicSchema>;

/** Where a public text goes, for the rotation: a mechanic is never proposed twice in a row on the same platform. */
export const ENGAGEMENT_PLATFORMS = ['instagram', 'reveal', 'telegram', 'x'] as const;
export const EngagementPlatformSchema = z.enum(ENGAGEMENT_PLATFORMS);
export type EngagementPlatform = z.infer<typeof EngagementPlatformSchema>;

/** The words of each mechanic, for the screens and for the model (who reads its own line, never a rule). */
export const ENGAGEMENT_MECHANIC_LABELS: Readonly<Record<EngagementMechanic, string>> = {
  choice: 'Choix en un mot',
  you_decide: 'Vous décidez',
  hot_take: 'Avis tranché',
  deliberate_slip: 'Erreur volontaire',
  hidden_detail: 'Détail caché',
  finish_sentence: 'Phrase à finir',
  rating: 'Note',
  confession: 'Petit aveu',
  cliffhanger: 'Suite demain',
  relatable: 'Situation vécue',
  charm: 'Charme seul',
};

/** What the model is told of each mechanic: how the caption makes someone answer. */
export const ENGAGEMENT_MECHANIC_BRIEFS: Readonly<Record<EngagementMechanic, string>> = {
  choice:
    'un choix entre deux ou trois options, lié à un détail de ce qu’on voit, auquel on répond en un mot sans réfléchir',
  you_decide: 'ceux qui regardent choisissent quelque chose de la prochaine publication (tenue, décor, pose)',
  hot_take:
    'elle prend parti, avec aplomb et légèreté, sur un sujet sans risque lié à la vidéo, pour qu’on vienne la contredire',
  deliberate_slip: 'elle affirme avec assurance un petit truc discutable, pour qu’on vienne la corriger',
  hidden_detail: 'un détail de la vidéo est à repérer : on regarde jusqu’au bout, puis on dit ce qu’on a vu',
  finish_sentence: 'une phrase qu’elle laisse ouverte, que les autres complètent',
  rating: 'une note à donner, un chiffre, sans effort',
  confession: 'une petite confidence banale et vraie, qui appelle « moi aussi »',
  cliffhanger: 'une suite annoncée pour la prochaine fois, sans date ni promesse précise',
  relatable:
    'un moment que tout le monde connaît, dans lequel on se reconnaît et qu’on a envie d’envoyer à quelqu’un en privé',
  charm: 'aucune accroche : une phrase de charme, sans question, qui donne juste envie de la regarder',
};

/** The mechanics that wait for an answer: their caption carries a question mark (ADR 0190 § 3). */
const ASKING: ReadonlySet<EngagementMechanic> = new Set(['choice', 'you_decide', 'hidden_detail', 'rating']);

/** Whether a caption of this mechanic asks a question. */
export function mechanicAsks(mechanic: EngagementMechanic): boolean {
  return ASKING.has(mechanic);
}

/** `charm` is offered once in `every` posts at most; the agency's setting stays in these bounds. */
export const CHARM_EVERY_BOUNDS = { min: 2, max: 10, default: 4 } as const;

/** The setting kept inside the code's bounds; a value outside them takes the nearest bound. */
export function boundedCharmEvery(every: number): number {
  if (!Number.isFinite(every)) return CHARM_EVERY_BOUNDS.default;
  return Math.min(CHARM_EVERY_BOUNDS.max, Math.max(CHARM_EVERY_BOUNDS.min, Math.round(every)));
}

export interface MechanicPick {
  /** How many mechanics are wanted: one per caption of the card. */
  readonly count: number;
  /** The mechanics proposed for her last posts on this platform, the most recent post first. */
  readonly recent: readonly (readonly EngagementMechanic[])[];
  /** `charm` once in this many posts at most (bounded). */
  readonly charmEvery: number;
  /** A number in [0, 1): the server's randomness, a fixed one in tests. */
  readonly random: () => number;
}

/**
 * The mechanics of the next post (ADR 0190 § 2): all different, none proposed for her last post on the same platform,
 * `charm` only when none of her last `charmEvery - 1` posts had it, and then as one of the choices.
 */
export function pickMechanics(pick: MechanicPick): EngagementMechanic[] {
  const count = Math.max(0, Math.min(pick.count, ENGAGEMENT_MECHANICS.length - 1));
  const last = new Set(pick.recent[0] ?? []);
  const charmWindow = pick.recent.slice(0, boundedCharmEvery(pick.charmEvery) - 1);
  const withCharm = count > 0 && !charmWindow.some((post) => post.includes('charm'));
  const pool = ENGAGEMENT_MECHANICS.filter((mechanic) => mechanic !== 'charm' && !last.has(mechanic));
  const hooks = count - (withCharm ? 1 : 0);
  // When too few are left, mechanics of the last post come back rather than leaving a choice empty.
  const fallback = ENGAGEMENT_MECHANICS.filter((mechanic) => mechanic !== 'charm' && last.has(mechanic));
  const picked = shuffled(pool, pick.random).slice(0, hooks);
  if (picked.length < hooks) picked.push(...fallback.slice(0, hooks - picked.length));
  return withCharm ? [...picked, 'charm'] : picked;
}

function shuffled<T>(values: readonly T[], random: () => number): T[] {
  return values
    .map((value) => ({ value, key: random() }))
    .sort((a, b) => a.key - b.key)
    .map(({ value }) => value);
}

/** What refuses a caption against its mechanic (ADR 0190 § 3). */
export type MechanicFault = 'generic_engagement' | 'mechanic_no_question' | 'charm_question';

/**
 * The generic creator formulas, folded (no accent, no punctuation, lower case): a caption that says one reads as a bot
 * fishing for engagement, whatever its mechanic.
 */
const GENERIC_ENGAGEMENT: readonly string[] = [
  'vous en pensez quoi',
  'tu en penses quoi',
  't en penses quoi',
  'qu en pensez vous',
  'qu en penses tu',
  'qui est d accord',
  'double tap',
  'like si',
  'likez si',
  'laisse un like',
  'laissez un like',
  'en commentaire',
  'en commentaires',
  'en com',
  'commente si',
  'commentez si',
  'partage si',
  'partagez si',
  'tag un',
  'tague un',
  'taguez',
  'identifie un',
  'identifiez',
  'abonne toi',
  'abonnez vous',
  'petit cadeau pour vous',
  'je vous gate',
  'ca vous plait',
  'ca te plait',
  'qui veut la suite',
];

function folded(text: string): string {
  return ` ${text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()} `;
}

/** Whether `text` says a generic engagement formula. */
export function genericEngagementIn(text: string): boolean {
  const words = folded(text);
  return GENERIC_ENGAGEMENT.some((formula) => words.includes(` ${formula} `));
}

/** Every refusal of `text` as a caption of `mechanic`, empty when it passes. */
export function mechanicFaults(text: string, mechanic: EngagementMechanic): MechanicFault[] {
  const faults: MechanicFault[] = [];
  if (genericEngagementIn(text)) faults.push('generic_engagement');
  const asks = text.normalize('NFKC').includes('?');
  if (mechanicAsks(mechanic) && !asks) faults.push('mechanic_no_question');
  if (mechanic === 'charm' && asks) faults.push('charm_question');
  return faults;
}
