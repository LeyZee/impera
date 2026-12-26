import {
  PlatformAccountIdSchema,
  type AiSession,
  type BackupStatus,
  type SalesFeedStatus,
} from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import { aiSessionLines, backupLines, composeInbox, salesFeedLines } from '../lines';

/* Invented accounts only (ADR 0010). */
const NOW = new Date('2026-12-24T12:00:00Z');
const ACCOUNT = PlatformAccountIdSchema.parse('0199f2a0-0000-7000-8000-000000000011');

const status = (patch: Partial<BackupStatus> = {}): BackupStatus => ({
  state: 'ok',
  lastSucceededAt: '2026-12-24T03:00:00.000Z',
  overdueAfterHours: 26,
  lastRun: null,
  lastRestoreTest: null,
  restoreTestFresh: true,
  ...patch,
});

const session = (patch: Partial<AiSession> = {}): AiSession => ({
  platformAccountId: ACCOUNT,
  platform: 'reveal',
  creatorName: 'Lina',
  state: 'valid',
  expiresAt: '2026-12-30T12:00:00.000Z',
  endsSoon: false,
  ...patch,
});

describe('backupLines', () => {
  it('says nothing while the export is on time and its restore test fresh', () => {
    expect(backupLines(status())).toEqual([]);
  });

  it('holds one amber line, keyed as lot 1, when it is late, never done, or its test is stale', () => {
    for (const patch of [
      { state: 'overdue' as const },
      { state: 'never' as const },
      { restoreTestFresh: false },
    ]) {
      expect(backupLines(status(patch)).map((line) => [line.key, line.level])).toEqual([['backup', 'today']]);
    }
  });
});

describe('salesFeedLines', () => {
  it('gives a red line for each platform whose key was refused, none for a read that runs', () => {
    const feed = (state: SalesFeedStatus['state']): SalesFeedStatus => ({
      platform: 'reveal',
      state,
      capabilities: [],
      verifiedAt: null,
      lastReadAt: null,
      lastErrorKind: null,
      message: 'Clé refusée par la plateforme.',
      quarantined: 0,
      firstLineAt: null,
      webhook: null,
    });
    expect(salesFeedLines([feed('needs_reconnect')]).map((line) => [line.key, line.level])).toEqual([
      ['sales-feed-reveal', 'urgent'],
    ]);
    expect(salesFeedLines([feed('connected')])).toEqual([]);
  });
});

describe('aiSessionLines', () => {
  it('is red when the token is dead, by its state or its expiry', () => {
    for (const patch of [{ state: 'expired' as const }, { expiresAt: '2026-12-24T11:00:00.000Z' }]) {
      expect(aiSessionLines([session(patch)], NOW).map((line) => [line.key, line.level])).toEqual([
        [`ai-session-${ACCOUNT}`, 'urgent'],
      ]);
    }
  });

  it('is amber when it dies before the next reminder, silent otherwise or when its expiry is unknown', () => {
    expect(aiSessionLines([session({ endsSoon: true })], NOW).map((line) => line.level)).toEqual(['today']);
    expect(aiSessionLines([session(), session({ expiresAt: null })], NOW)).toEqual([]);
  });
});

describe('composeInbox', () => {
  it('puts urgent first, keeps the kinds’ order inside a level, and names the reads that failed', () => {
    const backup = backupLines(status({ state: 'never' }));
    const dead = aiSessionLines([session({ state: 'expired' })], NOW);
    const composed = composeInbox([
      ['sales_feed', null],
      ['ai_session', dead],
      ['backup', backup],
    ]);
    expect(composed.lines.map((line) => line.kind)).toEqual(['ai_session', 'backup']);
    expect(composed.unread).toEqual(['sales_feed']);
  });
});
