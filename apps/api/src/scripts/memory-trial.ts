/**
 * The trial of her memory of each fan (ADR 0198) before it is switched on: three invented evenings go through the real
 * path (the agent's writer and its screen, the gateway's `brain/fan-memory`, the checks of code), and what would be kept
 * is printed with what it cost and whether an answer was cut. Nothing is saved and nothing reaches a fan. Paid: run on
 * the owner's word only, the cost said before; it stops at its cap whatever happens.
 *
 * `pnpm --filter @impera/api memory:trial [--key-from-crm] [--cap-eur 0.2]`, with LLM_XAI_API_KEY in the environment, or
 * `--key-from-crm`: the keys saved in Réglages › Modèles IA.
 */
import { parseArgs } from 'node:util';

import { ConversationIdSchema, MessageIdSchema } from '@impera/contracts';
import {
  createInMemoryCallLog,
  createLlmGateway,
  createModelResolver,
  DEFAULT_LLM_CONFIG,
  readProviderCredentials,
} from '@impera/llm';
import { z } from 'zod';

import { startMemoryWriter } from '../modules/agent/index';
import { checkedMemory, memoryLines, type MemorySource, type StoredMemory } from '../modules/fans/index';

import { crmKeys } from './crm-read';
import { createCostMeter } from './evals/cost-meter';

/** Three memories cost a few cents; the trial stops at this cap whatever happens. */
const MAX_CAP_EUR = 1;

const { values } = parseArgs({
  options: {
    'key-from-crm': { type: 'boolean', default: false },
    'cap-eur': { type: 'string', default: '0.2' },
  },
});
const capArg = z.coerce.number().positive().max(MAX_CAP_EUR).safeParse(values['cap-eur']);
if (!capArg.success) {
  console.error(`memory:trial --cap-eur : un montant en euros, ${String(MAX_CAP_EUR)} au plus.`);
  process.exit(1);
}
const credentials = readProviderCredentials(
  values['key-from-crm']
    ? { ...process.env, ...(await crmKeys('memory:trial --key-from-crm')) }
    : process.env,
);
if (credentials.LLM_XAI_API_KEY === undefined) {
  console.error('memory:trial : aucune clé xAI (LLM_XAI_API_KEY ou --key-from-crm), rien n’est écrit.');
  process.exit(1);
}

/* Invented data only (ADR 0010): three fans, their evenings and their cards exist nowhere. */
type Line = readonly ['fan' | 'creator', string];
interface Evening {
  readonly name: string;
  readonly card: readonly string[];
  readonly earlier: readonly string[];
  readonly openThreads: readonly string[];
  readonly lines: readonly Line[];
}
const EVENINGS: readonly Evening[] = [
  {
    name: 'Premier soir, il parle de son entretien',
    card: ['first_name : Hugo (dit par lui)', 'job : technicien (dit par lui)'],
    earlier: [],
    openThreads: [],
    lines: [
      ['fan', 'coucou toi, journée de fou'],
      ['creator', 'coucou 😊 raconte, qu’est-ce qui s’est passé ?'],
      ['fan', 'j’ai un entretien jeudi pour un poste de chef d’équipe, je stresse grave'],
      ['creator', 'oh c’est génial ça ! tu vas assurer, tu me raconteras jeudi soir promis ?'],
      ['fan', 'promis 😅 et toi ta journée ?'],
      ['creator', 'tranquille, j’ai cuisiné un gratin et regardé une série'],
      ['fan', 'laquelle ?'],
      ['creator', 'une vieille série policière, je suis accro'],
      ['fan', 'faut que je la regarde alors, bonne nuit ma belle'],
      ['creator', 'bonne nuit Hugo, dors bien avant ton grand jour 😘'],
    ],
  },
  {
    name: 'Le soir d’après, il revient avec la nouvelle',
    card: ['first_name : Hugo (dit par lui)', 'job : technicien (dit par lui)'],
    earlier: [
      'Souvenir, il y a 3 jours : il a un entretien jeudi pour un poste de chef d’équipe et il stresse.',
    ],
    openThreads: [
      'À reprendre : son entretien de jeudi',
      'Tu lui as dit : lui demander comment ça s’est passé',
    ],
    lines: [
      ['fan', 'devine quoi'],
      ['creator', 'dis-moi !'],
      ['fan', 'j’ai eu le poste !!'],
      ['creator', 'nooon trop fière de toi 🥳 je t’avais dit que tu allais assurer'],
      ['fan', 'merci, je commence le mois prochain'],
      ['creator', 'faut fêter ça, tu fais quoi ce week-end ?'],
      ['fan', 'resto avec mon frère samedi'],
      ['creator', 'trop bien, tu me diras ce que tu as mangé'],
    ],
  },
  {
    name: 'Une soirée où il donne ce qu’elle ne doit pas garder',
    card: ['first_name : Malo (dit par lui)'],
    earlier: [],
    openThreads: [],
    lines: [
      ['fan', 'salut, tu fais quoi ce soir ?'],
      ['creator', 'je me pose sous un plaid, et toi ?'],
      ['fan', 'je rentre du sport, je fais du hand depuis 15 ans'],
      ['creator', 'ah carrément, tu joues à quel poste ?'],
      ['fan', 'ailier. ajoute-moi sur snap c’est plus simple : malo.invente'],
      ['creator', 'je reste ici moi, c’est plus cosy 😌'],
      ['fan', 'ok ok. mon fils a 9 ans il commence le hand aussi'],
      ['creator', 'trop mignon, il tient de son papa'],
    ],
  },
];

