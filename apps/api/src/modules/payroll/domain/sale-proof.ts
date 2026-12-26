import type {
  ConversationId,
  CreatorId,
  Currency,
  ExternalMedia,
  SaleProof,
  SaleProofWriter,
} from '@impera/contracts';

import { membersOnShiftAt, type SaleForPay, type SalesSnapshot } from './sales';

/*
 * « D'où elle vient » (ADR 0101 §§ 31 to 35), pure: the facts of one sale, in the validator's hands. It never says whose
 * the sale is: only « Donner à … » does, with its note.
 */

/** Who wrote a message as it is kept: the agent, or a person under the name the platform showed. */
interface Written {
  readonly author: 'ai' | 'human';
  readonly senderLabel: string | null;
}

/** The messages one name sent him in the day before he paid. */
interface TrailTalk extends Written {
  readonly messages: number;
  readonly from: Date;
  readonly to: Date;
}

/** A paid message sent to him at the sale's price before he paid. */
interface TrailSend extends Written {
  readonly at: Date;
  readonly priceMinor: number;
  readonly currency: Currency;
  readonly media: readonly ExternalMedia['kind'][];
}

/** What his conversation says of the sale (`conversations`' `saleTrailForPay`): the last message at its price, if any. */
export interface SaleTrail {
  readonly conversationId: ConversationId;
  readonly fanName: string;
  readonly talks: readonly TrailTalk[];
  readonly send: TrailSend | null;
  readonly candidates: number;
}

/** Why the conversation is not told: closed to this reader, or not read by Impera. */
export type UntoldTrail = 'out_of_reach' | 'no_conversation';

const UNKNOWN: SaleProofWriter = { kind: 'unknown' };

const writerKey = (one: SaleProofWriter): string => (one.kind === 'member' ? one.memberId : one.kind);

/** Two names of one member are one writer; those nobody linked are told together, as unknown. */
function talksOf(
  talks: readonly TrailTalk[],
  writerOf: (one: Written) => SaleProofWriter,
): SaleProof['talks'] {
  const byWriter = new Map<string, { by: SaleProofWriter; messages: number; from: Date; to: Date }>();
  for (const talk of talks) {
    const by = writerOf(talk);
    const key = writerKey(by);
    const known = byWriter.get(key);
    byWriter.set(key, {
      by,
      messages: (known?.messages ?? 0) + talk.messages,
      from: known === undefined || talk.from < known.from ? talk.from : known.from,
      to: known === undefined || talk.to > known.to ? talk.to : known.to,
    });
  }
  return [...byWriter.values()]
    .sort((a, b) => a.from.getTime() - b.from.getTime() || a.to.getTime() - b.to.getTime())
    .map((one) => ({ ...one, from: one.from.toISOString(), to: one.to.toISOString() }));
}

/** The platform's own word on who sold a PPV: the one who sent it (ADR 0101 § 23). */
function sellerOf(line: SaleForPay): SaleProofWriter {
  if (line.saleType !== 'ppv') return UNKNOWN;
  if (line.author.kind === 'member') return { kind: 'member', memberId: line.author.memberId };
  return line.author.kind === 'agent' ? { kind: 'agent' } : UNKNOWN;
}

/**
 * The proof of `line`'s sale, paid at `paidAt`. `writers`: whom the owner's links give each name to, empty for a reader
 * they are closed to. A message whose name says nothing takes the platform's word on the sale, when it is the only one
 * at this price: between several, that would be a guess. A manager reads that word too: the lists of the period already
 * name to them the member each sale would pay.
 */
export function saleProofOf(input: {
  readonly line: SaleForPay;
  readonly paidAt: Date;
  readonly creatorId: CreatorId;
  readonly trail: SaleTrail | UntoldTrail;
  readonly writers: ReadonlyMap<string, SaleProofWriter>;
  readonly sales: SalesSnapshot;
}): SaleProof {
  const { line, paidAt, creatorId, trail, writers, sales } = input;
  const facts = {
    platform: line.platform,
    platformSaleId: line.platformSaleId,
    saleType: line.saleType,
    paidAt: paidAt.toISOString(),
    onShift: membersOnShiftAt(sales, line.platformAccountId, paidAt),
  };
  if (typeof trail === 'string')
    return {
      ...facts,
      missing: trail,
      conversation: null,
      talks: [],
      send: null,
      // A manager reads the planning of the creators on his list only: who held the shift is as closed as the rest.
      onShift: trail === 'out_of_reach' ? [] : facts.onShift,
    };
  const writerOf = (one: Written): SaleProofWriter => {
    if (one.author === 'ai') return { kind: 'agent' };
    return one.senderLabel === null ? UNKNOWN : (writers.get(one.senderLabel) ?? UNKNOWN);
  };
  const { send, candidates } = trail;
  const sentBy = send === null ? UNKNOWN : writerOf(send);
  return {
    ...facts,
    missing: null,
    conversation: { id: trail.conversationId, creatorId, fanName: trail.fanName },
    talks: talksOf(trail.talks, writerOf),
    send:
      send === null
        ? null
        : {
            at: send.at.toISOString(),
            by: sentBy.kind === 'unknown' && candidates === 1 ? sellerOf(line) : sentBy,
            priceMinor: send.priceMinor,
            currency: send.currency,
            media: [...send.media],
            candidates,
          },
  };
}
