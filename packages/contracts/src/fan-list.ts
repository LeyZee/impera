import { z } from 'zod';

import { AgencyPeriodSchema } from './agency-insights';
import { ConversationIdSchema, CreatorIdSchema, FanIdSchema } from './ids';
import { CurrencySchema } from './money';

/**
 * `GET /v1/fans` (ADR 0124): every fan the CRM knows for one creator, for the owner and an active manager of her list.
 * His pseudonym and figures only: never a message, never his card (that is read in Suivi, with its rights).
 */

/** The lists of ADR 0092 § 3 and the others of 0124 § 2, as filters of one screen; `all` first. */
export const FanListFilterSchema = z.enum([
  'all',
  'big_payers',
  'lapsed',
  'payers',
  'never_paid',
  'unanswered',
  // Écran des fans (27/11): the agent does not answer him, a human or the code holds his conversation.
  'no_ai',
  // His age waits on a person, weak signals included (ADR 0178 § 8): looked at now and then, never on the Dashboard.
  'age_check',
]);
export type FanListFilter = z.infer<typeof FanListFilterSchema>;

/**
 * The order of the list, the greatest or the latest first; `waiting`: those who wait for an answer first, the longest
 * wait at the top, then the others by their last message.
 */
export const FanListSortSchema = z.enum(['last_message', 'paid', 'last_payment', 'waiting']);
export type FanListSort = z.infer<typeof FanListSortSchema>;

/** « Ont décroché » : paid before, nothing for this many days (0124 § 2, 21 by default). */
export const FAN_LAPSED_DAYS_DEFAULT = 21;

/** Longest search text: a pseudonym, never a sentence. */
export const FAN_SEARCH_MAX = 80;

export const FanListQuerySchema = z.object({
  creatorId: CreatorIdSchema,
  filter: FanListFilterSchema.default('all'),
  /** `big_payers` is always by what they paid over the period. */
  sort: FanListSortSchema.default('last_message'),
  /** The period « payé sur la période » counts, today included, as the agency's view. */
  period: AgencyPeriodSchema.default('month'),
  lapsedDays: z.coerce.number().int().min(1).max(365).default(FAN_LAPSED_DAYS_DEFAULT),
  /** Part of his pseudonym, without minding accents or case. */
  q: z.string().trim().max(FAN_SEARCH_MAX).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  cursor: z.string().min(1).max(400).optional(),
});
export type FanListQuery = z.infer<typeof FanListQuerySchema>;

/** Integer cents in each currency, refunds taken off. */
export const FanPaidSchema = z.strictObject({
  eurMinor: z.number().int(),
  usdMinor: z.number().int(),
});
export type FanPaid = z.infer<typeof FanPaidSchema>;

/**
 * Who holds his conversation: the agent alone (`agent`), the agent with a human checking (`copilot`), a human
 * (`human`, named when it was routed to someone), the chatters because he is not entrusted to the agent (`chatters`, ADR
 * 0209), or nobody yet (`none`: no conversation).
 */
export const FanHolderSchema = z.enum(['agent', 'copilot', 'human', 'chatters', 'none']);
export type FanHolder = z.infer<typeof FanHolderSchema>;

/**
 * His states, with Suivi's words on the screen. His age (ADR 0178): `age_disputed`, a strong suspicion or a report;
 * `age_doubt`, a real doubt; nobody writes to him for either. `age_hint`: a weak signal only, Lyah goes on neutral.
 */
export const FanListStateSchema = z.enum([
  'age_disputed',
  'age_doubt',
  'age_hint',
  'do_not_contact',
  // Blocked on the platform by her side: nothing reaches him, nobody writes to him.
  'blocked',
  'care',
  'sales_frozen',
]);
export type FanListState = z.infer<typeof FanListStateSchema>;

/** One purchase in the platform's register. */
export const FanPurchaseSchema = z.strictObject({
  at: z.iso.datetime(),
  amountMinor: z.number().int().positive(),
  currency: CurrencySchema,
});
export type FanPurchase = z.infer<typeof FanPurchaseSchema>;

/**
 * Who cut the agent off on him (écran des fans, 27/11): a member (`member`, by « Reprendre la main » or the capsule) or
 * the code (`code`: a guard, an alert, the engine's own call). `away`: the member who holds him is a chatter with no
 * shift under way on this creator now, so that nobody answers him.
 */
export const FanHoldSchema = z.strictObject({
  by: z.enum(['member', 'code']),
  since: z.iso.datetime(),
  away: z.boolean(),
});
export type FanHold = z.infer<typeof FanHoldSchema>;

export const FanListItemSchema = z.strictObject({
  fanId: FanIdSchema,
  displayName: z.string(),
  firstSeenAt: z.iso.datetime(),
  /** His last message to her; `null` when he never wrote. */
  lastMessageAt: z.iso.datetime().nullable(),
  /** His last purchase in the register; `null` when he never paid. */
  lastPaidAt: z.iso.datetime().nullable(),
  paidPeriod: FanPaidSchema,
  paidEver: FanPaidSchema,
  holder: FanHolderSchema,
  /** The member it is routed to, when a human holds it. */
  holderName: z.string().nullable(),
  /** Her latest conversation with him: the line opens it in Suivi. */
  conversationId: ConversationIdSchema.nullable(),
  /** Whether his last message waits for an answer from us; never for a fan nobody may write to because of his age. */
  unanswered: z.boolean(),
  /** Since when he waits: his last message's time while `unanswered`, `null` otherwise. */
  waitingSince: z.iso.datetime().nullable(),
  /** His last purchase, its amount and currency (refunds not taken off); `null` when he never paid. */
  lastPurchase: FanPurchaseSchema.nullable(),
  /** While a human or the code holds him (`holder` is `human`): who cut the agent off, and when. */
  hold: FanHoldSchema.nullable(),
  /** The scripts played with him, and how many of them he bought a step of. */
  scripts: z.strictObject({
    played: z.number().int().nonnegative(),
    bought: z.number().int().nonnegative(),
  }),
  states: z.array(FanListStateSchema),
  /**
   * He waits, only touched a ready-made phrase, and nobody is on it, the agent included (« 12 fans attendent une
   * réponse », Charles 24/12/2026): the platform's welcome stopped there.
   */
  touched: z.boolean(),
});
export type FanListItem = z.infer<typeof FanListItemSchema>;

