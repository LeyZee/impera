import { KYC_ASKABLE, KYC_SLOT_LABELS, type KycSlot } from '@impera/contracts';

/**
 * What she may ask him (ADR 0085 § 2): the six slots of `KYC_ASKABLE`. The rest of his card is noted when he talks
 * about it, or observed, never asked: a rule of code, whatever the brain names.
 */

const normalized = (word: string): string => word.trim().toLowerCase();

/** The slots she may ask about, by code and by the canvas line the prompt names them with (« Prénom »). */
const ASKABLE_WORDS = new Set(
  KYC_ASKABLE.flatMap((slot) => [normalized(slot), normalized(KYC_SLOT_LABELS[slot])]),
);

/** Her canvas lines, in her order, without those never asked: what the brain's prompt reads. */
export function askableSlots(collect: readonly KycSlot[]): KycSlot[] {
  return collect.filter((slot) => KYC_ASKABLE.includes(slot));
}

/**
 * Her canvas lines with active selling on (ADR 0196, lot 2): the lines she must know before his first script come
 * first, in her order, then the others. The brain names what to learn next in that order, so she goes and gets what
 * holds the first sale before anything else; the slots are the same, only their order moves.
 */
export function firstSaleLinesFirst(slots: readonly KycSlot[], firstSale: readonly KycSlot[]): KycSlot[] {
  const needed = new Set(firstSale);
  return [...slots.filter((slot) => needed.has(slot)), ...slots.filter((slot) => !needed.has(slot))];
}

/** The brain's reading with only what she may ask left in `kycMissing`: the voice never brings up the rest. */
export function askableOnly<T extends { readonly kycMissing: readonly string[] }>(brief: T): T {
  return { ...brief, kycMissing: brief.kycMissing.filter((slot) => ASKABLE_WORDS.has(normalized(slot))) };
}
