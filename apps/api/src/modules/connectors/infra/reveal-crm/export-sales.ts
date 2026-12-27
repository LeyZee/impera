import { z } from 'zod';

import { lookAtBotRoutes, type BotRoutesLook } from './bot-routes';
import { createRevealCrmClient, type SalesFeedFetch } from './client';

/**
 * Whether Reveal's export ties a message to its sale and to its Mass DM (ADR 0050): the fields exist, but the look of
 * 24/12/2026 met no paid message. It starts from sales the register already has, opens those fans' conversations only,
 * and says counts, never a value. Read only, nothing stored nor logged.
 */

const CONVERSATIONS = '/v1/export/conversations';
/** Bounds of a look, not of a reading: what lies past them is said not found, never guessed. */
const LIST_PAGES_MAX = 10;
const MESSAGE_PAGES_MAX = 4;
/** A paid message may be bought days after it was sent. */
const SENT_BEFORE_MS = 14 * 24 * 3_600_000;

const PageInfoSchema = z.object({ hasNextPage: z.boolean(), endCursor: z.string().nullable() });
const ListSchema = z.object({
  data: z.array(z.object({ id: z.string().min(1), memberId: z.string().min(1) })),
  pageInfo: PageInfoSchema,
});
const MessagesSchema = z.object({
  data: z.array(
    z.object({
      id: z.string().min(1),
      massDMId: z.string().nullish(),
      bundle: z
        .object({ isPaid: z.unknown(), saleId: z.string().nullish(), purchasedAt: z.string().nullish() })
        .nullish(),
    }),
  ),
  pageInfo: PageInfoSchema,
});
type Message = z.output<typeof MessagesSchema>['data'][number];

/** One sale of the register to look for in the export. */
export interface SaleToFind {
  readonly saleId: string;
  readonly fanId: string;
  readonly type: 'ppv' | 'mass_dm';
  readonly occurredAt: Date;
}

/** What the export says of the sales of one type. */
interface SalesFound {
  readonly sales: number;
  /** Their fan's conversation is in the export. */
  readonly conversations: number;
  /** A message carries this very sale's id. */
  readonly tied: number;
  /** That message also names its Mass DM. */
  readonly tiedToMassDm: number;
}

export interface ExportSalesLook {
  readonly calls: number;
  /** Calls Reveal refused or answered otherwise than documented: the counts then say less than the export holds. */
  readonly failed: number;
  readonly ppv: SalesFound;
  readonly massDm: SalesFound;
  /** Over every message read, once each. */
  readonly messages: {
    readonly read: number;
    readonly paidContent: number;
    readonly paid: number;
    readonly withSaleId: number;
    readonly withPurchaseDate: number;
    readonly withMassDm: number;
  };
  /** The same buyers, and the key itself, through the routes of the bot documentation. */
  readonly bot: BotRoutesLook;
}

export async function lookAtRevealExportSales(options: {
  readonly key: string;
  readonly modelId: string;
  readonly sales: readonly SaleToFind[];
  readonly fetch: SalesFeedFetch;
  readonly baseUrl?: string;
}): Promise<ExportSalesLook> {
  const { modelId, sales } = options;
  const { get } = createRevealCrmClient(options);
  const wanted = new Set(sales.map((sale) => sale.fanId));
  const conversations = new Map<string, string>();
  const messages = new Map<string, Message>();
  let calls = 0;
  let failed = 0;

  let cursor: string | undefined;
  for (let page = 0; page < LIST_PAGES_MAX && conversations.size < wanted.size; page += 1) {
    calls += 1;
    const answer = await get(CONVERSATIONS, { modelId, take: '200', cursor }, ListSchema);
    if (!answer.ok) {
      failed += 1;
      break;
    }
    for (const one of answer.value.data)
      if (wanted.has(one.memberId)) conversations.set(one.memberId, one.id);
    cursor = answer.value.pageInfo.endCursor ?? undefined;
    if (!answer.value.pageInfo.hasNextPage || cursor === undefined) break;
  }

  for (const [fanId, id] of conversations) {
    const first = Math.min(
      ...sales.filter((sale) => sale.fanId === fanId).map((sale) => sale.occurredAt.getTime()),
    );
    const since = new Date(first - SENT_BEFORE_MS).toISOString();
    let after: string | undefined;
    for (let page = 0; page < MESSAGE_PAGES_MAX; page += 1) {
      calls += 1;
      const answer = await get(
        { template: `${CONVERSATIONS}/:id/messages`, id },
        { modelId, take: '500', since, cursor: after },
        MessagesSchema,
      );
      if (!answer.ok) {
        failed += 1;
        break;
      }
      for (const message of answer.value.data) messages.set(message.id, message);
      after = answer.value.pageInfo.endCursor ?? undefined;
      if (!answer.value.pageInfo.hasNextPage || after === undefined) break;
    }
  }

  const bot = await lookAtBotRoutes({ get, modelId, conversations, sales });
  const all = [...messages.values()];
  const bySale = new Map(
    all.flatMap((message): [string, Message][] =>
      message.bundle?.saleId ? [[message.bundle.saleId, message]] : [],
    ),
  );
  const foundOf = (type: SaleToFind['type']): SalesFound => {
    const ofType = sales.filter((sale) => sale.type === type);
    const tied = ofType.flatMap((sale) => bySale.get(sale.saleId) ?? []);
    return {
      sales: ofType.length,
      conversations: ofType.filter((sale) => conversations.has(sale.fanId)).length,
      tied: tied.length,
      tiedToMassDm: tied.filter((message) => message.massDMId).length,
    };
  };
  const count = (is: (message: Message) => boolean): number => all.filter(is).length;
  return {
    calls,
    failed,
    ppv: foundOf('ppv'),
    massDm: foundOf('mass_dm'),
    messages: {
      read: all.length,
      paidContent: count((message) => message.bundle != null),
      paid: count((message) => message.bundle?.isPaid === true),
      withSaleId: bySale.size,
      withPurchaseDate: count((message) => Boolean(message.bundle?.purchasedAt)),
      withMassDm: count((message) => Boolean(message.massDMId)),
    },
    bot,
  };
}
