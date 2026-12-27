import {
  CreatorIdSchema,
  PlatformAccountIdSchema,
  PreparedScriptIdSchema,
  type BranchTextsDraft,
  type PreparedBranch,
  type PreparedScriptContent,
  type PreparedScriptState,
} from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import type {
  DescribedMedia,
  PreparedScriptStore,
  ScriptTextsRequest,
  ScriptTextsWriterPersona,
  StoredPreparedScript,
} from '../../domain/ports';
import { writeBranchTexts, type BranchTextsDeps } from '../branch-texts';

const CREATOR = CreatorIdSchema.parse('00000000-0000-4000-8000-0000000000c1');
const ACCOUNT = PlatformAccountIdSchema.parse('00000000-0000-4000-8000-0000000000a1');
const SCRIPT = PreparedScriptIdSchema.parse('00000000-0000-4000-8000-0000000000e1');
const OTHER = PreparedScriptIdSchema.parse('00000000-0000-4000-8000-0000000000e2');
const key = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

function branch(n: number, over: Partial<PreparedBranch> = {}): PreparedBranch {
  return {
    key: key(n),
    condition: null,
    teaser: '',
    offerText: `Offre inventée ${String(n)}`,
    media: [{ ref: `m${String(n)}` }],
    afterMedia: { justAfter: '', unread: '', readNotBought: '' },
    priceMinor: 0,
    currency: 'EUR',
    ...over,
  };
}

const CONTENT: PreparedScriptContent = {
  name: 'Soirée inventée',
  description: 'Un soir de pluie, chez elle.',
  moment: 'night',
  steps: [
    { key: key(900), rhythm: 3, branches: [branch(1)] },
    { key: key(901), rhythm: 3, branches: [branch(2, { priceMinor: 1234 })] },
  ],
};

function stored(id: typeof SCRIPT, state: PreparedScriptState): StoredPreparedScript {
  const at = new Date('2026-12-10T12:00:00Z');
  return {
    id,
    creatorId: CREATOR,
    platformAccountId: ACCOUNT,
    state,
    revision: 1,
    content: CONTENT,
    matchedPlatformScriptId: null,
    createdAt: at,
    updatedAt: at,
    vault: new Map(),
    creations: [],
    natives: null,
    matchedAt: null,
    lastImportAt: null,
  };
}

const PHOTO: DescribedMedia = { kind: 'image', durationS: null, description: 'Photo inventée sous un plaid' };

function storeWith(
  over: {
    state?: PreparedScriptState;
    media?: Map<string, DescribedMedia> | null;
    others?: StoredPreparedScript[];
  } = {},
): PreparedScriptStore {
  const unused = () => Promise.reject(new Error('not used'));
  return {
    one: (_creator, id) => Promise.resolve(id === SCRIPT ? stored(SCRIPT, over.state ?? 'editing') : null),
    list: () => Promise.resolve([stored(SCRIPT, 'editing'), ...(over.others ?? [])]),
    create: unused,
    update: unused,
    describedMedia: () =>
      Promise.resolve(
        over.media === undefined
          ? new Map([
              ['m1', PHOTO],
              ['m2', PHOTO],
            ])
          : over.media,
      ),
  };
}

const PERSONA: ScriptTextsWriterPersona = {
  creatorName: 'Lina',
  personaSheet: 'Fiche inventée',
  blocking: (texts) => (texts.some((text) => text.includes('interdit')) ? ['never_say'] : []),
};

const GOOD: BranchTextsDraft = {
  teaser: 'Je sors de la douche',
  offerText: 'Regarde ce que je te garde',
  justAfter: 'Alors ?',
  unread: 'Tu ne l’as pas ouvert…',
  readNotBought: 'Tu hésites ?',
};

function deps(
  answers: (BranchTextsDraft | 'budget' | 'failed')[],
  over: Partial<BranchTextsDeps> = {},
): { deps: BranchTextsDeps; requests: ScriptTextsRequest[] } {
  const requests: ScriptTextsRequest[] = [];
  return {
    requests,
    deps: {
      store: storeWith(),
      personaOf: () => Promise.resolve(PERSONA),
      scriptStyle: () => Promise.resolve('Consigne inventée de l’agence'),
      write: (request) => {
        requests.push(request);
        return Promise.resolve(answers.shift() ?? 'failed');
      },
      ...over,
    },
  };
}

