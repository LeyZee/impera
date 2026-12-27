import { z } from 'zod';

import type { FactCategory } from './enums';
import { KycSlotSchema } from './fans';
import { FanIdSchema, MessageIdSchema, UserIdSchema } from './ids';

/**
 * The fan's card (ADR 0085): a closed list of fields the AI fills by reading the conversation and a chatter corrects.
 * A field is a line of `fan_facts` whose key is its code; the seven codes of the KYC canvas keep their names
 * (`KycSlotSchema`), so the facts already written fill the card as they are.
 */

/** Where a field sits on the card: about him, what he likes about her, and the intimate part (§ 3). */
export const FanCardGroupSchema = z.enum(['him', 'about_her', 'intimate']);
export type FanCardGroup = z.infer<typeof FanCardGroupSchema>;

/**
 * How a field is learnt (§ 2): asked in the KYC (`ask`), noted when he speaks of it (`note`), or only observed, never
 * asked, always a guess (`observe`).
 */
export const FanCardLearningSchema = z.enum(['ask', 'note', 'observe']);
export type FanCardLearning = z.infer<typeof FanCardLearningSchema>;

/** The intensity he looks for (§ 3), a closed value. */
export const FanCardIntensitySchema = z.enum(['soft', 'naughty', 'very_explicit']);
export type FanCardIntensity = z.infer<typeof FanCardIntensitySchema>;

/** Whether he likes her to lead, to be led, or both (§ 3), a closed value. */
export const FanCardLeadSchema = z.enum(['she_leads', 'she_follows', 'both']);
export type FanCardLead = z.infer<typeof FanCardLeadSchema>;

export const FAN_CARD_INTENSITY_LABELS: Readonly<Record<FanCardIntensity, string>> = {
  soft: 'Doux',
  naughty: 'Coquin',
  very_explicit: 'Très explicite',
};

export const FAN_CARD_LEAD_LABELS: Readonly<Record<FanCardLead, string>> = {
  she_leads: 'Qu’elle mène',
  she_follows: 'Qu’elle se laisse mener',
  both: 'Les deux',
};

export const FanCardFieldSchema = z.enum([
  'first_name',
  'pet_names',
  'location',
  'age',
  'situation',
  'job',
  'hobbies',
  'pets',
  'favourite_colour',
  'life_events',
  'moods',
  'payday',
  'attachment',
  'likes_about_her',
  'dislikes_about_her',
  'outfits',
  'desires',
  'words_that_work',
  'limits',
  'cools_him',
  'intensity',
  'lead',
]);
export type FanCardField = z.infer<typeof FanCardFieldSchema>;

/**
 * What the copilot panel may write with an extension link: every field but his age, which weighs on what the agent
 * allows itself and stays a gesture of the CRM, under a session (Sécurité, 25/12; ADR 0086).
 */
export const PanelFanCardFieldSchema = FanCardFieldSchema.exclude(['age']);
/** A field refused through the extension link. */
export const FAN_CARD_FIELD_FORBIDDEN = 'fan_card_field_forbidden';

/** A field of the card: its label from his point of view, the category its fact is written in, its shape. */
export interface FanCardFieldSpec {
  readonly field: FanCardField;
  readonly group: FanCardGroup;
  readonly label: string;
  /** What the label means, shown under it (§ 3). */
  readonly hint?: string;
  readonly category: Exclude<FactCategory, 'operator_note'>;
  /** One value, or a list of short items. */
  readonly shape: 'one' | 'list';
  readonly learning: FanCardLearning;
}

