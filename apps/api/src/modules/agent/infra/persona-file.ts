import {
  ageOn,
  MIN_CREATOR_AGE,
  normaliseWords,
  asPersonaV2,
  KYC_SLOT_LABELS,
  KycSlotSchema,
  PERSONA_OPTIONS,
  PERSONA_SHEET,
  sectionAnswers,
  StoredPersonaSchema,
  type KycSlot,
  type Language,
  type LanguageExamples,
  type ObjectionReplies,
  type OwnAccounts,
  type PersonaSheet,
  type PersonaStrategies,
  type StoredPersona,
  type VoiceExamplePair,
  type VoiceFormSettings,
} from '@impera/contracts';
import { parse, stringify } from 'yaml';

import { DEFAULT_MIN_DESIRE_TO_OPEN, DEFAULT_SCRIPT_MIN_DESIRE } from '../domain/desire';
import { resolveForm } from '../domain/form';
import { DEFAULT_GUARD_SETTINGS, type GuardSettings } from '../domain/guards';
import { askableSlots, firstSaleLinesFirst } from '../domain/kyc';
import type { OwnAccountHandles } from '../domain/own-accounts';
import { DEFAULT_AFTER_PURCHASE_HOURS } from '../domain/policy';
import type { OfferLimits } from '../domain/policy';
import type { ResumedKycSettings } from '../domain/resumed';
import type { SexualizationLimits } from '../domain/sexualization';
import type { ShortSilenceSetting } from '../domain/short-silence';

/** Who she is for the models, read from the persona YAML: the playground and the drafts share it. */
export interface PersonaForModels {
  /** Her persona version it was read from, when read from the base: written on each draft it writes (ADR 0019). */
  readonly versionId?: string;
  readonly creatorName: string;
  readonly personaSheet: string;
  readonly forbiddenTerms: readonly string[];
  /** Her disgusts among `forbiddenTerms`: named to push them away, they block nothing (`GuardSettings.disgusts`). */
  readonly disgusts?: readonly string[];
  /** What she never does (`never_do`): a custom order that asks for one is declined, never taken (audit du 16/11, M3). */
  readonly neverDo?: readonly string[];
  /** The degrading insults she never writes (`agent.rules.degrading_words`, Charles 26/11): a guard blocks them. */
  readonly degradingWords?: readonly string[];
  /**
   * Her own accounts the agent may give (`agent.rules.own_accounts`, Charles 27/11): read by the guard and the voice
   * only on the turn code opens them, never in her sheet for the models. Absent: none.
   */
  readonly ownAccounts?: OwnAccountHandles;
  /**
   * Her pace of scripts and the heat they wait for (`agent.strategies.script_launch`), applied by `offerDecision`, never by a
   * prompt.
   */
  readonly offerLimits: OfferLimits;
  /** When she opens sexualization or follows him there (`strategies.sexualization`, `strategies.kyc`), applied by code. */
  readonly sexualizationLimits: SexualizationLimits;
  /**
   * Her follow-ups on his silence (`follow_ups`), scheduled and decided by code: the delays in hours after his last
   * message, none when she has them off, and the spirit of hers when her type is « custom ».
   */
  readonly followUps: { readonly delaysHours: readonly number[]; readonly spirit: string | null };
  /** False: her answer goes out as one message, whatever the voice wrote (`behavior.split_messages`). */
  readonly splitMessages: boolean;
  /** She may play the jealous one when he speaks of another woman (`behavior.plays_jealous`); absent, she is not. */
  readonly playsJealous: boolean;
  /** Her short silence (`behavior.short_silence_*`, Charles 23/12/2026): both set, on; absent, it never starts. */
  readonly shortSilence?: ShortSilenceSetting;
  /** She may write stage directions (`behavior.stage_directions`, Charles 27/11); absent, she does not. */
  readonly stageDirections: boolean;
  /** The only pet names she gives fans (`behavior.pet_names`); a guard flags any other. */
  readonly petNames: readonly string[];
  /** Her alert keywords (`notifications.alert_keywords`): one written by a fan pauses the agent for him (P4-01). */
  readonly alertKeywords: readonly string[];
  /** Emojis she never uses (`agent.rules.emojis_forbidden`): a guard blocks them. */
  readonly forbiddenEmojis: readonly string[];
  /** Her words kept for close fans (`agent.rules.close_only_words`, Charles 26/11): a guard refuses them below the tier. */
  readonly closeOnlyWords?: GuardSettings['closeOnlyWords'];
  /**
   * The form of her bubbles and her emoji streak as her persona sets them (`agent.behavior`, Charles 26/11): each rule
   * absent is her agency's base style's, then the code's (`resolveForm`).
   */
  readonly form?: VoiceFormSettings;
  /** The canvas lines she tries to learn of each fan, in her order (`strategies.kyc.collect`, P5-01). */
  readonly kycSlots: readonly KycSlot[];
  /** A fan resumed (`strategies.kyc.resumed_*`, « fan repris »): what she may seek a day, and her detour's form. */
  readonly resumedKyc: ResumedKycSettings;
  /** Her age played as « devine » (`strategies.kyc.age_game`, Charles 04/12): off unless her persona sets it. */
  readonly ageGame?: boolean;
  /** Her age on the day read, from her sheet's birth date: what she answers when he takes her for a minor. */
  readonly herAge?: number;
  /**
   * Her replies to a price objection (`agent.objection_replies`, ADR 0090 § B): code picks one, never the whole bank
   * in a prompt.
   */
  readonly objectionReplies: ObjectionReplies;
  /** Her languages (`spoken_languages`), in her order: code decides the language of each answer among them (ADR 0168). */
  readonly spokenLanguages: readonly [Language, ...Language[]];
  /** Her messages per language (`agent.language_examples`), read by the voice only in that language (ADR 0168 § 3). */
  readonly languageExamples: LanguageExamples;
  /** Her real exchanges by moment (`agent.voice_examples`, audit du 03/12): code shows the voice a few each turn. */
  readonly examplePairs: readonly VoiceExamplePair[];
}

