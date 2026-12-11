import type { MediaDescription } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import { createInMemoryDescriptionStore } from '../gateway-senser';

// Invented (ADR 0010).
const DESCRIPTION: MediaDescription = {
  vocabularyVersion: '1.0.0',
  kind: 'image',
  factualDescription: 'Mire de couleurs.',
  durationS: null,
  segments: [],
  intensity: 'not_visible',
  anatomyVisible: [],
  castMode: 'not_visible',
  mood: [],
  setting: null,
  audio: null,
  textVisible: null,
  quality: 'good',
  confidenceLow: false,
  notVisible: false,
  flags: [],
};

describe('the in-memory description store (ADR 0199)', () => {
  it('keeps at most its capacity, the oldest forgotten first', async () => {
    const store = createInMemoryDescriptionStore(2);
    await store.save('a', DESCRIPTION);
    await store.save('b', DESCRIPTION);
    await store.save('a', DESCRIPTION);
    await store.save('c', DESCRIPTION);
    expect(await store.find('b')).toBeUndefined();
    expect(await store.find('a')).toEqual(DESCRIPTION);
    expect(await store.find('c')).toEqual(DESCRIPTION);
  });

  it('keeps everything without a capacity', async () => {
    const store = createInMemoryDescriptionStore();
    for (const key of ['a', 'b', 'c']) await store.save(key, DESCRIPTION);
    expect(await store.find('a')).toEqual(DESCRIPTION);
  });
});
