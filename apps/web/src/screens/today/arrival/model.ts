import { CREATOR_MESSAGE_TEXT_MAX, type HerArrivalMessage } from '@impera/contracts';

/* « Tes premiers messages », in her words. */

const NAMES: Readonly<Record<string, string>> = {
  welcome_1: 'Premier message',
  welcome_2: 'Deuxième message',
  welcome_3: 'Troisième message',
};
export const messageName = ({ slot }: HerArrivalMessage): string => NAMES[slot] ?? 'Message';

/** When it goes, the way she would say it: the first as he arrives, the next only if he said nothing. */
export const messageWhen = ({ slot }: HerArrivalMessage): string =>
  slot === 'welcome_1'
    ? 'Dès qu’il arrive'
    : slot === 'welcome_2'
      ? 'S’il ne dit rien'
      : 'S’il ne dit toujours rien';

/** `%NAME%` is the platform's word, not hers; a mark never falls alone on the next line. */
export const messageText = ({ text }: HerArrivalMessage): string =>
  text.replaceAll('%NAME%', '[son prénom]').replaceAll(/ (?=[?!:;])/gu, '\u00a0');

export function mediaLine({ media, mediaSeconds }: HerArrivalMessage): {
  readonly icon: 'photo' | 'video' | 'voice';
  readonly title: string;
  readonly detail: string | null;
  readonly gesture: string;
} | null {
  const lasts = mediaSeconds === null ? '' : `, ${String(mediaSeconds)}\u00a0secondes`;
  switch (media) {
    case 'none':
      return null;
    case 'photo':
      return { icon: 'photo', title: 'Avec ta photo', detail: null, gesture: 'Changer la photo' };
    case 'video':
      return { icon: 'video', title: `Avec ta vidéo${lasts}`, detail: null, gesture: 'Changer la vidéo' };
    case 'voice':
      return {
        icon: 'voice',
        title: `Avec un vocal de toi${lasts}`,
        detail: 'Redis-le à ta façon, sans prénom ni heure',
        gesture: 'Déposer mon vocal',
      };
  }
}

/** What reaches the agency: which message, then her words. */
const said = (message: HerArrivalMessage): string => `${messageName(message)}, je dirais plutôt : `;
export const otherWords = (message: HerArrivalMessage, words: string): string => said(message) + words.trim();
export const otherWordsMax = (message: HerArrivalMessage): number =>
  CREATOR_MESSAGE_TEXT_MAX - said(message).length;
