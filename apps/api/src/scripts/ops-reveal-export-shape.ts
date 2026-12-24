/**
 * Says which fields Reveal's conversation export gives, with the agency key saved in the CRM (ADR 0050, avenant du
 * 24/12/2026): names and kinds only, never a message, a nickname, an id or the key. Read only on both sides. Run only
 * on Charles's word: it reads real conversations.
 * Usage: `pnpm ops:reveal-export-shape` (image: `node dist/scripts/ops-reveal-export-shape.js`), against
 * DATABASE_ADMIN_URL and CREDENTIALS_ENCRYPTION_KEYS.
 */
import { eq, parseEncryptionKeys, schema } from '@impera/db';

import { readRevealExportShape } from '../modules/connectors/index';

import { requireArguments } from './command-line';
import { readOnlyAdminDb } from './crm-read';

requireArguments('Usage: pnpm ops:reveal-export-shape');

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
  const looks = await readRevealExportShape(
    admin.db,
    keys,
    models.map((model) => model.modelId),
    fetch,
    new Date(),
  );
  if (looks === null || looks.length === 0) {
    console.error('Aucune clé Reveal lisible, ou aucun modèle relié dans le CRM.');
    process.exitCode = 1;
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
        for (const [path, kinds] of shape) console.log(`    ${path} : ${kinds.join(', ')}`);
      }
    });
  }
} catch (error) {
  // The kind of the failure alone: a network error's message may hold the address called.
  console.error(`Lecture impossible (${error instanceof Error ? error.name : 'erreur'}).`);
  process.exitCode = 1;
} finally {
  await admin.close();
}
