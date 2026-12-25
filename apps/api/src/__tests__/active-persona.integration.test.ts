import { readFileSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  CreatorIdSchema,
  newId,
  PersonaSchema,
  asPersonaV2,
  PlatformAccountIdSchema,
  type CreatorId,
  type Persona,
} from '@impera/contracts';
import { and, eq, schema } from '@impera/db';
import { createTestDb, type TestDb } from '@impera/db/testing';
import type { BrainInput, Brief, HealthReport, LlmGateway, VoiceInput } from '@impera/llm';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { parse } from 'yaml';

import { createApp, type App } from '../composition-root';
import { createLogger } from '../logger';
import {
  activePersonaForModels,
  createAlertTester,
  createJsonlCalibrationStore,
  guardSettingsOf,
  languagesOf,
  startDraftComposer,
  voiceExamples,
  type ActivePersonaSource,
  type CalibrationRecord,
} from '../modules/agent';
import { createDbVoiceExampleBank, createPlaygroundSession } from '../modules/playground';

import { testConfig } from './support/config';
import { entrustEveryone } from './support/persona';

/** The fictional demo persona of the repository (ADR 0010: never a real one in a test). */
const DEMO: Persona = PersonaSchema.parse(
  parse(
    readFileSync(fileURLToPath(new URL('../../../../personas/demo/v0.2.0.yaml', import.meta.url)), 'utf8'),
  ),
);

/** Two versions told apart by their first name: invented, as every name here. */
const version = (number: string, firstName: string): Persona => ({
  ...DEMO,
  meta: { ...DEMO.meta, version: number },
  details: { ...DEMO.details, first_name: firstName },
});

const NO_LOG = { info: () => undefined, warn: () => undefined };

const BRIEF: Brief = {
  intent: 'small_talk',
  sentiment: 'positive',
  factsProposed: [],
  kycMissing: [],
  risks: [],
  action: 'reply',
  replyBrief: 'Lui demander sa journée.',
  toneHints: [],
};
const META = {
  provider: 'xai',
  model: 'grok-4.7',
  isFallback: false,
  latencyMs: 1,
  promptHash: 'h',
} as const;

function health(): HealthReport {
  const role = (name: 'brain' | 'voice') => ({
    role: name,
    state: 'ok' as const,
    active: { provider: 'xai' as const, model: 'grok-4.7', label: 'Grok 4.7' },
    hasKey: true,
    isOnFallback: false,
    callsLastHour: 0,
    errorRateLastHour: 0,
    costTodayUsd: 0,
  });
  return {
    state: 'ok',
    at: new Date(),
    roles: [role('brain'), role('voice')],
    providers: [],
    costTodayUsd: 0,
    budget: { day: '2026-10-29', spentEur: 0, capEur: 20, alertAtEur: 16, state: 'ok' },
    trendWatchBudget: { day: '2026-10-29', spentEur: 0, capEur: 1, alertAtEur: 0.8, state: 'ok' },
  };
}

/** A gateway that answers the brain and the voice, and keeps what they read. */
function recordingGateway() {
  const brain: BrainInput[] = [];
  const voice: VoiceInput[] = [];
  const gateway: LlmGateway = {
    sense: () => Promise.reject(new Error('not used')),
    transcribe: () => Promise.reject(new Error('not used')),
    describeTrendCaptures: () => Promise.reject(new Error('not used')),
    describeDrop: () => Promise.reject(new Error('not used')),
    channelPost: () => Promise.reject(new Error('not used')),
    instagramComment: () => Promise.reject(new Error('not used')),
    proposeCaptions: () => Promise.reject(new Error('not used')),
    writeRelease: () => Promise.reject(new Error('not used')),
    writeScriptTexts: () => Promise.reject(new Error('not used')),
    summarizeScript: () => Promise.reject(new Error('not used')),
    identifyScript: () => Promise.reject(new Error('not used')),
    readCard: () => Promise.reject(new Error('not used')),
    confirmGuards: () => Promise.reject(new Error('not used')),
    writeMemory: () => Promise.reject(new Error('not used')),
    promptHashes: { creatorDrop: 'drop-v1', scriptSummary: 'summary-v1', scriptIdentity: 'identity-v1' },
    brain: (input) => {
      brain.push(input);
      return Promise.resolve({ ok: true, value: { output: BRIEF, meta: META } });
    },
    voice: (input) => {
      voice.push(input);
      return Promise.resolve({ ok: true, value: { output: { bubbles: ['Coucou toi'] }, meta: META } });
    },
    health,
    judge: () => Promise.reject(new Error('not used')),
    testConnection: () => Promise.reject(new Error('not used')),
  };
  return { gateway, brain, voice };
}

