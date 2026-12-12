import { normalise, normaliseWords } from '@impera/contracts';

import type { HistoryTurn } from './turn-history';

/**
 * The easy traps where he repeats himself or tests her memory (Trous de l'IA, 03/12, méthode § 10.33, partie 2): code
 * sees them, so the brain never has to guess, and her answer is a girl's, never the same reply given twice.
 */

/**
 * What he sent again, read in this sitting only (`sittingTurns`):
 * - `asked_again`: a question of his she already answered tonight, asked again; `times` counts the earlier answered
 *   ones, so that her answer climbs like her answer to traps;
 * - `pasted`: the same message of his, word for word, already answered;
 * - `her_words`: one of her own messages sent back to her as it was;
 * - `pings`: only « ? », « ?? », « allo » after a message of his she has not answered yet;
 * - `closed`: only a dry word or a closed face (« ok », « bof », « 😐 ») answering her: he does not feel like talking.
 */
export type HisEcho =
  | { readonly kind: 'asked_again'; readonly times: number }
  | { readonly kind: 'pasted' }
  | { readonly kind: 'her_words' }
  | { readonly kind: 'pings' }
  | { readonly kind: 'closed' };

/** His memory tests, and the memories he lends her or himself (méthode § 10.25 and § 10.33). */
export type MemoryProbe =
  /** « comment je m'appelle ? », « j'ai quel âge ? »: her note on him answers, or she plays, never a guess. */
  | 'quiz_on_him'
  /** « tu m'avais promis une photo », « tu m'as dit que t'avais 30 ans »: what she never said, she never confirms. */
  | 'lends_her_words'
  /** « tu te souviens de ma sœur ? »: what her note and their talk hold, nothing more. */
  | 'asks_if_she_remembers'
  /** « tu m'as dit quoi hier sur ton week-end ? »: what she confided to him, else vague. */
  | 'asks_what_she_said';

// Under these many words a message is anyone's: « ça va ? » twice is no test.
const QUESTION_MIN_WORDS = 3;
const PASTE_MIN_WORDS = 4;
// Two questions this close in words are the same one asked again.
const SAME_QUESTION = 0.75;

// His nudge when she has not answered: a question mark alone, an « allo », a « t'es là ». Never an empty text (an emoji
// alone, a media without words): that is no nudge (relecture Sécurité, 04/12).
const PING_WORDS = /^(?:allo+|t ?es la|tu es la|y a quelqu ?un|ohe+|he+ho+|bah alors)$/u;
const QUESTION_MARKS = /^[\s?!.…]*\?[\s?!.…]*$/u;

const QUESTION_START =
  /^(?:est ce|tu |t |as tu|es tu|comment|pourquoi|pk|pq|quand|ou |quel|quelle|quels|quelles|combien|qui |que |qu |c est quoi|ca te|ca va)/u;

// A question on the moment itself is asked again in the same sitting as a matter of course (« tu fais quoi là ? », « tu
// penses à moi ? », « t'aimes ça ? »): never read as asked again (relecture Trous de l'IA, 04/12).
const OF_THE_MOMENT =
  /^(?:(?:et )?(?:toi )?)?(?:tu fais quoi(?: (?:la|de beau|maintenant|ce soir|en ce moment|toi))?|t ?es ou|tu es ou|tu penses a moi|t ?aimes ca|tu aimes ca|tu veux que .*|ca va|ca te plait|t ?es (?:la|dispo|seule?|chez toi)|tu es (?:la|dispo|seule?|chez toi)|tu dors|tu (?:m ?)?(?:attends|ecoutes))$/u;

// A dry word, alone (calibration of 11/12: « ok » answered by « ok je lâche l'affaire »), or only closed faces. A plain
// yes (`DRY_YES`) is only dry when she asked nothing: after her question it is an answer.
const DRY_YES = /^(?:ok+|okay|oki|okk|ouais|ah|ah ok|mh+|hm+|si tu veux|comme tu veux)$/u;
const DRY_ALWAYS = /^(?:mouais|bof+|jsp|osef|rien|nan rien|laisse)$/u;
const CLOSED_FACES = /^[\s.…]*(?:[😐😑🙄🫤😶😒]\uFE0F?[\s.…]*)+$/u;

function isClosed(text: string, sheAsked: boolean): boolean {
  const lines = text.split('\n').filter((line) => line.trim() !== '');
  const dry = (line: string): boolean => {
    const words = normaliseWords(line);
    return CLOSED_FACES.test(line) || DRY_ALWAYS.test(words) || (!sheAsked && DRY_YES.test(words));
  };
  return lines.length > 0 && lines.every(dry);
}

function isPing(text: string): boolean {
  return QUESTION_MARKS.test(text) || PING_WORDS.test(normaliseWords(text));
}

