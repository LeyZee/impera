import { describe, expect, it } from 'vitest';

import type { InstagramPost, PublicationProgress } from '../../domain/instagram-publishing';
import { FakeInstagramPublisher } from '../../infra/fake/FakeInstagramPublisher';
import { advancePublication } from '../publish-instagram';

const NOW = new Date('2026-12-28T17:00:00Z');
const UNTIL = new Date('2026-12-28T19:00:00Z');
const later = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000);

const video = { type: 'video', url: 'https://files.example/reel.mp4' } as const;
const image = { type: 'image', url: 'https://files.example/photo.jpg' } as const;
const REEL: InstagramPost = { kind: 'reel', file: video, caption: 'Une légende inventée ?' };
const CAROUSEL: InstagramPost = { kind: 'carousel', files: [image, video], caption: 'Deux images inventées' };

/** One publication kept as the base would keep it, each pass starting from what is written. */
function setup(post: InstagramPost = REEL, instagram = new FakeInstagramPublisher()) {
  const row: { progress: PublicationProgress; crashAt: PublicationProgress['step'] | null } = {
    progress: { step: 'waiting' },
    crashAt: null,
  };
  const pass = (now: Date = NOW, refused = false) =>
    advancePublication(
      {
        instagram,
        captionRefused: () => refused,
        move: (from, to) => {
          if (row.crashAt === to.step) return Promise.reject(new Error('crash'));
          if (row.progress !== from) return Promise.resolve(false);
          row.progress = to;
          return Promise.resolve(true);
        },
      },
      { post, progress: row.progress, until: UNTIL },
      now,
    );
  return { row, instagram, pass };
}

describe('advancePublication', () => {
  it('publishes a Reel whose draft is ready, once, and does nothing more afterwards', async () => {
    const { instagram, pass } = setup();
    expect(await pass()).toEqual({ step: 'published', ref: 'fake-media-1', at: NOW });
    const calls = instagram.calls.length;
    await pass(later(1));
    expect(instagram.calls).toHaveLength(calls);
    expect(instagram.published).toHaveLength(1);
  });

  it('waits while Meta prepares the video, then publishes on a later pass without a second draft', async () => {
    const { instagram, pass } = setup();
    instagram.startsAs = 'preparing';
    expect(await pass()).toEqual({ step: 'preparing', container: 'fake-container-1' });
    instagram.setState('fake-container-1', 'ready');
    expect((await pass(later(1))).step).toBe('published');
    expect(instagram.calls.filter((call) => call === 'prepare')).toHaveLength(1);
  });

  it('groups a carousel only once each of its files is ready', async () => {
    const { instagram, pass } = setup(CAROUSEL);
    instagram.startsAs = 'preparing';
    expect((await pass()).step).toBe('preparing_files');
    instagram.setState('fake-container-1', 'ready');
    expect((await pass(later(1))).step).toBe('preparing_files');
    instagram.setState('fake-container-2', 'ready').startsAs = 'ready';
    expect((await pass(later(2))).step).toBe('published');
    expect(instagram.published).toEqual(['fake-container-3']);
  });

  it('never publishes twice when the answer is lost: Meta is read again', async () => {
    const { instagram, pass } = setup();
    instagram.loseTheAnswer();
    expect((await pass()).step).toBe('publishing');
    instagram.restore();
    expect(await pass(later(1))).toEqual({ step: 'published', ref: null, at: later(1) });
    expect(instagram.published).toHaveLength(1);
  });

  it('never publishes twice after a crash right behind the publication', async () => {
    const { row, instagram, pass } = setup();
    row.crashAt = 'published';
    await expect(pass()).rejects.toThrow('crash');
    row.crashAt = null;
    expect((await pass(later(1))).step).toBe('published');
    expect(instagram.published).toHaveLength(1);
  });

  it('asks a person to look when Meta never confirms, instead of trying again', async () => {
    const { instagram, pass } = setup();
    instagram.refuse('publish', 'unavailable');
    expect((await pass()).step).toBe('publishing');
    instagram.restore();
    expect((await pass(later(5))).step).toBe('publishing');
    expect(await pass(later(20))).toEqual({ step: 'failed', reason: 'unconfirmed' });
    expect(instagram.calls.filter((call) => call === 'publish')).toHaveLength(1);
  });

  it('gives up on an unconfirmed publication even when Meta stays down', async () => {
    const { row, instagram, pass } = setup();
    row.progress = { step: 'publishing', container: 'fake-container-1', since: NOW };
    instagram.refuse('containerState', 'unavailable');
    expect((await pass(later(5))).step).toBe('publishing');
    expect(await pass(later(20))).toEqual({ step: 'failed', reason: 'unconfirmed' });
  });

  it('keeps the draft for later when the quota is reached, before or at the publication', async () => {
    const { instagram, pass } = setup();
    instagram.left = 0;
    expect(await pass()).toEqual({ step: 'waiting' });
    instagram.left = 1;
    instagram.refuse('publish', 'rate_limited');
    expect((await pass(later(1))).step).toBe('preparing');
    instagram.restore();
    expect((await pass(later(2))).step).toBe('published');
    expect(instagram.published).toHaveLength(1);
  });

  it('stops when another pass already took it', async () => {
    const { row, instagram } = setup();
    const progress = await advancePublication(
      { instagram, captionRefused: () => false, move: () => Promise.resolve(false) },
      { post: REEL, progress: { step: 'preparing', container: 'fake-container-9' }, until: UNTIL },
      NOW,
    );
    expect(progress.step).toBe('preparing');
    expect(row.progress.step).toBe('waiting');
    expect(instagram.calls).not.toContain('publish');
  });

  it('refuses a caption, a late hour or an unfit file before anything is asked of Meta', async () => {
    const caption = setup();
    expect(await caption.pass(NOW, true)).toEqual({ step: 'failed', reason: 'caption_refused' });
    const late = setup();
    expect(await late.pass(later(121))).toEqual({ step: 'failed', reason: 'too_late' });
    for (const post of [
      { kind: 'photo', file: video, caption: '' },
      { kind: 'reel', file: { type: 'video', url: 'http://files.example/reel.mp4' }, caption: '' },
      { kind: 'carousel', files: [image], caption: '' },
    ] satisfies InstagramPost[]) {
      const unfit = setup(post);
      expect(await unfit.pass()).toEqual({ step: 'failed', reason: 'unpublishable' });
      expect(unfit.instagram.calls).toEqual([]);
    }
    expect([...caption.instagram.calls, ...late.instagram.calls]).toEqual([]);
  });

  it('still settles a publication already asked of Meta once its hour is past', async () => {
    const { instagram, pass } = setup();
    instagram.loseTheAnswer();
    await pass();
    instagram.restore();
    expect((await pass(later(180))).step).toBe('published');
  });

  it('says why Meta refused, and retries only an outage', async () => {
    const outage = setup();
    outage.instagram.refuse('prepare', 'unavailable');
    expect((await outage.pass()).step).toBe('waiting');
    const token = setup();
    token.instagram.refuse('publish', 'unauthorized');
    expect(await token.pass()).toEqual({ step: 'failed', reason: 'account_disconnected' });
    const file = setup();
    file.instagram.startsAs = 'failed';
    expect(await file.pass()).toEqual({ step: 'failed', reason: 'file_refused' });
  });
});
