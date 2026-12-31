import type { CreatorId, PlatformAccountId } from '@impera/contracts';

import type { FetchedAvatar } from '../domain/avatar';
import type { KeyLinkedAccount } from '../domain/key-reading';
import type { KeyMessageReader } from '../domain/key-sending';

import type { KeyReadStore } from './read-by-key';

/** The picture of the story his message answers; `null` when nobody can show it: she then says she does not see it. */
export type StoryPictures = (message: {
  readonly creatorId: CreatorId;
  readonly platformAccountId: PlatformAccountId;
  readonly platformConversationId: string;
  readonly platformMessageId: string;
}) => Promise<Uint8Array | null>;

/**
 * Read with the agency key, whose documentation gives the story's picture (ADR 0213 § 20), whatever the session's
 * state. The link is the platform's, still it is fetched like any address from outside: public, HTTPS, bounded.
 */
export function createStoryPictures(deps: {
  readonly store: Pick<KeyReadStore, 'linked'>;
  readonly readerOf: (account: KeyLinkedAccount) => Promise<Pick<KeyMessageReader, 'storyPicture'> | null>;
  readonly fetchImage: (url: string) => Promise<FetchedAvatar>;
}): StoryPictures {
  return async ({ creatorId, platformAccountId, platformConversationId, platformMessageId }) => {
    const account = await deps.store.linked({ id: platformAccountId, creatorId });
    const reader = account === null ? null : await deps.readerOf(account);
    if (reader === null) return null;
    const link = await reader.storyPicture(platformConversationId, platformMessageId);
    if (!link.ok || link.value === null) return null;
    const image = await deps.fetchImage(link.value);
    return image.ok ? image.bytes : null;
  };
}
