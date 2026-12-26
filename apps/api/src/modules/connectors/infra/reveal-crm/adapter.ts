import {
  CurrencySchema,
  SaleAmountsSchema,
  SaleStatusSchema,
  SaleTypeSchema,
  type PlatformModelStatus,
  type PlatformSale,
  type SaleEvent,
  type SaleStatus,
  type SaleType,
  type SalesFeedCapability,
} from '@impera/contracts';
import { z } from 'zod';

import { SALES_FEED_TIME_ZONES } from '../../domain/sale-days';
import type { DateRange, PlatformSalesFeed, UnknownValue } from '../../domain/sales-feed';

import { createRevealCrmClient, type RevealCrmOptions } from './client';
import {
  RevealChatterDailyStatsSchema,
  RevealChatterPeriodSchema,
  RevealCreatedWebhookSchema,
  RevealChattersSchema,
  RevealDailyStatsSchema,
  RevealModelsSchema,
  RevealSalesPageSchema,
  RevealTrackingLinkDailySchema,
  RevealTrackingLinksSchema,
} from './wire';

/** The zone Reveal counts its statistics' days in; an answer in another one is not read. */
const REVEAL_TIME_ZONE = SALES_FEED_TIME_ZONES.reveal;
/** The most `/v1/sales` gives in one page. */
const PAGE_SIZE = 500;
/**
 * Reveal's agency keys start with `rvl_` (its documentation; the rest of the shape is not given): a paste that does
 * not, or holds a space, is refused before any call.
 */
export function isPlausibleRevealKey(key: string): boolean {
  return key.startsWith('rvl_') && key.length >= 12 && !/\s/.test(key);
}

const EVENTS: Readonly<Record<string, SaleEvent>> = { sale_created: 'sale', sale_refunded: 'refund' };

/** Reveal's model statuses (camelCase) in the contract's words; any other value reads as `other`. */
const MODEL_STATUSES: ReadonlyMap<string, PlatformModelStatus> = new Map([
  ['validated', 'validated'],
  ['pending', 'pending'],
  ['onboardingChangesRequested', 'onboarding_changes_requested'],
  ['refused', 'refused'],
  ['banned', 'banned'],
]);

/** A photo address kept only when it is a valid `https` URL; anything else reads as no photo. */
function httpsUrl(value: string | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  return HttpsUrlSchema.safeParse(value).success ? value : null;
}
const HttpsUrlSchema = z.url({ protocol: /^https$/ });

/** A value Reveal says may grow: known, or `other` with its raw value kept and signalled. */
function mapped<T extends string>(
  schema: z.ZodType<T>,
  value: string,
  field: UnknownValue['field'],
  unknown: UnknownValue[],
): { value: T | 'other'; raw: string | null } {
  const parsed = schema.safeParse(value);
  if (parsed.success && parsed.data !== 'other') return { value: parsed.data, raw: null };
  unknown.push({ field, value });
  return { value: 'other', raw: value };
}

