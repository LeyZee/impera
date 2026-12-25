import { describe, expect, it } from 'vitest';

import { isPostable, xLength, type XFile, type XPost, type XPostProgress } from '../../domain/x-publishing';
import { FakeXPublisher } from '../../infra/fake/FakeXPublisher';
import { advanceXPost } from '../publish-x';

const NOW = new Date('2026-12-28T17:00:00Z');
const UNTIL = new Date('2026-12-28T19:00:00Z');
const later = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000);

const file = (mediaType: XFile['mediaType'], bytes = 3): XFile => ({
  mediaType,
  bytes,
  // eslint-disable-next-line @typescript-eslint/require-await -- a store's stream, in memory
  read: async function* () {
    yield new Uint8Array(bytes);
  },
});
const POST: XPost = { text: 'Une question inventée ?', files: [file('video/mp4')] };

/** One post kept as the base would keep it, each pass starting from what is written. */
function setup(post: XPost = POST) {
  const x = new FakeXPublisher();
  const row: { progress: XPostProgress; crashAt: XPostProgress['step'] | null } = {
    progress: { step: 'waiting' },
    crashAt: null,
  };
  const pass = (now: Date = NOW, refused = false) =>
    advanceXPost(
      {
        x,
        textRefused: () => refused,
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
  return { row, x, pass };
}

describe('advanceXPost', () => {
  it('posts once, with its file or with words alone', async () => {
    const { x, pass } = setup();
    expect(await pass()).toEqual({ step: 'posted', ref: 'fake-post-1', at: NOW });
    await pass(later(1));
    expect(x.posted).toHaveLength(1);
    const words = setup({ text: 'Bonjour toi', files: [] });
    expect((await words.pass()).step).toBe('posted');
    expect(words.x.calls).toEqual(['post']);
  });

  it('waits for the video, handed over once', async () => {
    const { x, pass } = setup();
    x.startsAs = 'preparing';
    expect((await pass()).step).toBe('preparing');
    x.setState('fake-upload-1', 'ready');
    expect((await pass(later(1))).step).toBe('posted');
    expect(x.calls.filter((call) => call === 'upload')).toHaveLength(1);
  });

  it('never posts twice when the answer is lost, nor after a crash', async () => {
    const lost = setup();
    lost.x.loseTheAnswer();
    expect((await lost.pass()).step).toBe('posting');
    lost.x.restore();
    expect((await lost.pass(later(1))).step).toBe('posted');
    expect(lost.x.posted).toHaveLength(1);

    const crash = setup();
    crash.row.crashAt = 'posted';
    await expect(crash.pass()).rejects.toThrow('crash');
    crash.row.crashAt = null;
    expect((await crash.pass(later(1))).step).toBe('posted');
    expect(crash.x.posted).toHaveLength(1);
  });

  it('asks a person to look when the post is nowhere, or when X stays down', async () => {
    const nowhere = setup();
    nowhere.x.refuse('post', 'unavailable');
    expect((await nowhere.pass()).step).toBe('posting');
    nowhere.x.restore();
    expect((await nowhere.pass(later(5))).step).toBe('posting');
    expect(await nowhere.pass(later(20))).toEqual({ step: 'failed', reason: 'unconfirmed' });
    expect(nowhere.x.calls.filter((call) => call === 'post')).toHaveLength(1);

    const down = setup();
    down.row.progress = { step: 'posting', uploads: [], since: NOW };
    down.x.refuse('findPost', 'refused');
    expect((await down.pass(later(5))).step).toBe('posting');
    expect(await down.pass(later(20))).toEqual({ step: 'failed', reason: 'unconfirmed' });
  });

  it('waits when the credit or the limit is reached, and says why X refused', async () => {
    const credit = setup();
    credit.x.refuse('post', 'no_credit');
    expect((await credit.pass()).step).toBe('preparing');
    credit.x.restore();
    expect((await credit.pass(later(1))).step).toBe('posted');
    const token = setup();
    token.x.refuse('post', 'unauthorized');
    expect(await token.pass()).toEqual({ step: 'failed', reason: 'account_disconnected' });
    const upload = setup();
    upload.x.startsAs = 'failed';
    expect(await upload.pass()).toEqual({ step: 'failed', reason: 'file_refused' });
  });

  it('refuses a text, a late hour or an unfit post before anything is asked of X', async () => {
    const text = setup();
    expect(await text.pass(NOW, true)).toEqual({ step: 'failed', reason: 'text_refused' });
    const late = setup();
    expect(await late.pass(later(121))).toEqual({ step: 'failed', reason: 'too_late' });
    const unfit = setup({ text: 'Viens sur exemple.fr', files: [] });
    expect(await unfit.pass()).toEqual({ step: 'failed', reason: 'unpostable' });
    expect([...text.x.calls, ...late.x.calls, ...unfit.x.calls]).toEqual([]);
  });
});

describe('isPostable', () => {
  it('counts as X does: an accent for one, an emoji for two whatever it is made of', () => {
    expect(xLength('été')).toBe(3);
    expect(xLength('😏')).toBe(2);
    expect(xLength('👩‍❤️‍👨')).toBe(2);
    expect(xLength('日本')).toBe(4);
  });

  it('refuses too long a text, an address, a mention and a third hashtag', () => {
    const words = (text: string) => isPostable({ text, files: [] });
    expect(words('a'.repeat(280))).toBe(true);
    expect(words('a'.repeat(281))).toBe(false);
    expect(words('Alors… tu fais quoi ce soir ? 3.5 sur 5 😏')).toBe(true);
    for (const text of ['', 'https://exemple.fr', 'va sur exemple.fr', 'coucou @quelquun', '#a #b #c']) {
      expect(words(text)).toBe(false);
    }
  });

  it('takes four images or one video, never both', () => {
    const files = (...list: XFile[]) => isPostable({ text: 'ok', files: list });
    const image = file('image/jpeg');
    expect(files(image, image, image, image)).toBe(true);
    expect(files(image, image, image, image, image)).toBe(false);
    expect(files(file('video/mp4'))).toBe(true);
    expect(files(file('video/mp4'), image)).toBe(false);
  });
});
