import {
  ConversationIdSchema,
  CreatorIdSchema,
  newId,
  PlatformAccountIdSchema,
  SaleProofSchema,
  type SaleProofWriter,
} from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import { saleProofOf, type SaleTrail } from '../sale-proof';
import { NO_SALES, type SaleForPay } from '../sales';

import { member, P2 } from './fixtures';

/** ADR 0101 §§ 31 to 35: what a proof says, and what it leaves unsaid. Everything is invented. */
const ACCOUNT = newId(PlatformAccountIdSchema);
const CREATOR = newId(CreatorIdSchema);
const theo = member();
const lea = member();
const PAID = new Date('2025-03-17T20:47:00.000Z');

const line = (patch: Partial<SaleForPay> = {}): SaleForPay => ({
  platform: 'reveal',
  platformSaleId: 'proof-001',
  event: 'sale',
  platformAccountId: ACCOUNT,
  saleType: 'ppv',
  status: 'paid',
  occurredAt: PAID,
  period: P2,
  saleOccurredAt: PAID,
  salePeriod: P2,
  currency: 'EUR',
  netMinor: 900,
  author: { kind: 'member', memberId: lea.id, linkVersion: 'link-1' },
  platformChatterId: 'chatter_lea',
  ...patch,
});

const at = (clock: string): Date => new Date(`2025-03-17T${clock}:00.000Z`);
const trail = (patch: Partial<SaleTrail> = {}): SaleTrail => ({
  conversationId: newId(ConversationIdSchema),
  fanName: 'Fan inventé',
  talks: [
    { author: 'human', senderLabel: 'Léa R', messages: 1, from: at('20:40'), to: at('20:40') },
    { author: 'human', senderLabel: 'Théo', messages: 30, from: at('19:10'), to: at('20:20') },
    { author: 'human', senderLabel: 'Théo bis', messages: 4, from: at('19:05'), to: at('20:28') },
  ],
  send: {
    author: 'human',
    senderLabel: null,
    at: at('20:34'),
    priceMinor: 1_800,
    currency: 'EUR',
    media: ['image'],
  },
  candidates: 1,
  ...patch,
});
const WRITERS: ReadonlyMap<string, SaleProofWriter> = new Map<string, SaleProofWriter>([
  ['Théo', { kind: 'member', memberId: theo.id }],
  ['Théo bis', { kind: 'member', memberId: theo.id }],
  ['Léa R', { kind: 'member', memberId: lea.id }],
]);

const proof = (
  one: SaleForPay,
  told: Parameters<typeof saleProofOf>[0]['trail'],
  writers: ReadonlyMap<string, SaleProofWriter> = WRITERS,
) =>
  SaleProofSchema.parse(
    saleProofOf({
      line: one,
      paidAt: PAID,
      creatorId: CREATOR,
      trail: told,
      writers,
      sales: {
        ...NO_SALES,
        shifts: [
          {
            memberId: theo.id,
            platformAccountId: ACCOUNT,
            startsAt: at('17:00'),
            endsAt: at('21:00'),
            stopped: false,
          },
        ],
      },
    }),
  );

describe('la preuve d’une vente (ADR 0101 §§ 31 à 35)', () => {
  it('tells who wrote, the first first, two names of one member as one', () => {
    expect(proof(line(), trail()).talks).toEqual([
      {
        by: { kind: 'member', memberId: theo.id },
        messages: 34,
        from: at('19:05').toISOString(),
        to: at('20:28').toISOString(),
      },
      {
        by: { kind: 'member', memberId: lea.id },
        messages: 1,
        from: at('20:40').toISOString(),
        to: at('20:40').toISOString(),
      },
    ]);
  });

  it('takes the platform’s word on who sent the only message at this price', () => {
    expect(proof(line(), trail()).send?.by).toEqual({ kind: 'member', memberId: lea.id });
    expect(proof(line({ author: { kind: 'agent', linkVersion: 'l' } }), trail()).send?.by).toEqual({
      kind: 'agent',
    });
  });

  it('never guesses the sender between several messages, nor of a Mass DM', () => {
    const several = proof(line(), trail({ candidates: 2 })).send;
    expect(several).toMatchObject({ by: { kind: 'unknown' }, candidates: 2 });
    expect(proof(line({ saleType: 'mass_dm' }), trail()).send?.by).toEqual({ kind: 'unknown' });
  });

  it('leaves the names unknown to a reader the links are closed to', () => {
    const read = proof(line(), trail(), new Map());
    expect(read.talks).toEqual([
      {
        by: { kind: 'unknown' },
        messages: 35,
        from: at('19:05').toISOString(),
        to: at('20:40').toISOString(),
      },
    ]);
  });

  it('says why nothing is told: who was on shift too, unless she is not on this reader’s list', () => {
    expect(proof(line(), 'out_of_reach')).toMatchObject({
      missing: 'out_of_reach',
      conversation: null,
      talks: [],
      send: null,
      onShift: [],
    });
    expect(proof(line(), 'no_conversation')).toMatchObject({
      missing: 'no_conversation',
      onShift: [theo.id],
    });
    expect(proof(line(), trail({ send: null, candidates: 0 }))).toMatchObject({ missing: null, send: null });
  });
});
