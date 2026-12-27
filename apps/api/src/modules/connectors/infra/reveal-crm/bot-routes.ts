import { z } from 'zod';

import type { createRevealCrmClient, RevealRoute } from './client';
import type { SaleToFind } from './export-sales';
import { shapeOf } from './export-shape';

/**
 * The reading routes of Reveal's bot documentation (26/12/2026, ADR 0050): the key itself, conversations and messages,
 * what a fan bought, what a Mass DM earned. The documentation names the routes, not every field of their answers. What comes out is names and kinds of
 * fields and counts, never a value. Read only, nothing stored nor logged.
 */

/** A look, not a reading: the histories of a few buyers show whether the fields fill. */
const HISTORIES_OPENED = 5;
const TAKE = '100';

const DataSchema = z.object({ data: z.array(z.unknown()) });
const MediaSchema = z.object({ status: z.union([z.string(), z.array(z.string())]) });

interface RouteLook {
  readonly what: 'me' | 'conversations' | 'messages' | 'ppv_history' | 'vault' | 'mass_dms';
  readonly calls: number;
  /** Why calls failed, by kind: a refusal names the access the key misses, not the address called. */
  readonly failures: readonly string[];
  /** `null` when no answer holds a `data` list. */
  readonly items: number | null;
  readonly shape: ReadonlyMap<string, readonly string[]>;
}

export interface BotRoutesLook {
  readonly routes: readonly RouteLook[];
  /** Sales of the opened buyers, and those whose own id stands somewhere in the buyer's history. */
  readonly sales: { readonly looked: number; readonly named: number };
  /** Media of the vault Reveal says the first buyer paid for. */
  readonly boughtMedia: number;
}

export async function lookAtBotRoutes(options: {
  readonly get: ReturnType<typeof createRevealCrmClient>['get'];
  readonly modelId: string;
  /** Conversation of each buyer, by fan. */
  readonly conversations: ReadonlyMap<string, string>;
  readonly sales: readonly SaleToFind[];
}): Promise<BotRoutesLook> {
  const { get, modelId, sales } = options;
  const ask = async (route: RevealRoute, query: Record<string, string>) => {
    const answer = await get(route, query, z.unknown());
    if (answer.ok) return { body: answer.value, failure: null };
    const { failure } = answer;
    return { body: null, failure: failure.kind === 'refused' ? failure.errorKind : failure.kind };
  };
  type Answer = Awaited<ReturnType<typeof ask>>;

  const buyers = [...options.conversations].slice(0, HISTORIES_OPENED);
  const histories: Answer[] = [];
  let looked = 0;
  let named = 0;
  for (const [fanId, id] of buyers) {
    const answer = await ask(
      { template: '/v1/conversations/:id/ppv-history', id },
      {
        kind: 'paid',
        take: TAKE,
      },
    );
    histories.push(answer);
    const said = JSON.stringify(answer.body);
    const his = sales.filter((sale) => sale.fanId === fanId);
    looked += his.length;
    named += his.filter((sale) => said.includes(JSON.stringify(sale.saleId))).length;
  }
  const messages: Answer[] = [];
  const vault: Answer[] = [];
  for (const [memberId, id] of buyers.slice(0, 1)) {
    messages.push(await ask({ template: '/v1/conversations/:id/messages', id }, { take: TAKE }));
    vault.push(await ask('/v1/vault/medias', { modelId, mediaType: 'All', memberId, take: TAKE }));
  }
  const me = [await ask('/v1/me', {})];
  const list = [await ask('/v1/conversations', { modelId, take: TAKE })];
  const massDms = [await ask('/v1/mass-dms', { modelId })];

  return {
    routes: [
      routeLook('me', me),
      routeLook('conversations', list),
      routeLook('messages', messages),
      routeLook('ppv_history', histories),
      routeLook('vault', vault),
      routeLook('mass_dms', massDms),
    ],
    sales: { looked, named },
    boughtMedia: vault.flatMap((answer) => itemsOf(answer.body) ?? []).filter(isPaid).length,
  };
}

function itemsOf(body: unknown): readonly unknown[] | null {
  const parsed = DataSchema.safeParse(body);
  return parsed.success ? parsed.data.data : null;
}

function isPaid(media: unknown): boolean {
  const parsed = MediaSchema.safeParse(media);
  return parsed.success && [parsed.data.status].flat().includes('paid');
}

function routeLook(
  what: RouteLook['what'],
  answers: readonly { readonly body: unknown; readonly failure: string | null }[],
): RouteLook {
  const read = answers.filter((answer) => answer.failure === null).map((answer) => answer.body);
  const lists = read.flatMap((body) => {
    const items = itemsOf(body);
    return items === null ? [] : [items];
  });
  return {
    what,
    calls: answers.length,
    failures: [...new Set(answers.flatMap(({ failure }) => failure ?? []))],
    items: lists.length === 0 ? null : lists.flat().length,
    shape: shapeOf(read),
  };
}
