import {
  CAPTION_HINT_LABELS,
  CAPTION_PROPOSALS,
  CAPTION_STYLE_LABELS,
  CaptionHintSchema,
  DECISION_OTHER_IDEAS_MAX,
  mechanicFaults,
  type CaptionStyle,
  type DecisionAnswer,
  type EngagementMechanic,
  type MechanicFault,
  type NewCreatorDecision,
} from '@impera/contracts';
import { z } from 'zod';

import { captionFaults, type CaptionFault } from './caption-guard';
import { CaptionHintUnknown } from './errors';

/** A caption as the model wrote it: its style, the engagement mechanic it carries (ADR 0190) and its text. */
export interface WrittenCaption {
  readonly style: CaptionStyle;
  readonly mechanic: EngagementMechanic;
  readonly text: string;
}

/** What the guard and the code keep of what the model wrote. */
export interface KeptCaptions {
  /**
   * The captions that pass, each style, each mechanic and each text once, in the order written; `CAPTION_PROPOSALS` at
   * most.
   */
  readonly kept: readonly WrittenCaption[];
  /** What refused the others: rule names only, for the one rewrite and the audit, never a text. */
  readonly refusedBy: readonly CaptionRefusal[];
}

const folded = (text: string): string =>
  text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

/** A rule that refused a caption: the guard of the caption, its mechanic's, or a mechanic the code did not give. */
type CaptionRefusal = CaptionFault | MechanicFault | 'mechanic_not_given';

/**
 * Reads what the model wrote against the mechanics the code gave (ADR 0190): a caption the guards refuse, a mechanic
 * not given, a style, a mechanic or a text given twice, are left out.
 */
export function keepCaptions(
  written: readonly WrittenCaption[],
  given: readonly EngagementMechanic[],
): KeptCaptions {
  const kept: WrittenCaption[] = [];
  const refusedBy = new Set<CaptionRefusal>();
  const styles = new Set<CaptionStyle>();
  const mechanics = new Set<EngagementMechanic>();
  const texts = new Set<string>();
  for (const caption of written) {
    const text = caption.text.trim();
    const faults: CaptionRefusal[] = [...captionFaults(text), ...mechanicFaults(text, caption.mechanic)];
    if (!given.includes(caption.mechanic)) faults.push('mechanic_not_given');
    for (const fault of faults) refusedBy.add(fault);
    if (faults.length > 0) continue;
    if (styles.has(caption.style) || mechanics.has(caption.mechanic) || texts.has(folded(text))) continue;
    if (kept.length === CAPTION_PROPOSALS) break;
    styles.add(caption.style);
    mechanics.add(caption.mechanic);
    texts.add(folded(text));
    kept.push({ style: caption.style, mechanic: caption.mechanic, text });
  }
  return { kept, refusedBy: [...refusedBy] };
}

/** The rows of a caption card, the words fixed here: each answer is named by its style, which her choices are read back under. */
export function captionAnswers(captions: readonly WrittenCaption[]): DecisionAnswer[] {
  return captions.map((caption) => ({
    key: caption.style,
    label: CAPTION_STYLE_LABELS[caption.style],
    text: caption.text,
    noted: 'C’est noté. Cette légende partira avec ton Reel.',
  }));
}

/** The drop a caption decision is about, from how it was named; `null` for another subject. */
export function dropOfSubject(subject: string): string | null {
  return subject.startsWith('drop:') ? subject.slice('drop:'.length) : null;
}

/** The hints she touched, as the model reads them: her screen's words. A hint this module does not know is refused. */
export function hintWords(hints: readonly string[]): string[] {
  const known = z.array(CaptionHintSchema).safeParse(hints);
  if (!known.success) throw new CaptionHintUnknown();
  return known.data.map((hint) => CAPTION_HINT_LABELS[hint]);
}

/** What is left of other captions once those she already read are taken out, whatever their case or punctuation. */
export function unseen(captions: readonly WrittenCaption[], seen: readonly string[]): WrittenCaption[] {
  const read = new Set(seen.map(folded));
  return captions.filter((caption) => !read.has(folded(caption.text)));
}

/** How the decision of a drop's caption is named: asked twice, written once (ADR 0162 § 3). */
export function captionSubject(dropId: string): string {
  return `drop:${dropId}`;
}

/**
 * The decision card of a Reel's caption (captures « cartes-de-decision-2 »): three rows she reads in full, each with
 * its style, « D'autres idées » three times at most. The words are fixed here, never written by the model.
 */
export function captionDecision(
  dropId: string,
  captions: readonly WrittenCaption[],
  expiresAt: Date,
): NewCreatorDecision {
  return {
    kind: 'caption',
    subject: captionSubject(dropId),
    category: 'socials',
    question: 'Quelle légende pour ton Reel ?',
    context: 'Trois idées écrites à partir de ta vidéo. Tu choisis, je m’occupe du reste.',
    layout: 'rows',
    answers: captionAnswers(captions),
    otherIdeasLeft: DECISION_OTHER_IDEAS_MAX,
    expiresAt: expiresAt.toISOString(),
  };
}
