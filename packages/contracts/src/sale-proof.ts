import { z } from 'zod';

import { ExternalMediaSchema } from './connector';
import { PlatformSchema } from './enums';
import { ConversationIdSchema, CreatorIdSchema, TeamMemberIdSchema } from './ids';
import { CurrencySchema } from './money';
import { SaleTypeSchema } from './sales-feed';

/**
 * « D'où elle vient » (ADR 0101 §§ 31 to 35): what the conversation Impera read says of one sale, for the validator who
 * decides on it. Facts in the order they happened, never whose the sale is.
 */

/**
 * Who wrote on the creator's side: a member the owner's links name, the agent, or `unknown` (a name nobody linked, or a
 * reader the links are closed to: only the owner reads them, ADR 0170 § 7).
 */
export const SaleProofWriterSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('member'), memberId: TeamMemberIdSchema }),
  z.strictObject({ kind: z.literal('agent') }),
  z.strictObject({ kind: z.literal('unknown') }),
]);
export type SaleProofWriter = z.infer<typeof SaleProofWriterSchema>;

/** `GET /v1/payroll/periods/:period/sale-proof`: the sale named, as the lists of the period name it. */
export const SaleProofQuerySchema = z.object({
  platform: PlatformSchema,
  platformSaleId: z.string().min(1).max(200),
});
export type SaleProofQuery = z.infer<typeof SaleProofQuerySchema>;

export const SaleProofSchema = z.strictObject({
  platform: PlatformSchema,
  platformSaleId: z.string().min(1),
  saleType: SaleTypeSchema,
  paidAt: z.iso.datetime(),
  /** Why the conversation is not told: she is not on this manager's list, or Impera has not read it. */
  missing: z.enum(['out_of_reach', 'no_conversation']).nullable(),
  /** Whose conversation it is, `null` when `missing`. */
  conversation: z
    .strictObject({
      id: ConversationIdSchema,
      creatorId: CreatorIdSchema,
      fanName: z.string(),
    })
    .nullable(),
  /** Who wrote to him in the day before he paid, the first to write first; the message sold is not one of them. */
  talks: z.array(
    z.strictObject({
      by: SaleProofWriterSchema,
      messages: z.number().int().min(1),
      from: z.iso.datetime(),
      to: z.iso.datetime(),
    }),
  ),
  /**
   * The paid message sent to him at this price before he paid; `null` when none is found, or when the sale is not one
   * of a paid message. `candidates` over 1: several carry this price, the last is given and nothing says it is the one.
   */
  send: z
    .strictObject({
      at: z.iso.datetime(),
      by: SaleProofWriterSchema,
      priceMinor: z.number().int().min(0),
      currency: CurrencySchema,
      media: z.array(ExternalMediaSchema.shape.kind),
      candidates: z.number().int().min(1),
    })
    .nullable(),
  /** The members on shift on the account when he paid, access margin included; none told when `out_of_reach`. */
  onShift: z.array(TeamMemberIdSchema),
});
export type SaleProof = z.infer<typeof SaleProofSchema>;