/** The card in its order (§ 3), the labels word for word. */
export const FAN_CARD_FIELDS: readonly FanCardFieldSpec[] = [
  {
    field: 'first_name',
    group: 'him',
    label: 'Son prénom',
    category: 'identity',
    shape: 'one',
    learning: 'ask',
  },
  {
    field: 'pet_names',
    group: 'him',
    label: 'Les petits noms qu’il aime qu’on lui donne',
    category: 'preferences',
    shape: 'list',
    learning: 'note',
  },
  {
    field: 'location',
    group: 'him',
    label: 'Sa ville ou sa région',
    hint: 'jamais une adresse',
    category: 'identity',
    shape: 'one',
    learning: 'ask',
  },
  { field: 'age', group: 'him', label: 'Son âge', category: 'identity', shape: 'one', learning: 'ask' },
  {
    field: 'situation',
    group: 'him',
    label: 'Sa situation',
    hint: 'couple, enfants…',
    category: 'life',
    shape: 'one',
    learning: 'ask',
  },
  { field: 'job', group: 'him', label: 'Son métier', category: 'life', shape: 'one', learning: 'ask' },
  {
    field: 'hobbies',
    group: 'him',
    label: 'Ses passions',
    hint: 'sport, jeux, séries, musique…',
    category: 'interests',
    shape: 'list',
    learning: 'ask',
  },
  { field: 'pets', group: 'him', label: 'Ses animaux', category: 'life', shape: 'list', learning: 'note' },
  {
    field: 'favourite_colour',
    group: 'him',
    label: 'Sa couleur préférée',
    category: 'preferences',
    shape: 'one',
    learning: 'note',
  },
  {
    field: 'life_events',
    group: 'him',
    label: 'Ce qui se passe dans sa vie',
    hint: 'anniversaire, vacances, rupture, examen…, daté',
    category: 'events',
    shape: 'list',
    learning: 'note',
  },
  {
    field: 'moods',
    group: 'him',
    label: 'Ses humeurs fréquentes',
    hint: 'seul, stressé, excité…',
    category: 'life',
    shape: 'list',
    learning: 'observe',
  },
  {
    field: 'payday',
    group: 'him',
    label: 'Quand il a de l’argent',
    category: 'commercial',
    shape: 'one',
    learning: 'observe',
  },
  {
    field: 'attachment',
    group: 'him',
    label: 'Son attachement à elle',
    hint: 'jalousie, « tu me manques »…',
    category: 'commercial',
    shape: 'one',
    learning: 'observe',
  },
  {
    field: 'likes_about_her',
    group: 'about_her',
    label: 'Ce qu’il aime chez elle',
    hint: 'physique, caractère, attitude',
    category: 'preferences',
    shape: 'list',
    learning: 'note',
  },
  {
    field: 'dislikes_about_her',
    group: 'about_her',
    label: 'Ce qu’il ne veut pas voir d’elle',
    category: 'preferences',
    shape: 'list',
    learning: 'note',
  },
  {
    field: 'outfits',
    group: 'about_her',
    label: 'Les tenues qu’il aime la voir porter',
    hint: 'lingerie, cosplay, nue…',
    category: 'preferences',
    shape: 'list',
    learning: 'note',
  },
  {
    field: 'desires',
    group: 'intimate',
    label: 'Ses fantasmes',
    category: 'intimate',
    shape: 'list',
    learning: 'note',
  },
  {
    field: 'words_that_work',
    group: 'intimate',
    label: 'Les mots qui marchent sur lui',
    hint: 'les mots, les expressions qui l’excitent',
    category: 'intimate',
    shape: 'list',
    learning: 'note',
  },
  {
    field: 'limits',
    group: 'intimate',
    label: 'Ce qu’il ne veut pas',
    hint: '« je n’aime pas… »',
    category: 'intimate',
    shape: 'list',
    learning: 'note',
  },
  {
    field: 'cools_him',
    group: 'intimate',
    label: 'Ce qui le refroidit',
    hint: 'ce qui casse son envie sans être un refus',
    category: 'intimate',
    shape: 'list',
    learning: 'note',
  },
  {
    field: 'intensity',
    group: 'intimate',
    label: 'L’intensité qu’il cherche',
    hint: 'doux, coquin, très explicite',
    category: 'intimate',
    shape: 'one',
    learning: 'observe',
  },
  {
    field: 'lead',
    group: 'intimate',
    label: 'Il aime qu’elle mène, qu’elle se laisse mener, ou les deux',
    category: 'intimate',
    shape: 'one',
    learning: 'observe',
  },
];