/** A Playground rating corrected into a voice example, as the training screen keeps it. */
function correctedOnTheDemo(text: string): CalibrationRecord {
  const at = new Date('2026-10-28T21:30:00Z');
  return {
    id: 'rating-1',
    sessionId: 'playground-1',
    at: at.toISOString(),
    version: { voicePrompt: '1.4.0', voiceModel: 'grok-4.7' },
    verdict: { kind: 'corrected', text },
    destination: 'voice_example',
    fanMessage: 'Salut toi',
    bubbles: ['Coucou toi'],
    moment: {
      history: [{ from: 'fan', text: 'Salut toi' }],
      fanNotes: '',
      situation: { now: at, timeZone: 'Europe/Paris', relationshipStartedAt: at, spentCents: 0 },
    },
  };
}

describe('the agent writes with her active persona version (recette G4, M13; ADR 0010, 0022)', () => {
  let test: TestDb;
  let app: App;
  let anna: CreatorId;
  let bea: CreatorId;
  let activePersona: ActivePersonaSource;

  beforeAll(async () => {
    test = await createTestDb(inject('pgSuperuserUrl'));
    const config = testConfig({ DATABASE_URL: test.appUrl, DATABASE_SERVICE_URL: test.serviceUrl });
    app = await createApp(config, createLogger(config));
    anna = (await app.modules.persona.creators.create({ displayName: 'Anna' })).id;
    bea = (await app.modules.persona.creators.create({ displayName: 'Bea' })).id;
    await entrustEveryone(app, anna);
    await entrustEveryone(app, bea);
    const { versions } = app.modules.persona;
    // Anna: a first version activated, then a second one activated over it.
    await versions.load(anna, version('0.1.0', 'Ancienne'), { sourcePath: 'test', activate: true });
    await versions.load(anna, version('0.2.0', 'Nouvelle'), { sourcePath: 'test', activate: true });
    // Bea: a version stored and never activated.
    await versions.load(bea, version('0.1.0', 'Jamais'), { sourcePath: 'test', activate: false });
    // As the composition root wires it.
    activePersona = (creatorId) => versions.active(CreatorIdSchema.parse(creatorId));
  });

  afterAll(async () => {
    await app.shutdown();
    await test.close();
  });

  it('gives her only active version through the persona port, none to a creator without one', async () => {
    const active = await app.modules.persona.versions.active(anna);
    expect(active).toMatchObject({ version: '0.2.0', creatorName: 'Anna' });
    expect(active === null ? null : asPersonaV2(active.persona).sheet.identity.nickname).toBe('Nouvelle');
    expect(await app.modules.persona.versions.active(bea)).toBeNull();
  });

  it('writes the prompts with the second version, the active one, and nothing for a creator without one', async () => {
    const { gateway, brain, voice } = recordingGateway();
    const composer = startDraftComposer({
      gateway,
      activePersona,
      timeZoneOf: () => Promise.resolve('Europe/Paris'),
    });
    const input = (creatorId: CreatorId) => ({
      creatorId,
      conversationId: 'conversation-1',
      fanId: 'fan-1',
      draftId: 'draft-1',
      correlationId: 'correlation-1',
      now: new Date('2026-10-29T10:00:00Z'),
      history: [{ direction: 'inbound' as const, text: 'Salut', at: new Date('2026-10-29T09:59:00Z') }],
      fan: { notes: [], spentMinor: 0, firstMessageAt: new Date('2026-10-29T09:59:00Z') },
    });

    expect(await composer.compose(input(anna))).toMatchObject({ kind: 'draft', bubbles: ['Coucou toi'] });
    expect(brain[0]?.creatorName).toBe('Nouvelle');
    expect(brain[0]?.personaSheet).toContain('Nouvelle');
    expect(brain[0]?.personaSheet).not.toContain('Ancienne');
    expect(voice[0]?.creatorName).toBe('Nouvelle');

    expect(await composer.compose(input(bea))).toEqual({
      kind: 'held',
      reason: 'handoff',
      cause: 'persona_inactive',
      detail: ['persona_inactive'],
      costUsd: 0,
    });
    expect(brain).toHaveLength(1);
  });

  it('keeps the Playground’s corrected answers out of her sheet: they were written on its fictional persona', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'impera-training-'));
    try {
      const store = createJsonlCalibrationStore(join(dir, 'ratings.jsonl'));
      await store.append(correctedOnTheDemo('Okidoki, réponse corrigée sur la persona fictive'));
      const { gateway, brain, voice } = recordingGateway();

      // The Playground gives them back to its voice, on its persona.
      const demo = await activePersonaForModels(activePersona, anna, new Date());
      if (demo === null) throw new Error('Anna has an active version');
      // Never as hers: a correction of the fictional persona carries no version of hers (recette AGE-07).
      const records = await store.list();
      expect(
        voiceExamples(records, {
          creatorId: anna,
          personaVersionId: 'her-active-version',
          guardSettings: guardSettingsOf(demo),
        }),
      ).toEqual([]);
      const examples = records.flatMap((r) =>
        r.verdict.kind === 'corrected' ? [{ id: r.id, text: r.verdict.text }] : [],
      );
      await createPlaygroundSession({
        gateway,
        creatorName: demo.creatorName,
        personaSheet: demo.personaSheet,
        guardSettings: guardSettingsOf(demo),
        voiceExamples: examples,
        languages: languagesOf(demo),
      }).handleFanMessage('Salut');
      expect(voice[0]?.personaSheet).toContain('Okidoki, réponse corrigée sur la persona fictive');

      // Her drafts read her version as it is, her own sample replies only.
      await startDraftComposer({
        gateway,
        activePersona,
        timeZoneOf: () => Promise.resolve('Europe/Paris'),
      }).compose({
        creatorId: anna,
        conversationId: 'conversation-2',
        fanId: 'fan-2',
        draftId: 'draft-2',
        correlationId: 'correlation-2',
        now: new Date('2026-10-29T10:00:00Z'),
        history: [{ direction: 'inbound', text: 'Salut', at: new Date('2026-10-29T09:59:00Z') }],
        fan: { notes: [], spentMinor: 0, firstMessageAt: new Date('2026-10-29T09:59:00Z') },
      });
      expect(brain.at(-1)?.personaSheet).not.toContain('réponse corrigée');
      expect(voice.at(-1)?.personaSheet).not.toContain('réponse corrigée');
      expect(voice.at(-1)?.personaSheet).toBe(demo.personaSheet);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('writes with her bank of examples, as the Playground chooses them, and names them on the voice call (ADR 0102)', async () => {
    const her = await activePersonaForModels(activePersona, anna, new Date());
    if (her?.versionId === undefined) throw new Error('Anna has an active version');
    const example = (text: string, minutes: number, state: 'active' | 'withdrawn') => {
      const ratedAt = new Date(Date.UTC(2026, 9, 28, 21, minutes));
      return {
        id: newId(CreatorIdSchema),
        creatorId: anna,
        source: 'playground',
        sessionId: 'playground-bank',
        ratedAt,
        voicePrompt: '1.4.0',
        voiceModel: 'grok-4.7',
        verdictKind: 'corrected',
        verdict: { kind: 'corrected', text },
        destination: 'voice_example',
        fanMessage: 'Salut toi',
        bubbles: ['Bonjour'],
        moment: { history: [], fanNotes: '' },
        personaVersionId: her.versionId,
        exampleState: state,
        exampleStateAt: ratedAt,
      };
    };
    const kept = example('Coucou toi, exemple gardé', 1, 'active');
    const newest = example('Hey toi, exemple le plus récent', 3, 'active');
    await test.admin.db
      .insert(schema.calibrationRatings)
      .values([
        kept,
        newest,
        example('Exemple retiré par le propriétaire', 2, 'withdrawn'),
        example('Je suis une IA, exemple que la garde arrête', 4, 'active'),
      ]);
    const { gateway, brain, voice } = recordingGateway();

    await startDraftComposer({
      gateway,
      activePersona,
      timeZoneOf: () => Promise.resolve('Europe/Paris'),
      voiceExamplesOf: createDbVoiceExampleBank(test.app.db),
    }).compose({
      creatorId: anna,
      conversationId: 'conversation-3',
      fanId: 'fan-3',
      draftId: 'draft-3',
      correlationId: 'correlation-3',
      now: new Date('2026-10-29T10:00:00Z'),
      history: [{ direction: 'inbound', text: 'Salut', at: new Date('2026-10-29T09:59:00Z') }],
      fan: { notes: [], spentMinor: 0, firstMessageAt: new Date('2026-10-29T09:59:00Z') },
    });

    const sheet = voice.at(-1)?.personaSheet ?? '';
    expect(sheet).toContain('Coucou toi, exemple gardé');
    expect(sheet.indexOf('Hey toi')).toBeLessThan(sheet.indexOf('Coucou toi, exemple gardé'));
    expect(sheet).not.toContain('Exemple retiré');
    expect(sheet).not.toContain('Je suis une IA');
    expect(voice.at(-1)?.trace?.voiceExampleIds).toEqual([newest.id, kept.id]);
    expect(brain.at(-1)?.trace?.voiceExampleIds).toBeUndefined();

    // Her bank unreadable: she writes from her sheet alone, and it is said.
    const unread: string[] = [];
    await startDraftComposer({
      gateway,
      activePersona,
      timeZoneOf: () => Promise.resolve('Europe/Paris'),
      voiceExamplesOf: () => Promise.reject(new Error('down')),
      onExamplesUnread: (event) => unread.push(event.creatorId),
    }).compose({
      creatorId: anna,
      conversationId: 'conversation-4',
      fanId: 'fan-4',
      draftId: 'draft-4',
      correlationId: 'correlation-4',
      now: new Date('2026-10-29T10:00:00Z'),
      history: [{ direction: 'inbound', text: 'Salut', at: new Date('2026-10-29T09:59:00Z') }],
      fan: { notes: [], spentMinor: 0, firstMessageAt: new Date('2026-10-29T09:59:00Z') },
    });
    expect(voice.at(-1)?.personaSheet).toBe(her.personaSheet);
    expect(unread).toEqual([anna]);
  });

  it('« Tester » reads the phrase with the active version of the creator it names', async () => {
    const { gateway, brain } = recordingGateway();
    const tester = createAlertTester({
      gateway,
      personaOf: (creatorId) => activePersonaForModels(activePersona, creatorId, new Date()),
    });
    const alert = { phrase: 'Il demande une vidéo rien que pour lui', keywords: ['vidéo perso'] };

    await tester.test({ creatorId: anna, alert, message: 'Tu me fais une vidéo ?' });
    expect(brain[0]?.creatorName).toBe('Nouvelle');
    expect(brain[0]?.personaSheet).not.toContain('Ancienne');

    const none = await tester.test({ creatorId: bea, alert, message: 'une vidéo perso ?' });
    expect(none).toMatchObject({ keywords: ['vidéo perso'], phraseMatched: null });
    expect(none.reason).toContain('pas de persona active');
    expect(brain).toHaveLength(1);
  });

  it('hands his message to a human when she has no active version, through the app’s own composer', async () => {
    const platformAccountId = newId(PlatformAccountIdSchema);
    await test.admin.db.insert(schema.platformAccounts).values({
      id: platformAccountId,
      creatorId: bea,
      platform: 'reveal',
      handle: 'test-active-persona',
      sessionState: 'valid',
    });
    const { conversationId } = await app.modules.conversations.ingestMessage({
      creatorId: bea,
      platformAccountId,
      platformConversationId: 'c-julien',
      platformFanId: 'f-julien',
      fanDisplayName: 'Julien',
      message: {
        ref: { platform: 'reveal', id: 'm-julien' },
        conversationRef: { platform: 'reveal', id: 'c-julien' },
        direction: 'inbound',
        text: 'Salut',
        media: [],
        priceMinor: null,
        currency: null,
        isPaid: false,
        createdAt: new Date().toISOString(),
      },
      correlationId: 'seed',
    });
    await app.modules.conversations.jobs.respond(
      { creatorId: bea, conversationId, correlationId: 'g4' },
      NO_LOG,
    );

    const handoffs = await test.admin.db
      .select({ payload: schema.domainEvents.payload })
      .from(schema.domainEvents)
      .where(and(eq(schema.domainEvents.creatorId, bea), eq(schema.domainEvents.type, 'handoff_requested')));
    expect(handoffs).toHaveLength(1);
    expect(handoffs[0]?.payload).toMatchObject({ conversationId, cause: 'persona_inactive' });
    expect(JSON.stringify(handoffs[0]?.payload)).toContain('persona_inactive');
  });
});
