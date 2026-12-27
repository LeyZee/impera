import {
  FanIdSchema,
  newId,
  settlesNote,
  type CreatorId,
  type ClearableFanFlagName,
  type FanCardField,
  type FanCardRead,
  type FanFlags,
  type FanId,
  type KycSlot,
  type Language,
  type AgeCase,
  type TeamScope,
  type UserId,
  UserIdSchema,
} from '@impera/contracts';

import {
  cardOf,
  planCardEdit,
  noteProposal,
  planOtherRetraction,
  type Card,
  type CardEdit,
  type CardEntry,
} from '../domain/card';
import { cardLinesOf, proposalsOfRead, type ReadSource } from '../domain/card-read';
import { FanNotFound } from '../domain/errors';
import {
  kycSlotsToLearn,
  factRetentionCutoff,
  planFacts,
  selectActiveFacts,
  type FactProposal,
  type StoredFact,
} from '../domain/facts';
import type {
  Fan,
  FanSeniority,
  FanSighting,
  FanStore,
  FactStore,
  FlagStore,
  KeptLanguage,
  LanguageActor,
  PlatformFanKey,
  FanPresenceStore,
  PlatformNoteStore,
} from '../domain/fan';
import {
  withAgeDisputed,
  withLiftDecision,
  withLiftRequest,
  withMinorReportStep,
  withMinorSuspicion,
  type MinorSuspicion,
  withDeclaredAge,
  withFlag,
  withFlagIfUnset,
  mayConfirmAgeOf,
  withHumanConfirmation,
  withoutFlag,
  type FlagAuthor,
  withBrake,
  type FlagBrake,
  type FlagChange,
} from '../domain/flags';
import { keptNote, platformNoteLines, withoutSettled, type PlatformNoteLines } from '../domain/platform-note';

/** A person's command about a fan whose age is in doubt (ADR 0178): always a person, never the policy. */
interface PersonCommand {
  readonly author: `human:${string}`;
  readonly correlationId: string;
}

const personOf = (author: `human:${string}`): UserId => UserIdSchema.parse(author.slice('human:'.length));

/** Who changes a limit and why; the author is the event's actor (P3-02). */
interface FlagCommand {
  readonly author: FlagAuthor;
  readonly reason?: string;
  readonly correlationId: string;
}

/** His limits after a change, and whether its author may confirm a disputed age (SUIVI-04). */
interface FlagsAfter {
  readonly flags: FanFlags;
  readonly mayConfirmDisputedAge: boolean;
}

/** What a written change returns, from the store's one transaction. */
const after = ({ flags, scope }: { flags: FanFlags; scope: TeamScope | null }): FlagsAfter => ({
  flags,
  mayConfirmDisputedAge: mayConfirmAgeOf(flags, scope),
});