/** The spec of a field: every code has one, `FAN_CARD_FIELDS` is checked against the enum by its test. */
export function fanCardFieldSpec(field: FanCardField): FanCardFieldSpec {
  const spec = FAN_CARD_FIELDS.find((one) => one.field === field);
  if (spec === undefined) throw new Error(`fan card field without spec: ${field}`);
  return spec;
}

/**
 * Fields only the brain reads (ADR 0085 § 9): when he has money, his attachment, his moods. They time an offer or a
 * follow-up; the voice never gets them, so she can never say « t'as été payé ? ». A rule of code, whatever a prompt says.
 */
export const FAN_CARD_BRAIN_ONLY: readonly FanCardField[] = ['payday', 'attachment', 'moods'];

/** Whether a fact is one of the brain's only (§ 9): a field of `FAN_CARD_BRAIN_ONLY`, whatever its key's case. */
export function isBrainOnlyFact(fact: { readonly category: FactCategory; readonly key: string }): boolean {
  if (fact.category === 'operator_note') return false;
  const field = FanCardFieldSchema.safeParse(fact.key.trim().toLowerCase().replace(/\s+/g, '_'));
  return field.success && FAN_CARD_BRAIN_ONLY.includes(field.data);
}

/** A value is a line of his notes, not a message (`fan_facts`, 300 characters at most), a list included whole. */
export const FAN_CARD_VALUE_MAX = 300;

/** Items of a list field, at most. */
export const FAN_CARD_ITEMS_MAX = 12;

/** The longest quote of his message a value shows (§ 5), ellipsis included. */
export const FAN_CARD_QUOTE_MAX = 200;

/**
 * Where a value comes from (§ 5): he said it, it was guessed from what he wrote, or a chatter noted it. The order of
 * strength is noted, then declared, then inferred (§ 6).
 */
export const FanCardSourceSchema = z.enum(['noted', 'declared', 'inferred']);
export type FanCardSource = z.infer<typeof FanCardSourceSchema>;

/** A value of a field as the card shows it: a one-value field has one item. */
export const FanCardValueSchema = z
  .object({
    items: z.array(z.string().min(1)).min(1),
    source: FanCardSourceSchema,
    observedAt: z.iso.datetime(),
    /** The chatter who noted it, for a `noted` value; null otherwise. */
    notedBy: UserIdSchema.nullable(),
    /** His display name (« noté par Léa », § 5): a chatter does not read the team's list. Null when unknown. */
    notedByName: z.string().min(1).nullable(),
    /** His message it was read in, for a value he said or one guessed; null for a chatter's note. */
    sourceMessageId: MessageIdSchema.nullable(),
    /**
     * That message's words, cut to `FAN_CARD_QUOTE_MAX` (§ 5: what a guess rests on). His words are data: shown as a
     * quote, never as markup. Null when there is no message or it can no longer be read.
     */
    sourceQuote: z.string().min(1).max(FAN_CARD_QUOTE_MAX).nullable(),
  })
  .strict();
export type FanCardValue = z.infer<typeof FanCardValueSchema>;

/** A field of the card: its value now, and what the AI read since that contradicts a chatter's note (§ 6). */
export const FanCardEntrySchema = z
  .object({
    field: FanCardFieldSchema,
    /** Null: nothing known, or a chatter cleared it. */
    current: FanCardValueSchema.nullable(),
    /** « À vérifier », newest first: kept under the field until a chatter keeps one value or the other. */
    toCheck: z.array(FanCardValueSchema),
  })
  .strict();
export type FanCardEntry = z.infer<typeof FanCardEntrySchema>;

/**
 * Something useful outside the fields (§ 1), or a chatter's note when he gave the conversation back: « Autres ». A
 * person retracts one by its `factId` (`RetractFanCardOtherBodySchema`).
 */
