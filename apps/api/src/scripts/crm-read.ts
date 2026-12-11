/**
 * What a script run on the PC reads of the CRM's own database (OPS-11): the admin database named in `.env`, on a
 * connection that cannot write. Shared by `pnpm evals` and the calibration of her replies to comments.
 */
import { AiProviderSchema, CreatorIdSchema, StoredPersonaSchema } from '@impera/contracts';
import { createDbClient, eq, parseEncryptionKeys, schema } from '@impera/db';
import { PROVIDERS, type AgencyStyleText } from '@impera/llm';
import { z } from 'zod';

import { READ_ONLY_POOL_OPTIONS } from '../key-check';
import { activePersonaForModels, type PersonaForModels } from '../modules/agent/index';
import { readSavedProviderKeys } from '../modules/providers/index';

/** The admin database on a read-only connection; `command` names the script and flag in the error. */
export function readOnlyAdminDb(command: string, needsSealing: boolean): ReturnType<typeof createDbClient> {
  const adminUrl = z.url({ protocol: /^postgres(ql)?$/ }).safeParse(process.env['DATABASE_ADMIN_URL']);
  const sealing = process.env['CREDENTIALS_ENCRYPTION_KEYS'];
  if (!adminUrl.success || (needsSealing && (sealing === undefined || sealing === ''))) {
    console.error(
      `${command} : DATABASE_ADMIN_URL${needsSealing ? ' ou CREDENTIALS_ENCRYPTION_KEYS' : ''} manque dans .env.`,
    );
    process.exit(1);
  }
  return createDbClient(adminUrl.data, READ_ONLY_POOL_OPTIONS);
}

/**
 * The keys saved in the CRM, under the names the gateway reads (`LLM_XAI_API_KEY`…): read once on a read-only
 * connection, never shown. Only the services found are said, by name.
 */
export async function crmKeys(command: string): Promise<Record<string, string>> {
  const admin = readOnlyAdminDb(command, true);
  try {
    const saved = await readSavedProviderKeys(
      admin.db,
      parseEncryptionKeys(process.env['CREDENTIALS_ENCRYPTION_KEYS'] ?? '', 'CREDENTIALS_ENCRYPTION_KEYS'),
    );
    const found = PROVIDERS.flatMap((provider) => {
      const id = AiProviderSchema.safeParse(provider.id);
      const key = id.success ? saved[id.data] : undefined;
      return key === undefined ? [] : [{ provider, key }];
    });
    const names = found.map(({ provider }) => provider.label).join(', ');
    console.log(`Clés lues dans le CRM : ${names === '' ? 'aucune' : names}`);
    return Object.fromEntries(found.map(({ provider, key }) => [provider.apiKeyEnv, key]));
  } finally {
    await admin.close();
  }
}

/**
 * The agency's active base style (ADR 0173), both texts as the drafts read them, on a read-only connection; none
 * active: undefined. Only its version is said, never its words.
 */
export async function crmAgencyStyle(command: string): Promise<AgencyStyleText | undefined> {
  const admin = readOnlyAdminDb(command, false);
  try {
    const [row] = await admin.db
      .select({
        version: schema.agencyStyles.version,
        publicStyle: schema.agencyStyles.publicStyle,
        privateStyle: schema.agencyStyles.privateStyle,
      })
      .from(schema.agencyStyles)
      .where(eq(schema.agencyStyles.isActive, true));
    console.log(
      row === undefined ? 'Style de base : aucun actif' : `Style de base : version ${String(row.version)}`,
    );
    return row === undefined ? undefined : { publicStyle: row.publicStyle, privateStyle: row.privateStyle };
  } finally {
    await admin.close();
  }
}

/**
 * Her active persona version, as the agent reads it at each draft (OPS-11): the only creator with one, or the one
 * `creator` names. Read on a connection that cannot write; only her name and version number are printed.
 */
export async function crmPersona(
  command: string,
  creator: string | undefined,
  at: Date,
): Promise<PersonaForModels> {
  const admin = readOnlyAdminDb(command, false);
  try {
    const rows = await admin.db
      .select({
        id: schema.personaVersions.id,
        creatorId: schema.personaVersions.creatorId,
        version: schema.personaVersions.version,
        content: schema.personaVersions.content,
        creatorName: schema.creators.displayName,
      })
      .from(schema.personaVersions)
      .innerJoin(schema.creators, eq(schema.creators.id, schema.personaVersions.creatorId))
      .where(eq(schema.personaVersions.isActive, true));
    const wanted = creator === undefined ? undefined : CreatorIdSchema.parse(creator);
    const among = wanted === undefined ? rows : rows.filter((row) => row.creatorId === wanted);
    const [row, other] = among;
    if (row === undefined || (wanted === undefined && other !== undefined)) {
      console.error(
        row === undefined
          ? `${command} : aucune persona active pour cette créatrice.`
          : `${command} : précise --creator parmi ${among.map((r) => `${r.creatorName} (${r.creatorId})`).join(', ')}.`,
      );
      process.exit(1);
    }
    const stored = {
      id: row.id,
      creatorName: row.creatorName,
      persona: StoredPersonaSchema.parse(row.content),
    };
    const persona = await activePersonaForModels(() => Promise.resolve(stored), row.creatorId, at);
    if (persona === null) throw new Error('active persona read as none');
    console.log(`Persona : ${row.creatorName}, version ${row.version} (en vigueur dans le CRM)`);
    return persona;
  } finally {
    await admin.close();
  }
}
