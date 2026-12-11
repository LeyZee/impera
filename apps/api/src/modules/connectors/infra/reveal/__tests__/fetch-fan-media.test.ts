import { mkdtemp, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type { ExternalMessage, ExternalRef } from '@impera/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createFakeReveal, type FakeReveal } from '../../../../../__tests__/fake-reveal/server';
import { ConnectorError } from '../../../domain/platform-connector';
import type { FileTransport } from '../../download/vault-file';
import { RevealApiConnector } from '../connector';

const CONVERSATION: ExternalRef = { platform: 'reveal', id: 'conv_12' };

describe('RevealApiConnector.fetchFanMedia against FakeReveal (ADR 0199)', () => {
  let fake: FakeReveal;
  let dir: string;
  let received: ExternalMessage;

  const connect = (fileTransport: FileTransport): RevealApiConnector =>
    new RevealApiConnector({
      session: {
        v: 1,
        bearer: fake.authorization.slice('Bearer '.length),
        userId: fake.userId,
        modelId: fake.modelId,
        userAgent: 'Mozilla/5.0 (test)',
        capturedAt: '2026-10-01T00:00:00.000Z',
      },
      fetch: fake.fetch,
      baseUrl: 'https://reveal.test',
      sleep: () => Promise.resolve(),
      now: () => fake.now(),
      fileTransport,
      fileHosts: ['fake-reveal.test'],
      fileHttpForTests: true,
    });

  const mediaRef = (): ExternalRef => {
    const media = received.media[0];
    if (media === undefined) throw new Error('the scenario sends a photo');
    return media.ref;
  };

  beforeAll(async () => {
    fake = createFakeReveal();
    dir = await mkdtemp(join(tmpdir(), 'fetch-fan-media-'));
    const scenario = await fake.app.inject({
      method: 'POST',
      url: '/__scenario',
      payload: {
        events: [
          { type: 'fan_message', atMs: 0, conversationId: 'conv_12', text: 'Regarde', mediaType: 'photo' },
        ],
      },
    });
    expect(scenario.statusCode).toBeLessThan(300);
    const messages = await connect(fake.fileTransport).fetchMessages(CONVERSATION, {});
    const last = messages.at(-1);
    if (last?.direction !== 'inbound') throw new Error('the scenario sends a fan message');
    received = last;
  });

  afterAll(async () => {
    await rm(dir, { recursive: true, force: true });
    await fake.app.close();
  });

  it('reads the photo the fan sent to the given path', async () => {
    const path = join(dir, 'photo');
    const fetched = await connect(fake.fileTransport).fetchFanMedia(CONVERSATION, received.ref, mediaRef(), {
      path,
    });
    expect(fetched.bytes).toBeGreaterThan(0);
    expect((await stat(path)).size).toBe(fetched.bytes);
  });

  it('reads the message again once when the link is no longer signed, and only once', async () => {
    let refused = 1;
    const onceExpired: FileTransport = {
      lookup: fake.fileTransport.lookup,
      get: (url, signal, pinned) => {
        if (refused > 0) {
          refused -= 1;
          return Promise.resolve(new Response(null, { status: 403 }));
        }
        return fake.fileTransport.get(url, signal, pinned);
      },
    };
    const fetched = await connect(onceExpired).fetchFanMedia(CONVERSATION, received.ref, mediaRef(), {
      path: join(dir, 'again'),
    });
    expect(fetched.bytes).toBeGreaterThan(0);

    const alwaysExpired: FileTransport = {
      lookup: fake.fileTransport.lookup,
      get: () => Promise.resolve(new Response(null, { status: 403 })),
    };
    await expect(
      connect(alwaysExpired).fetchFanMedia(CONVERSATION, received.ref, mediaRef(), {
        path: join(dir, 'never'),
      }),
    ).rejects.toBeInstanceOf(ConnectorError);
  });

  it('never reads a media his message does not carry as his: a vault file is not_found', async () => {
    const vault = await connect(fake.fileTransport).listVaultMedia({});
    const hers = vault[0];
    if (hers === undefined) throw new Error('the fixture has a vault');
    await expect(
      connect(fake.fileTransport).fetchFanMedia(CONVERSATION, received.ref, hers.ref, {
        path: join(dir, 'hers'),
      }),
    ).rejects.toMatchObject({ code: 'not_found' });
  });

  it('answers not_found for a message the recent pages do not show', async () => {
    await expect(
      connect(fake.fileTransport).fetchFanMedia(
        CONVERSATION,
        { platform: 'reveal', id: 'no_such_message' },
        mediaRef(),
        { path: join(dir, 'none') },
      ),
    ).rejects.toMatchObject({ code: 'not_found' });
  });
});
