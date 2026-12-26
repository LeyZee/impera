import { describe, expect, it } from 'vitest';

import { revealSalesFeed } from '../../modules/connectors';

import { createFakeCrm, FAKE_CRM_BASE_URL, FAKE_CRM_KEY } from './crm';

const MODEL = 'model_test_01';
const FIRST = { text: 'Bienvenue toi', mediaRefs: ['media_test_01'], delaySeconds: 60 };
const SECOND = { text: 'Tu es encore là ?', mediaRefs: [], delaySeconds: 900 };

function world() {
  const crm = createFakeCrm();
  const open = revealSalesFeed(crm.fetch, FAKE_CRM_BASE_URL).welcome;
  if (open === undefined) throw new Error('Reveal’s key holds her welcome');
  return { crm, welcome: open(FAKE_CRM_KEY)(MODEL) };
}

describe('her welcome messages with the agency key (ADR 0214)', () => {
  it('replaces the whole chain, never over a fan who wrote first, and reads it back', async () => {
    const { crm, welcome } = world();
    expect(await welcome.read()).toEqual({ ok: true, value: [] });
    expect(await welcome.replace([FIRST, SECOND])).toEqual({ ok: true, value: null });
    expect(crm.welcome.written).toEqual([
      {
        modelId: MODEL,
        skipIfFanWritesFirst: true,
        steps: [
          { content: 'Bienvenue toi', mediaIds: ['media_test_01'], delaySeconds: 60 },
          { content: 'Tu es encore là ?', delaySeconds: 900 },
        ],
      },
    ]);
    expect(await welcome.read()).toEqual({ ok: true, value: [FIRST, SECOND] });
    expect(await welcome.replace([])).toEqual({ ok: true, value: null });
    expect(crm.welcome.chain(MODEL)).toEqual([]);
  });

  it('says why it was refused, and changes nothing then', async () => {
    const { crm, welcome } = world();
    await welcome.replace([FIRST]);
    const refused = await welcome.replace([{ ...FIRST, text: 'Viens sur https://exemple.test' }]);
    expect(refused).toEqual({ ok: false, reason: 'text_refused' });
    expect(await welcome.replace([FIRST, { ...SECOND, delaySeconds: 3 }])).toEqual({
      ok: false,
      reason: 'refused',
    });
    expect(await welcome.read()).toEqual({ ok: true, value: [FIRST] });
    crm.rateLimit(1, 30);
    expect(await welcome.read()).toEqual({ ok: false, reason: 'rate_limited' });
    crm.withhold('welcome:manage');
    expect(await welcome.read()).toEqual({ ok: false, reason: 'no_access' });
    expect(await welcome.replace([])).toEqual({ ok: false, reason: 'no_access' });
  });

  it('never takes a lost or unreadable answer for an empty chain', async () => {
    const { crm, welcome } = world();
    await welcome.replace([FIRST]);
    crm.welcome.breakReads(1, 'odd');
    expect(await welcome.read()).toEqual({ ok: false, reason: 'unavailable' });
    crm.welcome.breakReads(1, 'silent');
    expect(await welcome.read()).toEqual({ ok: false, reason: 'unavailable' });
    crm.welcome.nextWrite('lost');
    expect(await welcome.replace([SECOND])).toEqual({ ok: false, reason: 'unavailable' });
    expect(await welcome.read()).toEqual({ ok: true, value: [SECOND] });
  });
});
