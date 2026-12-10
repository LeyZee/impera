import { KYC_SLOT_LABELS, KycSlotSchema, type KycSlot } from '@impera/contracts';

/** A value of his card for one canvas line, as the fans module gives it: its items, never a guess (ADR 0117 § 4). */
export interface NoteSlotValue {
  readonly slot: KycSlot;
  readonly items: readonly string[];
}

/**
 * The agency's block for his client note (ADR 0117 § 4, lot a en petit): one canvas line per value, `<label> : <items>`
 * in the canvas order, a list joined by commas. A line break inside a value is flattened: one value, one line. Empty
 * when there is nothing to write. Which lines of the note it fills is the adapter's (only the empty ones).
 */
export function agencyNoteBlock(values: readonly NoteSlotValue[]): string {
  const bySlot = new Map(values.map((value) => [value.slot, value.items]));
  return KycSlotSchema.options
    .flatMap((slot) => {
      const text = (bySlot.get(slot) ?? [])
        .map((item) => item.replace(/\s+/gu, ' ').trim())
        .filter((item) => item !== '')
        .join(', ');
      return text === '' ? [] : [`${KYC_SLOT_LABELS[slot]} : ${text}`];
    })
    .join('\n');
}
