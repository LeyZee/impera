import { newId, PlatformAccountIdSchema } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import { createFakeCrm, FAKE_CRM_BASE_URL, FAKE_CRM_KEY } from '../../../../__tests__/fake-reveal/crm';
import {
  isProgrammable,
  type MassDmAudience,
  type RevealProgress,
  type RevealPublication,
  type RevealPublicationKind,
} from '../../domain/reveal-publishing';
import { createRevealPublisher } from '../../infra/reveal-crm/publishing';
import { RevealNamedListSchema } from '../../infra/reveal-crm/wire';
import { advanceRevealPublication, createRevealPublications, removeFromReveal } from '../publish-reveal';

const MODEL = 'model_test_01';
const unasked = () => Promise.reject(new Error('not asked in this case'));
/** Nothing goes into the vault here: see `shelve-reveal.test.ts`. */
const NO_SHELF = {
  vault: {
    startUpload: unasked,
    send: unasked,
    add: unasked,
    named: unasked,
    folders: unasked,
    createFolder: unasked,
  },
  link: unasked,
};
const NOW = new Date('2026-12-28T17:00:00.000Z');
const AT = new Date('2026-12-28T19:00:00.000Z');
const later = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000);

const POST: RevealPublication = {
  kind: 'post',
  text: 'Une question inventée ?',
  mediaRefs: ['media_a', 'media_b'],
  at: AT,
  isPublic: false,
};
const STORY: RevealPublication = { kind: 'story', text: 'Coucou', mediaRefs: ['media_a'], at: AT };
const MASS_DM: RevealPublication = {
  kind: 'mass_dm',
  text: 'Tu as vu ma photo ?',
  mediaRefs: [],
  at: AT,
  audience: { to: 'lists', include: ['list_test'], exclude: ['list_never'] },
};
const EACH = [STORY, POST, MASS_DM].map((publication) => ({ kind: publication.kind, publication }));

/** One publication kept as the base would keep it, each pass starting from what is written. */
function setup(publication: RevealPublication = POST) {
  let clock = NOW;
  const crm = createFakeCrm({ now: () => clock });
  const reveal = createRevealPublisher({
    key: FAKE_CRM_KEY,
    fetch: crm.fetch,
    baseUrl: FAKE_CRM_BASE_URL,
  })(MODEL);
  const row: { progress: RevealProgress; crashAt: RevealProgress['step'] | null; known: string[] } = {
    progress: { step: 'waiting' },
    crashAt: null,
    known: [],
  };
  const pass = (now: Date = NOW, refused = false) => {
    clock = now;
    return advanceRevealPublication(
      {
        reveal,
        textRefused: () => refused,
        knownRefs: () => Promise.resolve(new Set(row.known)),
        move: (from, to) => {
          if (row.crashAt === to.step) return Promise.reject(new Error('crash'));
          if (row.progress !== from) return Promise.resolve(false);
          row.progress = to;
          return Promise.resolve(true);
        },
      },
      publication,
      row.progress,
      now,
    );
  };
  const asked = () => crm.calls.filter((call) => call.method === 'POST').length;
  return { crm, reveal, row, pass, asked };
}

