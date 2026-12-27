/**
 * The trial of « Écrire les textes » (ADR 0100) before it is opened: Lyah writes every branch of an invented script for
 * the fictional demo persona, on the real path (the same rules, the same rewrite), and the texts are printed with what
 * they cost. Nothing is saved and nothing reaches a fan. Paid: run on the owner's word only, the cost said before.
 *
 * `pnpm --filter @impera/api script-texts:trial [--key-from-crm] [--style-file <fichier hors dépôt>] [--cap-eur 1]`,
 * with LLM_XAI_API_KEY in the environment, or `--key-from-crm`: the keys saved in Réglages › Modèles IA. The agency's
 * way of writing a script, when given, is a file kept outside the repository (the repository is public).
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

import {
  CreatorIdSchema,
  PlatformAccountIdSchema,
  PreparedScriptIdSchema,
  StoredPersonaSchema,
  type PreparedBranch,
  type PreparedScriptContent,
} from '@impera/contracts';
import {
  createInMemoryCallLog,
  createLlmGateway,
  createModelResolver,
  DEFAULT_LLM_CONFIG,
  readProviderCredentials,
} from '@impera/llm';
import { parse } from 'yaml';
import { z } from 'zod';

import { scriptWriterPersona } from '../modules/agent/index';
import { createGatewayTextsWriter, writeBranchTexts } from '../modules/scripts/index';

import { crmKeys } from './crm-read';
import { createCostMeter } from './evals/cost-meter';

const ROOT = fileURLToPath(new URL('../../../../', import.meta.url));
/** A trial of a few branches costs cents; it stops at this cap whatever happens. */
const MAX_CAP_EUR = 2;

const { values } = parseArgs({
  options: {
    'key-from-crm': { type: 'boolean', default: false },
    'style-file': { type: 'string' },
    'cap-eur': { type: 'string', default: '1' },
  },
});
const capArg = z.coerce.number().positive().max(MAX_CAP_EUR).safeParse(values['cap-eur']);
if (!capArg.success) {
  console.error(`script-texts:trial --cap-eur : un montant en euros, ${String(MAX_CAP_EUR)} au plus.`);
  process.exit(1);
}
const credentials = readProviderCredentials(
  values['key-from-crm']
    ? { ...process.env, ...(await crmKeys('script-texts:trial --key-from-crm')) }
    : process.env,
);
if (credentials.LLM_XAI_API_KEY === undefined) {
  console.error('script-texts:trial: aucune clé xAI (LLM_XAI_API_KEY ou --key-from-crm), rien n’est écrit.');
  process.exit(1);
}
const style = values['style-file'] === undefined ? '' : readFileSync(values['style-file'], 'utf8').trim();

/* Invented data only (ADR 0010): the demo persona, a script, its prices and media that exist nowhere. */
const persona = StoredPersonaSchema.parse(
  parse(readFileSync(resolve(ROOT, 'personas/demo/v0.8.0.yaml'), 'utf8')),
);
const stored = { version: '0.8.0', creatorName: 'Elena', persona };
const CREATOR = CreatorIdSchema.parse('0192f3a0-0000-7000-8000-00000000d001');
const ACCOUNT = PlatformAccountIdSchema.parse('0192f3a0-0000-7000-8000-00000000d002');
const SCRIPT = PreparedScriptIdSchema.parse('0192f3a0-0000-7000-8000-00000000d003');
const key = (n: number): string => `0192f3a0-0000-7000-8000-${String(n).padStart(12, '0')}`;
const DESCRIBED = new Map<string, string>([
  [
    't1',
    'Selfie dans un salon tamisé, bougies allumées, pull large qui glisse sur une épaule, sourire en coin.',
  ],
  ['t2', 'Photo allongée sur un canapé en velours, nuisette noire, jambes repliées, regard vers l’objectif.'],
  [
    't3',
    'Vidéo de 25 secondes : elle retire lentement la nuisette dos à la caméra, puis se retourne à moitié.',
  ],
  ['t4', 'Photo en lingerie rouge en dentelle, debout près d’une fenêtre embuée, une main dans les cheveux.'],
  ['t5', 'Vidéo de 40 secondes : sous la douche, la vapeur, elle passe les mains sur son corps nu.'],
]);
const branch = (
  n: number,
  refs: string[],
  priceMinor: number,
  extra: Partial<PreparedBranch> = {},
): PreparedBranch => ({
  key: key(n),
  condition: null,
  teaser: '',
  offerText: '',
  media: refs.map((ref) => ({ ref })),
  afterMedia: { justAfter: '', unread: '', readNotBought: '' },
  priceMinor,
  currency: 'EUR',
  ...extra,
});
const CONTENT: PreparedScriptContent = {
  name: 'Soirée bougies (essai inventé)',
  description: 'Un soir d’hiver chez elle, bougies et canapé : elle se dévoile peu à peu jusqu’à la douche.',
  moment: 'night',
  steps: [
    { key: key(101), rhythm: 0, branches: [branch(1, ['t1'], 0)] },
    { key: key(102), rhythm: 3, branches: [branch(2, ['t2'], 700)] },
    {
      key: key(103),
      rhythm: 3,
      branches: [
        branch(3, ['t3'], 1100, { condition: { kind: 'none' } }),
        branch(4, ['t4'], 1100, { condition: { kind: 'text', text: 'S’il a dit aimer la lingerie rouge' } }),
      ],
    },
    { key: key(104), rhythm: 3, branches: [branch(5, ['t5'], 1900)] },
  ],
};

