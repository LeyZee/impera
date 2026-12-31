import type { PlatformKeyRight } from '@impera/contracts';
import { z } from 'zod';

import type { KeyRights } from '../../domain/key-rights';
import type { SalesFeedResult } from '../../domain/sales-feed';

import { createRevealCrmClient, type RevealCrmOptions } from './client';

/** Reveal's scopes (its documentation of 24 and 26/12/2026) in our words; any other reads `unknown`. */
const SCOPES: ReadonlyMap<string, PlatformKeyRight> = new Map([
  ['stats:read', 'stats'],
  ['sales:read', 'sales'],
  ['chatting:read', 'conversations'],
  ['vault:read', 'vault'],
  ['vault:write', 'vault_add'],
  ['scripts:read', 'scripts'],
  ['scripts:write', 'scripts_create'],
  ['promocodes:manage', 'promo_codes'],
  ['webhooks:manage', 'webhooks'],
  ['chatting:write', 'send_messages'],
  ['content:write', 'publish'],
  ['massdm:manage', 'mass_dm'],
  ['welcome:manage', 'welcome'],
]);

/**
 * `GET /v1/me`: « ses scopes et ses modèles ». Its documentation names the fields, not what holds them: read alone or
 * under `data`. Anything else says nothing of the key, and nothing leaves with it.
 */
const MeSchema = z
  .object({
    scopes: z.array(z.string().min(1)),
    models: z.array(z.object({ modelId: z.string().min(1) })),
  })
  .transform(({ scopes, models }): KeyRights => ({
    rights: [...new Set(scopes.map((scope) => SCOPES.get(scope) ?? 'unknown'))],
    platformModelIds: models.map((model) => model.modelId),
  }));
const MeAnswerSchema = z.union([z.object({ data: MeSchema }).transform(({ data }) => data), MeSchema]);

export function readRevealKeyRights(options: RevealCrmOptions): Promise<SalesFeedResult<KeyRights>> {
  return createRevealCrmClient(options).get('/v1/me', {}, MeAnswerSchema);
}