export interface FansService {
  upsertFanByPlatformId(sighting: FanSighting): Promise<Fan>;
  /** His seniority was never read on the platform and he is stored (« fan repris », 03/12/2026). */
  seniorityUnread(key: PlatformFanKey): Promise<boolean>;
  /** His seniority as read once on the platform: kept the first time only. */
  recordSeniority(key: PlatformFanKey, seniority: FanSeniority): Promise<void>;
  /** The team's notes about her fans as just read on the platform (ADR 0018); returns how many changed. */
  keepPlatformNotes(
    account: Pick<PlatformFanKey, 'creatorId' | 'platformAccountId'>,
    notes: readonly { readonly platformFanId: string; readonly note: string }[],
  ): Promise<number>;
  /**
   * The team's note about him on the platform, by line, without those a person settled on his sheet: what the sheet
   * shows and what the engine reads. `null` when there is none; 404 unknown.
   */
  platformNote(creatorId: CreatorId, fanId: FanId): Promise<PlatformNoteLines | null>;
  /** Where these fans stand on the platform, as just read there; a fan Impera does not know is left out. */
  keepPresence(
    account: Pick<PlatformFanKey, 'creatorId' | 'platformAccountId'>,
    fans: Parameters<FanPresenceStore['keep']>[1],
  ): Promise<void>;
  /** His kept language (ADR 0168 § 3), `null` before any; 404 unknown. */
  language(creatorId: CreatorId, fanId: FanId): Promise<KeptLanguage | null>;
  /** Code read his language on his message: kept unless a person set it. */
  keepDetectedLanguage(creatorId: CreatorId, fanId: FanId, language: Language): Promise<KeptLanguage | null>;
  /** A person sets his language (`PUT /v1/fans/:id/language`), audited. */
  setLanguage(
    creatorId: CreatorId,
    fanId: FanId,
    language: Language,
    actor: LanguageActor,
  ): Promise<KeptLanguage>;
  getFan(creatorId: CreatorId, id: FanId): Promise<Fan | null>;
  /** Writes what is new in these proposals (append-only, `planFacts`) and returns the facts written. */
  proposeFacts(creatorId: CreatorId, fanId: FanId, proposals: readonly FactProposal[]): Promise<StoredFact[]>;
  /** What the context gets: active facts by category and confidence, 40 at most. */
  activeFacts(creatorId: CreatorId, fanId: FanId): Promise<StoredFact[]>;
  /** The lines of `slots` none of his active facts fills, read on all of them, not the 40 of the context (P5-01). */
  kycToLearn(creatorId: CreatorId, fanId: FanId, slots: readonly KycSlot[]): Promise<KycSlot[]>;
  /** His card (ADR 0085 § 3): each field, its value and what waits « à vérifier », then « Autres ». 404 unknown. */
  card(creatorId: CreatorId, fanId: FanId): Promise<Card>;
  /**
   * A chatter writes or clears a field of his card (§ 6), in one gesture, and gets the card back. The value is checked
   * against the field and against what the card never keeps (§ 8) before anything is written.
   */
  editCard(
    creatorId: CreatorId,
    fanId: FanId,
    field: FanCardField,
    edit: CardEdit,
    author: UserId,
  ): Promise<Card>;
  /**
   * A person takes a line of « Autres » off his card (trou béant 17) and gets the card back: an empty line in their
   * name supersedes it. Not one of his active « Autres »: `FanCardOtherNotFound`.
   */
  retractOther(creatorId: CreatorId, fanId: FanId, factId: string, author: UserId): Promise<Card>;
  /** A person leaves a note on him, which the agent reads (écran Messages, 24/12), and gets the card back. */
  addNote(creatorId: CreatorId, fanId: FanId, note: string, author: UserId): Promise<Card>;
  /** His card as the AI's read gets it (ADR 0085 § 7): one line per field it shows, with where it comes from. */
  cardLines(creatorId: CreatorId, fanId: FanId): Promise<string[]>;
  /**
   * What the AI read in his new messages (§ 7), checked field by field (§ 3, § 8) against his card read under the
   * fan's lock, then written like any proposal (§ 6: a chatter's note stands). Returns the facts written.
   */
  proposeRead(
    creatorId: CreatorId,
    fanId: FanId,
    read: FanCardRead,
    sources: readonly ReadSource[],
  ): Promise<StoredFact[]>;
  /** His limits (`fans.flags`), read by the policy before any offer. */
  flags(creatorId: CreatorId, fanId: FanId): Promise<FanFlags>;
  /**
   * His limits as a person reads them, and whether that person may confirm his age once disputed: the owner and an
   * active manager only (SUIVI-04), as the database says.
   */
  flagsFor(
    creatorId: CreatorId,
    fanId: FanId,
    userId: UserId,
  ): Promise<{ flags: FanFlags; mayConfirmDisputedAge: boolean }>;
  /** When a person last confirmed his age, `null` when none did (his own adult statement is not one). */
  ageConfirmedByHumanAt(creatorId: CreatorId, fanId: FanId): Promise<Date | null>;
  /**
   * Sets one limit; writes `fan_flag_set` only when it changed. Returns his limits after, and whether the author may
   * confirm a disputed age, read in the same transaction.
   */
  setFlag(creatorId: CreatorId, fanId: FanId, change: FlagChange, command: FlagCommand): Promise<FlagsAfter>;
  /**
   * Sets one limit for a connected agent, only ever tighter (`withBrake`, ADR 0026 § 5), under the row lock. Returns
   * his limits before and after: `changed` is `false` when nothing was written.
   */
  brakeFlag(
    creatorId: CreatorId,
    fanId: FanId,
    brake: FlagBrake,
    command: FlagCommand,
  ): Promise<{ readonly changed: boolean; readonly before: FanFlags; readonly after: FanFlags }>;
  /** Sets one limit only where none of that name is set (a human's freeze keeps its reason). Returns his limits after. */
  setFlagIfUnset(
    creatorId: CreatorId,
    fanId: FanId,
    change: FlagChange,
    command: FlagCommand,
  ): Promise<FanFlags>;
  /**
   * His own adult statement confirms his age (P3-09), decided under the row lock: never over a confirmation, never
   * after his age was taken back (`ageDisputed`). The author is the policy.
   */
  confirmDeclaredAge(
    creatorId: CreatorId,
    fanId: FanId,
    at: Date,
    command: Omit<FlagCommand, 'author'>,
  ): Promise<FanFlags>;
  /**
   * Lifts his sales freeze only when the policy set it because he could not pay (`money_trouble`), decided under the row
   * lock: a freeze a person set, or one for distress, is kept. Writes `fan_flag_cleared` only when it lifted one.
   * Returns his limits after.
   */
  liftMoneyFreeze(creatorId: CreatorId, fanId: FanId, command: FlagCommand): Promise<FanFlags>;
  /**
   * Lifts one limit; writes `fan_flag_cleared` only when it was set. Returns his limits after. Taking back his age
   * also disputes it, so that his own statement no longer confirms it. A dispute itself is never lifted here: only a
   * confirmation by the owner or a manager ends it (SUIVI-04).
   */
  clearFlag(
    creatorId: CreatorId,
    fanId: FanId,
    flag: ClearableFanFlagName,
    command: FlagCommand,
  ): Promise<FlagsAfter>;
  /**
   * A person sets aside the AI's proposal to mark him « fragile » (ADR 0085 § 9, lot b2): « À traiter » no longer shows
   * it for 30 days, unless a new sign of distress comes (`supervision`, `fragileProposal`). Returns when.
   */
  dismissFragile(
    creatorId: CreatorId,
    fanId: FanId,
    command: { readonly author: `human:${string}`; readonly correlationId: string },
  ): Promise<Date>;
  /**
   * A sign of a minor, or a person, puts his age in doubt or raises the doubt to a strong suspicion (ADR 0178 § 1),
   * with the message that raised it. Nothing once « Bloquer et signaler » was decided.
   */
  suspectMinor(
    creatorId: CreatorId,
    fanId: FanId,
    suspicion: MinorSuspicion,
    command: FlagCommand,
  ): Promise<FanFlags>;
  /** « Bloquer et signaler » decided, then each step ticked (ADR 0178 § 3): the owner or a manager of hers. */
  reportMinor(
    creatorId: CreatorId,
    fanId: FanId,
    step: 'decide' | 'blocked' | 'reported',
    command: PersonCommand,
  ): Promise<FlagsAfter>;
  /** A chatter asks for the doubt to be lifted, with a reason (ADR 0178 § 5). */
  requestAgeLift(
    creatorId: CreatorId,
    fanId: FanId,
    reason: string,
    command: PersonCommand,
  ): Promise<FlagsAfter>;
  /** The owner or a manager accepts or refuses a chatter's request (ADR 0178 § 5). */
  decideAgeLift(
    creatorId: CreatorId,
    fanId: FanId,
    accept: boolean,
    command: PersonCommand,
  ): Promise<FlagsAfter>;
  /**
   * The fans of hers whose age waits on a person, for « À toi » (ADR 0178 § 2); `null` when the reader is neither the
   * owner nor an active manager.
   */
  ageCases(creatorId: CreatorId, userId: UserId): Promise<AgeCase[] | null>;
}

