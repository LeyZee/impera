import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createFakeCrm, FAKE_CRM_BASE_URL, FAKE_CRM_KEY } from '../../../../__tests__/fake-reveal/crm';
import { RevealPublishingError } from '../../domain/reveal-publishing';
import { folderNamed, isTooHeavy, type FileToShelve, type ShelvingProgress } from '../../domain/reveal-vault';
import { createFileSender, createRevealVault } from '../../infra/reveal-crm/vault';
import { shelveInReveal } from '../shelve-reveal';

const MODEL = 'model_test_01';
const NOW = new Date('2026-12-28T17:00:00.000Z');
const later = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000);
const FILE: FileToShelve = {
  mediaAssetId: 'asset_test',
  kind: 'image',
  name: '2026-12-28 · pull bleu · 01 photo',
  folder: { ref: 'folder_feed', name: 'RÉSERVE · Feed' },
};
interface Row {
  progress: ShelvingProgress;
  crashAt: ShelvingProgress['step'] | null;
  opened: 'file' | 'gone' | 'no_room';
  linked: string[];
}

let dir = '';
let path = '';
beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'impera-shelve-test-'));
  path = join(dir, 'media');
  await writeFile(path, 'abc');
});
afterAll(async () => {
  await rm(dir, { recursive: true, force: true });
});

/** One file kept as the base would keep it, each pass starting from what is written. */
function setup() {
  const crm = createFakeCrm({ now: () => NOW });
  const vault = createRevealVault({
    key: FAKE_CRM_KEY,
    fetch: crm.fetch,
    baseUrl: FAKE_CRM_BASE_URL,
    sendFile: (url, headers, path) => crm.vault.sendFile(url, headers, path),
  })(MODEL);
  const row: Row = { progress: { step: 'waiting' }, crashAt: null, opened: 'file', linked: [] };
  const pass = (now: Date = NOW, over: { bytes?: number } = {}) =>
    shelveInReveal(
      {
        vault,
        open: (run) =>
          row.opened === 'file'
            ? run({ path, mime: 'image/jpeg', bytes: over.bytes ?? 3 })
            : Promise.resolve(row.opened),
        move: (from, to) => {
          if (row.crashAt === to.step) return Promise.reject(new Error('crash'));
          if (row.progress !== from) return Promise.resolve(false);
          row.progress = to;
          return Promise.resolve(true);
        },
        link: (ref) => {
          row.linked.push(ref);
          return Promise.resolve();
        },
        clock: () => now,
      },
      FILE,
      row.progress,
    );
  return { crm, row, pass };
}

