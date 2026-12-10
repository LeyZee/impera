import { access, mkdir, mkdtemp, readdir, rm, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { err, ok, type MediaDescription } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import type { FanMediaFiles } from '../modules/connectors';
import { createFanMediaFetch, createFanSight, sweepFanMediaLeftovers } from '../wiring/fan-sight';

// Everything below is invented (ADR 0010).
const MEDIA = {
  creatorId: '0199f2a0-0000-7000-8000-0000000000e1',
  conversationId: 'conversation_test',
  platformAccountId: '0199f2a0-0000-7000-8000-0000000000e2',
  platformConversationId: 'conv_test',
  platformMessageId: 'msg_test',
  platformMediaId: 'media_test',
  kind: 'image',
} as const;
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
const quiet = { info: () => undefined, warn: () => undefined };

const exists = (path: string) =>
  access(path).then(
    () => true,
    () => false,
  );

describe('Lyah’s sight of his media (ADR 0199)', () => {
  it('reads nothing and pays nothing while her switch is off', async () => {
    let fetched = 0;
    const sight = createFanSight({
      sightOn: () => Promise.resolve(false),
      fetchMedia: () => {
        fetched += 1;
        return Promise.resolve(err('gone'));
      },
      describer: { describe: () => Promise.reject(new Error('never described')) },
    });
    expect(await sight.see(MEDIA)).toEqual(err('sight_off'));
    expect(fetched).toBe(0);
  });

  it('reads his file into memory and removes its folder, read or not', async () => {
    let written = '';
    const files: FanMediaFiles = {
      fetch: async (ask) => {
        written = ask.path;
        await writeFile(ask.path, PNG);
        return { status: 'fetched', bytes: PNG.byteLength, contentType: 'image/png' };
      },
    };
    const read = await createFanMediaFetch({ files, logger: quiet })(MEDIA);
    expect(read).toEqual(ok({ mediaType: 'image/png', data: PNG }));
    expect(await exists(dirname(written))).toBe(false);
  });

  it('types what cannot be read, and never reads a file larger than the vision takes', async () => {
    const outcome = (status: 'gone' | 'unreadable'): FanMediaFiles => ({
      fetch: () => Promise.resolve({ status }),
    });
    expect(await createFanMediaFetch({ files: outcome('gone'), logger: quiet })(MEDIA)).toEqual(err('gone'));
    expect(await createFanMediaFetch({ files: outcome('unreadable'), logger: quiet })(MEDIA)).toEqual(
      err('unsupported'),
    );
    const huge: FanMediaFiles = {
      fetch: () => Promise.resolve({ status: 'fetched', bytes: 1_000_000_000, contentType: 'video/mp4' }),
    };
    expect(await createFanMediaFetch({ files: huge, logger: quiet })(MEDIA)).toEqual(err('too_large'));
    const later: FanMediaFiles = { fetch: () => Promise.resolve({ status: 'later' }) };
    await expect(createFanMediaFetch({ files: later, logger: quiet })(MEDIA)).rejects.toThrow();
  });

  it('describes his media when her switch is on', async () => {
    const description: MediaDescription = {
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
    const sight = createFanSight({
      sightOn: () => Promise.resolve(true),
      fetchMedia: () => Promise.resolve(ok({ mediaType: 'image/png', data: PNG })),
      describer: { describe: () => Promise.resolve(ok(description)) },
    });
    expect(await sight.see(MEDIA)).toEqual(ok(description));
  });
});

describe('sweepFanMediaLeftovers', () => {
  it('removes only our old folders, keeps a fresh one and anything else', async () => {
    const root = await mkdtemp(join(tmpdir(), 'sweep-root-'));
    try {
      await mkdir(join(root, 'fan-media-old'));
      await writeFile(join(root, 'fan-media-old', 'file'), 'x');
      await mkdir(join(root, 'fan-media-fresh'));
      await mkdir(join(root, 'other-old'));
      const old = new Date('2026-10-17T09:00:00Z');
      await utimes(join(root, 'fan-media-old'), old, old);
      await utimes(join(root, 'other-old'), old, old);
      const now = new Date();
      await utimes(join(root, 'fan-media-fresh'), now, now);
      expect(await sweepFanMediaLeftovers(now, root)).toBe(1);
      expect((await readdir(root)).sort()).toEqual(['fan-media-fresh', 'other-old']);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
