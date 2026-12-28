import { randomBytes } from 'node:crypto';

import {
  MediaAssetIdSchema,
  newId,
  PreparedScriptIdSchema,
  type ConversationId,
  type PreparedScriptContent,
} from '@impera/contracts';
import { and, eq, schema, sql } from '@impera/db';
import type { Brief } from '@impera/llm';
import { afterEach, describe, expect, it } from 'vitest';
import { z } from 'zod';

import { revealApiConnectors } from '../../modules/connectors';
import { createAgentScriptSource, createLastOfferAt, createLastPurchaseAt } from '../../wiring/agent-scripts';
import { createFakeReveal, type FakeReveal } from '../fake-reveal/server';
import { startJourney, type Journey } from '../support/agent-journey';
import { BRIEF } from '../support/llm';
import { DEMO_PERSONA } from '../support/persona';

const SESSION_KEYS = `v1:${randomBytes(32).toString('base64')}`;
const NO_LOG = { info: (): undefined => undefined, warn: (): undefined => undefined };
const THREAD = 'conv_01';
const FAN = 'fan_01';
const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
/** FakeReveal's `staircase` world: her long script, then a short one (invented prices, in cents). */
const LONG = 'sequence_long';
const NEXT = 'sequence_next';
const step = (n: number) => `${LONG}_${String(n)}`;
const PAID = { first: 700, second: 1_100 } as const;

/** The demo persona, with a script launch any hot fan reaches at once. */
const SELLING = {
  ...DEMO_PERSONA,
  strategies: {
    ...DEMO_PERSONA.strategies,
    kyc: { ...DEMO_PERSONA.strategies.kyc, min_hours_before_following: 0 },
    sexualization: { ...DEMO_PERSONA.strategies.sexualization, initiate_after_hours: 0 },
    script_launch: { ...DEMO_PERSONA.strategies.script_launch, cooldown_hours: 12, min_desire: 50 },
  },
};

/** He is alone, free and hot, and the brain picks the first script it is shown. */
const HOT: Brief = {
  ...BRIEF,
  intent: 'sexting',
  sentiment: 'aroused',
  action: 'offer',
  replyBrief: 'Jouer la suite avec lui.',
  scriptPick: 's1',
  desireSignals: ['alone', 'free_now', 'states_desire', 'explicit_language', 'steers_to_intimate'],
};
const CAME: Brief = { ...HOT, action: 'reply', scriptPick: undefined, desireSignals: ['just_came'] };

/** The script of ours whose copy the platform lists: the same name, prices and media (ADR 0112 § 23). */
function preparedOf(fake: FakeReveal, sequenceId: string): PreparedScriptContent {
  const { sequences, scripts } = fake.state();
  const sequence = sequences.find((each) => each.id === sequenceId);
  if (sequence === undefined) throw new Error('no such sequence');
  return {
    name: sequence.name,
    description: 'Un soir de pluie inventé.',
    moment: 'both',
    steps: sequence.scriptIds.map((scriptId) => {
      const native = scripts.find((each) => each.id === scriptId);
      return {
        key: newId(z.uuid()),
        rhythm: 0,
        branches: [
          {
            key: newId(z.uuid()),
            condition: null,
            teaser: 'Accroche inventée',
            offerText: native?.content ?? '',
            media: (native?.mediaIds ?? []).map((ref) => ({ ref })),
            afterMedia: { justAfter: '', unread: '', readNotBought: '' },
            priceMinor: native?.priceCents ?? 0,
            currency: 'EUR',
          },
        ],
      };
    }),
  };
}

/**
 * A whole script sold by the agent, on the path of production: her scripts imported from FakeReveal and recognised as
 * the copies of ours, her catalogue and his history read by the agent's own source, the step decided by code, approved
 * by a human, sent by the real connector, and his purchase known only from the platform. Then what breaks on the way.
 */