describe('a file put into her vault at Reveal (ADR 0205, « rangement »)', () => {
  it('sends it, adds it once under its name and in its folder, and links it', async () => {
    const { crm, row, pass } = setup();
    const kept = await pass();
    const [media] = crm.vault.all();
    expect(crm.vault.all()).toHaveLength(1);
    expect(media).toMatchObject({ name: FILE.name, folderId: 'folder_feed', type: 'photo', bytes: 3 });
    expect(kept).toEqual({ step: 'kept', ref: media?.id });
    expect(row.linked).toEqual([media?.id]);
    await pass();
    expect(crm.vault.all()).toHaveLength(1);
  });

  it('finds the one whose answer was lost, and never adds it again', async () => {
    const { crm, row, pass } = setup();
    crm.vault.nextAdding('lost');
    expect(await pass()).toEqual({ step: 'adding', since: NOW });
    expect(await pass(later(5))).toEqual({ step: 'kept', ref: crm.vault.all()[0]?.id });
    expect(crm.vault.all()).toHaveLength(1);
    expect(row.linked).toHaveLength(1);
  });

  it('gives a person the one Reveal never shows', async () => {
    const { crm, pass } = setup();
    crm.vault.nextAdding('dropped');
    await pass();
    expect(await pass(later(5))).toMatchObject({ step: 'adding' });
    expect(await pass(later(20))).toEqual({ step: 'failed', reason: 'unconfirmed' });
    expect(crm.vault.all()).toEqual([]);
  });

  it('never adds it again after a crash once it was asked', async () => {
    const { crm, row, pass } = setup();
    row.crashAt = 'kept';
    await expect(pass()).rejects.toThrow('crash');
    expect(row.progress.step).toBe('adding');
    row.crashAt = null;
    expect(await pass(later(5))).toMatchObject({ step: 'kept' });
    expect(crm.vault.all()).toHaveLength(1);
  });

  it('starts again a send that did not reach the storage, or was cut off an hour ago', async () => {
    const { crm, row, pass } = setup();
    crm.vault.nextFile(500);
    expect(await pass()).toEqual({ step: 'waiting' });
    row.progress = { step: 'sending', since: NOW };
    expect(await pass(later(30))).toEqual({ step: 'sending', since: NOW });
    expect(crm.vault.all()).toEqual([]);
    expect(await pass(later(61))).toMatchObject({ step: 'kept' });
  });

  it('waits for room on the disk, and for the access the key lacks', async () => {
    const { crm, row, pass } = setup();
    row.opened = 'no_room';
    expect(await pass()).toEqual({ step: 'waiting' });
    row.opened = 'file';
    crm.vault.nextFile(403);
    expect(await pass()).toEqual({ step: 'waiting' });
    expect(crm.vault.all()).toEqual([]);
  });

  it('gives a person what Reveal refuses, what is erased and what is too heavy', async () => {
    const refused = setup();
    refused.crm.vault.nextAdding('refused');
    expect(await refused.pass()).toEqual({ step: 'failed', reason: 'refused' });
    const gone = setup();
    gone.row.opened = 'gone';
    expect(await gone.pass()).toEqual({ step: 'failed', reason: 'file_gone' });
    const heavy = setup();
    expect(await heavy.pass(NOW, { bytes: 100_000_001 })).toEqual({ step: 'failed', reason: 'too_heavy' });
    expect(heavy.crm.calls).toEqual([]);
    expect(isTooHeavy('video', 100_000_001)).toBe(false);
  });

  it('knows a folder by its letters, and never guesses between two', () => {
    const feed = { ref: 'folder_feed', name: 'Réserve - feed ' };
    const other = { ref: 'folder_other', name: 'Feed' };
    expect(folderNamed([other, feed], 'RÉSERVE · Feed')).toBe(feed);
    expect(folderNamed([other], 'RÉSERVE · Feed')).toBeNull();
    expect(folderNamed([feed, { ...feed, ref: 'folder_twin' }], 'RÉSERVE · Feed')).toBeNull();
  });

  it('sends a file only to a public address, over HTTPS, with nothing but Reveal’s headers', async () => {
    const sent: { url: string; init: RequestInit | undefined }[] = [];
    const sender = (address: string) =>
      createFileSender(
        ['a.test'],
        () => Promise.resolve([{ address, family: 4 }]),
        (url, init, pin) => {
          expect(pin.address).toBe(address);
          sent.push({ url: String(url), init });
          return Promise.resolve(200);
        },
      );
    const headers = { 'Content-Type': 'image/jpeg' };
    const refused = new RevealPublishingError('refused');
    const open = sender('93.184.216.34');
    await expect(createFileSender([])('https://a.test/x', headers, path, 1000)).rejects.toEqual(refused);
    for (const field of ['Host', 'Authorization', 'Cookie', 'Transfer-Encoding', 'X-Other']) {
      await expect(open('https://a.test/x', { [field]: 'test' }, path, 1000)).rejects.toEqual(refused);
    }
    for (const url of [
      'https://other.test/x',
      'http://a.test/x',
      'https://a.test:8443/x',
      'https://u:p@a.test/x',
      'not an address',
    ])
      await expect(open(url, headers, path, 1000)).rejects.toEqual(refused);
    await expect(sender('10.0.0.4')('https://a.test/x', headers, path, 1000)).rejects.toEqual(refused);
    await expect(open('https://127.0.0.1/x', headers, path, 1000)).rejects.toEqual(refused);
    expect(sent).toEqual([]);
    expect(await open('https://a.test/x', headers, path, 1000)).toBe(200);
    expect(sent[0]?.init).toMatchObject({ method: 'PUT', headers, redirect: 'error' });
    expect(sent[0]?.init?.body).toHaveProperty('size', 3);
  });
});