const entryOf = (card: Card, field: FanCardField): CardEntry | undefined =>
  card.fields.find((entry) => entry.field === field);

export function createFansService(
  store: FanStore,
  facts: FactStore,
  flagStore: FlagStore,
  notes: PlatformNoteStore,
  presence: FanPresenceStore,
  now: () => Date = () => new Date(),
  ageCases: (creatorId: CreatorId, userId: UserId) => Promise<AgeCase[] | null> = () => Promise.resolve(null),
): FansService {
  const platformNote: FansService['platformNote'] = async (creatorId, fanId) => {
    const note = await notes.of(creatorId, fanId);
    return note === null ? null : withoutSettled(platformNoteLines(note.text), note.setAside);
  };
  return {
    ageCases,
    upsertFanByPlatformId: (sighting) => store.upsert(sighting, newId(FanIdSchema)),
    seniorityUnread: (key) => store.seniorityUnread(key),
    recordSeniority: (key, seniority) => store.recordSeniority(key, seniority, now()),
    getFan: (creatorId, id) => store.get(creatorId, id),
    language: (creatorId, fanId) => store.language(creatorId, fanId),
    keepDetectedLanguage: (creatorId, fanId, language) =>
      store.keepLanguage(creatorId, fanId, language, now()),
    setLanguage: (creatorId, fanId, language, actor) =>
      store.setLanguage(creatorId, fanId, language, actor, now()),
    proposeFacts: (creatorId, fanId, proposals) =>
      facts.write(creatorId, fanId, (current, pending) => planFacts(current, proposals, now(), pending)),
    cardLines: async (creatorId, fanId) => {
      const { active, pending } = await facts.card(creatorId, fanId);
      return cardLinesOf(cardOf(active, pending, now()));
    },
    proposeRead: (creatorId, fanId, read, sources) =>
      facts.write(creatorId, fanId, (current, pending) => {
        const at = now();
        return planFacts(current, proposalsOfRead(read, sources, cardOf(current, pending, at)), at, pending);
      }),
    card: async (creatorId, fanId) => {
      if ((await store.get(creatorId, fanId)) === null) throw new FanNotFound();
      const { active, pending, names } = await facts.card(creatorId, fanId);
      return cardOf(active, pending, now(), names);
    },
    editCard: async (creatorId, fanId, field, edit, author) => {
      const at = now();
      // Planned under the fan's lock (404 unknown); a refused value throws there and nothing is written.
      let before: CardEntry | undefined;
      await facts.write(creatorId, fanId, (current, pending) => {
        before = entryOf(cardOf(current, pending, at), field);
        return planCardEdit(field, edit, current, pending, author, at);
      });
      const { active, pending, names } = await facts.card(creatorId, fanId);
      const card = cardOf(active, pending, at, names);
      // Kept, replaced or cleared, what the platform's note says of this field now no longer counts.
      const line = settlesNote(before, entryOf(card, field))
        ? (await platformNote(creatorId, fanId))?.canvas.find(({ slot }) => slot === field)
        : undefined;
      if (line !== undefined) await notes.setAside(creatorId, fanId, line.slot, line.value);
      return card;
    },
    retractOther: async (creatorId, fanId, factId, author) => {
      const at = now();
      await facts.write(creatorId, fanId, (current) => planOtherRetraction(factId, current, author, at));
      const { active, pending, names } = await facts.card(creatorId, fanId);
      return cardOf(active, pending, at, names);
    },
    addNote: async (creatorId, fanId, note, author) => {
      const at = now();
      const proposal = noteProposal(note, author, at);
      // Under the fan's lock (404 unknown).
      await facts.write(creatorId, fanId, (current, pending) => planFacts(current, [proposal], at, pending));
      const { active, pending, names } = await facts.card(creatorId, fanId);
      return cardOf(active, pending, at, names);
    },
    keepPlatformNotes: (account, read) => {
      const at = now();
      // A fan whose facts are purged is not remembered through his note either.
      return notes.keep(
        account,
        read.map((one) => ({ ...one, note: keptNote(one.note) })),
        { seenSince: factRetentionCutoff(at), at },
      );
    },
    keepPresence: (account, fans) => {
      const at = now();
      return presence.keep(account, fans, { seenSince: factRetentionCutoff(at), at });
    },
    platformNote,
    activeFacts: async (creatorId, fanId) => selectActiveFacts(await facts.current(creatorId, fanId), now()),
    kycToLearn: async (creatorId, fanId, slots) =>
      kycSlotsToLearn(slots, await facts.current(creatorId, fanId), now()),
    flags: (creatorId, fanId) => flagStore.read(creatorId, fanId),
    flagsFor: async (creatorId, fanId, userId) => {
      const { flags, scope } = await flagStore.readAs(creatorId, fanId, userId);
      return { flags, mayConfirmDisputedAge: mayConfirmAgeOf(flags, scope) };
    },
    setFlag: (creatorId, fanId, change, command) => {
      // A human confirming his age settles a dispute (the owner or a manager, with a reason); the policy never does.
      const human = command.author !== 'system' && change.flag === 'ageConfirmedAt';
      const apply = (flags: FanFlags, scope: TeamScope | null) =>
        human
          ? withHumanConfirmation(flags, change, {
              scope,
              ...(command.reason !== undefined && { reason: command.reason }),
            })
          : withFlag(flags, change);
      return flagStore
        .change(creatorId, fanId, apply, { type: 'fan_flag_set', flag: change.flag, ...command })
        .then(after);
    },
    brakeFlag: async (creatorId, fanId, brake, command) => {
      let before: FanFlags = {};
      let changed = false;
      const { flags: after } = await flagStore.change(
        creatorId,
        fanId,
        (flags) => {
          before = flags;
          const braked = withBrake(flags, brake);
          changed = braked !== null;
          return braked;
        },
        { type: 'fan_flag_set', flag: brake.flag, ...command },
      );
      return { changed, before, after };
    },
    setFlagIfUnset: (creatorId, fanId, change, command) => {
      return flagStore
        .change(creatorId, fanId, (flags) => withFlagIfUnset(flags, change), {
          type: 'fan_flag_set',
          flag: change.flag,
          ...command,
        })
        .then(({ flags }) => flags);
    },
    ageConfirmedByHumanAt: (creatorId, fanId) => flagStore.ageConfirmedByHumanAt(creatorId, fanId),
    confirmDeclaredAge: (creatorId, fanId, at, command) => {
      return flagStore
        .change(creatorId, fanId, (flags) => withDeclaredAge(flags, at), {
          type: 'fan_flag_set',
          flag: 'ageConfirmedAt',
          author: 'system',
          ...command,
        })
        .then(({ flags }) => flags);
    },
    liftMoneyFreeze: (creatorId, fanId, command) =>
      flagStore
        .change(
          creatorId,
          fanId,
          (flags) =>
            flags.salesFrozen?.reason === 'money_trouble' ? withoutFlag(flags, 'salesFrozen') : null,
          { type: 'fan_flag_cleared', flag: 'salesFrozen', ...command },
        )
        .then(({ flags }) => flags),
    clearFlag: (creatorId, fanId, flag, command) => {
      const by = command.author === 'system' ? 'policy' : 'human';
      const apply = (flags: FanFlags) =>
        flag === 'ageConfirmedAt' ? withAgeDisputed(flags, by, now()) : withoutFlag(flags, flag);
      return flagStore
        .change(creatorId, fanId, apply, { type: 'fan_flag_cleared', flag, ...command })
        .then(after);
    },
    dismissFragile: (creatorId, fanId, command) => flagStore.dismissFragile(creatorId, fanId, command),
    suspectMinor: (creatorId, fanId, suspicion, command) =>
      flagStore
        .change(creatorId, fanId, (flags) => withMinorSuspicion(flags, suspicion, now()), {
          type: 'fan_flag_set',
          flag: 'ageDisputed',
          ...command,
        })
        .then(({ flags }) => flags),
    reportMinor: (creatorId, fanId, step, command) => {
      const userId = personOf(command.author);
      return flagStore
        .change(
          creatorId,
          fanId,
          (flags, scope) => withMinorReportStep(flags, step, { scope, userId }, now()),
          { type: 'fan_flag_set', flag: 'minorReport', ...command },
        )
        .then(after);
    },
    requestAgeLift: (creatorId, fanId, reason, command) => {
      const by = personOf(command.author);
      return flagStore
        .change(creatorId, fanId, (flags) => withLiftRequest(flags, { by, reason }, now()), {
          type: 'fan_flag_set',
          flag: 'ageLiftRequest',
          reason: reason.trim().slice(0, 500),
          ...command,
        })
        .then(after);
    },
    decideAgeLift: async (creatorId, fanId, accept, command) => {
      const userId = personOf(command.author);
      // The chatter's reason goes with the event, read under the same lock as the decision: who confirmed is the
      // decider, why is what the chatter wrote.
      const reason = { reasonFrom: (before: FanFlags) => before.ageLiftRequest?.reason };
      return flagStore
        .change(
          creatorId,
          fanId,
          (flags, scope) => withLiftDecision(flags, accept, { scope, userId }, now()),
          accept
            ? { type: 'fan_flag_set', flag: 'ageConfirmedAt', ...reason, ...command }
            : { type: 'fan_flag_cleared', flag: 'ageLiftRequest', ...reason, ...command },
        )
        .then(after);
    },
  };
}