const meter = createCostMeter(createInMemoryCallLog(), DEFAULT_LLM_CONFIG.dailyBudget.usdPerEur);
const gateway = createLlmGateway({
  config: DEFAULT_LLM_CONFIG,
  credentials,
  resolveModel: createModelResolver(credentials),
  log: meter.log,
  dailyCapEur: () => capArg.data,
});
const unused = () => Promise.reject(new Error('not used by the trial'));
const deps = {
  store: {
    one: () =>
      Promise.resolve({
        id: SCRIPT,
        creatorId: CREATOR,
        platformAccountId: ACCOUNT,
        state: 'editing' as const,
        revision: 1,
        content: CONTENT,
        matchedPlatformScriptId: null,
        createdAt: new Date(),
        updatedAt: new Date(),
        vault: new Map(),
        creations: [],
        natives: null,
        matchedAt: null,
        lastImportAt: null,
      }),
    list: () => Promise.resolve([]),
    create: unused,
    update: unused,
    describedMedia: (_creator: unknown, _account: unknown, refs: readonly string[]) =>
      Promise.resolve(
        new Map(
          refs.map((ref) => [
            ref,
            { kind: 'image' as const, durationS: null, description: DESCRIBED.get(ref) ?? null },
          ]),
        ),
      ),
  },
  personaOf: () => Promise.resolve(scriptWriterPersona(stored, new Date())),
  scriptStyle: () => Promise.resolve(style),
  write: createGatewayTextsWriter(gateway),
};

let total = 0;
for (const [at, step] of CONTENT.steps.entries())
  for (const one of step.branches) {
    const { value, costEur } = await meter.measure(() =>
      writeBranchTexts(deps, 'trial', CREATOR, SCRIPT, { content: CONTENT, branchKey: one.key }),
    );
    total += costEur;
    console.log(
      `\n— Étape ${String(at + 1)}${step.branches.length > 1 ? `, branche ${one.key.slice(-1)}` : ''} (${one.priceMinor > 0 ? 'payante' : 'offerte'}) · ${costEur.toFixed(3)} €`,
    );
    if (value.kind !== 'written') console.log(`  rien d’écrit : ${value.kind}`);
    else {
      const t = value.texts;
      for (const [label, text] of [
        ['Teaser', t.teaser],
        ['Texte d’offre', t.offerText],
        ['Juste après', t.afterMedia.justAfter],
        ['Pas lu', t.afterMedia.unread],
        ['Lu, pas acheté', t.afterMedia.readNotBought],
      ] as const)
        if (text !== '') console.log(`  ${label} : ${text}`);
    }
  }
console.log(`\nCoût total : ${total.toFixed(3)} € (plafond ${String(capArg.data)} €).`);