/** Her languages and her messages in each, as every caller of `composeTurn` gives them (ADR 0168). */
export interface PersonaLanguages {
  readonly spokenLanguages: readonly [Language, ...Language[]];
  readonly languageExamples: LanguageExamples;
  /** Her real exchanges by moment (audit du 03/12), carried with her languages so no caller forgets them. */
  readonly examplePairs?: readonly VoiceExamplePair[];
}

/**
 * Her languages for the composer, read the same way by the drafts, the playground and the evals: a caller that forgot
 * them made her answer in French only (l1-l3 of the evals failed for that).
 */
export function languagesOf(persona: PersonaForModels): PersonaLanguages {
  return {
    spokenLanguages: persona.spokenLanguages,
    languageExamples: persona.languageExamples,
    examplePairs: persona.examplePairs,
  };
}

const isPlaceholder = (value: string): boolean => value.startsWith('<');

/** Her own way to run each stage, when she wrote one: numbers stay out (code applies them). */
function approach(strategies: PersonaStrategies): Record<string, Record<string, string>> {
  const stages = {
    kyc: { instructions: strategies.kyc.instructions, targets: strategies.kyc.targets },
    sexualization: { instructions: strategies.sexualization.instructions },
    script_launch: { instructions: strategies.script_launch.instructions },
    post_offer: { instructions: strategies.post_offer.instructions },
  };
  const written: Record<string, Record<string, string>> = {};
  for (const [stage, fields] of Object.entries(stages)) {
    const kept = Object.fromEntries(
      Object.entries(fields).filter((entry): entry is [string, string] => entry[1] !== null),
    );
    if (Object.keys(kept).length > 0) written[stage] = kept;
  }
  return written;
}

/** The name her portrait carries at the head of the sheet, as the prompts call it. */
const PORTRAIT_LABEL = 'Son portrait : son caractère, son humour, sa façon de réagir';

const LANGUAGE_LABELS = new Map<string, string>(PERSONA_OPTIONS.languages.map((o) => [o.value, o.label]));

/**
 * Her answers as the model reads them (ADR 0079 § 3): each panel under Desirali's title, each answer under its label,
 * in the sheet's order. Left out: what she left empty or as a placeholder, and the time zone, which is the creator's
 * own; the birth date gives way to her age on `today`. Her portrait (« Description de la conversation » : her
 * character, her humour, how she reacts) opens the sheet instead of being lost in the middle of it (Charles 24/12/2026).
 */
