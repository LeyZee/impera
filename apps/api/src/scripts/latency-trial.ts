/** One-off paid trial (Charles, 23/12/2026, 3 € at most): Grok's priority tier, Mistral thinking less. Not merged. */
import { AsyncLocalStorage } from 'node:async_hooks';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  createInMemoryCallLog,
  createLlmGateway,
  createModelResolver,
  DEFAULT_LLM_CONFIG,
  readProviderCredentials,
  type ConversationTurn,
  type LlmConfig,
  type LlmGateway,
  type VoiceInput,
} from '@impera/llm';
import { z } from 'zod';

import {
  composeTurn,
  guardSettingsOf,
  languagesOf,
  measureDesire,
  readPersonaFile,
} from '../modules/agent/index';

import { readScenario } from './evals/scenario';
import { scenarioFlags, scenarioMoment, scenarioNow } from './evals/situation';

const ROOT = fileURLToPath(new URL('../../../../', import.meta.url));
const today = '2026-11-06';
const NAMES = [
  'small-talk-evening',
  'compliment-first-message',
  'kyc-quiet-fan',
  'her-day',
  'memory-callback',
  'objection-too-expensive',
  'passe-25-mauvaise-journee',
  'compliment-shy',
];
const ROUNDS = 2;
const credentials = readProviderCredentials(process.env);
const persona = readPersonaFile(
  readFileSync(resolve(ROOT, 'personas/demo/v0.8.0.yaml'), 'utf8'),
  'Elena',
  today,
);

interface Call {
  arm: string;
  role: string;
  ms: number;
  out: number;
  reasoning: number;
  cached: number;
  input: number;
  tier: string;
  failed: string;
}
const calls: Call[] = [];
const roles = DEFAULT_LLM_CONFIG.roles;
const bare = (role: typeof roles.voice) => ({
  ...role,
  fallback: undefined,
  hedgeAfterMs: undefined,
  timeoutMs: 90_000,
});
const grokConfig: LlmConfig = {
  ...DEFAULT_LLM_CONFIG,
  maxTransientRetries: 0,
  roles: { ...roles, brain: bare(roles.brain), voice: bare(roles.voice) },
};
const mistralConfig: LlmConfig = {
  ...grokConfig,
  roles: {
    ...grokConfig.roles,
    voice: {
      provider: 'mistral',
      model: 'mistral-large-4',
      temperature: roles.voice.temperature,
      maxOutputTokens: 8_000,
      timeoutMs: 120_000,
    },
  },
};

const Body = z.record(z.string(), z.unknown());
const count = z.number().nullish();
const Answer = z.object({
  service_tier: z.string().nullish(),
  usage: z
    .object({
      input_tokens: count,
      prompt_tokens: count,
      output_tokens: count,
      completion_tokens: count,
      input_tokens_details: z.object({ cached_tokens: count }).nullish(),
      output_tokens_details: z.object({ reasoning_tokens: count }).nullish(),
    })
    .nullish(),
});
const resolveModel = createModelResolver(credentials);
const armOf = new AsyncLocalStorage<string>();
/** What each arm adds to the provider's request; the rest is what the gateway sends in production. */
const ADDED: Record<string, Record<string, string>> = {
  priority: { service_tier: 'priority' },
  'mistral-high': { reasoning_effort: 'high' },
  'mistral-low': { reasoning_effort: 'low' },
  'mistral-style': { reasoning_effort: 'low' },
};
const plainFetch = globalThis.fetch;
globalThis.fetch = async (url, init) => {
  const arm = armOf.getStore();
  if (arm === undefined || typeof init?.body !== 'string') return plainFetch(url, init);
  const sent = Body.parse(JSON.parse(init.body));
  const role = init.body.includes('"brain-') ? 'brain' : 'voice';
  const at = performance.now();
  const none = { arm, role, out: 0, reasoning: 0, cached: 0, input: 0, tier: '-' };
  try {
    const response = await plainFetch(url, { ...init, body: JSON.stringify({ ...sent, ...ADDED[arm] }) });
    const text = await response.clone().text();
    const ms = performance.now() - at;
    if (!response.ok) {
      calls.push({ ...none, ms, failed: `${String(response.status)} ${text.slice(0, 200)}` });
      return response;
    }
    const { usage, service_tier: tier } = Answer.parse(JSON.parse(text));
    calls.push({
      ...none,
      ms,
      input: usage?.input_tokens ?? usage?.prompt_tokens ?? 0,
      out: usage?.output_tokens ?? usage?.completion_tokens ?? 0,
      reasoning: usage?.output_tokens_details?.reasoning_tokens ?? 0,
      cached: usage?.input_tokens_details?.cached_tokens ?? 0,
      tier: tier ?? '-',
      failed: '',
    });
    return response;
  } catch (error) {
    calls.push({ ...none, ms: performance.now() - at, failed: error instanceof Error ? error.message : '?' });
    throw error;
  }
};

