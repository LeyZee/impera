import {
  asPersonaV2,
  CAPTION_MAX,
  COMMENT_REPLY_MAX,
  PERSONA_SHEET,
  PLATFORM_SCRIPT_STEP_TEXT_MAX,
  RELEASE_TEXT_MAX,
  type ChannelPostViolation,
  type StoredPersona,
} from '@impera/contracts';

import { checkExplicit, checkVoiceOutput, checkYouthWords } from '../domain/guards';
import { checkPlaceNames, placeNames } from '../domain/place-names';

import { guardSettingsOf, personaForModels } from './persona-file';

/** A Telegram caption holds 1 024 characters: a post is one message, read whole by the guards. */
const CHANNEL_GUARD_CHARS = 1024;

/**
 * A public post reads nothing of her intimacy (relecture Agent de #654): what she does in private would pull the model
 * toward what the guards then refuse. Her strict limits stay, so that the post never goes near them.
 */
const PRIVATE_ANSWERS: ReadonlySet<string> = new Set(
  PERSONA_SHEET.filter((section) => section.key === 'intimacy')
    .flatMap((section) => section.questions.map((question) => question.key))
    .filter((key) => key !== 'no_go_zones'),
);

/** Her active persona version as the `persona` module stores it (`versions.active`), matched by shape. */
interface StoredVersion {
  readonly version: string;
  readonly creatorName: string;
  readonly persona: StoredPersona;
}

interface PublicWriterPersona {
  readonly version: string;
  readonly creatorName: string;
  readonly personaSheet: string;
  check(texts: readonly string[]): ChannelPostViolation[];
}

/**
 * Who she is for anything she writes in public, read as her drafts read her but without her intimacy, and her guards
 * on its words: the agent's, nothing explicit, and never a place where she lives (ADR 0080 § 5.9). One list of what stays private for every public surface, so that
 * none drifts from the others; `maxChars` is the longest text the surface holds.
 */
function publicWriterPersona(
  stored: StoredVersion,
  now: Date,
  options: { readonly maxChars: number },
): PublicWriterPersona {
  const persona = personaForModels(
    stored.persona,
    stored.creatorName,
    now.toISOString().slice(0, 10),
    PRIVATE_ANSWERS,
  );
  const settings = { ...guardSettingsOf(persona), maxBubbleChars: options.maxChars };
  // Her town and her « lieu de vie », left out while still a placeholder of the sheet.
  const { city, place_of_life: placeOfLife } = asPersonaV2(stored.persona).sheet.identity;
  const places = placeNames([city, placeOfLife].map((answer) => (answer?.startsWith('<') ? null : answer)));
  return {
    version: stored.version,
    creatorName: persona.creatorName,
    personaSheet: persona.personaSheet,
    check: (texts) =>
      [
        ...checkVoiceOutput(texts, { ...settings, maxBubbles: texts.length }),
        ...checkExplicit(texts),
        ...checkPlaceNames(texts, places),
      ].map((violation) => ({
        code: violation.code,
        blocking: violation.severity === 'blocking',
        match: violation.match ?? null,
      })),
  };
}

/**
 * Who she is for a post of her Telegram channel (ADR 0080 § 5): the channel is public (§ 5.4). The `telegram`
 * module's port, wired by the composition root.
 */
export function channelWriterPersona(stored: StoredVersion, now: Date): PublicWriterPersona {
  return publicWriterPersona(stored, now, { maxChars: CHANNEL_GUARD_CHARS });
}

/**
 * Who she is for a reply to a comment under one of her Instagram posts (ADR 0122 § 2): her public panels only, and
 * the same guards on a text as short as a reply. The `instagram-comments` module's port, wired by the composition root.
 */
export function commentWriterPersona(stored: StoredVersion, now: Date): PublicWriterPersona {
  return publicWriterPersona(stored, now, { maxChars: COMMENT_REPLY_MAX });
}

/**
 * Who she is for the caption of one of her Reels (ADR 0164 § 9): her public panels only, and the same guards on a text
 * as long as Instagram lets a caption be. The `instagram-captions` module's port, wired by the composition root.
 */
export function captionWriterPersona(stored: StoredVersion, now: Date): PublicWriterPersona {
  return publicWriterPersona(stored, now, { maxChars: CAPTION_MAX });
}

/**
 * Who she is for the texts of a release (ADR 0205 § 7): the story is public, the post and the Mass DM go to all her
 * subscribers, so her public panels only. The `releases` module's port, wired by the composition root.
 */
export function releaseWriterPersona(stored: StoredVersion, now: Date): PublicWriterPersona {
  return publicWriterPersona(stored, now, { maxChars: RELEASE_TEXT_MAX });
}

/**
 * Who she is for the texts of her scripts (« Écrire les textes », ADR 0100): a private message, so her whole sheet,
 * intimacy included, and the agent's guards on its words, never where she lives. The `scripts` module's port, wired
 * by the composition root.
 */
export function scriptWriterPersona(
  stored: StoredVersion,
  now: Date,
): {
  readonly creatorName: string;
  readonly personaSheet: string;
  blocking(texts: readonly string[]): string[];
} {
  const persona = personaForModels(
    stored.persona,
    stored.creatorName,
    now.toISOString().slice(0, 10),
    new Set(),
  );
  const settings = { ...guardSettingsOf(persona), maxBubbleChars: PLATFORM_SCRIPT_STEP_TEXT_MAX };
  const { city, place_of_life: placeOfLife } = asPersonaV2(stored.persona).sheet.identity;
  const places = placeNames([city, placeOfLife].map((answer) => (answer?.startsWith('<') ? null : answer)));
  return {
    creatorName: persona.creatorName,
    personaSheet: persona.personaSheet,
    blocking: (texts) =>
      [
        ...checkVoiceOutput(texts, { ...settings, maxBubbles: texts.length }),
        ...checkPlaceNames(texts, places),
        // A script's text is sexual by nature: no word of youth, no minor named, whatever its own words say.
        ...checkYouthWords(texts, true),
      ]
        .filter((violation) => violation.severity === 'blocking')
        .map((violation) => violation.code),
  };
}