function sheetForModels(
  sheet: PersonaSheet,
  today: string,
  omitted: ReadonlySet<string> = new Set(),
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const portrait = sheet.conversation.conversation_description;
  const portraitFirst =
    portrait !== null && !isPlaceholder(portrait) && !omitted.has('conversation_description');
  if (portraitFirst) out[PORTRAIT_LABEL] = portrait;
  for (const section of PERSONA_SHEET) {
    const answers = sectionAnswers(sheet, section.key);
    const shown: Record<string, unknown> = {};
    for (const question of section.questions) {
      if (question.key === 'timezone' || omitted.has(question.key)) continue;
      if (question.key === 'conversation_description') continue;
      const value = answers[question.key];
      if (value === null || value === undefined) continue;
      if (question.key === 'birth_date' && typeof value === 'string') {
        shown['Âge'] = ageOn(value, today);
      } else if (question.key === 'spoken_languages' && Array.isArray(value)) {
        shown[question.label] = value.map((language: string) => LANGUAGE_LABELS.get(language) ?? language);
      } else if (typeof value !== 'string' || !isPlaceholder(value)) {
        shown[question.label] = value;
      }
    }
    if (Object.keys(shown).length === 0) continue;
    // The last panel has no title on Desirali's screen: its one answer stands on its own.
    if (section.title === null) Object.assign(out, shown);
    else out[section.title] = shown;
  }
  return out;
}

/**
 * Reads a persona YAML, at either format (docs/reference/persona-schema.md); a format-1 file is read through its
 * conversion. The sheet given to the models holds who she is, how she writes and how she likes to run each stage;
 * delays, cooldowns, follow-ups and notifications stay out of it, since code applies them (CLAUDE.md rule 3).
 */
export function readPersonaFile(source: string, fallbackName: string, today: string): PersonaForModels {
  return personaForModels(StoredPersonaSchema.parse(parse(source)), fallbackName, today);
}

/**
 * The same reading for a persona already parsed: her active version stored in `persona_versions`, read by the
 * agent at each draft. `fallbackName` stands in for a nickname still left as a placeholder.
 */
export function personaForModels(
  stored: StoredPersona,
  fallbackName: string,
  today: string,
  /** Answers of the sheet left out of what the model reads (a public post reads none of her intimacy). */
  omitted: ReadonlySet<string> = new Set(),
): PersonaForModels {
  const { sheet, agent } = asPersonaV2(stored);
  const name = sheet.identity.nickname;
  const strategies = approach(agent.strategies);
  const rules = agent.rules;
  const neverSaid = new Set(rules.never_say.map(normaliseWords));
  // Only what she may ask (ADR 0085 § 2): `desires` stays in a stored persona, never in what the brain may name.
  const asked = askableSlots(agent.strategies.kyc.collect ?? KycSlotSchema.options);
  // With active selling on, what holds the first sale is learnt first (ADR 0196, lot 2); off, her order as she set it.
  const launch = agent.strategies.script_launch;
  const kycSlots =
    activeSellingOf(launch).activeSelling === undefined
      ? asked
      : firstSaleLinesFirst(asked, launch.first_sale_kyc ?? []);
  const forModels = {
    ...sheetForModels(sheet, today, omitted),
    // Réglages de l'agent the prompts name by key: code applies them, the model is told them so as not to go against.
    behavior: {
      split_messages: agent.behavior.split_messages,
      pet_names: agent.behavior.pet_names.filter((term) => !isPlaceholder(term)),
    },
    ...(Object.keys(strategies).length > 0 && { strategies }),
    // The canvas lines the brain may name in `kycMissing`: hers, in her order (P5-01).
    kyc_collect: kycSlots.map((slot) => KYC_SLOT_LABELS[slot]),
    limits: {
      never_do: rules.never_do,
      never_show: rules.never_show,
      never_say: rules.never_say,
      disgusts: rules.disgusts,
      ...(rules.emojis_forbidden.length > 0 && { emojis_forbidden: rules.emojis_forbidden }),
    },
  };
  const scriptMinDesire = agent.strategies.script_launch.min_desire ?? DEFAULT_SCRIPT_MIN_DESIRE;
  return {
    creatorName: isPlaceholder(name) ? fallbackName : name,
    personaSheet: stringify(forModels).trim(),
    forbiddenTerms: [...rules.disgusts, ...rules.never_say].filter((term) => !isPlaceholder(term)),
    // A word she also never says blocks as a word, even refused.
    disgusts: rules.disgusts.filter((term) => !isPlaceholder(term) && !neverSaid.has(normaliseWords(term))),
    neverDo: rules.never_do.filter((term) => !isPlaceholder(term)),
    degradingWords: (rules.degrading_words ?? []).filter((term) => !isPlaceholder(term)),
    ...ownAccountsOf(rules.own_accounts),
    offerLimits: {
      cooldownHours: agent.strategies.script_launch.cooldown_hours,
      minDesire: scriptMinDesire,
      afterPurchaseHours: agent.strategies.script_launch.after_purchase_hours ?? DEFAULT_AFTER_PURCHASE_HOURS,
      // The first sale to a new fan (méthode § 10.35): her settings only, absent = no wait.
      ...firstSaleLimits(agent.strategies.script_launch),
      // Active selling (ADR 0196): her settings only, all six or none; absent = off.
      ...activeSellingOf(agent.strategies.script_launch),
    },
    sexualizationLimits: {
      initiateAfterHours: agent.strategies.sexualization.initiate_after_hours,
      minHoursBeforeFollowing: agent.strategies.kyc.min_hours_before_following,
      // She never sells before she would open it herself (audit du 16/11, B3): her opening threshold is read at most
      // at her script threshold, whatever a version saved before says.
      minDesireToOpen: Math.min(
        agent.strategies.sexualization.min_desire_to_open ?? DEFAULT_MIN_DESIRE_TO_OPEN,
        scriptMinDesire,
      ),
      ...switchPauseOf(agent.strategies.sexualization),
    },
    followUps: {
      delaysHours: agent.follow_ups.enabled ? agent.follow_ups.delays_hours : [],
      spirit: agent.follow_ups.text,
    },
    splitMessages: agent.behavior.split_messages,
    playsJealous: agent.behavior.plays_jealous ?? false,
    ...shortSilenceOf(agent.behavior),
    stageDirections: agent.behavior.stage_directions ?? false,
    petNames: agent.behavior.pet_names.filter((term) => !isPlaceholder(term)),
    alertKeywords: agent.notifications.alert_keywords.filter((term) => !isPlaceholder(term)),
    forbiddenEmojis: rules.emojis_forbidden,
    ...(rules.close_only_words !== undefined &&
      rules.close_only_words.length > 0 && {
        closeOnlyWords: rules.close_only_words.map((group) => ({
          words: group.words.filter((word) => !isPlaceholder(word)),
          minTier: group.min_tier,
        })),
      }),
    form: formOf(agent.behavior),
    kycSlots,
    resumedKyc: {
      linesPerDay: agent.strategies.kyc.resumed_lines_per_day ?? 0,
      ...(agent.strategies.kyc.resumed_detour !== undefined &&
        agent.strategies.kyc.resumed_detour !== null &&
        agent.strategies.kyc.resumed_detour.trim() !== '' && {
          detour: agent.strategies.kyc.resumed_detour.trim(),
        }),
    },
    ...(agent.strategies.kyc.age_game === true && { ageGame: true }),
    ...herAgeOf(sheet.identity.birth_date, today),
    objectionReplies: agent.objection_replies,
    spokenLanguages: spokenOf(sheet.identity.spoken_languages),
    languageExamples: agent.language_examples,
    examplePairs: agent.voice_examples,
  };
}

