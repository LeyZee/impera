import { sql } from '@impera/db';

/**
 * Who sold, for the screens on Lyah (choix de Charles, 21/12/2026: « Le registre des ventes »): the platform's own
 * register, as « Qui a vendu » sums it, never the paid messages. A sale of the instants given, by the owner's link of
 * its chatter: the agent (`ai`) or a member of the team (`human`); a sale of nobody or of a chatter nobody linked is
 * neither, nor is a Mass DM, whoever made it (ADR 0101 § 29). What the fan paid, VAT included, less its refund whenever refunded (at most one: the register is unique by
 * sale and event). To read inside the creator's tenant: `sold` has `side`, `occurred_at`, `currency`, `minor`.
 */
export const registerSales = (creatorId: string, fromAt: string, toAt: string): ReturnType<typeof sql> => sql`
  select case c.kind when 'agent' then 'ai' else 'human' end as side, l.occurred_at, l.currency,
         greatest(l.gross_incl_vat_minor - coalesce(r.gross_incl_vat_minor, 0), 0) as minor
    from platform_sales l
    join sales_feed_chatters c
      on c.platform = l.platform and c.platform_chatter_id = l.platform_chatter_id
     and (c.kind = 'agent' or (c.kind = 'member' and c.member_id is not null))
    left join platform_sales r
      on r.creator_id = l.creator_id and r.event = 'refund'
     and r.platform = l.platform and r.platform_sale_id = l.platform_sale_id
   where l.creator_id = ${creatorId}::uuid and l.event = 'sale' and l.sale_type <> 'mass_dm'
     and l.occurred_at >= ${fromAt}::timestamptz and l.occurred_at < ${toAt}::timestamptz`;