const logs: Record<string, ReturnType<typeof createInMemoryCallLog>> = {};
/** Each arm stops at its own cap; the priority tier is billed twice what the journal counts. */
function gatewayOf(arm: string, config: LlmConfig, capEur: number): LlmGateway {
  const log = (logs[arm] = createInMemoryCallLog());
  return createLlmGateway({ config, credentials, log, resolveModel, dailyCapEur: () => capEur });
}

const normal = gatewayOf('normal', grokConfig, 0.7);
const priority = gatewayOf('priority', grokConfig, 0.7);
const mistralHigh = gatewayOf('mistral-high', mistralConfig, 0.2);
const mistralLow = gatewayOf('mistral-low', mistralConfig, 0.2);
const mistralStyle = gatewayOf('mistral-style', mistralConfig, 0.2);
const STYLE = [
  'parle comme une vraie fille qui répond sur son téléphone, vite et sans soigner sa phrase',
  'réagis d’abord à ce qu’il vient de dire, avec un avis ou une taquinerie, sans le reformuler ni le résumer',
  'phrases courtes, mots de tous les jours, une seule idée par bulle',
  'pas de formule de service, pas de compliment convenu, pas de question pour meubler',
];

async function turn(gateway: LlmGateway, name: string) {
  const s = readScenario(readFileSync(resolve(ROOT, `evals/scenarios/${name}.yaml`), 'utf8'));
  const now = scenarioNow(today, s.situation.local_time);
  const inbound = typeof s.inbound === 'string' ? [s.inbound] : s.inbound;
  const history: ConversationTurn[] = [
    ...s.history.map(({ from, text, minutes_ago }): ConversationTurn => ({
      from,
      text,
      ...(minutes_ago !== undefined && { at: new Date(now.getTime() - minutes_ago * 60_000) }),
    })),
    ...inbound.map((text): ConversationTurn => ({ from: 'fan', text })),
  ];
  const at = performance.now();
  const composed = await composeTurn(
    gateway,
    {
      creatorName: persona.creatorName,
      personaSheet: persona.personaSheet,
      guardSettings: guardSettingsOf(persona),
      splitMessages: persona.splitMessages,
      ...languagesOf(persona),
    },
    {
      history,
      naturalForm: true,
      fanText: inbound.join('\n'),
      media: [],
      fanNotes: s.fan_facts.join('\n'),
      situation: scenarioMoment(s, now),
      offer: {
        now,
        lastOfferAt: null,
        hasNoBudget: s.situation.has_no_budget,
        flags: scenarioFlags(s),
        limits: persona.offerLimits,
      },
      sexualization: {
        limits: persona.sexualizationLimits,
        ageConfirmed: s.situation.age_confirmed,
        noExplicit: false,
      },
      desire: {
        previous: { score: s.situation.desire, at: now },
        measured: {
          ...measureDesire(history.map((t) => ({ fromFan: t.from === 'fan', text: t.text, at: now }))),
          replySeconds: null,
        },
        ageDisputed: false,
        counted: false,
      },
      objections: { bank: persona.objectionReplies, usedReplyIds: new Set() },
    },
  );
  return { ms: performance.now() - at, composed, his: inbound.join(' / '), history: history.length };
}