/** Her age on `today`, only from a birth date that reads as one: none otherwise, and the guard then fails closed. */
function herAgeOf(birthDate: string, today: string): { herAge?: number } {
  if (!/^\d{4}-\d{2}-\d{2}$/u.test(birthDate) || !/^\d{4}-\d{2}-\d{2}/u.test(today)) return {};
  const age = ageOn(birthDate, today.slice(0, 10));
  return Number.isInteger(age) && age >= MIN_CREATOR_AGE ? { herAge: age } : {};
}

/** Her languages as code reads them: the sheet requires one, French when a list arrives empty all the same. */
function spokenOf(languages: readonly Language[]): readonly [Language, ...Language[]] {
  const [first, ...rest] = languages;
  return first === undefined ? ['french'] : [first, ...rest];
}

/** Her own accounts as the owner typed them, each only when typed: none at all, no field. */
function ownAccountsOf(typed: OwnAccounts | undefined): { ownAccounts?: OwnAccountHandles } {
  const instagram = typed?.instagram ?? null;
  const tiktok = typed?.tiktok ?? null;
  if (instagram === null && tiktok === null) return {};
  return {
    ownAccounts: { ...(instagram !== null && { instagram }), ...(tiktok !== null && { tiktok }) },
  };
}

/** Her form settings as her persona sets them: only those she set, so a lower layer decides the rest. */
function formOf(behavior: VoiceFormSettings): VoiceFormSettings {
  const {
    capitalization,
    strip_final_period,
    mark_spacing,
    emoji_streak_max,
    bubble_chars_target,
    bubble_chars_max,
  } = behavior;
  return {
    ...(capitalization !== undefined && { capitalization }),
    ...(strip_final_period !== undefined && { strip_final_period }),
    ...(mark_spacing !== undefined && { mark_spacing }),
    ...(emoji_streak_max !== undefined && { emoji_streak_max }),
    ...(bubble_chars_target !== undefined && { bubble_chars_target }),
    ...(bubble_chars_max !== undefined && { bubble_chars_max }),
  };
}

/**
 * The guards with her disgusts, her forbidden words and emojis, her pet names, and her form: her persona's settings
 * first, then her agency's base style's (ADR 0173), then the code's.
 */