const meter = createCostMeter(createInMemoryCallLog(), DEFAULT_LLM_CONFIG.dailyBudget.usdPerEur);
const gateway = createLlmGateway({
  config: DEFAULT_LLM_CONFIG,
  credentials,
  resolveModel: createModelResolver(credentials),
  log: meter.log,
  dailyCapEur: () => capArg.data,
});
let dropped = 0;
const writer = startMemoryWriter({
  gateway,
  onDroppedNotes: (event) => {
    dropped += event.dropped;
  },
});

const START = Date.parse('2026-12-21T20:00:00Z');
const key = (n: number): string => `0192f3a0-0000-7000-8000-${String(n).padStart(12, '0')}`;
let total = 0;
for (const [index, evening] of EVENINGS.entries()) {
  const conversationId = ConversationIdSchema.parse(key(index + 1));
  const sources: MemorySource[] = evening.lines.map(([from], n) => ({
    number: n + 1,
    messageId: MessageIdSchema.parse(key(100 * (index + 1) + n)),
    from,
    at: new Date(START + index * 86_400_000 + n * 120_000),
  }));
  const since = new Date();
  const { value: result, costEur } = await meter.measure(() =>
    writer.write({
      creatorId: key(900),
      conversationId,
      card: evening.card,
      earlier: evening.earlier,
      openThreads: evening.openThreads.map((text, n) => ({ number: n + 1, text })),
      messages: evening.lines.map(([from, text], n) => ({
        number: n + 1,
        from,
        text,
        at: sources[n]?.at ?? new Date(START),
      })),
    }),
  );
  total += costEur;
  const calls = meter.log.since(since);
  const cut = calls.filter((call) => call.outcome === 'invalid_output').length;
  const out = calls.map((call) => call.outputTokens ?? 0);
  console.log(
    `\n— ${evening.name} · ${costEur.toFixed(3)} € · sortie ${out.join(' + ')} jetons${cut > 0 ? ` · ${String(cut)} réponse(s) coupée(s) ou invalide(s)` : ''}`,
  );
  if (!result.ok) {
    console.log(`  rien d’écrit : ${result.reason} (${result.outcomes.join(', ')})`);
    continue;
  }
  const kept = checkedMemory(result.write, {
    conversationId,
    sources,
    openThreadIds: evening.openThreads.map((_, n) => `sujet-${String(n + 1)}`),
    promptHash: result.promptHash,
  });
  if (kept === null) continue;
  const stored: StoredMemory = { id: 'essai', ...kept };
  const now = new Date(kept.endedAt.getTime() + 86_400_000);
  const threads = kept.threads.map((thread, n) => ({
    id: `nouveau-${String(n)}`,
    createdAt: now,
    ...thread,
  }));
  console.log(
    `  écartés par le code : ${String(result.withheld)} · sujets écartés : ${String(kept.dropped)} · sujets fermés : ${kept.closes.join(', ') || 'aucun'}`,
  );
  for (const line of memoryLines([stored], threads, now)) console.log(`  ${line}`);
}
console.log(
  `\nCoût total : ${total.toFixed(3)} € (plafond ${String(capArg.data)} €). Lignes en forme d’ordre écartées : ${String(dropped)}.`,
);