const turns: { arm: string; name: string; ms: number }[] = [];
const texts: Record<string, Record<string, readonly string[] | string>> = {};
const voiceOnly = async (
  arm: string,
  gateway: LlmGateway,
  input: VoiceInput,
  name: string,
): Promise<void> => {
  const answer = await armOf.run(arm, () => gateway.voice(input));
  (texts[name] ??= {})[arm] = answer.ok ? answer.value.output.bubbles : answer.error.code;
};
for (let round = 0; round < ROUNDS; round += 1) {
  // Two scenarios at once; both tiers at the same moment, so that a slow minute of Grok weighs on both alike.
  for (let i = 0; i < NAMES.length; i += 2) {
    await Promise.all(
      NAMES.slice(i, i + 2).map(async (name) => {
        const [a, b] = await Promise.all([
          armOf.run('normal', () => turn(normal, name)),
          armOf.run('priority', () => turn(priority, name)),
        ]);
        turns.push({ arm: 'normal', name, ms: a.ms }, { arm: 'priority', name, ms: b.ms });
        if (round > 0) return;
        texts[name] = { fan: a.his, grok: a.composed.bubbles };
        const input = a.composed.voiceInput;
        if (input !== undefined)
          await Promise.all([
            voiceOnly('mistral-high', mistralHigh, input, name),
            voiceOnly('mistral-low', mistralLow, input, name),
            voiceOnly(
              'mistral-style',
              mistralStyle,
              { ...input, brief: { ...input.brief, toneHints: [...input.brief.toneHints, ...STYLE] } },
              name,
            ),
          ]);
      }),
    );
  }
}
const q = (xs: number[], p: number): number =>
  [...xs].sort((a, b) => a - b)[Math.min(xs.length - 1, Math.floor(xs.length * p))] ?? Number.NaN;
console.log('TRIAL-CALLS bras rôle n méd p90 jetons débit cache tiers échecs');
for (const arm of ['normal', 'priority', 'mistral-high', 'mistral-low', 'mistral-style'])
  for (const role of ['brain', 'voice']) {
    const all = calls.filter((c) => c.arm === arm && c.role === role);
    const good = all.filter((c) => c.failed === '');
    if (all.length === 0) continue;
    console.log(
      `TRIAL-CALLS ${arm} ${role} n=${String(good.length)} med=${(
        q(
          good.map((c) => c.ms),
          0.5,
        ) / 1000
      ).toFixed(1)} p90=${(
        q(
          good.map((c) => c.ms),
          0.9,
        ) / 1000
      ).toFixed(1)} out=${String(
        q(
          good.map((c) => c.out),
          0.5,
        ),
      )} tps=${q(
        good.map((c) => c.out / (c.ms / 1000)),
        0.5,
      ).toFixed(0)} cached=${(
        good.reduce((s, c) => s + c.cached, 0) /
        Math.max(
          1,
          good.reduce((s, c) => s + c.input, 0),
        )
      ).toFixed(2)} reasoning=${String(
        q(
          good.map((c) => c.reasoning),
          0.5,
        ),
      )} tiers=${[...new Set(good.map((c) => c.tier))].join(',')} fails=${JSON.stringify([...new Set(all.map((c) => c.failed))].filter((f) => f !== ''))}`,
    );
  }
for (const arm of ['normal', 'priority']) {
  const ms = turns.filter((t) => t.arm === arm).map((t) => t.ms / 1000);
  console.log(
    `TRIAL-TURNS ${arm} n=${String(ms.length)} med=${q(ms, 0.5).toFixed(1)} p90=${q(ms, 0.9).toFixed(1)}`,
  );
}
for (const [arm, log] of Object.entries(logs))
  console.log(
    `TRIAL-COST ${arm} ${log
      .since(new Date(0))
      .reduce((s, c) => s + (c.costUsd ?? 0), 0)
      .toFixed(3)} $ (compté au tarif normal)`,
  );
console.log(`TRIAL-TEXTS ${JSON.stringify(texts)}`);
