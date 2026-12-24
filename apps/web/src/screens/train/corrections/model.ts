import {
  DRAFT_CORRECTION_REASON_LABELS,
  type DraftCorrectionReason,
  type DraftCorrectionsView,
} from '@impera/contracts';

/* Lyah › À relire in words: what most corrections were, and what a retouch changed. Pure. */

/** What most of them were, in a few words: a retouch, a refusal and why. */
function mostly(reason: DraftCorrectionReason): string {
  if (reason === 'edited') return 'des retouches';
  if (reason === 'written') return 'des refus avec une raison écrite';
  if (reason === 'none') return 'des refus sans raison';
  return `« ${DRAFT_CORRECTION_REASON_LABELS[reason]} »`;
}

/** What most of them were (« surtout des retouches »); « toutes » when there is one reason; null when none leads. */
export function mostlyLine(view: { readonly counts: DraftCorrectionsView['counts'] }): string | null {
  const [first, second] = [...view.counts].sort((a, b) => b.count - a.count);
  if (first === undefined) return null;
  if (second === undefined) return first.count > 1 ? `toutes ${mostly(first.reason)}` : null;
  return first.count > second.count ? `surtout ${mostly(first.reason)}` : null;
}

/** A piece of a retouched text, and whether the retouch changed it. */
export interface DiffPart {
  readonly text: string;
  readonly changed: boolean;
}

/** Words and the spaces between them, each a token, so that the text joins back as it was. */
const tokens = (text: string): string[] => text.split(/(\s+)/u).filter((token) => token !== '');

/** Past this many words on a side, the whole of each side is said changed rather than compared word by word. */
const DIFF_MAX_TOKENS = 800;

/**
 * What a retouch changed, word by word (Design 21/11: « surligne ce qui a changé, c'est l'information »): the words
 * of `before` that left, and those of `after` that came in, by the longest run of words both keep. Spaces are never
 * marked on their own. The bubbles of a side join with a line break.
 */
export function wordDiff(
  before: readonly string[],
  after: readonly string[],
): { readonly before: readonly DiffPart[]; readonly after: readonly DiffPart[] } {
  const a = tokens(before.join('\n'));
  const b = tokens(after.join('\n'));
  if (a.length > DIFF_MAX_TOKENS || b.length > DIFF_MAX_TOKENS)
    return {
      before: merge(a.map((text) => part(text, true))),
      after: merge(b.map((text) => part(text, true))),
    };
  // The longest common run, from the end, so that walking forward reads it.
  const keep: number[][] = Array.from({ length: a.length + 1 }, () =>
    new Array<number>(b.length + 1).fill(0),
  );
  for (let i = a.length - 1; i >= 0; i -= 1)
    for (let j = b.length - 1; j >= 0; j -= 1) {
      const row = keep[i];
      const below = keep[i + 1];
      if (row === undefined || below === undefined) continue;
      row[j] = a[i] === b[j] ? (below[j + 1] ?? 0) + 1 : Math.max(below[j] ?? 0, row[j + 1] ?? 0);
    }
  const left: DiffPart[] = [];
  const right: DiffPart[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    const word = a[i] ?? '';
    if (word === b[j]) {
      left.push(part(word, false));
      right.push(part(word, false));
      i += 1;
      j += 1;
    } else if ((keep[i + 1]?.[j] ?? 0) >= (keep[i]?.[j + 1] ?? 0)) {
      left.push(part(word, true));
      i += 1;
    } else {
      right.push(part(b[j] ?? '', true));
      j += 1;
    }
  }
  for (; i < a.length; i += 1) left.push(part(a[i] ?? '', true));
  for (; j < b.length; j += 1) right.push(part(b[j] ?? '', true));
  return { before: merge(left), after: merge(right) };
}

/** A space is never a change by itself: it takes the state of what it sits between. */
const part = (text: string, changed: boolean): DiffPart => ({ text, changed: changed && text.trim() !== '' });

/** Neighbours of the same state join; a space between two changed words joins them, so a phrase lights at once. */
function merge(parts: readonly DiffPart[]): DiffPart[] {
  const out: DiffPart[] = [];
  parts.forEach((current, index) => {
    const space = current.text.trim() === '';
    const changed =
      space && (out.at(-1)?.changed ?? false) && (parts[index + 1]?.changed ?? false)
        ? true
        : current.changed;
    const last = out.at(-1);
    if (last?.changed === changed) out[out.length - 1] = { text: last.text + current.text, changed };
    else out.push({ text: current.text, changed });
  });
  return out;
}
