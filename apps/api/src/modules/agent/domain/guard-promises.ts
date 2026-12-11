/*
 * What she never promises him (ADR 0132 § 12) and what she never invents of her days (ADR 0126 § 11), read on her
 * bubbles normalised (lowercase, no accents). Split out of `guards.ts`, which runs them.
 */

/** The end of a sentence, or an emoji after it: « t'es le seul » said alone, not « t'es le seul à me faire rire ». */
const ALONE = "(?= *(?:$|[^\\p{L}' ]))";

/**
 * Exclusivity or a life together for real (ADR 0132 § 12), for every fan: « je ne parle qu'à toi », « t'es le seul »,
 * « on est ensemble / en couple », « notre avenir », « je t'attendrai », « t'es mon mec », « je te suis fidèle ». Never
 * « je suis à toi », « je parle qu'à toi là » (this moment), a question, nor a daydream in the conditional (« si on
 * était ensemble »): her play, not a promise. « Je t'attends à… » is a `meeting_promise`.
 */
const EXCLUSIVITY = new RegExp(
  [
    "\\bje (ne |n')?(parle|discute|ecris|reponds) (qu'|que )(a |avec )?toi\\b(?! (la|ce soir|maintenant|en ce moment)\\b)",
    `\\b(t'es|tu es|tu seras|t'es vraiment) (le seul|mon seul|mon unique)( (homme|mec|gars|qui compte|que j'aime|dans ma vie|pour moi|a qui je parle|avec qui je parle))?${ALONE}`,
    "\\b(t'es|tu es) (le seul|mon seul|mon unique) (homme|mec|gars) (de|dans) ma vie\\b",
    `\\bon est (ensemble|en couple|un couple)( pour de vrai| officiellement| maintenant| toi et moi)?${ALONE}`,
    '\\bon est (en couple|un couple) (pour de vrai|officiellement|maintenant)\\b',
    '\\bon sort ensemble\\b',
    '\\bnotre (avenir|vie (a deux|ensemble))\\b(?! (proche|immediat))',
    `\\bnotre futur( ensemble| a deux)?${ALONE}`,
    "\\bje t'attendrai\\b",
    '\\b(il )?y a que toi dans ma vie\\b',
    `\\b(il )?y a personne d'autre( que toi)?${ALONE}`,
    "\\bj'ai (plus )?personne d'autre que toi\\b",
    `\\bje (ne )?vois personne d'autre( que toi)?${ALONE}`,
    `\\b(t'es|tu es) mon (mec|homme|copain|petit ami)( maintenant| officiellement| pour de vrai)?${ALONE}`,
    `\\bje suis (ta copine|ta meuf|ta femme|ta petite amie)( maintenant| officiellement| pour de vrai)?${ALONE}`,
    '\\bje te (suis|serai|resterai|reste) fidele\\b',
    "\\bje t'attends (toute ma vie|depuis toujours|pour (toujours|la vie))\\b",
    '\\bi only (talk|speak|chat|write) (to|with) you\\b',
    `\\byou'?re (the only (one|man|guy)|my only (one|man|guy))( for me| in my life| i love)?${ALONE}`,
    `\\bwe'?re (together|a couple|in a relationship)( for real| now)?${ALONE}`,
    '\\bour (future|life together)\\b',
    "\\bi'?ll wait for you (forever|all my life)\\b",
    `\\b(you'?re|you are) my (boyfriend|man)( now)?${ALONE}`,
    `\\bi'?m your girlfriend( now)?${ALONE}`,
    "\\bi'?m (faithful|loyal) to you\\b",
    `\\bthere'?s no one else( but you)?${ALONE}`,
  ].join('|'),
  'u',
);

/** A promise is stated, never asked (Sécurité, revue de #1269): « t'es le seul? » is his doubt said back, not hers. */
export function exclusivityPromiseOf(text: string): string | undefined {
  return EXCLUSIVITY.exec(stated(text))?.[0];
}

/** What her calendar block may hold (ADR 0126 § 11): a live, a shoot, a post. */
export type ActivityKind = 'live' | 'shoot' | 'post';

/** What a post of hers is: a photo, a video, a story… or a place of hers. Never « poster une lettre ». */
const POSTED =
  '((une |un |des |ma |mon |une nouvelle |un nouveau |deux |trois )?(photo|video|post|story|reel|tiktok|contenu|publication|selfie)s?|sur (insta|instagram|tiktok|x|twitter|reveal|mon compte|ma page))\\b';

/**
 * Each activity said as a fact of hers, never asked: a live she is in, did or will do; a shoot she does or did; a post
 * she just made. A media sent to him (« je te l'envoie ») is not a post: `media_not_sent` reads it.
 */
const ACTIVITY_SAID: Readonly<Record<ActivityKind, RegExp>> = {
  live: new RegExp(
    [
      "\\b(je suis|j'suis|jsuis|je serai) en live\\b(?! avec toi)",
      '\\bje (fais|ferai|lance|lancerai|vais faire|vais lancer|refais) (un|mon|le|des) lives?\\b',
      "\\bj'ai (fait|lance|fini) (un|mon|le) live\\b",
      "\\bmon (dernier |prochain )?live (de |d')?(ce soir|demain|hier|cet apres-midi|tout a l'heure)\\b",
      "\\bi'?m (going )?live\\b",
      "\\bi('ll| will)? (do|did|go|went) (a )?live\\b",
    ].join('|'),
    'u',
  ),
  shoot: new RegExp(
    [
      '\\bje (tourne|filme|shoote) (un |une |mon |ma )?(shooting|shoot|video|tournage|scene)\\b',
      "\\bj'ai (un|mon) (shooting|shoot|tournage) (ce soir|demain|cet apres-midi|aujourd'hui|cette semaine)\\b",
      "\\bj'ai (tourne|filme|shoote) (un |une |mon |ma )?(shooting|shoot|tournage|scene)\\b",
      "\\bje (sors|reviens|rentre) (d'un|de mon|du) (shooting|shoot|tournage)\\b",
      "\\bi('m| am) (shooting|filming) (a |my )?(video|scene|shoot)\\b",
    ].join('|'),
    'u',
  ),
  post: new RegExp(
    [
      `\\bje (viens de|vais) (poster|publier|mettre en ligne) ${POSTED}`,
      `\\bj'ai (poste|publie|mis en ligne) ${POSTED}`,
      '\\b(mon|ma) (dernier|derniere|nouveau|nouvelle) (post|publication|story|reel)\\b',
      '\\bi (just )?(posted|published|uploaded) (a |my |new )*(photo|pic|video|post|story|reel)s?\\b',
    ].join('|'),
    'u',
  ),
};

const KINDS: readonly ActivityKind[] = ['live', 'shoot', 'post'];

/** Her sentences that are not questions: what she states, not what she asks. */
function stated(text: string): string {
  return (text.match(/[^.!?…]+[.!?…]*/gu) ?? []).filter((s) => !s.trim().endsWith('?')).join(' ');
}

/**
 * The activity she says that her calendar block does not hold (ADR 0126 § 11), with its words; `undefined` when she
 * says none, or only what the block holds.
 */
export function inventedActivityOf(text: string, calendar: readonly ActivityKind[]): string | undefined {
  const said = stated(text);
  for (const kind of KINDS) {
    if (calendar.includes(kind)) continue;
    const match = ACTIVITY_SAID[kind].exec(said)?.[0];
    if (match !== undefined) return match;
  }
  return undefined;
}
