/**
 * `pnpm blind-pairs [--cap-eur 2.5] [--natural-form] [--out <dossier>]`: each invented conversation of
 * `evals/blind/ordinary-talk.yaml` answered twice through the production path, as today then with `VOICE_LEADS`, for
 * Charles to choose without knowing which is which. No judge, no threshold. The persona is the fictional demo one.
 * The page and its key go to two files, by default under `.scratch/blind-pairs/`. The run stops at its cap, announced to
 * Charles before it is launched. Key: LLM_XAI_API_KEY; no fallback model, a pair written by two models says nothing.
 */
import { randomInt } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

import {
  createInMemoryCallLog,
  createLlmGateway,
  createModelResolver,
  DEFAULT_LLM_CONFIG,
  readProviderCredentials,
  type LlmGateway,
} from '@impera/llm';
import { parse } from 'yaml';
import { z } from 'zod';

import { composeTurn, guardSettingsOf, languagesOf, readPersonaFile } from '../modules/agent/index';

import {
  blindSheet,
  BlindSituationsSchema,
  withOneReading,
  type BlindPair,
  type BlindSituation,
} from './evals/blind-pairs';
import { createCostMeter } from './evals/cost-meter';

const ROOT = fileURLToPath(new URL('../../../../', import.meta.url));
const MAX_CAP_EUR = 2.5;
const NOW = new Date('2026-12-21T20:00:00Z');
const DAY_MS = 86_400_000;
const AT_ONCE = 4;

const { values } = parseArgs({
  args: process.argv.slice(2).filter((arg) => arg !== '--'),
  options: {
    'cap-eur': { type: 'string', default: String(MAX_CAP_EUR) },
    'natural-form': { type: 'boolean', default: false },
    out: { type: 'string', default: '.scratch/blind-pairs' },
  },
});
const cap = z.coerce.number().positive().max(MAX_CAP_EUR).safeParse(values['cap-eur']);
if (!cap.success) {
  console.error(`blind-pairs --cap-eur : un montant en euros, ${String(MAX_CAP_EUR)} au plus.`);
  process.exit(1);
}
const credentials = readProviderCredentials(process.env);
if (credentials.LLM_XAI_API_KEY === undefined) {
  console.error('blind-pairs: no LLM_XAI_API_KEY in the environment, nothing can be written.');
  process.exit(1);
}
const xaiOnly = { LLM_XAI_API_KEY: credentials.LLM_XAI_API_KEY };
const meter = createCostMeter(createInMemoryCallLog(), DEFAULT_LLM_CONFIG.dailyBudget.usdPerEur);
const gateway = createLlmGateway({
  config: DEFAULT_LLM_CONFIG,
  credentials: xaiOnly,
  resolveModel: createModelResolver(xaiOnly),
  log: meter.log,
  dailyCapEur: () => cap.data,
});
const persona = readPersonaFile(
  readFileSync(resolve(ROOT, 'personas/demo/v0.8.0.yaml'), 'utf8'),
  'Elena',
  '2026-12-21',
);
const situations = BlindSituationsSchema.parse(
  parse(readFileSync(resolve(ROOT, 'evals/blind/ordinary-talk.yaml'), 'utf8')),
);

async function answer(from: LlmGateway, situation: BlindSituation, voiceLeads: boolean) {
  const composed = await composeTurn(
    from,
    {
      creatorName: persona.creatorName,
      personaSheet: persona.personaSheet,
      guardSettings: guardSettingsOf(persona),
      splitMessages: persona.splitMessages,
      ...languagesOf(persona),
    },
    {
      history: [...situation.history, { from: 'fan', text: situation.inbound }],
      fanText: situation.inbound,
      media: [],
      fanNotes: '',
      situation: {
        now: NOW,
        timeZone: 'Europe/Paris',
        relationshipStartedAt: new Date(NOW.getTime() - 2 * DAY_MS),
        spentCents: 0,
      },
      sexualization: {
        limits: persona.sexualizationLimits,
        ageConfirmed: true,
        ageInDoubt: false,
        noExplicit: false,
      },
      ...(values['natural-form'] && { naturalForm: true }),
      ...(voiceLeads && { voiceLeads: true }),
    },
  );
  return {
    bubbles: composed.isBlocked ? [] : composed.bubbles,
    led: composed.voiceInput?.speaksFreely !== true,
  };
}

async function play(situation: BlindSituation): Promise<BlindPair | string> {
  const once = withOneReading(gateway);
  const before = await answer(once, situation, false);
  const after = await answer(once, situation, true);
  // The brain read something to lead there: both answers follow the same path, the pair compares nothing.
  if (after.led) return `${situation.title} : tour mené par le code, paire écartée`;
  if (before.bubbles.length === 0 || after.bubbles.length === 0)
    return `${situation.title} : une réponse manque, paire écartée`;
  return { situation, before: before.bubbles, after: after.bubbles, newIsA: randomInt(2) === 0 };
}

const { value: played, costEur } = await meter.measure(async () => {
  const all: (BlindPair | string)[] = [];
  for (let i = 0; i < situations.length; i += AT_ONCE)
    all.push(...(await Promise.all(situations.slice(i, i + AT_ONCE).map(play))));
  return all;
});
const pairs = played.filter((one): one is BlindPair => typeof one !== 'string');
for (const dropped of played) if (typeof dropped === 'string') console.log(dropped);
const out = resolve(ROOT, values.out);
mkdirSync(out, { recursive: true });
const { sheet, key } = blindSheet(pairs);
writeFileSync(resolve(out, 'paires-a-l-aveugle.md'), sheet);
writeFileSync(resolve(out, 'cle-ne-pas-ouvrir.json'), key);
console.log(
  `${String(pairs.length)} paires sur ${String(situations.length)}, ${costEur.toFixed(2)} € : ${out}`,
);
if (pairs.length === 0) process.exit(1);
