import { describe, expect, it } from 'vitest';

import { findCreatedScripts, revealSalesFeed } from '../../modules/connectors';

import { createFakeCrm, FAKE_CRM_BASE_URL, FAKE_CRM_KEY } from './crm';

const MODEL = 'model_test_01';
const NOW = new Date('2026-12-24T10:00:00.000Z');
const KNOWN_NONE = { at: NOW, knownRefs: new Set<string>() };

const draft = (name: string, over: object = {}) => ({
  name,
  text: `Texte de ${name}`,
  mediaRefs: ['media_test_01'],
  priceMinor: 700,
  currency: 'EUR' as const,
  ...over,
});
const DRAFTS = [draft('Essai · étape 1', { priceMinor: 0 }), draft('Essai · étape 2')];
const NAMES = DRAFTS.map((one) => one.name);

function world() {
  const crm = createFakeCrm({ now: () => NOW });
  const writer = revealSalesFeed(crm.fetch, FAKE_CRM_BASE_URL).scripts?.(FAKE_CRM_KEY);
  if (writer === undefined) throw new Error('Reveal’s key creates scripts');
  const listed = async () => {
    const read = await writer.list(MODEL);
    if (!read.ok) throw new Error('list refused');
    return read.value;
  };
  return { crm, writer, listed };
}

describe('our scripts created with the agency key (ADR 0161 § 9)', () => {
  it('creates every script in one call and keeps their ids in the order asked', async () => {
    const { crm, writer } = world();
    const created = await writer.create(MODEL, DRAFTS);
    expect(created).toEqual({ kind: 'created', refs: crm.scripts.all().map((script) => script.id) });
    expect(crm.calls).toEqual([{ method: 'POST', path: '/v1/scripts/batch', status: 200 }]);
    expect(crm.scripts.all()[1]).toMatchObject({
      modelId: MODEL,
      name: 'Essai · étape 2',
      content: 'Texte de Essai · étape 2',
      mediaIds: ['media_test_01'],
      price: 700,
    });
  });

  it('creates nothing when one script is refused, and says which', async () => {
    const { crm, writer } = world();
    crm.scripts.setVault(['media_test_01']);
    const refused = await writer.create(MODEL, [
      ...DRAFTS,
      draft('Essai · étape 3', { mediaRefs: ['media_parti'] }),
    ]);
    expect(refused).toEqual({ kind: 'refused', index: 2, code: 'script/media-not-in-vault' });
    expect(crm.scripts.all()).toEqual([]);
  });

  it('refuses before any call what Reveal could not hold in one creation, or in euros', async () => {
    const { crm, writer } = world();
    const many = Array.from({ length: 21 }, (_, at) => draft(`Essai · étape ${String(at + 1)}`));
    expect(await writer.create(MODEL, many)).toEqual({ kind: 'too_many', max: 20 });
    expect(await writer.create(MODEL, [draft('Essai', { currency: 'USD' })])).toEqual({
      kind: 'refused',
      index: 0,
      code: 'currency',
    });
    expect(crm.calls).toEqual([]);
  });

  it('says a missing right, a revoked key and a limit as failures that created nothing', async () => {
    const { crm, writer } = world();
    crm.withhold('scripts:write');
    expect(await writer.create(MODEL, DRAFTS)).toEqual({
      kind: 'failed',
      failure: { kind: 'refused', errorKind: 'missing_access' },
    });
    crm.restore();
    crm.rateLimit(1, 30);
    expect(await writer.create(MODEL, DRAFTS)).toEqual({
      kind: 'failed',
      failure: { kind: 'rate_limited', retryAfterMs: 30_000 },
    });
    crm.revoke();
    expect(await writer.create(MODEL, DRAFTS)).toEqual({
      kind: 'failed',
      failure: { kind: 'refused', errorKind: 'unauthorized' },
    });
    expect(crm.scripts.all()).toEqual([]);
  });

  it.each(['lost', 'odd'] as const)('finds the scripts again when the answer was %s', async (answers) => {
    const { crm, writer, listed } = world();
    crm.scripts.nextCreation(answers);
    expect(await writer.create(MODEL, DRAFTS)).toEqual({ kind: 'unknown' });
    expect(findCreatedScripts(NAMES, await listed(), KNOWN_NONE)).toEqual({
      kind: 'found',
      refs: crm.scripts.all().map((script) => script.id),
    });
  });

  it('reads every page of her scripts', async () => {
    const { crm, listed } = world();
    for (let at = 0; at < 205; at += 1) crm.scripts.add({ name: `Ancien ${String(at)}` });
    crm.scripts.add({ name: 'Autre modèle', modelId: 'model_test_02' });
    expect((await listed()).map((script) => script.ref)).toEqual(
      crm.scripts
        .all()
        .slice(0, 205)
        .map((script) => script.id),
    );
  });

  it('takes a script away, and one already gone is done', async () => {
    const { crm, writer } = world();
    const { id } = crm.scripts.add({ name: 'Essai' });
    expect(await writer.remove(MODEL, id)).toEqual({ ok: true, value: null });
    expect(await writer.remove(MODEL, id)).toEqual({ ok: true, value: null });
    expect(crm.scripts.all()).toEqual([]);
  });
});

describe('a creation whose answer was lost', () => {
  const at = (ref: string, name: string, minutes = 0) => ({
    ref,
    name,
    createdAt: new Date(NOW.getTime() + minutes * 60_000).toISOString(),
  });

  it('is absent when nothing was made around the call, whatever older script bears the name', () => {
    expect(findCreatedScripts(NAMES, [at('a', NAMES[0] ?? '', -60)], KNOWN_NONE)).toEqual({ kind: 'absent' });
  });

  it('ignores the scripts Impera already holds', () => {
    const asked = { at: NOW, knownRefs: new Set(['a', 'b']) };
    const listed = NAMES.map((name, index) => at(index === 0 ? 'a' : 'b', name));
    expect(findCreatedScripts(NAMES, listed, asked)).toEqual({ kind: 'absent' });
  });

  it.each([
    ['only some are there', [at('a', NAMES[0] ?? '')]],
    ['two bear the same name', [at('a', NAMES[0] ?? ''), at('b', NAMES[1] ?? ''), at('c', NAMES[1] ?? '')]],
    ['the names came back rewritten', [at('a', 'Essai étape 1'), at('b', 'Essai étape 2')]],
  ])('is unclear, never created again, when %s', (_, listed) => {
    expect(findCreatedScripts(NAMES, listed, KNOWN_NONE)).toEqual({ kind: 'unclear' });
  });
});
