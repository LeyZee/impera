import {
  ConnectorConfigSchema,
  CreatorIdSchema,
  FanIdSchema,
  PlatformAccountIdSchema,
  type SessionState,
} from '@impera/contracts';
import { afterEach, describe, expect, it } from 'vitest';

import { createFakeReveal, type FakeReveal } from '../../../../__tests__/fake-reveal/server';
import type { NoteSlotValue } from '../../domain/agency-note';
import type { PlatformConnector } from '../../domain/platform-connector';
import type { ConnectorAccount } from '../../domain/ports';
import { MemorySendJournal } from '../../infra/__tests__/memory-send-journal';
import { FakeConnector } from '../../infra/fake/FakeConnector';
import { RevealApiConnector } from '../../infra/reveal/connector';
import { createFanNoteJob, type FanNoteSource } from '../fan-note';
import { createOutboundSender } from '../outbound-sender';

/**
 * `connector.sync_fan_note` (ADR 0117, lot a en petit): his card's values fill the empty canvas lines of his client
 * note, behind the write guard; a line that already holds a value is never touched. Against FakeReveal (invented).
 */

const creatorId = CreatorIdSchema.parse('0199f2a0-0000-7000-8000-0000000000bb');
const accountId = PlatformAccountIdSchema.parse('0199f2a0-0000-7000-8000-0000000000aa');
const fanId = FanIdSchema.parse('0199f2a0-0000-7000-8000-0000000000dd');
const payload = { creatorId, fanId, correlationId: 'test' };

let fakes: FakeReveal[] = [];
afterEach(async () => {
  await Promise.all(fakes.map((fake) => fake.app.close()));
  fakes = [];
});

function setup(
  options: {
    writes?: boolean;
    sessionState?: SessionState;
    values?: readonly NoteSlotValue[];
    platformFanId?: string;
    fake?: boolean;
  } = {},
) {
  const fake = createFakeReveal({ fixture: 'quiet' });
  fakes.push(fake);
  const calls: string[] = [];
  const connector: PlatformConnector =
    options.fake === true
      ? new FakeConnector()
      : new RevealApiConnector({
          session: {
            v: 1,
            bearer: fake.authorization.slice('Bearer '.length),
            userId: fake.userId,
            modelId: fake.modelId,
            userAgent: 'Mozilla/5.0 (test)',
            capturedAt: '2026-10-01T00:00:00.000Z',
          },
          fetch: (url, init) => {
            calls.push(`${init.method} ${new URL(url).pathname}`);
            return fake.fetch(url, init);
          },
          baseUrl: 'https://reveal.test',
          now: () => fake.now(),
          sleep: () => Promise.resolve(),
          sends: new MemorySendJournal(),
        });
  const account: ConnectorAccount = {
    id: accountId,
    creatorId,
    platform: 'reveal',
    sessionState: options.sessionState ?? 'valid',
    lastPollAt: null,
    consecutiveErrors: 0,
    pausedUntil: null,
    config: ConnectorConfigSchema.parse({ writes: options.writes ?? true }),
  };
  const accounts = { get: () => Promise.resolve(account), setSessionState: () => Promise.resolve() };
  const sender = createOutboundSender({
    accounts,
    resolver: { platforms: ['reveal'], forAccount: () => Promise.resolve(connector) },
    clock: { now: () => fake.now() },
  });
  const fans: FanNoteSource = {
    read: () =>
      Promise.resolve({
        platformAccountId: accountId,
        platformFanId: options.platformFanId ?? 'fan_01',
        values: options.values ?? [
          { slot: 'first_name', items: ['Prénom01'] },
          { slot: 'hobbies', items: ['vélo', 'cuisine'] },
        ],
      }),
  };
  const logs: { object: object; message: string }[] = [];
  const logger = {
    info: (object: object, message: string) => logs.push({ object, message }),
    warn: (object: object, message: string) => logs.push({ object, message }),
  };
  const run = () => createFanNoteJob({ accounts, fans, writes: sender })(payload, logger);
  const note = async () => (await connector.getFanNote?.({ platform: 'reveal', id: 'fan_01' }))?.text;
  const patches = () => calls.filter((call) => call.startsWith('PATCH ')).length;
  return { run, note, patches, logs, fake };
}

async function setNote(fake: FakeReveal, note: string) {
  await fake.app.inject({
    method: 'PATCH',
    url: '/conversations/conv_01/note',
    headers: { authorization: fake.authorization },
    payload: { note },
  });
}

describe('connector.sync_fan_note: his note follows his card (ADR 0117, lot a en petit)', () => {
  it('fills the empty canvas lines, keeps every line already written, and logs the slots only', async () => {
    const { run, note, patches, logs, fake } = setup();
    await setNote(fake, 'Prénom : Autre\nPassions :\nvu au concert (chatteur)');
    await run();
    expect(await note()).toBe('Prénom : Autre\nPassions : vélo, cuisine\nvu au concert (chatteur)');
    expect(patches()).toBe(1);
    // Replayed, it writes nothing more.
    await run();
    expect(patches()).toBe(1);
    expect(JSON.stringify(logs)).not.toMatch(/vélo|Prénom01|Autre/u);
    expect(logs.at(-1)).toMatchObject({
      message: 'fan note: written',
      object: { slots: ['first_name', 'hobbies'] },
    });
  });

  it('writes nothing with the write guard closed, a lapsed session or nothing known', async () => {
    for (const options of [{ writes: false }, { sessionState: 'expired' as const }, { values: [] }]) {
      const { run, note, patches, logs } = setup(options);
      await run();
      expect(patches(), JSON.stringify(options)).toBe(0);
      expect(await note()).toBe('');
      expect(logs.at(-1)?.message).toBe('fan note: skipped');
    }
  });

  it('skips a fan the platform no longer lists, and a platform that cannot write a note, without a retry', async () => {
    const gone = setup({ platformFanId: 'fan_unknown' });
    await gone.run();
    expect(gone.logs.at(-1)).toMatchObject({ message: 'fan note: skipped', object: { reason: 'not found' } });
    const unable = setup({ fake: true });
    await unable.run();
    expect(unable.logs.at(-1)).toMatchObject({
      message: 'fan note: skipped',
      object: { reason: 'not supported' },
    });
  });
});