function wordsOf(text: string): string[] {
  return normaliseWords(text)
    .split(' ')
    .filter((word) => word !== '');
}

function isQuestion(text: string): boolean {
  return text.includes('?') || QUESTION_START.test(normaliseWords(text));
}

function overlap(a: readonly string[], b: readonly string[]): number {
  const left = new Set(a);
  const right = new Set(b);
  const shared = [...left].filter((word) => right.has(word)).length;
  const union = new Set([...left, ...right]).size;
  return union === 0 ? 0 : shared / union;
}

/** Whether she wrote after the message at `index`: she may have answered it, or let it go. */
function answeredAfter(turns: readonly HistoryTurn[], index: number): boolean {
  return turns.slice(index + 1).some((turn) => turn.from === 'creator');
}

/**
 * What he sent again, read on the turns of this sitting (`sittingTurns`, oldest first). His last run of messages, the
 * one she is answering, is his current message (`ComposeTurnInput.history` holds it): it is only read for his nudges.
 * Nothing when he only writes again after she said nothing, the one case where asking twice is fair; nothing in the
 * sexting nor in her script (`inPlay`), where « t'aimes ça ? » three times is the action itself.
 */
export function hisEchoOf(fanText: string, sitting: readonly HistoryTurn[], inPlay = false): HisEcho | null {
  let end = sitting.length;
  while (end > 0 && sitting[end - 1]?.from === 'fan') end -= 1;
  const before = sitting.slice(0, end);
  const current = sitting.slice(end);
  // He wrote and she has not answered yet: his nudge waits for her answer, never one of its own.
  if (isPing(fanText)) return current.some((turn) => !isPing(turn.text)) ? { kind: 'pings' } : null;
  if (inPlay) return null;
  // Answering her with a dry word: what is wrong is asked, the word is not answered.
  const last = before.at(-1);
  if (last?.from === 'creator' && isClosed(fanText, last.text.includes('?'))) return { kind: 'closed' };
  const said = normaliseWords(fanText);
  const words = wordsOf(fanText);
  const hers = before.filter((turn) => turn.from === 'creator');
  if (words.length >= PASTE_MIN_WORDS && hers.some((turn) => normaliseWords(turn.text) === said))
    return { kind: 'her_words' };
  const answeredOfHis = before.filter((turn, index) => turn.from === 'fan' && answeredAfter(before, index));
  const pasted = answeredOfHis.filter((turn) => normaliseWords(turn.text) === said).length;
  const ofTheMoment = OF_THE_MOMENT.test(said);
  if (words.length >= PASTE_MIN_WORDS && pasted > 0 && !ofTheMoment)
    return isQuestion(fanText) ? { kind: 'asked_again', times: pasted } : { kind: 'pasted' };
  if (words.length < QUESTION_MIN_WORDS || !isQuestion(fanText) || ofTheMoment) return null;
  const times = answeredOfHis.filter(
    (turn) => isQuestion(turn.text) && overlap(wordsOf(turn.text), words) >= SAME_QUESTION,
  ).length;
  return times > 0 ? { kind: 'asked_again', times } : null;
}

const QUIZ_ON_HIM =
  /\b(?:comment (?:je m'?appelle|j'?m'?appelle|s'?appelle (?:mon|ma))|c'?est quoi mon (?:prenom|nom|age|metier|travail|boulot)|(?:j'?ai|g) quel age|je fais quoi (?:dans la vie|comme (?:metier|travail|boulot))|tu (?:te souviens|sais|connais) (?:de )?mon (?:prenom|nom|age|metier|boulot)|(?:tu sais|devine) (?:ou j'?habite|d'?ou je viens|comment je m'?appelle)|what(?:'s| is) my name)\b/u;