export const FanCardOtherSchema = z
  .object({
    factId: z.uuid(),
    key: z.string().min(1),
    value: z.string().min(1),
    /** `noted` for a chatter's note left at the hand-back. */
    source: FanCardSourceSchema,
    observedAt: z.iso.datetime(),
    /** Who wrote a note, when it was kept (notes left before 21/11 do not say); null for what the AI read. */
    notedBy: UserIdSchema.nullable(),
    notedByName: z.string().min(1).nullable(),
  })
  .strict();
export type FanCardOther = z.infer<typeof FanCardOtherSchema>;

/**
 * `GET /v1/fans/:id/card?creatorId=` (ADR 0085 § 10): every field in the card's order, then « Autres », newest first.
 * The owner, the active managers and the chatters who can open the fan; never the creator (ADR 0063).
 */
export const FanCardViewSchema = z
  .object({
    fanId: FanIdSchema,
    fields: z.array(FanCardEntrySchema),
    others: z.array(FanCardOtherSchema),
  })
  .strict();
export type FanCardView = z.infer<typeof FanCardViewSchema>;

const item = z.string().trim().min(1).max(FAN_CARD_VALUE_MAX);

/**
 * `PUT /v1/fans/:id/card/:field?creatorId=` (§ 6): a chatter writes a field in one gesture (one item for a one-value
 * field, the whole list for a list field), or clears it. The server checks the shape against the field, the closed
 * values of `intensity` and `lead`, and what the card never keeps (§ 8). Writing again the value he keeps settles
 * what was « à vérifier ».
 */
export const SetFanCardFieldBodySchema = z.union([
  z.object({ items: z.array(item).min(1).max(FAN_CARD_ITEMS_MAX) }).strict(),
  z.object({ clear: z.literal(true) }).strict(),
]);
export type SetFanCardFieldBody = z.infer<typeof SetFanCardFieldBodySchema>;

/**
 * `POST /v1/fans/:id/card/others/retract?creatorId=` (trou béant 17): a person takes a line of « Autres » off the
 * card. Nothing is deleted: an empty line written in its name supersedes it, so the AI no longer reads it and the
 * history keeps who retracted what. Answers the card; a line that is not his, or no longer active, is 404.
 */
export const RetractFanCardOtherBodySchema = z.object({ factId: z.uuid() }).strict();
export type RetractFanCardOtherBody = z.infer<typeof RetractFanCardOtherBodySchema>;

/** The longest note the team writes on a fan, one line. */
export const FAN_NOTE_MAX = 1_000;

/**
 * `POST /v1/fans/:id/card/notes?creatorId=` (écran Messages, 24/12): a note the team leaves on him, which the agent
 * reads too, kept in « Autres » in the name of who wrote it. Answers the card.
 */
export const AddFanNoteBodySchema = z.object({ note: z.string().trim().min(1).max(FAN_NOTE_MAX) }).strict();
export type AddFanNoteBody = z.infer<typeof AddFanNoteBodySchema>;

/**
 * `GET /v1/fans/:id/platform-note?creatorId=` (ADR 0018, avenant du 25/12/2026): what the team wrote on him on the
 * platform, as his sheet shows it, for the readers of his card. Its own route: the card is `strict`, an extension of
 * before would refuse a card that says more.
 */
export const FanPlatformNoteViewSchema = z.strictObject({
  fanId: FanIdSchema,
  /** The canvas lines nobody settled yet (« Métier : infirmier »). */
  canvas: z.array(z.strictObject({ slot: KycSlotSchema, value: z.string().min(1).max(FAN_CARD_VALUE_MAX) })),
  /** Every other line, word for word. */
  others: z.array(z.string().min(1)),
});
export type FanPlatformNoteView = z.infer<typeof FanPlatformNoteViewSchema>;

/** The line to retract is not one of his active « Autres » (404). */
export const FAN_CARD_OTHER_NOT_FOUND = 'fan_card_other_not_found';