describe('advanceRevealPublication', () => {
  it.each(EACH)('programs a $kind once, and says so once read in Reveal', async ({ publication }) => {
    const { crm, pass, asked } = setup(publication);
    const done = await pass();
    expect(done).toEqual({ step: 'programmed', ref: crm.publications.all()[0]?.id });
    await pass(later(1));
    expect(asked()).toBe(1);
    expect(crm.publications.all()).toHaveLength(1);
  });

  it('always sends the hour, and says who sees or receives it', async () => {
    const bodyOf = async (publication: RevealPublication) => {
      const { crm, pass } = setup(publication);
      await pass();
      return crm.publications.all()[0]?.body;
    };
    const at = AT.toISOString();
    expect(await bodyOf(STORY)).toEqual({
      modelId: MODEL,
      content: 'Coucou',
      mediaIds: ['media_a'],
      scheduledAt: at,
    });
    expect(await bodyOf(POST)).toMatchObject({ isPublic: false, planifiedAt: at });
    expect(await bodyOf(MASS_DM)).toEqual({
      modelId: MODEL,
      content: 'Tu as vu ma photo ?',
      mediaIds: [],
      price: 0,
      plannedAt: at,
      fanListIncludeIds: ['list_test'],
      fanListExcludeIds: ['list_never'],
      includeSubscribers: false,
    });
    const all = await bodyOf({ ...MASS_DM, audience: { to: 'subscribers', exclude: ['list_never'] } });
    expect(all).toMatchObject({ subscribersStatus: 'all', fanListExcludeIds: ['list_never'] });
    expect(all).not.toHaveProperty('fanListIncludeIds');
  });

  it.each(EACH)('never programs a $kind twice when the answer is lost', async ({ publication }) => {
    const { crm, pass, asked } = setup(publication);
    crm.publications.nextCreation('lost');
    expect((await pass()).step).toBe('programming');
    expect(await pass(later(1))).toEqual({ step: 'programmed', ref: crm.publications.all()[0]?.id });
    expect(asked()).toBe(1);
  });

  it('never programs twice after a crash, or an answer nobody can read', async () => {
    const crash = setup();
    crash.row.crashAt = 'accepted';
    await expect(crash.pass()).rejects.toThrow('crash');
    crash.row.crashAt = null;
    expect((await crash.pass(later(1))).step).toBe('programmed');
    expect(crash.asked()).toBe(1);

    const odd = setup();
    odd.crm.publications.nextCreation('odd');
    expect((await odd.pass()).step).toBe('programming');
    expect((await odd.pass(later(1))).step).toBe('programmed');
    expect(odd.asked()).toBe(1);
  });

  it('lets one of two passes at once ask Reveal', async () => {
    const { crm, pass, asked } = setup();
    await Promise.all([pass(), pass()]);
    expect(asked()).toBe(1);
    expect(crm.publications.all()).toHaveLength(1);
  });

  it('asks a person to look, never Reveal again, when it is nowhere or could be another one', async () => {
    const nowhere = setup();
    nowhere.crm.publications.nextCreation('dropped');
    await nowhere.pass();
    expect((await nowhere.pass(later(5))).step).toBe('programming');
    expect(await nowhere.pass(later(20))).toEqual({ step: 'failed', reason: 'unconfirmed', ref: null });
    expect(nowhere.asked()).toBe(1);

    const same = { kind: 'post', content: POST.text, at: AT.toISOString() } as const;
    const twin = setup();
    twin.crm.publications.nextCreation('dropped');
    twin.row.known = [twin.crm.publications.add(same).id];
    await twin.pass();
    expect(await twin.pass(later(20))).toMatchObject({ reason: 'unconfirmed' });

    const two = setup();
    two.crm.publications.add(same);
    two.crm.publications.nextCreation('lost');
    await two.pass();
    expect(await two.pass(later(20))).toMatchObject({ reason: 'unconfirmed' });
  });

  it('says it when Reveal holds it at another hour, or out already', async () => {
    const { crm, pass } = setup();
    crm.publications.nextCreation('moved');
    const ref = 'post_test_1';
    expect(await pass()).toEqual({ step: 'failed', reason: 'wrong_hour', ref });
    expect(crm.publications.all()[0]?.id).toBe(ref);
  });

  it('waits over a limit, and says why Reveal refused', async () => {
    const limit = setup();
    limit.crm.rateLimit(1, 60);
    expect((await limit.pass()).step).toBe('waiting');
    expect((await limit.pass(later(1))).step).toBe('programmed');
    expect(limit.crm.publications.all()).toHaveLength(1);

    const access = setup();
    access.crm.withhold('content:write');
    expect(await access.pass()).toEqual({ step: 'failed', reason: 'key_refused', ref: null });
    const text = setup({ ...POST, text: 'Viens sur https://exemple.fr' });
    expect(await text.pass()).toEqual({ step: 'failed', reason: 'text_refused', ref: null });
  });

  it('refuses a text, a late hour or an unfit one before Reveal is asked', async () => {
    const text = setup();
    expect(await text.pass(NOW, true)).toMatchObject({ reason: 'text_refused' });
    const late = setup();
    expect(await late.pass(later(119))).toMatchObject({ reason: 'too_late' });
    const unfit = setup({ ...POST, mediaRefs: [] });
    expect(await unfit.pass()).toMatchObject({ reason: 'unprogrammable' });
    expect([...text.crm.calls, ...late.crm.calls, ...unfit.crm.calls]).toEqual([]);
  });
});

