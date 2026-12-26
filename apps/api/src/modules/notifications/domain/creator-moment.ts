import type { NotificationRequest } from '@impera/contracts';

/**
 * « Ton moment » (ADR 0042 § 7, avenant ; maquette validée par Charles le 24/12/2026), pure: all that waits on a creator
 * and can wait, told in one notification at the hour she chose instead of one ring each. It counts what really waits when
 * it rings, and rings only if something came since the last one: the same thing is never asked twice.
 */
export interface WaitingOnHer {
  /** What the agency sent back, by what it is; `contents` when the files are of several sorts. */
  readonly redo: {
    readonly photos: number;
    readonly videos: number;
    readonly contents: number;
    /** All of it answers fans' orders: she takes it up there. */
    readonly ofOrders: boolean;
  };
  /** Contents asked and not dropped yet. */
  readonly requests: number;
  /** Orders and tickets she has to answer. */
  readonly orders: number;
  readonly propositions: number;
  /** Her week validated by the owner, for her to accept: its Monday; null without one. */
  readonly week: string | null;
  readonly questions: number;
  /** Her words to the agency answered since the last moment. */
  readonly answers: number;
}

const NUMBERS = ['zéro', 'un', 'deux', 'trois', 'quatre', 'cinq', 'six', 'sept', 'huit', 'neuf', 'dix'];
const counted = (count: number, feminine: boolean): string =>
  count === 1 && feminine ? 'une' : (NUMBERS[count] ?? String(count));
const some = (count: number, one: string, many: string, feminine = true): string[] =>
  count === 0 ? [] : [`${counted(count, feminine)} ${count === 1 ? one : many}`];

/** Past this many sorts, a locked screen cuts the sentence: the last ones are counted together. */
const SORTS_SAID = 3;

interface Sort {
  readonly count: number;
  readonly words: readonly string[];
  readonly url: string;
}

const TODAY_SCREEN = '/aujourdhui';

function sortsOf(waiting: WaitingOnHer): Sort[] {
  const { redo, requests, orders, propositions, week, questions, answers } = waiting;
  const sort = (count: number, words: readonly string[], url: string): Sort => ({ count, words, url });
  const redoScreen = redo.ofOrders ? '/agenda/commandes' : '/contenu';
  return [
    sort(redo.photos, some(redo.photos, 'photo à reprendre', 'photos à reprendre'), redoScreen),
    sort(redo.videos, some(redo.videos, 'vidéo à reprendre', 'vidéos à reprendre'), redoScreen),
    sort(
      redo.contents,
      some(redo.contents, 'contenu à reprendre', 'contenus à reprendre', false),
      redoScreen,
    ),
    sort(requests, some(requests, 'contenu demandé', 'contenus demandés', false), '/contenu'),
    sort(orders, some(orders, 'réponse à donner', 'réponses à donner'), '/agenda/commandes'),
    sort(propositions, some(propositions, 'proposition', 'propositions'), '/agenda'),
    sort(week === null ? 0 : 1, week === null ? [] : ['ta semaine à relire'], '/agenda?vue=semaine'),
    sort(questions, some(questions, 'question', 'questions'), TODAY_SCREEN),
    sort(answers === 0 ? 0 : 1, answers === 0 ? [] : ['une réponse de l’agence'], '/aujourdhui#agence'),
  ].filter(({ count }) => count > 0);
}

const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

function listed(sorts: readonly Sort[]): string {
  const words = sorts.flatMap((sort) => sort.words);
  if (words.length > SORTS_SAID) {
    const rest = sorts.slice(SORTS_SAID - 1).reduce((sum, sort) => sum + sort.count, 0);
    words.splice(SORTS_SAID - 1, words.length, `${counted(rest, true)} autres choses`);
  }
  const last = words.pop() ?? '';
  return `${capital(words.length === 0 ? last : `${words.join(', ')} et ${last}`)}.`;
}

/** What her phone says at her moment; null when nothing waits. `today`: her calendar day. */
export function creatorMomentWords(
  waiting: WaitingOnHer,
  today: string,
): Pick<NotificationRequest, 'message' | 'discreet'> | null {
  const sorts = sortsOf(waiting);
  const [first] = sorts;
  if (first === undefined) return null;
  const total = sorts.reduce((sum, { count }) => sum + count, 0);
  const discreet = {
    title: 'Quand tu as un moment',
    body: `${capital(counted(total, true))} ${total === 1 ? 'chose t’attend' : 'choses t’attendent'}.`,
  };
  const url = sorts.length === 1 ? first.url : TODAY_SCREEN;
  if (sorts.length === 1 && waiting.week !== null)
    return {
      message: {
        title: 'Ta semaine est prête',
        body: `À relire quand tu veux${waiting.week > today ? ', avant lundi' : ''}.`,
        url,
      },
      discreet,
    };
  if (sorts.length === 1 && waiting.answers > 0)
    return { message: { title: 'L’agence t’a répondu', body: 'À lire dans Impera', url }, discreet };
  return { message: { title: 'Quand tu as un moment', body: listed(sorts), url }, discreet };
}
