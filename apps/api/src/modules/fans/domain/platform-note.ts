import {
  FAN_CARD_VALUE_MAX,
  FAN_SHEET_LABELS,
  KYC_SLOT_LABELS,
  KycSlotSchema,
  type KycSlot,
} from '@impera/contracts';

import { neverKept } from './card';

/**
 * The note the team writes about a fan on the platform (« Note client »), copied so that Lyah knows it before she
 * writes to him (ADR 0018, avenant du 25/12/2026). The team's words, never his: they confirm nothing about him.
 */

/** What is kept of a note: far above what a person writes, a bound on what a prompt can receive. */
export const PLATFORM_NOTE_MAX = 4_000;

/** The note as Impera keeps it: the lines that hold what his card never keeps are left out (ADR 0085 § 8). */
export function keptNote(note: string): string {
  return note
    .replaceAll('\u0000', '')
    .split(/\r?\n/u)
    .filter((line) => !neverKept(line))
    .join('\n')
    .trim()
    .slice(0, PLATFORM_NOTE_MAX);
}

export interface PlatformNoteLines {
  /** The agency's canvas lines that say something (« Métier : infirmier »), the first of each. */
  readonly canvas: readonly { readonly slot: KycSlot; readonly value: string }[];
  /** Every other line, word for word. */
  readonly others: readonly string[];
}

/** A line by the canvas's word or by his sheet's own (« Localisation », « Ville »): the team writes either. */
const slotOf = (label: string): KycSlot | undefined => {
  const said = label.toLocaleLowerCase('fr');
  return KycSlotSchema.options.find((slot) =>
    [KYC_SLOT_LABELS[slot], FAN_SHEET_LABELS[slot]].some((word) => word.toLocaleLowerCase('fr') === said),
  );
};

/** What is left to read of it once a person settled some of its lines on his sheet. */
export const withoutSettled = (
  lines: PlatformNoteLines,
  settled: Readonly<Partial<Record<KycSlot, string>>>,
): PlatformNoteLines => ({
  ...lines,
  canvas: lines.canvas.filter(({ slot, value }) => settled[slot] !== value),
});

/** The canvas lines apart from the rest: only they may reach the voice, as the same fields of his card do. */
export function platformNoteLines(note: string): PlatformNoteLines {
  const canvas = new Map<KycSlot, string>();
  const others: string[] = [];
  for (const line of note.split('\n').map((one) => one.trim())) {
    if (line === '') continue;
    const [, label = '', value = ''] = /^([^:]+?)\s*:\s*(.*)$/u.exec(line) ?? [];
    const slot = slotOf(label);
    // Longer than a field of his card may be: prose, whatever it starts with, so never for the voice.
    const tooLong = value.length > FAN_CARD_VALUE_MAX;
    if (slot === undefined || tooLong || canvas.has(slot)) others.push(line);
    else if (value !== '') canvas.set(slot, value);
  }
  return { canvas: [...canvas].map(([slot, value]) => ({ slot, value })), others };
}
