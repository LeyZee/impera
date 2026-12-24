// @vitest-environment jsdom
import { CreatorIdSchema, type OutreachSetting } from '@impera/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import demoYaml from '../../../../../personas/demo/v0.3.0.yaml?raw';
import { parsePersonaYaml } from '../persona/source';

import { LyahTab } from './LyahTab';

/* An invented creator (ADR 0010), her persona the demo's. */
const CREATOR = CreatorIdSchema.parse('0199f2a0-0000-7000-8000-000000000001');
const SUMMARY = {
  id: '0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d',
  version: '0.3.0',
  contentHash: 'a'.repeat(64),
  isActive: true,
  createdAt: '2026-10-28T08:00:00.000Z',
};

/** Her nudges on, invented numbers; `null`, the server does not answer. */
const JUDGED: OutreachSetting = {
  waitingRound: { maxWaitDays: 6, maxPerRound: 11 },
  nudges: {
    enabled: true,
    quietHours: { whale: 13, very_good: 17, good: 19, payer: 59, new: null },
    maxPerDay: 1,
    secondAfterHours: null,
    unansweredWaitHours: 31,
    unansweredBeforeSpacing: 3,
    spacedDays: [5, 9],
    afterMassMessageHours: 4,
    maxPerDayAllFans: 34,
    maxAwaiting: 12,
    validHours: 8,
  },
};
let outreach: OutreachSetting | null = null;

beforeEach(async () => {
  outreach = null;
  const persona = await parsePersonaYaml(demoYaml);
  vi.stubGlobal(
    'matchMedia',
    vi.fn(() => ({ matches: true })),
  );
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) =>
      Promise.resolve(
        url === `/v1/creators/${CREATOR}/persona`
          ? Response.json({
              creatorId: CREATOR,
              latest: { summary: SUMMARY, persona, draft: persona, moved: [] },
              versions: [SUMMARY],
            })
          : url.endsWith('/outreach') && outreach !== null
            ? Response.json(outreach)
            : new Response('{}', { status: 404 }),
      ),
    ),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function show(onDirty = vi.fn(), headCalls = false) {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <LyahTab
        headCalls={headCalls}
        head={null}
        creatorId={CREATOR}
        creatorName="Anna"
        timezone="Europe/Paris"
        onDirty={onDirty}
        onElsewhere={vi.fn()}
      />
    </QueryClientProvider>,
  );
  return onDirty;
}
const pick = (name: string): void => {
  fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${name}`, 'u') }));
};

describe('Créatrices › Lyah, one group at a time (audit du 21/12)', () => {
  it.each([
    [true, 'nv-btn--soft'],
    [false, 'nv-btn--neon'],
  ])('saves in soft while her head already holds the one neon (%s)', async (headCalls, tone) => {
    show(vi.fn(), headCalls);
    await screen.findByRole('heading', { name: 'Quand elle répond' });
    pick('Comment elle écrit');
    fireEvent.click(screen.getByRole('switch', { name: /Découper ses messages/u }));
    const save = screen.getByRole('button', { name: 'Enregistrer une version' });
    expect(save.className).toContain(tone);
  });

  it('names the group first, and shows the version only where it saves something', async () => {
    show();
    expect(await screen.findByRole('heading', { name: 'Quand elle répond' })).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Enregistrer une version' })).toBeNull();
    pick('Comment elle écrit');
    expect(screen.getByRole('heading', { name: /^Comment elle écrit/u })).toBeDefined();
    // Nothing changed: her version shows, and no button waits for a change.
    expect(screen.getByText(/^Version /u)).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Enregistrer une version' })).toBeNull();
  });

  it('keeps a change when another group is read, says where it waits and leaves its save at hand', async () => {
    const onDirty = show();
    await screen.findByRole('heading', { name: 'Quand elle répond' });
    pick('Comment elle écrit');
    const cut = screen.getByRole<HTMLInputElement>('switch', { name: /Découper ses messages/u });
    const before = cut.checked;
    fireEvent.click(cut);
    expect(onDirty).toHaveBeenLastCalledWith(true);

    pick('Selon le fan');
    expect(screen.queryByRole('switch', { name: /Découper ses messages/u })).toBeNull();
    expect(screen.getByRole('button', { name: 'Enregistrer une version' })).toHaveProperty('disabled', false);

    pick('Comment elle écrit.*pas enregistré');
    expect(screen.getByRole<HTMLInputElement>('switch', { name: /Découper ses messages/u }).checked).toBe(
      !before,
    );
  });

  it('folds her follow-up at fixed hours while she picks the moment, and gives it back once off', async () => {
    outreach = JUDGED;
    show();
    await screen.findByRole('heading', { name: 'Quand elle répond' });
    pick('Relances');
    expect(await screen.findByText(/^Remplacée par « Ses relances »/u)).toBeDefined();
    expect(screen.queryByRole('switch', { name: /Relancer un fan/u })).toBeNull();
    cleanup();

    outreach = { ...JUDGED, nudges: null };
    show();
    await screen.findByRole('heading', { name: 'Quand elle répond' });
    pick('Relances');
    expect(await screen.findByRole('switch', { name: /Relancer un fan/u })).toBeDefined();
    expect(screen.queryByText(/^Remplacée par/u)).toBeNull();
  });
});