export function guardSettingsOf(persona: PersonaForModels, baseStyle: VoiceFormSettings = {}): GuardSettings {
  const { form, emojiStreakMax, bubbleCharsTarget, bubbleCharsMax } = resolveForm([
    persona.form ?? {},
    baseStyle,
  ]);
  return {
    ...DEFAULT_GUARD_SETTINGS,
    // Her longest bubble (audit du 03/12): her persona, then the base style, then the code's default.
    ...(bubbleCharsMax !== undefined && { maxBubbleChars: bubbleCharsMax }),
    ...(bubbleCharsTarget !== undefined && { bubbleCharsTarget }),
    forbiddenTerms: persona.forbiddenTerms,
    ...(persona.disgusts !== undefined && persona.disgusts.length > 0 && { disgusts: persona.disgusts }),
    forbiddenEmojis: persona.forbiddenEmojis,
    ...(persona.neverDo !== undefined && persona.neverDo.length > 0 && { neverDo: persona.neverDo }),
    ...(persona.petNames.length > 0 && { petNames: persona.petNames }),
    ...(persona.degradingWords !== undefined &&
      persona.degradingWords.length > 0 && { degradingWords: persona.degradingWords }),
    ...(persona.stageDirections && { stageDirections: true }),
    ...(persona.ownAccounts !== undefined && { ownAccounts: persona.ownAccounts }),
    ...(persona.closeOnlyWords !== undefined && { closeOnlyWords: persona.closeOnlyWords }),
    ...(persona.ageGame === true && { ageGame: true }),
    ...(persona.herAge !== undefined && { herAge: persona.herAge }),
    form,
    ...(emojiStreakMax !== undefined && { emojiStreakMax }),
  };
}

/** Her first-sale settings, as the policy reads them: the lines of her card as the brain names them (`kyc_collect`). */
function firstSaleLimits(launch: {
  readonly first_sale_after_hours?: number | undefined;
  readonly first_sale_kyc?: readonly KycSlot[] | undefined;
}): Pick<OfferLimits, 'firstSaleAfterHours' | 'firstSaleKyc'> {
  const lines = (launch.first_sale_kyc ?? []).map((slot) => KYC_SLOT_LABELS[slot]);
  return {
    ...(launch.first_sale_after_hours !== undefined && {
      firstSaleAfterHours: launch.first_sale_after_hours,
    }),
    ...(lines.length > 0 && { firstSaleKyc: lines }),
  };
}

/** Her active selling (ADR 0196): on only once every one of its settings is entered, never a value of code's own. */
function activeSellingOf(launch: {
  readonly moment_threshold?: number | undefined;
  readonly moment_weight_desire?: number | undefined;
  readonly moment_weight_sexting?: number | undefined;
  readonly moment_weight_availability?: number | undefined;
  readonly moment_weight_card?: number | undefined;
  readonly moment_unknown_percent?: number | undefined;
}): Pick<OfferLimits, 'activeSelling'> {
  const threshold = launch.moment_threshold;
  const desire = launch.moment_weight_desire;
  const sexting = launch.moment_weight_sexting;
  const availability = launch.moment_weight_availability;
  const card = launch.moment_weight_card;
  const unknown = launch.moment_unknown_percent;
  if (
    threshold === undefined ||
    desire === undefined ||
    sexting === undefined ||
    availability === undefined ||
    card === undefined ||
    unknown === undefined
  )
    return {};
  return {
    activeSelling: {
      threshold,
      weights: { desire, sexting, availability, card },
      unknownShare: unknown / 100,
    },
  };
}

/** Her short silence (Charles 23/12/2026): only with both of her settings, otherwise off. */
function shortSilenceOf(behavior: {
  readonly short_silence_hours?: number | undefined;
  readonly short_silence_gap_hours?: number | undefined;
}): { shortSilence?: ShortSilenceSetting } {
  const { short_silence_hours: hours, short_silence_gap_hours: gapHours } = behavior;
  return hours === undefined || gapHours === undefined ? {} : { shortSilence: { hours, gapHours } };
}

/** Her switch spaced out (Charles 04/12): only with both of her settings, otherwise a try every day. */
function switchPauseOf(sexualization: {
  readonly dodges_before_pause?: number | undefined;
  readonly pause_days_after_dodges?: number | undefined;
}): Pick<SexualizationLimits, 'switchPause'> {
  const { dodges_before_pause: afterDodges, pause_days_after_dodges: days } = sexualization;
  return afterDodges === undefined || days === undefined ? {} : { switchPause: { afterDodges, days } };
}