export function createRevealSalesFeed(options: RevealCrmOptions): PlatformSalesFeed {
  const { call, get } = createRevealCrmClient(options);

  return {
    platform: 'reveal',
    capabilities: ['sales', 'stats', 'team'],
    timeZone: REVEAL_TIME_ZONE,

    async verify() {
      // ADR 0050 § 4: `/v1/models` for the Statistiques access, `/v1/sales` for the Ventes access; both are needed.
      const models = await get('/v1/models', {}, RevealModelsSchema);
      if (!models.ok) return models;
      const sales = await get('/v1/sales', { take: '1' }, RevealSalesPageSchema);
      if (!sales.ok) return sales;
      const opened: readonly SalesFeedCapability[] = ['sales', 'stats', 'team'];
      return { ok: true, value: opened };
    },

    async readSales(position) {
      const page = await get(
        '/v1/sales',
        { since: position ?? undefined, take: String(PAGE_SIZE) },
        RevealSalesPageSchema,
      );
      if (!page.ok) return page;
      const currency = CurrencySchema.safeParse(page.value.currency);
      if (!currency.success) {
        return { ok: false, failure: { kind: 'unexpected_answer', detail: '/v1/sales: currency' } };
      }
      const unknown: UnknownValue[] = [];
      const sales: PlatformSale[] = [];
      for (const line of page.value.data) {
        const event = EVENTS[line.event];
        if (event === undefined) {
          // Nothing to record it as: skipped and signalled, the cursor moves past it like any line.
          unknown.push({ field: 'event', value: line.event });
          continue;
        }
        const { sale } = line;
        const amounts = SaleAmountsSchema.safeParse({
          grossInclVat: sale.amountTtc,
          grossExclVat: sale.amountHt,
          net: sale.netAmount,
          agency: sale.agencyRevenue,
          creator: sale.modelRevenue,
        });
        if (!amounts.success) {
          // Amounts that do not add up (net ≠ agency + model) or out of order (net ≤ HT ≤ TTC): no line of this page is
          // recorded, the cursor stays. The detail names the rule, never a value.
          return {
            ok: false,
            failure: {
              kind: 'unexpected_answer',
              detail: `/v1/sales: ${amounts.error.issues[0]?.message ?? 'amounts'}`,
            },
          };
        }
        const type = mapped<SaleType>(SaleTypeSchema, sale.type, 'type', unknown);
        const status = mapped<SaleStatus>(SaleStatusSchema, sale.status, 'status', unknown);
        sales.push({
          position: line.cursor,
          platformSaleId: sale.id,
          event,
          type: type.value,
          rawType: type.raw,
          status: status.value,
          rawStatus: status.raw,
          occurredAt: new Date(line.occurredAt).toISOString(),
          platformModelId: sale.modelId,
          platformChatterId: sale.chatterId,
          platformFanId: sale.fan?.memberId ?? null,
          currency: currency.data,
          amounts: amounts.data,
        });
      }
      const last = page.value.data.at(-1);
      return {
        ok: true,
        value: {
          sales,
          endPosition: page.value.pageInfo.endCursor ?? last?.cursor ?? position,
          hasMore: page.value.pageInfo.hasNextPage,
          unknown,
        },
      };
    },

    async listModels() {
      const models = await get('/v1/models', {}, RevealModelsSchema);
      if (!models.ok) return models;
      return {
        ok: true,
        value: models.value.data.map((model) => ({
          platformModelId: model.modelId,
          handle: model.userName,
          displayName: model.displayName,
          isActive: model.isActive,
          status: MODEL_STATUSES.get(model.status) ?? 'other',
          rawStatus: model.status,
          avatarUrl: httpsUrl(model.avatarUrl),
        })),
      };
    },

    async listChatters() {
      const chatters = await get('/v1/chatters', {}, RevealChattersSchema);
      if (!chatters.ok) return chatters;
      return {
        ok: true,
        value: chatters.value.data.map((chatter) => ({
          platformChatterId: chatter.chatterId,
          firstName: chatter.firstName,
          lastName: chatter.lastName,
          email: chatter.email ?? null,
          role: chatter.role ?? '',
          isBot: chatter.isBot,
          isExternal: chatter.isExternal,
          removedAt: chatter.removedAt === null ? null : new Date(chatter.removedAt).toISOString(),
          platformModelIds: chatter.modelIds,
        })),
      };
    },

    async dailyStats(range: DateRange) {
      const stats = await get('/v1/stats/daily', { from: range.from, to: range.to }, RevealDailyStatsSchema);
      if (!stats.ok) return stats;
      if (stats.value.timezone !== undefined && stats.value.timezone !== REVEAL_TIME_ZONE) {
        return { ok: false, failure: { kind: 'unexpected_answer', detail: '/v1/stats/daily: timezone' } };
      }
      return {
        ok: true,
        value: stats.value.data.map((row) => ({
          date: row.date,
          platformModelId: row.modelId,
          newSubscribers: row.newSubscribers,
          unsubscribes: row.unsubscribes ?? null,
          activeSubscribers: row.activeSubscribers,
          renewals: row.renewals ?? null,
          revenueInclVat: row.revenueTtc,
          revenueExclVat: row.revenueHt,
          agency: row.agencyRevenue,
          creator: row.modelRevenue,
          ppvPurchased: row.ppvPurchased,
          ppvSent: row.ppvSent,
          messagesSent: row.messagesSent,
          messagesReceived: row.messagesReceived,
        })),
      };
    },

    async chatterDailyStats(range: DateRange) {
      const stats = await get(
        '/v1/stats/chatters/daily',
        { from: range.from, to: range.to },
        RevealChatterDailyStatsSchema,
      );
      if (!stats.ok) return stats;
      if (stats.value.timezone !== undefined && stats.value.timezone !== REVEAL_TIME_ZONE) {
        return {
          ok: false,
          failure: { kind: 'unexpected_answer', detail: '/v1/stats/chatters/daily: timezone' },
        };
      }
      for (const row of stats.value.data) {
        if (row.netRevenue !== row.agencyRevenue + row.modelRevenue) {
          return {
            ok: false,
            failure: { kind: 'unexpected_answer', detail: '/v1/stats/chatters/daily: net ≠ agency + model' },
          };
        }
      }
      return {
        ok: true,
        value: stats.value.data.map((row) => ({
          date: row.date,
          platformChatterId: row.chatterId,
          platformModelId: row.modelId,
          salesCount: row.salesCount,
          revenueInclVat: row.revenueTtc,
          agency: row.agencyRevenue,
          creator: row.modelRevenue,
          ppvPurchased: row.ppvPurchased,
          ppvSent: row.ppvSent,
          messagesSent: row.messagesSent,
        })),
      };
    },

    async chatterPeriod(range: DateRange) {
      const path = '/v1/chatter-stats';
      const stats = await get(path, { from: range.from, to: range.to }, RevealChatterPeriodSchema);
      if (!stats.ok) return stats;
      if (stats.value.timezone !== undefined && stats.value.timezone !== REVEAL_TIME_ZONE)
        return { ok: false, failure: { kind: 'unexpected_answer', detail: `${path}: timezone` } };
      const counts = (row: z.output<typeof RevealChatterPeriodSchema>['data' | 'chatters'][number]) => ({
        fansContacted: row.fansContacted,
        fansBuyers: row.fansBuyers,
        ppvSent: row.ppvSent,
        ppvPurchased: row.ppvUnlocked,
        messagesSent: row.messagesSent,
        scriptMessagesSent: row.scriptMessagesSent,
      });
      const rounded = (value: number | null) => (value === null ? null : Math.round(value));
      return {
        ok: true,
        value: {
          // The line of nobody is no one's work, as in the days by chatter.
          chatters: stats.value.chatters.flatMap((row) =>
            row.chatterId === null
              ? []
              : [
                  {
                    platformChatterId: row.chatterId,
                    ...counts(row),
                    replySeconds: rounded(row.medianResponseTimeSeconds),
                    repliesUnder5MinPct: rounded(row.responsesUnder5MinPct),
                    repliesMeasured: row.responsesMeasured,
                  },
                ],
          ),
          byModel: stats.value.data.flatMap((row) =>
            row.chatterId === null
              ? []
              : [{ platformChatterId: row.chatterId, platformModelId: row.modelId, ...counts(row) }],
          ),
        },
      };
    },

    async trackingLinks() {
      const links = await get('/v1/tracking-links', {}, RevealTrackingLinksSchema);
      if (!links.ok) return links;
      // Amounts are read in euros only: another currency would be added to euros without a word (ADR 0011).
      if (links.value.currency !== 'EUR') {
        return { ok: false, failure: { kind: 'unexpected_answer', detail: '/v1/tracking-links: currency' } };
      }
      return {
        ok: true,
        value: links.value.data.map((link) => ({
          platformLinkId: link.trackingLinkId,
          platformModelId: link.modelId,
          name: link.name,
          url: link.url ?? null,
          createdAt: new Date(link.createdAt).toISOString(),
          clicks: link.clicks,
          newSubscribers: link.newSubscribers,
          paidSubscribers: link.paidSubscribers,
          revenueInclVat: link.revenueTtc,
          revenueNet: link.netRevenue ?? null,
        })),
      };
    },

    async trackingLinkDays(range: DateRange) {
      const path = '/v1/stats/tracking-links/daily';
      const days = await get(path, { from: range.from, to: range.to }, RevealTrackingLinkDailySchema);
      if (!days.ok) return days;
      if (days.value.timezone !== undefined && days.value.timezone !== REVEAL_TIME_ZONE) {
        return { ok: false, failure: { kind: 'unexpected_answer', detail: `${path}: timezone` } };
      }
      if (days.value.currency !== 'EUR') {
        return { ok: false, failure: { kind: 'unexpected_answer', detail: `${path}: currency` } };
      }
      return {
        ok: true,
        value: days.value.data.map((row) => ({
          date: row.date,
          platformLinkId: row.trackingLinkId,
          platformModelId: row.modelId,
          clicks: row.clicks,
          newSubscribers: row.newSubscribers,
          revenueInclVat: row.revenueTtc,
          revenueNet: row.netRevenue ?? null,
        })),
      };
    },

    async createWebhook(url) {
      const register = (modelId?: string) =>
        get('/v1/webhooks', {}, RevealCreatedWebhookSchema, 'POST', {
          url,
          events: ['sale_created', 'sale_refunded'],
          ...(modelId === undefined ? {} : { modelId }),
        });
      let created = await register();
      if (
        !created.ok &&
        created.failure.kind === 'unexpected_answer' &&
        created.failure.detail === 'HTTP 400'
      ) {
        // A key limited to some models must name one, and nothing says beforehand that it is limited. With several, one
        // webhook would leave the others' sales out without a word: the refusal stands, the sales keep being polled.
        const models = await get('/v1/models', {}, RevealModelsSchema);
        const [only, ...others] = models.ok ? models.value.data : [];
        if (only !== undefined && others.length === 0) created = await register(only.modelId);
      }
      if (!created.ok) return created;
      const webhook = 'data' in created.value ? created.value.data : created.value;
      return { ok: true, value: { platformWebhookId: webhook.id, secret: webhook.secret } };
    },

    async deleteWebhook(platformWebhookId) {
      const removed = await call('DELETE', `/v1/webhooks/${encodeURIComponent(platformWebhookId)}`, {});
      // Already gone at Reveal (404, the documentation's « webhook inconnu »): what was asked is true.
      if (
        !removed.ok &&
        removed.failure.kind === 'unexpected_answer' &&
        removed.failure.detail === 'HTTP 404'
      ) {
        return { ok: true, value: null };
      }
      return removed.ok ? { ok: true, value: null } : { ok: false, failure: removed.failure };
    },
  };
}
