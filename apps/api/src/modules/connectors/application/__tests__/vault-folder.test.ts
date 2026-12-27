import { afterEach, describe, expect, it } from 'vitest';

import {
  createFakeCrm,
  FAKE_CRM_KEY,
  FAKE_CRM_BASE_URL,
  type FakeCrm,
} from '../../../../__tests__/fake-reveal/crm';
import { createRevealVault } from '../../infra/reveal-crm/vault';
import { folderFor } from '../vault-folder';

const open: FakeCrm[] = [];
afterEach(async () => {
  await Promise.all(open.splice(0).map((crm) => crm.app.close()));
});
const feed = 'RÉSERVE · Feed';
const model = 'model_test_01';
function setup() {
  const crm = createFakeCrm();
  open.push(crm);
  const vault = createRevealVault({
    key: FAKE_CRM_KEY,
    baseUrl: FAKE_CRM_BASE_URL,
    fetch: crm.fetch,
    sendFile: (url, headers, path) => crm.vault.sendFile(url, headers, path),
  });
  const claims = new Set<string>();
  const ensure = (name = feed, owner = model, parent: string | null = null) =>
    folderFor(
      vault(owner),
      name,
      (n, p) => {
        const key = JSON.stringify([owner, n, p]);
        const acquired = !claims.has(key);
        claims.add(key);
        return Promise.resolve(acquired);
      },
      parent,
    );
  const writes = () => crm.calls.filter((c) => c.method === 'POST');
  return { crm, ensure, writes, vault, claims };
}

describe('creating a folder only when its destination is known', () => {
  it('only reads without a reservation capability', async () => {
    const { vault, writes } = setup();
    expect(await folderFor(vault(model), feed)).toBeNull();
    expect(writes()).toHaveLength(0);
  });
  it('reserves once across concurrent workers and reuses the result', async () => {
    const { ensure, writes, crm } = setup();
    await Promise.all([ensure(), ensure()]);
    expect(await ensure()).toMatchObject({ ref: 'folder_1', name: feed, parentRef: null });
    expect(crm.vault.folders).toHaveLength(1);
    expect(writes()).toHaveLength(1);
  });
  it('keeps homonymous folders under their own model and parent', async () => {
    const { ensure, writes } = setup();
    await ensure();
    await ensure(feed, 'model_test_02');
    const name = 'S001 · Studio · ☀️';
    expect(await ensure(name, model, 'folder_2')).toBeNull();
    expect(await ensure(name, model, 'folder_1')).toMatchObject({ ref: 'folder_3', parentRef: 'folder_1' });
    expect(await ensure(name, 'model_test_02', 'folder_2')).toMatchObject({
      ref: 'folder_4',
      parentRef: 'folder_2',
    });
    expect(await ensure(name, model, 'folder_3')).toBeNull();
    expect(writes()).toHaveLength(4);
  });
  it('does not guess a parent or choose a twin', async () => {
    const { crm, ensure, writes } = setup();
    crm.vault.folders.push({ id: 'a', name: feed });
    expect(await ensure()).toBeNull();
    crm.vault.folders.splice(
      0,
      1,
      { id: 'b', name: feed, parentId: null },
      { id: 'c', name: feed, parentId: null },
    );
    expect(await ensure()).toBeNull();
    expect(writes()).toEqual([]);
  });
  it('rejects invalid names before any call and accepts 100 characters', async () => {
    const { ensure, crm } = setup();
    for (const name of ['', '  ', 'x'.repeat(101)]) expect(await ensure(name)).toBeNull();
    expect(crm.calls).toEqual([]);
    expect(await ensure('x'.repeat(100))).toMatchObject({ ref: 'folder_1' });
  });
  it.each(['lost', 'duplicate', 'odd'] as const)('verifies a %s response by reading', async (answer) => {
    const { crm, ensure, writes } = setup();
    crm.vault.nextFolder(answer);
    expect(await ensure()).toMatchObject({ ref: 'folder_1' });
    expect(writes()).toHaveLength(1);
  });
  it('leaves an unresolved intent alone even on the next pass', async () => {
    const { crm, ensure, writes } = setup();
    crm.vault.nextFolder('dropped');
    expect(await ensure()).toBe('unknown');
    expect(await ensure()).toBe('unknown');
    expect(writes()).toHaveLength(1);
  });
  it.each(['parent-not-found', 'too-deep'] as const)('never falls back to root on %s', async (answer) => {
    const { crm, ensure, writes } = setup();
    crm.vault.folders.push({ name: 'Parent', id: 'root', parentId: null });
    crm.vault.nextFolder(answer);
    await expect(ensure(feed, model, 'root')).rejects.toMatchObject({ kind: 'refused' });
    expect(crm.vault.folders).toHaveLength(1);
    expect(writes()).toHaveLength(1);
  });
  it.each(['vault:read', 'vault:write'] as const)('stops without %s', async (access) => {
    const { crm, ensure, writes } = setup();
    crm.withhold(access);
    await expect(ensure()).rejects.toMatchObject({ kind: 'key_refused' });
    expect(crm.vault.folders).toEqual([]);
    expect(writes()).toHaveLength(access === 'vault:read' ? 0 : 1);
  });
  it('rejects a mismatched success id', async () => {
    const { vault, crm } = setup();
    const v = vault(model);
    expect(
      await folderFor(
        {
          ...v,
          createFolder: () => {
            crm.vault.folders.push({ name: feed, id: 'other', parentId: null });
            return Promise.resolve('first');
          },
        },
        feed,
        () => Promise.resolve(true),
      ),
    ).toBeNull();
  });
});
