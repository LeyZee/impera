import { ok, type MediaDescription } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import { createStorySight } from './fan-sight';

const MESSAGE = {
  creatorId: '0199f2a0-0000-7000-8000-0000000000bb',
  conversationId: 'conversation-1',
  platformAccountId: '0199f2a0-0000-7000-8000-0000000000aa',
  platformConversationId: 'thread-1',
  platformMessageId: 'message-1',
};
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
const STORY: MediaDescription = {
  vocabularyVersion: '1.0.0',
  kind: 'image',
  factualDescription: 'Un balcon au coucher du soleil.',
  durationS: null,
  segments: [],
  intensity: 'soft',
  anatomyVisible: [],
  castMode: 'solo',
  mood: [],
  setting: null,
  audio: null,
  textVisible: null,
  quality: 'good',
  confidenceLow: false,
  notVisible: false,
  flags: [],
};

const seen = (data: Uint8Array | null, description: Partial<MediaDescription> = {}) =>
  createStorySight({
    pictures: () => Promise.resolve(data),
    describer: { describe: () => Promise.resolve(ok({ ...STORY, ...description })) },
  })(MESSAGE);

describe('createStorySight (ADR 0213 § 20)', () => {
  it('says what the story shows', async () => {
    expect(await seen(JPEG)).toBe('Un balcon au coucher du soleil.');
  });

  it('says nothing of a story it cannot see, is unsure of, or flags', async () => {
    expect(await seen(null)).toBeNull();
    expect(await seen(new Uint8Array(16))).toBeNull();
    expect(await seen(JPEG, { notVisible: true })).toBeNull();
    expect(await seen(JPEG, { confidenceLow: true })).toBeNull();
    expect(await seen(JPEG, { flags: ['identifiable_third_party'] })).toBeNull();
  });
});
