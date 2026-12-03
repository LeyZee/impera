import type { ChannelPlannedKind, PushMessage } from '@impera/contracts';

/**
 * ADR 0162 § 3.2, avenant du 03/12/2026: before a post of her channel leaves, the owners hear of it by an Impera
 * notification (`agency_alert`, since 27/11/2026 Telegram no longer carries the agency's alerts), to read it while it is
 * still time. Pure: the hour, her time zone and her setting are given.
 */

export interface PreviewedPost {
  readonly id: string;
  readonly state: 'planned' | 'sent' | 'removed' | 'skipped' | 'failed';
  readonly locked: boolean;
  readonly at: Date;
  readonly kind: ChannelPlannedKind;
}

/**
 * The posts whose preview is due now: still waiting, read by nobody yet, leaving in the next `previewMinutes`. A post
 * already read needs no preview; one whose hour has come is past the time to read it.
 */
export function previewsDue<P extends PreviewedPost>(
  posts: readonly P[],
  now: Date,
  previewMinutes: number,
): readonly P[] {
  const until = now.getTime() + previewMinutes * 60_000;
  return posts.filter(
    (post) =>
      post.state === 'planned' &&
      !post.locked &&
      post.at.getTime() > now.getTime() &&
      post.at.getTime() <= until,
  );
}

const KIND_WORDS: Readonly<Record<ChannelPlannedKind, string>> = {
  main: 'Le post du soir',
  text: 'Un post',
  photo: 'Une photo',
  poll: 'Un sondage',
};

/** The notification: her name and the hour, never the text (lock screen); the tap opens her channel's card. */
export function previewMessage(input: {
  readonly creatorId: string;
  readonly creatorName: string;
  readonly kind: ChannelPlannedKind;
  readonly at: Date;
  readonly timeZone: string;
  readonly publishWithoutValidation: boolean;
}): PushMessage {
  const hour = new Intl.DateTimeFormat('fr-FR', {
    timeZone: input.timeZone,
    hour: '2-digit',
    minute: '2-digit',
  }).format(input.at);
  // The title holds on one line of the lock screen (PUSH_TITLE_MAX): a long name is cut, the hour is kept.
  const name = input.creatorName.length > 32 ? `${input.creatorName.slice(0, 31)}…` : input.creatorName;
  return {
    title: `Canal de ${name} : ${KIND_WORDS[input.kind].toLowerCase()} part à ${hour}`,
    body: input.publishWithoutValidation
      ? 'À relire avant son départ : sans relecture, il part quand même.'
      : 'À valider avant son départ : sans « Valider », il ne part pas.',
    url: `/creatrices?onglet=telegram&creatrice=${input.creatorId}`,
  };
}

/** One notification per post and owner, whatever the replays: the notifications module keeps the key once. */
export const previewKey = (postId: string): string => `telegram-channel-preview:${postId}`;