const body = (branchKey: string) => ({ content: CONTENT, branchKey });

describe('« Écrire les textes » of one branch (ADR 0100)', () => {
  it('writes an offered branch: its « juste après » only, with her sheet, the agency’s way and her other scripts', async () => {
    const { deps: d, requests } = deps([GOOD], {
      store: storeWith({ others: [stored(OTHER, 'ready_to_copy')] }),
    });
    const outcome = await writeBranchTexts(d, 'u1', CREATOR, SCRIPT, body(key(1)));
    expect(outcome).toEqual({
      kind: 'written',
      texts: {
        teaser: GOOD.teaser,
        offerText: GOOD.offerText,
        afterMedia: { justAfter: 'Alors ?', unread: '', readNotBought: '' },
      },
    });
    expect(requests).toHaveLength(1);
    expect(requests[0]?.agencyScriptStyle).toBe('Consigne inventée de l’agence');
    // Her script being edited is never an example; another one, ready to copy, is.
    expect(requests[0]?.examples).toHaveLength(1);
    expect(requests[0]?.branch.media).toEqual([PHOTO]);
  });

  it('never sends Lyah an amount', async () => {
    const { deps: d, requests } = deps([GOOD]);
    await writeBranchTexts(d, 'u1', CREATOR, SCRIPT, body(key(2)));
    expect(JSON.stringify(requests)).not.toContain('1234');
  });

  it('rewrites once a text with a price, telling Lyah why; a second refusal writes nothing', async () => {
    const priced = { ...GOOD, offerText: 'Seulement 12 €' };
    const once = deps([priced, GOOD]);
    expect((await writeBranchTexts(once.deps, 'u1', CREATOR, SCRIPT, body(key(2)))).kind).toBe('written');
    expect(once.requests[1]?.refusedBy).toEqual(['price']);

    const blocked = { ...GOOD, teaser: 'mot interdit' };
    const twice = deps([blocked, blocked]);
    expect(await writeBranchTexts(twice.deps, 'u1', CREATOR, SCRIPT, body(key(2)))).toEqual({
      kind: 'refused',
    });
    expect(twice.requests[1]?.refusedBy).toEqual(['never_say']);
  });

  it('writes nothing about a media Lyah has not been told of', async () => {
    const { deps: d, requests } = deps([GOOD], {
      store: storeWith({ media: new Map([['m1', { ...PHOTO, description: null }]]) }),
    });
    expect(await writeBranchTexts(d, 'u1', CREATOR, SCRIPT, body(key(1)))).toEqual({ kind: 'media' });
    expect(requests).toHaveLength(0);
  });

  it('writes about a voice note without a description', async () => {
    const voice: DescribedMedia = { kind: 'audio', durationS: 12, description: null };
    const { deps: d } = deps([GOOD], { store: storeWith({ media: new Map([['m1', voice]]) }) });
    expect((await writeBranchTexts(d, 'u1', CREATOR, SCRIPT, body(key(1)))).kind).toBe('written');
  });

  it('says why it cannot: script closed or unknown, no persona, the AI out of budget', async () => {
    const closed = deps([GOOD], { store: storeWith({ state: 'matched' }) });
    expect(await writeBranchTexts(closed.deps, 'u1', CREATOR, SCRIPT, body(key(1)))).toEqual({
      kind: 'closed',
    });
    const unknown = deps([GOOD]);
    expect(await writeBranchTexts(unknown.deps, 'u1', CREATOR, OTHER, body(key(1)))).toEqual({
      kind: 'not_found',
    });
    expect(await writeBranchTexts(unknown.deps, 'u1', CREATOR, SCRIPT, body(key(77)))).toEqual({
      kind: 'not_found',
    });
    const noPersona = deps([GOOD], { personaOf: () => Promise.resolve(null) });
    expect(await writeBranchTexts(noPersona.deps, 'u1', CREATOR, SCRIPT, body(key(1)))).toEqual({
      kind: 'persona',
    });
    const budget = deps(['budget']);
    expect(await writeBranchTexts(budget.deps, 'u1', CREATOR, SCRIPT, body(key(1)))).toEqual({
      kind: 'unavailable',
    });
  });
});