describe('a staircase script sold from end to end', () => {
  let journey: Journey;
  let fake: FakeReveal;
  let id: ConversationId;
  let said = 0;

  /** Every clock at the same instant: FakeReveal follows the journey's. */
  const follow = async (): Promise<void> => {
    const advanceMs = Math.max(0, journey.clock.now().getTime() - fake.now().getTime());
    await fake.app.inject({ method: 'POST', url: '/__clock', payload: { advanceMs } });
  };
  const wait = async (ms: number): Promise<void> => {
    journey.clock.advance(ms);
    await follow();
  };
  const scenario = async (event: object): Promise<void> => {
    const response = await fake.app.inject({
      method: 'POST',
      url: '/__scenario',
      payload: { events: [event] },
    });
    expect(response.statusCode, response.body).toBe(200);
  };
  const importScripts = () =>
    journey.app.modules.scripts.jobs.importPlatformScripts(
      { creatorId: journey.creatorId, platformAccountId: journey.accountId, correlationId: 'test' },
      journey.clock.now(),
    );

  /** What Reveal holds of her scripts, in order: the step, its price, its media. */
  const onReveal = () =>
    fake
      .state()
      .messages.filter((message) => message.scriptId !== null)
      .map((message) => [message.scriptId, message.bundle?.priceCents, message.bundle?.mediaIds]);
  const bought = (scriptId: string) => {
    const message = fake.state().messages.find((each) => each.scriptId === scriptId);
    if (message === undefined) throw new Error(`${scriptId} is not on Reveal`);
    return scenario({ type: 'purchase', messageId: message.id });
  };
  const runs = async () =>
    journey.test.admin.db
      .select({ scriptRef: schema.scriptRuns.scriptRef, status: schema.scriptRuns.status })
      .from(schema.scriptRuns)
      .where(eq(schema.scriptRuns.conversationId, id))
      .orderBy(schema.scriptRuns.startedAt);

  /** His message, her draft; the draft as it is, not sent. */
  async function drafted(text: string, brief: Brief = HOT) {
    said += 1;
    journey.models({ brief, voice: { bubbles: [`Réponse inventée numéro ${String(said)}`] } });
    await wait(2 * MINUTE);
    id = await journey.fanWrites(THREAD, text, FAN);
    if (said === 1) {
      const { fanId } = await journey.state(id);
      const confirmed = await journey.asOwner(
        'PUT',
        `/v1/fans/${fanId}/flags?creatorId=${journey.creatorId}`,
        { flag: 'ageConfirmedAt', set: true },
      );
      expect(confirmed.statusCode, confirmed.body).toBe(200);
    }
    const before = (await journey.drafts(id)).length;
    await journey.respond(id);
    await follow();
    const draft = (await journey.drafts(id))[before];
    if (draft === undefined)
      throw new Error(`no draft: ${JSON.stringify((await journey.journal(id)).slice(-3))}`);
    return draft;
  }
  /** His message answered and her answer sent, once approved. */
  async function answered(text: string, brief: Brief = HOT) {
    const draft = await drafted(text, brief);
    await journey.approve(id, draft.id);
    await journey.send(id, draft.id);
    return draft;
  }
  const statusOf = async (draftId: string) =>
    (await journey.drafts(id)).find((draft) => draft.id === draftId)?.status;

  async function open(): Promise<void> {
    said = 0;
    fake = createFakeReveal({ fixture: 'staircase' });
    journey = await startJourney({
      start: fake.now(),
      persona: SELLING,
      handle: 'creatrice_test',
      config: { SESSION_ENCRYPTION_KEYS: SESSION_KEYS },
      appOptions: {
        connectorsClock: () => fake.now(),
        connectorRegistry: {
          reveal: revealApiConnectors({
            fetch: fake.fetch,
            baseUrl: 'https://reveal.test',
            now: () => fake.now(),
          }),
        },
      },
      sender: (app) => app.modules.connectors.outboundSender,
      sales: (app) => {
        const deps = {
          scripts: app.modules.scripts.forJobs,
          reads: app.modules.connectors.platformReads,
          fans: app.modules.fans,
        };
        return {
          scripts: createAgentScriptSource(deps),
          lastOfferAt: createLastOfferAt(deps),
          lastPurchaseAt: createLastPurchaseAt(deps),
        };
      },
    });
    const { db } = journey.test.admin;
    await journey.app.modules.connectors.sessions.store({
      platformAccountId: journey.accountId,
      session: JSON.stringify({
        v: 1,
        bearer: fake.authorization.slice('Bearer '.length),
        userId: fake.userId,
        modelId: fake.modelId,
        userAgent: 'Mozilla/5.0 (test)',
        capturedAt: '2026-10-01T00:00:00.000Z',
      }),
      correlationId: 'test',
      userId: null,
    });
    await db
      .update(schema.platformAccounts)
      .set({ connectorConfig: { writes: true } })
      .where(eq(schema.platformAccounts.id, journey.accountId));

    // Her vault: listed by its sync, ticked for the CRM, every media described and validated.
    await journey.app.modules.connectors.jobs.vaultSync(
      { creatorId: journey.creatorId, platformAccountId: journey.accountId, correlationId: 'test' },
      NO_LOG,
    );
    await journey.asOwner('GET', '/v1/creators');
    const [owner] = await db.select({ id: schema.user.id }).from(schema.user);
    if (owner === undefined) throw new Error('no owner');
    await db.execute(sql`
      insert into vault_import_choices (id, creator_id, platform_account_id, scope, folder_ref, imported, chosen_by)
      select gen_random_uuid(), r.creator_id, r.platform_account_id, 'folder', r.folder_ref, true, ${owner.id}
        from (select distinct creator_id, platform_account_id, folder_ref from media_platform_refs) r`);
    for (const { ref, kind } of await db
      .select({ ref: schema.mediaPlatformRefs.platformMediaId, kind: schema.mediaPlatformRefs.kind })
      .from(schema.mediaPlatformRefs)) {
      if (kind === 'audio') continue;
      const asset = newId(MediaAssetIdSchema);
      await db.insert(schema.mediaAssets).values({
        id: asset,
        creatorId: journey.creatorId,
        kind,
        origin: 'creator',
        storageKey: `test/${asset}`,
        mime: kind === 'image' ? 'image/jpeg' : 'video/mp4',
        bytes: 1_000,
        sha256: asset,
      });
      await db.insert(schema.mediaDescriptions).values({
        id: newId(z.uuid()),
        creatorId: journey.creatorId,
        mediaAssetId: asset,
        vocabularyVersion: '1',
        content: { detailed: `Média inventé ${ref}.` },
        model: 'test',
        promptHash: 'test',
        validatedBy: owner.id,
        validatedAt: new Date(),
      });
      await db
        .update(schema.mediaPlatformRefs)
        .set({ mediaAssetId: asset })
        .where(
          and(
            eq(schema.mediaPlatformRefs.platformAccountId, journey.accountId),
            eq(schema.mediaPlatformRefs.platformMediaId, ref),
          ),
        );
    }

    // Our two scripts « prêt à copier », then the import that finds their copies on the platform.
    const base = `/v1/creators/${journey.creatorId}/prepared-scripts`;
    for (const sequenceId of [LONG, NEXT]) {
      const preparedId = newId(PreparedScriptIdSchema);
      const created = await journey.asOwner('POST', base, {
        id: preparedId,
        platformAccountId: journey.accountId,
        content: preparedOf(fake, sequenceId),
      });
      expect(created.statusCode, created.body).toBe(201);
      const ready = await journey.asOwner('POST', `${base}/${preparedId}/ready`, { basedOnRevision: 1 });
      expect(ready.statusCode, ready.body).toBe(200);
    }
    expect(await importScripts()).toMatchObject({ outcome: 'imported', added: 2, recognised: 2 });
  }

  afterEach(async () => {
    await journey.close();
    await fake.app.close();
  });

  /** The offered step, then the first paid one, on Reveal. */
  async function upToFirstPaid(): Promise<void> {
    await answered('je suis seul chez moi, j’ai trop envie de toi');
    await answered('t’es trop belle, continue');
    expect(onReveal()).toEqual([
      [step(1), 0, ['media_01']],
      [step(2), PAID.first, ['media_02']],
    ]);
  }

  it('climbs the whole script, each step once at its price, thanks him at the end, and sells another another day', async () => {
    await open();
    await upToFirstPaid();

    // Not bought: she waits, no step goes, though he answers it.
    await answered('ça a l’air chaud', { ...HOT, scriptReply: 'answers_step' });
    expect(onReveal()).toHaveLength(2);

    // Reveal says he paid: the two offered steps, one per message of his, then the dearer one.
    await bought(step(2));
    await answered('wow');
    expect(onReveal().at(-1)).toEqual([step(3), 0, ['media_03']]);
    await answered('j’adore');
    expect(onReveal().at(-1)).toEqual([step(4), 0, ['media_04']]);
    await answered('t’es incroyable');
    expect(onReveal().at(-1)).toEqual([step(5), PAID.second, ['media_05']]);

    // He buys the last one and says he came: her thanks go, offered, and nothing is sold.
    await bought(step(5));
    await answered('j’ai joui', CAME);
    expect(onReveal().at(-1)).toEqual([step(6), 0, ['media_06']]);
    await answered('c’était dingue merci', { ...HOT, scriptPick: undefined, desireSignals: [] });
    expect(await runs()).toEqual([{ scriptRef: LONG, status: 'bought_out' }]);
    // The same evening, he asks for more: nothing goes.
    await answered('encore');
    expect(onReveal().map(([scriptId]) => scriptId)).toEqual([1, 2, 3, 4, 5, 6].map(step));

    // Days later he comes back hot: her other script opens.
    await wait(4 * DAY);
    await answered('je suis seul ce soir, j’ai envie de toi');
    expect(onReveal().at(-1)).toEqual([`${NEXT}_1`, 0, ['media_08']]);
    expect(await runs()).toEqual([
      { scriptRef: LONG, status: 'bought_out' },
      { scriptRef: NEXT, status: 'open' },
    ]);
  });

  it('never sends a step twice when Reveal took it and its answer was lost', async () => {
    await open();
    await upToFirstPaid();
    await bought(step(2));
    const draft = await drafted('wow');
    await journey.approve(id, draft.id);
    await scenario({ type: 'send_answer_lost', times: 2 });
    for (const attempt of [1, 2, 3]) await journey.send(id, draft.id, attempt).catch(() => undefined);
    expect(await statusOf(draft.id)).toBe('sent');
    expect(onReveal().filter(([scriptId]) => scriptId === step(3))).toHaveLength(1);
    expect(fake.state().messages.filter((each) => each.content === draft.bubbles[0])).toHaveLength(1);
  });

  it.each([
    ['a price changed', { priceCents: PAID.first + 200 }],
    ['a media taken out', { priceCents: PAID.first, mediaIds: [] }],
    ['a reduced price', { priceCents: PAID.first, discount: { priceCents: PAID.first - 200, minutes: 60 } }],
  ])('sends nothing on %s on Reveal since her draft, and stops offering the script', async (_, change) => {
    await open();
    await answered('je suis seul chez moi, j’ai trop envie de toi');
    const draft = await drafted('t’es trop belle, continue');
    expect(draft.policyTrace).toMatchObject({ scriptStep: { stepRef: step(2), priceMinor: PAID.first } });
    await scenario({ type: 'script_changed', scriptId: step(2), ...change });
    await journey.approve(id, draft.id);
    await journey.send(id, draft.id);
    expect(await statusOf(draft.id)).toBe('failed');
    expect((await journey.state(id)).state).toBe('error');
    expect(onReveal().map(([scriptId]) => scriptId)).toEqual([step(1)]);

    // Once the import read the change, the script is no longer hers to play: she answers, and offers nothing.
    await importScripts();
    const next = await drafted('t’es là ?');
    expect(next.policyTrace).not.toHaveProperty('scriptStep');

    // It never comes back: another day, he is free for her other script.
    await journey.approve(id, next.id);
    await journey.send(id, next.id);
    await wait(4 * DAY);
    await answered('je suis seul ce soir, j’ai envie de toi');
    if (onReveal().length === 1) await answered('tu me manques trop');
    expect(onReveal().at(-1)).toEqual([`${NEXT}_1`, 0, ['media_08']]);
  });

  it('fails a step Reveal refuses to take, tells the team, and offers it again at his next message', async () => {
    await open();
    await answered('je suis seul chez moi, j’ai trop envie de toi');
    const draft = await drafted('t’es trop belle, continue');
    await journey.approve(id, draft.id);
    await scenario({ type: 'script_send_unavailable', active: true });
    for (const attempt of [1, 2, 3, 4, 5]) await journey.send(id, draft.id, attempt).catch(() => undefined);
    expect(await statusOf(draft.id)).toBe('failed');
    expect((await journey.state(id)).state).toBe('error');
    expect(onReveal()).toHaveLength(1);

    await scenario({ type: 'script_send_unavailable', active: false });
    await answered('t’es là ?');
    expect(onReveal().at(-1)).toEqual([step(2), PAID.first, ['media_02']]);
    expect(onReveal()).toHaveLength(2);
  });

  it('hands off without sending anything when even the conversation cannot be read', async () => {
    await open();
    await answered('je suis seul chez moi, j’ai trop envie de toi');
    const draft = await drafted('t’es trop belle, continue');
    await journey.approve(id, draft.id);
    const before = fake.state().messages.length;
    await scenario({ type: 'server_error', times: 200, status: 503 });
    await expect(journey.send(id, draft.id, 1)).rejects.toThrow();
    await journey.send(id, draft.id, 2);
    expect(await statusOf(draft.id)).toBe('expired');
    expect((await journey.state(id)).state).toBe('human');
    expect(fake.state().messages).toHaveLength(before);
    expect(onReveal()).toHaveLength(1);
  });
});
