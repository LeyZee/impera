import { ConnectorConfigSchema, CreatorIdSchema, PlatformAccountIdSchema } from '@impera/contracts';
import { afterEach, describe, expect, it } from 'vitest';

import {
  createFakeCrm,
  FAKE_CRM_BASE_URL,
  FAKE_CRM_KEY,
  type FakeCrm,
} from '../../../../__tests__/fake-reveal/crm';
import type { FetchedAvatar } from '../../domain/avatar';
import type { KeyReadAccount } from '../../domain/key-reading';
import { createRevealMessageReads } from '../../infra/reveal-crm/messages';
import { createStoryPictures } from '../story-pictures';

const NOW = new Date('2026-12-26T18:00:00.000Z');
const MODEL = 'model_test_01';
const LINK = 'https://media.invalid/story.jpg';
const PICTURE = new Uint8Array([1, 2, 3]);

const account: KeyReadAccount = {
  id: PlatformAccountIdSchema.parse('0199f2a0-0000-7000-8000-0000000000aa'),
  creatorId: CreatorIdSchema.parse('0199f2a0-0000-7000-8000-0000000000bb'),
  platform: 'reveal',
  sessionState: 'valid',
  lastPollAt: null,
  consecutiveErrors: 0,
  pausedUntil: null,
  config: ConnectorConfigSchema.parse({}),
  platformModelId: MODEL,
  keyReadAt: null,
  keyReadProvedAt: null,
};

const opened: FakeCrm[] = [];
afterEach(async () => {
  await Promise.all(opened.splice(0).map((crm) => crm.app.close()));
});

function world({
  image = { ok: true, bytes: PICTURE },
  key = FAKE_CRM_KEY,
}: { image?: FetchedAvatar; key?: string | null } = {}) {
  const crm = createFakeCrm({ now: () => NOW });
  opened.push(crm);
  const message = { from: 'member', content: 'magnifique', createdAt: NOW.toISOString() } as const;
  crm.conversations.set({
    id: 'conv_1',
    modelId: MODEL,
    memberId: 'fan_1',
    messages: [
      { ...message, id: 'm_story', storyThumbnail: LINK },
      { ...message, id: 'm_plain' },
      { ...message, id: 'm_local', storyThumbnail: 'http://127.0.0.1/story.jpg' },
    ],
  });
  const fetched: string[] = [];
  const pictures = createStoryPictures({
    store: { linked: () => Promise.resolve(account) },
    readerOf: () =>
      Promise.resolve(
        key === null ? null : createRevealMessageReads({ key, baseUrl: FAKE_CRM_BASE_URL, fetch: crm.fetch }),
      ),
    fetchImage: (url) => {
      fetched.push(url);
      return Promise.resolve(image);
    },
  });
  return {
    fetched,
    of: (platformMessageId: string) =>
      pictures({
        creatorId: account.creatorId,
        platformAccountId: account.id,
        platformConversationId: 'conv_1',
        platformMessageId,
      }),
  };
}

describe('the picture of the story he answers (ADR 0213 § 20)', () => {
  it('is read on his very message, with the key', async () => {
    const { of, fetched } = world();
    expect(await of('m_story')).toEqual(PICTURE);
    expect(fetched).toEqual([LINK]);
  });

  it('is none for a plain message, a message no longer listed, or a link that is not HTTPS', async () => {
    const { of, fetched } = world();
    expect(await of('m_plain')).toBeNull();
    expect(await of('m_gone')).toBeNull();
    expect(await of('m_local')).toBeNull();
    expect(fetched).toEqual([]);
  });

  it('is none without a key, with a refused one, or once the picture is gone', async () => {
    expect(await world({ key: null }).of('m_story')).toBeNull();
    expect(await world({ key: 'rvl_autre' }).of('m_story')).toBeNull();
    expect(await world({ image: { ok: false, reason: 'not_found' } }).of('m_story')).toBeNull();
  });
});