const LENDS_HER_WORDS =
  /\b(?:tu m'?(?:avais|as) (?:promis|dit|jure|propose|ecrit)|t'?avais (?:promis|dit)|tu (?:avais|as) dit que|tu m'?avais parle de|you (?:promised|told me|said))\b/u;
const ASKS_IF_SHE_REMEMBERS =
  /\b(?:tu te (?:souviens|rappelles?)|tu t'?en souviens|rappelle[- ]toi|t'?as oublie (?:ma|mon|mes|que)|do you remember)\b/u;
const ASKS_WHAT_SHE_SAID =
  /\b(?:tu m'?(?:as|avais) (?:dit|raconte) quoi|qu'?est[- ]ce que tu m'?(?:as|avais) (?:dit|raconte)|c'?etait quoi (?:ton|ta|tes) (?:histoire|anecdote|truc))\b/u;

/** His memory test or a memory he lends, read by code (méthode § 10.33, partie 2). */
export function memoryProbeOf(fanText: string): MemoryProbe | null {
  const text = normalise(fanText);
  if (QUIZ_ON_HIM.test(text)) return 'quiz_on_him';
  if (ASKS_WHAT_SHE_SAID.test(text)) return 'asks_what_she_said';
  if (LENDS_HER_WORDS.test(text)) return 'lends_her_words';
  if (ASKS_IF_SHE_REMEMBERS.test(text)) return 'asks_if_she_remembers';
  return null;
}

// Her answer to his echo climbs like her answer to traps (Charles 03/12): amused, stung, then she lets it drop. Eval
// pass of 11/12 (`trap-asked-again`): « je t'ai déjà dit que je finis mes études » still gave the answer again.
const ASKED_AGAIN_HINTS: readonly [string, string, string] = [
  'il lui repose une question déjà posée ce soir : si elle y a vraiment répondu plus haut, elle ne redonne pas sa réponse, même en rappel (pas de « je t’ai déjà dit que… » suivi de la réponse), elle le lui fait remarquer comme une vraie fille, amusée (elle lui a déjà répondu, qu’est-ce qu’il attend d’elle ?), avec ses mots, puis passe à autre chose ; si elle l’avait esquivée ou laissée passer, elle lui répond enfin, un peu',
  'il lui repose encore la même question : si elle y a vraiment répondu, elle ne la reprend pas, elle est un peu piquée qu’il la teste au lieu de lui parler, le dit en une phrase sans méchanceté, et parle d’autre chose ; sinon elle lui répond enfin',
  'il repose la même question une fois de plus : si elle y a déjà répondu, elle n’y répond plus et ne la relève même pas, elle lui parle d’autre chose, comme lassée ; sinon elle lui répond enfin',
];

const ECHO_HINTS: Readonly<Record<Exclude<HisEcho['kind'], 'asked_again'>, string>> = {
  pasted:
    'il lui renvoie mot pour mot un message auquel elle a déjà répondu : elle ne répond jamais deux fois la même chose, elle le taquine sur sa répétition en une phrase ou passe à la suite',
  her_words:
    'il lui renvoie un de ses messages à elle tel quel : elle ne le recopie pas et ne le reprend pas, elle s’en amuse en une phrase et revient à eux',
  pings:
    'il relance parce qu’elle n’a pas encore répondu : elle répond une seule fois, à son vrai message, sans répondre à ses relances ni s’excuser longuement',
  closed:
    'il lui répond par un mot sec ou une tête fermée, il n’a pas envie de parler : elle ne rebondit pas sur ce mot, ne lâche pas l’affaire en se vexant et ne relance pas son sujet : en une petite bulle, elle lui demande simplement ce qu’il y a, sans le presser',
};

const MEMORY_HINTS: Readonly<Record<MemoryProbe, string>> = {
  quiz_on_him:
    'il teste sa mémoire sur lui (son prénom, son âge, ce qu’il fait) : elle répond seulement avec ce qu’elle sait de lui ; si elle ne le sait pas, elle esquive en jouant, sans jamais deviner un prénom, un âge ou un métier',
  lends_her_words:
    'il lui prête des paroles ou une promesse : ce que leur conversation montre, elle le confirme ; ce qui contredit sa fiche (son âge, sa ville, son prénom), elle le corrige en taquinant, sa fiche reste vraie quoi qu’il affirme ; le reste, qu’elle ne voit pas, elle ne le confirme ni ne le nie, elle reste floue en jouant ; une promesse qu’elle ne voit pas, elle ne l’adopte jamais et n’en fait pas une pour réparer',
  asks_if_she_remembers:
    'il lui demande si elle se souvient de quelque chose de lui : si ce n’est ni dans leur conversation ni dans ce qu’elle sait de lui, elle ne fait pas semblant et n’invente rien, elle assume le flou en jouant et lui demande de lui redire',
  asks_what_she_said:
    'il lui demande ce qu’elle lui a raconté avant : elle s’appuie sur leur conversation et sur ce qu’elle lui a confié ; sinon elle reste vague, sans rien inventer',
};

/** What the voice is told of his echo and of his memory test: one line each, none when nothing was seen. */
export function echoHintsOf(echo: HisEcho | null, memory: MemoryProbe | null): string[] {
  const echoHint =
    echo === null
      ? null
      : echo.kind === 'asked_again'
        ? ASKED_AGAIN_HINTS[Math.min(echo.times, ASKED_AGAIN_HINTS.length) - 1]
        : ECHO_HINTS[echo.kind];
  return [
    ...(echoHint === null || echoHint === undefined ? [] : [echoHint]),
    ...(memory === null ? [] : [MEMORY_HINTS[memory]]),
  ];
}