describe('removeFromReveal', () => {
  it.each(EACH)('takes a $kind back, and a second time does no harm', async ({ kind, publication }) => {
    const { crm, reveal, pass } = setup(publication);
    await pass();
    const ref = crm.publications.all()[0]?.id ?? '';
    expect(await removeFromReveal(reveal, kind, ref)).toBe('removed');
    expect(crm.publications.all()).toEqual([]);
    expect(await removeFromReveal(reveal, kind, ref)).toBe('removed');
  });

  it('never says it is done when it is not known', async () => {
    const { crm, reveal } = setup();
    const removal = (kind: RevealPublicationKind, ref: string) => removeFromReveal(reveal, kind, ref);
    const { id } = crm.publications.add({ kind: 'mass_dm', at: AT.toISOString() });
    crm.publications.leave(id);
    expect(await removal('mass_dm', id)).toBe('already_leaving');
    crm.rateLimit(1, 60);
    expect(await removal('mass_dm', id)).toBe('again');
    crm.withhold('massdm:manage');
    expect(await removal('mass_dm', id)).toBe('refused');
    const kept = {
      remove: () => Promise.resolve(),
      read: () => Promise.resolve({ ref: id, text: '', at: AT }),
    };
    expect(await removeFromReveal(kept, 'mass_dm', id)).toBe('again');
  });
});

describe('createRevealPublications', () => {
  const account = newId(PlatformAccountIdSchema);

  it.each(EACH)('says a $kind out only once its hour passed and Reveal shows it', async ({ publication }) => {
    const { crm, reveal, pass } = setup(publication);
    const publications = createRevealPublications(account, reveal, NO_SHELF);
    const done = await pass();
    const ref = 'ref' in done ? (done.ref ?? '') : '';
    expect(await publications.isOut(publication.kind, ref, NOW)).toBe(false);
    await pass(later(121));
    expect(await publications.isOut(publication.kind, ref, later(121))).toBe(true);
    crm.publications.drop(ref);
    expect(await publications.isOut(publication.kind, ref, later(121))).toBe(false);
  });

  it('does not call out a Mass DM Reveal sent to nobody yet, nor say anything when it does not answer', async () => {
    const reveal = createRevealPublisher({
      key: FAKE_CRM_KEY,
      baseUrl: FAKE_CRM_BASE_URL,
      fetch: () => Promise.resolve(Response.json({ id: 'dm', plannedAt: NOW.toISOString(), sentCount: 0 })),
    })(MODEL);
    expect(await createRevealPublications(account, reveal, NO_SHELF).isOut('mass_dm', 'dm', later(1))).toBe(
      false,
    );
    const away = createRevealPublisher({
      key: FAKE_CRM_KEY,
      baseUrl: FAKE_CRM_BASE_URL,
      fetch: () => Promise.reject(new Error('away')),
    })(MODEL);
    const silent = createRevealPublications(account, away, NO_SHELF);
    expect(await silent.isOut('post', 'post', later(1))).toBe('unknown');
    expect(await silent.listNamed('test')).toBeNull();
  });

  it('names one list or none', async () => {
    const { crm, reveal } = setup();
    const publications = createRevealPublications(account, reveal, NO_SHELF);
    crm.publications.lists.push(
      { id: 'a', name: ' Test', type: 'custom' },
      { id: 'b', name: 'tests', type: 'x' },
    );
    expect(await publications.listNamed('test')).toBe('a');
    crm.publications.lists.push({ id: 'c', name: 'TEST', type: 'custom' });
    expect(await publications.listNamed('test')).toBeNull();
    expect(RevealNamedListSchema.parse({ data: [{ id: 'a', name: 'test' }] })).toHaveLength(1);
  });
});

describe('isProgrammable', () => {
  it('never lets an empty choice of lists become every subscriber', () => {
    const to = (audience: MassDmAudience) => isProgrammable({ ...MASS_DM, audience });
    expect(to({ to: 'lists', include: ['list_test'], exclude: [] })).toBe(true);
    expect(to({ to: 'lists', include: [], exclude: ['list_never'] })).toBe(false);
    expect(to({ to: 'lists', include: ['list_test'], exclude: ['list_test'] })).toBe(false);
    expect(to({ to: 'subscribers', exclude: ['list_never'] })).toBe(true);
    expect(to({ to: 'subscribers', exclude: [] })).toBe(false);
  });

  it('takes what Reveal takes', () => {
    const media = (count: number) => Array.from({ length: count }, (_, at) => `media_${String(at)}`);
    expect(isProgrammable({ ...STORY, mediaRefs: media(10) })).toBe(true);
    expect(isProgrammable({ ...STORY, mediaRefs: media(11) })).toBe(false);
    expect(isProgrammable({ ...POST, mediaRefs: media(30) })).toBe(true);
    expect(isProgrammable({ ...POST, mediaRefs: media(31) })).toBe(false);
    expect(isProgrammable({ ...POST, mediaRefs: ['media_a', 'media_a'] })).toBe(false);
    expect(isProgrammable({ ...MASS_DM, text: ' ' })).toBe(false);
    expect(isProgrammable({ ...POST, at: new Date(Number.NaN) })).toBe(false);
  });
});
