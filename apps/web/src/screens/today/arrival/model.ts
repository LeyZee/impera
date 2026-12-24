import {
  CREATOR_MESSAGE_TEXT_MAX,
  type ContentDrop,
  type HerArrivalMessage,
  type ToAgencyMessage,
} from '@impera/contracts';

import type { DropPurpose } from '@/screens/content/DropSheet';
import { isInterrupted, type LiveSend } from '@/screens/content/model';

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

export function mediaLine({ media, mediaSeconds, inPlace }: HerArrivalMessage): {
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
      if (inPlace)
        return {
          icon: 'voice',
          title: `Avec ton vocal${lasts}`,
          detail: null,
          gesture: 'Changer mon vocal',
        };
      return {
        icon: 'voice',
        title: `Il manque ton vocal${lasts.replace(', ', ', environ ')}`,
        detail: 'Dis-le à ta façon, sans prénom ni heure',
        gesture: 'Déposer mon vocal',
      };
  }
}

/** What reaches the agency: which message, then her words. */
const said = (message: HerArrivalMessage): string => `${messageName(message)}, je dirais plutôt : `;
export const otherWords = (message: HerArrivalMessage, words: string): string => said(message) + words.trim();
export const otherWordsMax = (message: HerArrivalMessage): number =>
  CREATOR_MESSAGE_TEXT_MAX - said(message).length;

/** The last version of hers the agency was sent of this text, as it stands now. `messages` are the newest first. */
export function herVersion(
  message: HerArrivalMessage,
  messages: readonly ToAgencyMessage[],
): { readonly words: string; readonly answer: string | null } | null {
  const mine = messages.find(
    (one) => one.body.startsWith(said(message)) && Date.parse(one.createdAt) >= Date.parse(message.since),
  );
  return mine === undefined ? null : { words: mine.body.slice(said(message).length), answer: mine.answer };
}

/* Her media for a message, dropped from here. */

const OF: Readonly<Record<string, string>> = {
  welcome_1: 'le premier message',
  welcome_2: 'le deuxième message',
  welcome_3: 'le troisième message',
};
const KINDS = {
  photo: { kind: 'image', her: 'Ta photo', mine: 'Ma photo', lead: 'Le fan la reçoit avec ce message.' },
  video: { kind: 'video', her: 'Ta vidéo', mine: 'Ma vidéo', lead: 'Le fan la reçoit avec ce message.' },
  voice: {
    kind: 'audio',
    her: 'Ton vocal',
    mine: 'Mon vocal',
    lead: 'Dis-le à ta façon, sans prénom ni heure.',
  },
} as const;

/** The sheet for the medium of this message; `null`, a message without one. */
export function purposeOf(message: HerArrivalMessage): DropPurpose | null {
  if (message.media === 'none') return null;
  const { kind, her, mine, lead } = KINDS[message.media];
  return {
    title: `${her} de bienvenue`,
    lead,
    words: messageText(message),
    kind,
    pick: kind === 'audio' ? 'Choisir mon vocal' : 'Choisir dans ma galerie',
    hint:
      kind === 'audio'
        ? 'Sur iPhone\u00a0: dans Dictaphone, touche Partager, puis «\u00a0Enregistrer dans Fichiers\u00a0».'
        : null,
    sentence: `${mine} pour ${OF[message.slot] ?? 'mon message'} de bienvenue`,
  };
}

/** Whether a voice is asked and not there: nothing dropped, or what she dropped was refused or cut. */
export const isVoiceMissing = (
  messages: readonly HerArrivalMessage[],
  drops: readonly ContentDrop[],
  sends: ReadonlyMap<string, LiveSend>,
): boolean =>
  messages.some((one) => {
    if (one.media !== 'voice' || one.inPlace) return false;
    const deposit = depositOf(one, drops, sends);
    return deposit === null || deposit.state === 'refused' || deposit.state === 'cut';
  });

/** Where what she dropped for this message is; `null`, nothing since the text stands as it is. */
export function depositOf(
  message: HerArrivalMessage,
  drops: readonly ContentDrop[],
  sends: ReadonlyMap<string, LiveSend>,
): { readonly state: 'sending' | 'cut' | 'refused' | 'there'; readonly words: string } | null {
  const purpose = purposeOf(message);
  if (purpose === null || message.media === 'none') return null;
  const drop = drops.find(
    (one) =>
      one.sentence === purpose.sentence &&
      one.state !== 'withdrawn' &&
      Date.parse(one.createdAt) >= Date.parse(message.since),
  );
  if (drop === undefined) return null;
  const name = { photo: 'Photo', video: 'Vidéo', voice: 'Vocal' }[message.media];
  const e = message.media === 'voice' ? '' : 'e';
  const refusal = drop.blockedReason ?? drop.files.find((file) => file.refusal !== null)?.refusal;
  if (drop.state === 'blocked' || refusal != null)
    return { state: 'refused', words: refusal ?? `${name} refusé${e}` };
  if (drop.state === 'uploading')
    return drop.files.some((file) => isInterrupted(file, sends.get(file.id)))
      ? { state: 'cut', words: 'L’envoi s’est arrêté' }
      : { state: 'sending', words: `${name} en cours d’envoi, garde cette page ouverte` };
  return {
    state: 'there',
    words: `${name} déposé${e}, l’agence ${message.media === 'voice' ? 'le' : 'la'} met en place`,
  };
}