export const FanListPageSchema = z.strictObject({
  items: z.array(FanListItemSchema),
  nextCursor: z.string().nullable(),
  /** How many fans the filter and the search keep, every page counted. */
  total: z.number().int().nonnegative(),
  /**
   * Whether « Communs à plusieurs créatrices » can be read: only if the platform gives a fan the same id from one
   * account to another, not known yet (0124, À surveiller). `false` hides the filter and the screen says so.
   */
  sharedFansKnown: z.boolean(),
  /**
   * Her fans who wait for an answer and those the agent does not answer, without the filter or the search: the screen's
   * verdict and badges, one count for all of them.
   */
  counts: z.strictObject({
    unanswered: z.number().int().nonnegative(),
    noAi: z.number().int().nonnegative(),
    /** Those whose age waits on a person (`age_check`). */
    ageCheck: z.number().int().nonnegative(),
    /** Among `unanswered`, those who only touched a phrase and whom nobody answers. */
    touched: z.number().int().nonnegative(),
  }),
});
export type FanListPage = z.infer<typeof FanListPageSchema>;

/**
 * A pseudonym as the search compares it: no accent, lower case, as Suivi folds it. The server folds the column the
 * same way (`FAN_FOLD_FROM` → `FAN_FOLD_TO`, each letter for its plain one).
 */
export function foldPseudonym(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('fr-FR').trim();
}

/** The accented lower-case letters and their plain letter, one for one, for the server's `translate`. */
export const FAN_FOLD_FROM = 'àáâãäåāçćčèéêëēėęìíîïīįñńòóôõöøōùúûüūýÿžźżšśłđ';
export const FAN_FOLD_TO = 'aaaaaaaccceeeeeeeiiiiiinnooooooouuuuuyyzzzssld';

/** The most lines « À répondre » shows for one creator, each of its two lists: past it, her own tab holds the rest. */
export const FAN_WAITING_PER_CREATOR_MAX = 100;

/** A line of « À répondre »: a fan of hers, with her id so that the screen names her and opens her tab. */
export const FanWaitingItemSchema = FanListItemSchema.extend({ creatorId: CreatorIdSchema });
export type FanWaitingItem = z.infer<typeof FanWaitingItemSchema>;

/**
 * `GET /v1/fans/waiting` (écran des fans, « À répondre »): across every creator the reader follows, the fans who wait
 * for an answer, then those the agent does not answer, who waits longest first. `perCreator` holds the counts of each
 * creator's own chips (her tab's badge), `counts` their sum.
 */
export const FanWaitingPageSchema = z.strictObject({
  items: z.array(FanWaitingItemSchema),
  counts: z.strictObject({
    unanswered: z.number().int().nonnegative(),
    noAi: z.number().int().nonnegative(),
    /** Among `unanswered`, those who only touched a phrase and whom nobody answers. */
    touched: z.number().int().nonnegative(),
  }),
  perCreator: z.array(
    z.strictObject({
      creatorId: CreatorIdSchema,
      unanswered: z.number().int().nonnegative(),
      noAi: z.number().int().nonnegative(),
      touched: z.number().int().nonnegative(),
    }),
  ),
});
export type FanWaitingPage = z.infer<typeof FanWaitingPageSchema>;

/**
 * « Aller à… » (recette 04/12, L07-19): the fans whose pseudonym holds what was typed, across every creator the reader
 * follows, read creator by creator with the rights `GET /fans` reads them with: the same fans, the same states, a fan
 * whose age is in doubt included and marked. Two letters at least, so that one letter never lists a whole agency.
 */
export const FAN_GOTO_MIN = 2;
/** The most fans « Aller à… » brings back for one creator; `total` says how many hold the text in all. */
export const FAN_GOTO_PER_CREATOR = 5;
export const FanGotoQuerySchema = z.object({ q: z.string().trim().min(FAN_GOTO_MIN).max(FAN_SEARCH_MAX) });
export type FanGotoQuery = z.infer<typeof FanGotoQuerySchema>;

export const FanGotoItemSchema = z.strictObject({
  fanId: FanIdSchema,
  displayName: z.string(),
  creatorId: CreatorIdSchema,
  conversationId: ConversationIdSchema.nullable(),
  waitingSince: z.iso.datetime().nullable(),
  states: z.array(FanListStateSchema),
});
export type FanGotoItem = z.infer<typeof FanGotoItemSchema>;

export const FanGotoPageSchema = z.strictObject({
  items: z.array(FanGotoItemSchema),
  total: z.number().int().nonnegative(),
});
export type FanGotoPage = z.infer<typeof FanGotoPageSchema>;
