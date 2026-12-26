/**
 * Says which fields Reveal's conversation export gives, with the agency key saved in the CRM (ADR 0050, avenant du
 * 24/12/2026): names and kinds only, never a message, a nickname, an id or the key. Read only on both sides. Run only
 * on Charles's word: it reads real conversations.
 * With `--sales`, it says instead how many of the latest paid messages and Mass DM sales of the register the export ties
 * to a message, in counts only, and the fields the bot routes answer with.
 * Usage: `pnpm ops:reveal-export-shape [--sales]` (image: `node dist/scripts/ops-reveal-export-shape.js`), against
 * DATABASE_ADMIN_URL and CREDENTIALS_ENCRYPTION_KEYS.
 */
import { and, eq, parseEncryptionKeys, schema, sql } from '@impera/db';

import { readRevealExportSales, readRevealExportShape } from '../modules/connectors/index';

import { requireArguments } from './command-line';
import { readOnlyAdminDb } from './crm-read';

requireArguments('Usage: pnpm ops:reveal-export-shape [--sales]', { alone: ['sales'] });

/** Sales of each type looked for: enough to tell « never filled » from bad luck, few enough to stay a look. */
const SALES_OF_EACH = 10;

const ROUTES = {
  me: 'Clé',
  conversations: 'Conversations',
  messages: 'Messages',
  ppv_history: 'Historique des médias payants',
  vault: 'Vault pour un fan',
  mass_dms: 'Mass DM',
} as const;

const admin = readOnlyAdminDb('ops:reveal-export-shape', true);
try {
  const keys = parseEncryptionKeys(
    process.env['CREDENTIALS_ENCRYPTION_KEYS'] ?? '',
    'CREDENTIALS_ENCRYPTION_KEYS',
  );
  const models = await admin.db
    .select({ modelId: schema.salesFeedModels.platformModelId })
    .from(schema.salesFeedModels)
    .where(eq(schema.salesFeedModels.platform, 'reveal'));
  if (process.argv.includes('--sales')) await saySales(keys, models);
  else await sayShape(keys, models);
} catch (error) {
  // The kind of the failure alone: a network error's message may hold the address called.
  console.error(`Lecture impossible (${error instanceof Error ? error.name : 'erreur'}).`);
  process.exitCode = 1;
} finally {
  await admin.close();
}

type Keys = ReturnType<typeof parseEncryptionKeys>;
type Models = readonly { readonly modelId: string }[];

function nothingToRead(): void {
  console.error('Aucune clé Reveal lisible, ou aucun modèle relié dans le CRM.');
  process.exitCode = 1;
}

function sayFields(shape: ReadonlyMap<string, readonly string[]>): void {
  for (const [path, kinds] of shape) console.log(`    ${path} : ${kinds.join(', ')}`);
}

async function latestSales(modelId: string, type: 'ppv' | 'mass_dm') {
  const { platformSales: sales } = schema;
  const rows = await admin.db
    .select({ saleId: sales.platformSaleId, fanId: sales.platformFanId, occurredAt: sales.occurredAt })
    .from(sales)
    .where(
      and(
        eq(sales.platform, 'reveal'),
        eq(sales.platformModelId, modelId),
        eq(sales.event, 'sale'),
        eq(sales.saleType, type),
      ),
    )
    .orderBy(sql`${sales.occurredAt} desc`)
    .limit(SALES_OF_EACH);
  return rows.flatMap(({ fanId, ...row }) => (fanId === null ? [] : [{ ...row, fanId, type }]));
}

async function saySales(keys: Keys, models: Models): Promise<void> {
  if (models.length === 0) {
    nothingToRead();
    return;
  }
  for (const [index, { modelId }] of models.entries()) {
    const sales = [...(await latestSales(modelId, 'ppv')), ...(await latestSales(modelId, 'mass_dm'))];
    const look = await readRevealExportSales(admin.db, keys, modelId, sales, fetch);
    if (look === null) {
      nothingToRead();
      return;
    }
    console.log(`\nModèle ${String(index + 1)} sur ${String(models.length)}`);
    console.log(`  Appels : ${String(look.calls)}, dont ${String(look.failed)} en échec`);
    for (const [title, found] of [
      ['Médias payants vendus', look.ppv],
      ['Ventes de Mass DM', look.massDm],
    ] as const) {
      console.log(
        `  ${title} : ${String(found.sales)} cherchés, conversation trouvée ${String(found.conversations)}, ` +
          `message retrouvé par sa vente ${String(found.tied)}, avec son Mass DM ${String(found.tiedToMassDm)}`,
      );
    }
    const { messages } = look;
    console.log(
      `  Messages lus : ${String(messages.read)}, avec contenu payant ${String(messages.paidContent)}, ` +
        `payés ${String(messages.paid)}, avec saleId ${String(messages.withSaleId)}, ` +
        `avec purchasedAt ${String(messages.withPurchaseDate)}, avec massDMId ${String(messages.withMassDm)}`,
    );
    const { routes, sales: histories, boughtMedia } = look.bot;
    for (const { what, calls, failures, items, shape } of routes) {
      console.log(
        `  ${ROUTES[what]} : ${String(calls)} appel(s)` +
          (failures.length === 0 ? '' : `, échec ${failures.join(', ')}`) +
          (calls === 0 || failures.length > 0
            ? ''
            : `, ${items === null ? 'pas de liste' : `${String(items)} élément(s)`}`),
      );
      sayFields(shape);
    }
    console.log(
      `  Ventes nommées dans l'historique : ${String(histories.named)} sur ${String(histories.looked)}. ` +
        `Médias achetés par le premier fan : ${String(boughtMedia)}`,
    );
  }
}

async function sayShape(keys: Keys, models: Models): Promise<void> {
  const looks = await readRevealExportShape(
    admin.db,
    keys,
    models.map((model) => model.modelId),
    fetch,
    new Date(),
  );
  if (looks === null || looks.length === 0) {
    nothingToRead();
  } else {
    looks.forEach((look, index) => {
      console.log(`\nModèle ${String(index + 1)} sur ${String(looks.length)}`);
      for (const call of look.calls) {
        const items = call.items === null ? 'illisible' : `${String(call.items)} élément(s)`;
        console.log(`  ${call.what} : HTTP ${String(call.status)}, ${items}`);
      }
      for (const [title, shape] of [
        ['Page', look.page],
        ['Conversation', look.conversation],
        ['Message', look.message],
      ] as const) {
        console.log(`  ${title}`);
        sayFields(shape);
      }
    });
  }
}
