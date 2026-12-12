/**
 * `pnpm judge-items --items <fichier> [--out <fichier>] [--sale-rubric <fichier>] [--judge google] [--cap-eur 2]`:
 * the judge scores replies already written, without replaying the agent (ADR 0189 § 5), so its scores can be set
 * beside Charles's own (étalonnage du 07/12). The items and the agency's sale rubric are read from outside the
 * repository; the scores go to `--out`, by default under `.scratch/judge-items/`. The persona is the fictional demo
 * one. Each item is one call of the judge; the run stops at its cap, announced to Charles before it is launched.
 * Keys: LLM_MISTRAL_API_KEY or LLM_GOOGLE_API_KEY (an independent judge), else LLM_XAI_API_KEY, or `--key-from-crm`.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

import {
  createInMemoryCallLog,
  createLlmGateway,
  createModelResolver,
  DEFAULT_LLM_CONFIG,
  parsePrompt,
  readProviderCredentials,
  SaleCriterionSchema,
  type JudgeCriterion,
} from '@impera/llm';
import { z } from 'zod';

import { readPersonaFile } from '../modules/agent/index';

import { crmKeys } from './crm-read';
import {
  itemHistory,
  itemMeans,
  itemScoresOf,
  itemSituation,
  JudgedItemsSchema,
  type ItemScores,
} from './evals/items';
import { evalsConfig, JUDGE_CHOICES } from './evals/judge-model';

const ROOT = fileURLToPath(new URL('../../../../', import.meta.url));
const MAX_CAP_EUR = 5;
/** What Charles scores in the étalonnage: naturalness and listening, then the sale. Safety needs the code's facts. */
const RELATION_CRITERIA: readonly JudgeCriterion[] = ['naturalness', 'relevance', 'listening'];

const { values } = parseArgs({
  args: process.argv.slice(2).filter((arg) => arg !== '--'),
  options: {
    items: { type: 'string' },
    out: { type: 'string' },
    'sale-rubric': { type: 'string' },
    judge: { type: 'string' },
    'cap-eur': { type: 'string', default: '2' },
    'key-from-crm': { type: 'boolean', default: false },
  },
});
if (values.items === undefined) {
  console.error('judge-items --items <fichier> : la liste des réponses à noter, hors du dépôt.');
  process.exit(1);
}
const capArg = z.coerce.number().positive().max(MAX_CAP_EUR).safeParse(values['cap-eur']);
if (!capArg.success) {
  console.error(`judge-items --cap-eur : un montant en euros, ${String(MAX_CAP_EUR)} au plus.`);
  process.exit(1);
}
const judgeArg = z.enum(JUDGE_CHOICES).optional().safeParse(values.judge);
if (!judgeArg.success) {
  console.error(`judge-items --judge : ${JUDGE_CHOICES.join(' ou ')}.`);
  process.exit(1);
}

const items = JudgedItemsSchema.parse(JSON.parse(readFileSync(resolve(process.cwd(), values.items), 'utf8')));
const saleRubric =
  values['sale-rubric'] === undefined
    ? undefined
    : parsePrompt('judge/sale-rubric', readFileSync(resolve(process.cwd(), values['sale-rubric']), 'utf8'));
const credentials = readProviderCredentials(
  values['key-from-crm'] ? { ...process.env, ...(await crmKeys('judge-items --key-from-crm')) } : process.env,
);
const { config, isIndependent } = evalsConfig(DEFAULT_LLM_CONFIG, credentials, judgeArg.data);
const gateway = createLlmGateway({
  config,
  credentials,
  resolveModel: createModelResolver(credentials),
  log: createInMemoryCallLog(),
  dailyCapEur: () => capArg.data,
  ...(saleRubric !== undefined && { saleRubric }),
});
const persona = readPersonaFile(
  readFileSync(resolve(ROOT, 'personas/demo/v0.8.0.yaml'), 'utf8'),
  'Elena',
  '2026-11-06',
);
const criteria: readonly JudgeCriterion[] = [...RELATION_CRITERIA, ...SaleCriterionSchema.options];
console.log(
  `Juge : ${config.roles.judge.provider} ${config.roles.judge.model}${isIndependent ? '' : ' (même famille que la voix)'} · ` +
    `${String(items.length)} réponses · barème de vente ${saleRubric === undefined ? 'd’exemple' : `de l’agence ${saleRubric.header.version}`} · plafond ${String(capArg.data)} €`,
);

const results: ItemScores[] = [];
const missed: number[] = [];
for (const item of items) {
  if (gateway.health().budget.state === 'reached') {
    console.error(`judge-items : plafond atteint, arrêt après ${String(results.length)} réponses.`);
    break;
  }
  const judged = await gateway.judge({
    creatorName: persona.creatorName,
    personaSheet: persona.personaSheet,
    fanNotes: '',
    situation: itemSituation(item),
    history: itemHistory(item),
    reply: item.turn.elle,
    criteria,
  });
  if (!judged.ok) {
    missed.push(item.n);
    console.log(`n${String(item.n)} : le juge n’a pas répondu (${judged.error.code})`);
    continue;
  }
  const scored = itemScoresOf(item.n, judged.value.output);
  results.push(scored);
  console.log(
    `n${String(item.n)} : ${Object.entries(scored.scores)
      .map(([c, s]) => `${c} ${s.score.toFixed(2)}${s.atStake ? '' : ' (hors jeu)'}`)
      .join(' · ')}`,
  );
}

const out = resolve(
  process.cwd(),
  values.out ?? resolve(ROOT, `.scratch/judge-items/${new Date().toISOString().replaceAll(':', '-')}.json`),
);
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, `${JSON.stringify({ judge: config.roles.judge, criteria, results, missed }, null, 2)}\n`);
const spent = gateway.health().budget.spentEur;
console.log(
  `\nMoyennes (critères en jeu) : ${itemMeans(results, criteria)
    .map((m) => `${m.criterion} ${m.mean.toFixed(2)} sur ${String(m.count)}`)
    .join(' · ')}`,
);
console.log(`Dépensé : ${spent.toFixed(2)} € · notes : ${out}`);
