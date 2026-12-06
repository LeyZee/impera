import {
  mechanicFaults,
  nudityIn,
  type EngagementMechanic,
  type GuardCode,
  type MechanicFault,
} from '@impera/contracts';

import type { RevealOutput } from './reveal-plan';

/*
 * The guards of a Reveal caption (ADR 0136 § 4), in the code: the language model only writes it. On top of the
 * chatting guards the wiring hands over (`ai_disclosure`, `meeting_promise`, `contact_info`, `discount`…), a caption
 * has its own: its length, the engagement mechanic the code chose for it (ADR 0188 § 4, which replaced « an open
 * question »), no price, no link, never twice the same.
 */

type CaptionGuardCode =
  'caption_too_long' | 'caption_price' | 'caption_link' | 'caption_repeated' | 'caption_nudity';

export interface CaptionViolation {
  readonly code: CaptionGuardCode | MechanicFault | GuardCode;
}

export interface CaptionContext {
  readonly output: RevealOutput;
  /** The engagement mechanic the code chose for this caption (ADR 0188 § 2). */
  readonly mechanic: EngagementMechanic;
  /** The longest caption of this output, in characters: a setting of the agency, read here. */
  readonly maxLength: number;
  /** Her captions already written, every output and every week (§ 4: never twice the same caption). */
  readonly previous: readonly string[];
  /** The blocking codes the chatting guards raise on this text: each one refuses the caption. */
  readonly chatGuardCodes: readonly GuardCode[];
}

/** Lower case, accents and punctuation dropped, spaces folded: two captions that read the same compare equal. */
export function foldCaption(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

const PRICE = /\d\s*(?:€|eur\b|euros?\b|\$|usd\b)|[€$]\s*\d|\bgratuit|\bprix\b|\bpromo/iu;
const LINK = /https?:\/\/|\bwww\.|\b[\p{L}\p{N}-]+\.(?:com|fr|me|net|org|io|ly|link|bio)\b/iu;

const SEGMENTER = new Intl.Segmenter('fr', { granularity: 'grapheme' });

/** How many characters a reader sees: an emoji made of several code points counts once. */
function graphemes(text: string): number {
  return Array.from(SEGMENTER.segment(text)).length;
}

/** Every refusal of a caption, in a stable order; empty when it may go out. */
export function captionViolations(text: string, context: CaptionContext): CaptionViolation[] {
  const violations: CaptionViolation[] = [];
  const trimmed = text.trim();
  if (graphemes(trimmed) > context.maxLength) violations.push({ code: 'caption_too_long' });
  for (const code of mechanicFaults(trimmed, context.mechanic)) violations.push({ code });
  if (PRICE.test(trimmed)) violations.push({ code: 'caption_price' });
  if (LINK.test(trimmed)) violations.push({ code: 'caption_link' });
  // A public output (the video feed and the story) never says nudity (ADR 0055 § 1).
  if (context.output !== 'feed_shoot' && nudityIn(trimmed) !== null)
    violations.push({ code: 'caption_nudity' });
  const folded = foldCaption(trimmed);
  if (context.previous.some((caption) => foldCaption(caption) === folded))
    violations.push({ code: 'caption_repeated' });
  for (const code of new Set(context.chatGuardCodes)) violations.push({ code });
  return violations;
}