/** Refusals of the `PUT` (400): a list for a one-value field, a value outside a closed list, too long. */
export const FAN_CARD_VALUE_INVALID = 'fan_card_value_invalid';
/** What the card never keeps (§ 8), 422: an address, a number, an e-mail, an account elsewhere. Nothing is written. */
export const FAN_CARD_VALUE_UNPROCESSABLE = 'fan_card_value_unprocessable';

/**
 * When the AI reads his messages again (ADR 0085 § 7): once he has been silent `silenceMinutes`, or at once after
 * `burst` messages not read yet, and never sooner than `spacingMinutes` after the last read of the conversation.
 */
export const FAN_CARD_READ = { silenceMinutes: 5, burst: 10, spacingMinutes: 10 } as const;

/**
 * What one read gets (ADR 0085 § 7, amendement du 21/11): at most `window` messages, his oldest not read first, with
 * up to `context` messages before them so the AI tells who says what. What is left is read by the next read, chained
 * at once, until the whole conversation is read.
 */
export const FAN_CARD_READ_BATCH = { window: 40, context: 8 } as const;

/**
 * The weekly re-read (ADR 0085 § 7, amendement du 21/11): each conversation where he wrote in the last `activeDays`
 * read again from its start, in batches, every week. It spends only while the day's AI spend is below
 * `maxShareOfCap` of the day's cap (the alert is at 80 %), so a fan's answer never waits for it; out of room, a
 * conversation tries again `retryMinutes` later, and gives up `giveUpDays` after the pass began. Conversations are
 * spaced `spacingSeconds` apart.
 */
export const FAN_CARD_REREAD = {
  activeDays: 7,
  maxShareOfCap: 0.6,
  retryMinutes: 60,
  giveUpDays: 6,
  spacingSeconds: 20,
} as const;

/**
 * Whether the day's AI spend leaves room for the weekly re-read: below `maxShareOfCap` of the cap, so the alert (and a
 * fan's answer) is never reached by it.
 */
export function cardRereadHasRoom(budget: { readonly spentEur: number; readonly capEur: number }): boolean {
  return budget.spentEur < budget.capEur * FAN_CARD_REREAD.maxShareOfCap;
}

const MINUTE_MS = 60_000;

/**
 * When the next read of a conversation runs, a message of his just in (§ 7): `unread` counts his messages since the
 * last read, this one included; `lastReadAt` is that read, null before the first.
 */
export function cardReadRunAt(input: { now: Date; unread: number; lastReadAt: Date | null }): Date {
  const { now, unread, lastReadAt } = input;
  const wanted =
    unread >= FAN_CARD_READ.burst ? now.getTime() : now.getTime() + FAN_CARD_READ.silenceMinutes * MINUTE_MS;
  const earliest = lastReadAt === null ? 0 : lastReadAt.getTime() + FAN_CARD_READ.spacingMinutes * MINUTE_MS;
  return new Date(Math.max(wanted, earliest));
}

/** The most values one read proposes: what he said in a few messages, never a questionnaire. */
export const FAN_CARD_READ_MAX = 20;

/**
 * What the AI reads in his messages (`fans.read_card`, role `brain`, prompt `brain/fan-card.md`): a closed list of
 * the card's fields (§ 3), each with its items, what he said or what is guessed, and the message it rests on (its
 * number in the block given). The code checks every value against its field and § 8 before writing; the fields to
 * observe are always written as guessed.
 */
export const FanCardReadSchema = z
  .object({
    facts: z
      .array(
        z
          .object({
            field: FanCardFieldSchema,
            items: z.array(z.string().trim().min(1).max(FAN_CARD_VALUE_MAX)).min(1).max(FAN_CARD_ITEMS_MAX),
            kind: z.enum(['declared', 'inferred']),
            confidence: z.number().min(0).max(1),
            message: z.number().int().min(1),
          })
          .strict(),
      )
      .max(FAN_CARD_READ_MAX),
  })
  .strict();
export type FanCardRead = z.infer<typeof FanCardReadSchema>;
