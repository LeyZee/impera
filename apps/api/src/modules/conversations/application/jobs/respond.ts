import {
  DESIRE_SIGNALS_MAX,
  DraftIdSchema,
  isBrainOnlyFact,
  jobKeyFor,
  KYC_SLOT_LABELS,
  KycSlotSchema,
  newId,
  nextReplyOpening,
  queueNameFor,
  replyOpenAt,
  reopenJobKey,
  type ConversationId,
  type EventBody,
  type HandoffCause,
  type JobPayload,
} from '@impera/contracts';

import { declaredAdultAge, HISTORY_WINDOW, safetySigns, silenceEnd } from '../../../agent';
import type {
  Clock,
  ComposeInput,
  ComposeResult,
  Conversation,
  DraftComposer,
  DraftScriptStep,
  DraftVoice,
  EventMeta,
  FanDirectory,
  HoldReason,
  JobLogger,
  HerHours,
  ReplyHours,
  StoredScriptRun,
  Transaction,
  UnitOfWork,
} from '../../domain/ports';
import { deferredRespondAt, nextMediaLook, waitLeftMs } from '../../domain/rules';
import { ageInDigits } from '../../domain/team-note';
import { closeAutomaticIfLocked } from '../automatic';
import { answersHim } from '../entrusted';
import { readProposedFacts } from '../facts';
import { appendEvent } from '../journal';
import { unsounded } from '../sounded';
import { readsSomeoneElse, stopOnDoubts } from '../stop-on-doubts';
import {
  ALL_SIGNS_SINCE,
  DEFAULT_TIME_ZONE,
  proofAsksOf,
  standingOf,
  timeWasterChange,
  timeWasterWait,
} from '../time-waster';

import { composeAhead, type Wait } from './compose-ahead';

export interface RespondDeps {
  /** She writes during the usual wait; without it the answer is written as soon as the engine gives it. */
  readonly wait?: Wait;
  readonly uow: UnitOfWork;
  readonly clock: Clock;
  /** The voice version the server writes with now: an answer in automatic needs its lock open (ADR 0019). */
  readonly voice: DraftVoice;
  /** Her facts about the fan, read for the engine (P3-02), and her memory of him (ADR 0198 § 4). */
  readonly fans: Pick<FanDirectory, 'activeFacts' | 'platformNote' | 'memoryLines'>;
  /** `FAN_MEMORY` (ADR 0198 § 8): on, her memory of him is read before she answers. */
  readonly fanMemory?: boolean;
  /** The engine; without it the draft stays empty and the operator writes it (P0-05 behaviour). */
  readonly composer?: DraftComposer;
  /** Her hours (P3-14); without them she is always open, as before. */
  readonly replyHours?: ReplyHours;
}

/** Messages the engine reads: the agent's window, which the playground keeps too (audit du 27/11). */
export const HISTORY_LIMIT = HISTORY_WINDOW;
/** Her last texts to all her fans read for her worn phrases: the agent's window (`DEFAULT_WORN_LIMITS`) fits in it. */
const HER_RECENT_LIMIT = 60;

/** Holds that give the conversation to the chatters; the others put it back to `idle`. */
const HANDOFF_REASONS: readonly HoldReason[] = [
  'guard_blocked',
  'handoff',
  'budget_reached',
  'llm_unavailable',
];

/** The cause a hold implies when the engine gives none: alerts rank on it. */
export const DEFAULT_CAUSES: Partial<Record<HoldReason, HandoffCause>> = {
  guard_blocked: 'guard',
  budget_reached: 'budget',
  llm_unavailable: 'llm_unavailable',
};

/** The code of the handoff when the second pass after a wait wrote nothing. */
const WAITED_NO_REPLY = 'waited_no_reply';

/**
 * What an engine handoff keeps in the journal: its codes in `detail`, never in `reason`, which a chatter reads. The
 * cause already says why in her words (the reader's labels).
 */
export const handoffDetail = (codes: readonly string[]): readonly string[] =>
  codes
    .map((code) => code.slice(0, 500))
    .filter((code) => code !== '')
    .slice(0, 20);

/** After a wait, a known situation, not a technical cause: the chatter reads why he takes over (P3-11). */
const WAITED_NO_REPLY_REASON = 'après l’attente, Lyah n’avait plus rien à lui écrire';

const EMPTY_DRAFT: ComposeResult = { kind: 'draft', bubbles: [], softViolations: [], costUsd: 0 };

/** One line of her notes about the fan; a chatter's note reads as such, its dated key says nothing to the engine. */
const noteLine = (fact: {
  readonly category: string;
  readonly key: string;
  readonly value: string;
}): string => (fact.category === 'operator_note' ? `Note : ${fact.value}` : `${fact.key} : ${fact.value}`);

/**
 * An age on his card that confirms: noted by a human, or declared with the proof the direct path asks
 * (`declaredAdultAge`): sure, and the number in his own message the brain cited, with no minor's age in it.
 */
function statedAge(
  fact: {
    readonly key: string;
    readonly value: string;
    readonly kind?: string;
    readonly confidence?: number;
    readonly sourceMessageId?: string | null;
  },
  history: readonly { readonly id: string; readonly author: string; readonly text: string }[],
): boolean {
  if (fact.kind === 'noted') return true;
  if (
    fact.kind !== 'declared' ||
    fact.confidence === undefined ||
    fact.sourceMessageId === undefined ||
    fact.sourceMessageId === null
  )
    return false;
  const source = history.find((message) => message.id === fact.sourceMessageId && message.author === 'fan');
  if (source === undefined) return false;
  const proof = { key: fact.key, value: fact.value, kind: fact.kind, confidence: fact.confidence };
  return declaredAdultAge([proof], source.text) !== null;
}

/**
 * Her notes about the fan, split by who reads them (ADR 0085 § 9): when he has money, his attachment and his moods
 * go to the brain only (`brainNotes`), never to the voice; the rest to both.
 *
 * The team's note on the platform completes them (ADR 0018, avenant du 25/12/2026): a canvas line his card does not
 * hold yet reads as that field would, his card wins otherwise; every other line is free text, so the brain's only. An
 * age written there counts as a guess: it raises a doubt, never settles one.
 */
export function fanNotesOf(
  facts: readonly (Parameters<typeof isBrainOnlyFact>[0] & {
    readonly value: string;
    readonly kind?: string;
    readonly confidence?: number;
    readonly sourceMessageId?: string | null;
    readonly observedAt?: Date;
  })[],
  /** The messages the engine reads: a declared age confirms only when the fan's own message that gave it is here. */
  history: readonly { readonly id: string; readonly author: string; readonly text: string }[] = [],
  platformNote: Awaited<ReturnType<FanDirectory['platformNote']>> = null,
): {
  readonly notes: string[];
  readonly brainNotes: string[];
  readonly cardAge?: number;
  readonly cardAgeStated?: boolean;
  readonly kycKnown: string[];
  readonly kycLearnedAt: Date[];
} {
  // His age on the card, in digits (the card refuses anything else): the youngest when several are active. A guessed
  // age counts as much as a confirmed one: under 18, the doubt goes against him (relecture Bilan, #784).
  // Only one a human noted, or one he stated with the same proof as at the message (relecture Sécurité, #798), confirms
  // an adult age (Charles, 16/11): never the brain's guess alone.
  const canvas = platformNote?.canvas ?? [];
  const noted = canvas.map(({ slot, value }) => ({ key: slot, value, kind: 'inferred' }));
  const ages = [...facts, ...noted].flatMap((fact) => {
    const years = fact.key === 'age' ? ageInDigits(fact.value) : undefined;
    return years === undefined ? [] : [{ years, stated: statedAge(fact, history) }];
  });
  if (platformNote?.doubtedAge !== undefined) ages.push({ years: platformNote.doubtedAge, stated: false });
  // The lines of his card with a value, and when each was learned: a fan resumed learns what her persona allows a day.
  const kyc = facts.filter(
    (fact) => fact.value.trim() !== '' && KycSlotSchema.options.some((slot) => slot === fact.key),
  );
  const missing = noted.filter((line) => !kyc.some((fact) => fact.key === line.key));
  const free = [
    ...canvas
      .filter(({ slot }) => !missing.some((line) => line.key === slot))
      .map(({ slot, value }) => `${KYC_SLOT_LABELS[slot]} : ${value}`),
    ...(platformNote?.others ?? []),
  ];
  const learned = kyc.flatMap((fact) => (fact.observedAt === undefined ? [] : [fact.observedAt.getTime()]));
  return {
    kycKnown: [...new Set([...kyc, ...missing].map((fact) => fact.key))],
    kycLearnedAt: learned.map((at) => new Date(at)),
    notes: [
      ...facts.filter((fact) => !isBrainOnlyFact(fact)).map(noteLine),
      ...missing.map((line) => `${line.key} : ${line.value}`),
    ],
    brainNotes: [
      ...facts.filter(isBrainOnlyFact).map(noteLine),
      ...free.map((line) => `Note de l’équipe : ${line}`),
    ],
    ...(ages.length > 0 && {
      cardAge: Math.min(...ages.map((age) => age.years)),
      cardAgeStated: ages.some((age) => age.stated),
    }),
  };
}

const lastInboundKey = (conversation: Conversation): number => conversation.lastInboundAt?.getTime() ?? 0;

/**
 * The key of the draft answering his last message: one per message, so a replay writes none. Under the lock, in
 * `pending`, a draft already under that key was closed without answering him (a cut undone, recette L08-C04; a switch
 * that stopped it, MOT-03): the answer written again takes the next key, never the closed one's.
 */
async function respondKey(
  tx: Transaction,
  conversationId: ConversationId,
  lastInbound: number,
): Promise<string> {
  const base = `respond:${conversationId}:${String(lastInbound)}`;
  if (!(await tx.drafts.existsWithKey(base))) return base;
  for (let attempt = 2; ; attempt += 1) {
    const key = `${base}:${String(attempt)}`;
    if (!(await tx.drafts.existsWithKey(key))) return key;
  }
}

/**
 * Journals the engine's desire score with the result it came with (P3-12). The engine gives one only when the score
 * moved from the stored one cooled down to now: otherwise nothing is written, not even its time, so that it keeps
 * cooling from its last computation, the projection is the last `desire_scored`, and a rebuild finds it exactly.
 */
async function recordDesire(
  tx: Transaction,
  conversation: Conversation,
  result: ComposeResult,
  meta: EventMeta,
): Promise<Conversation> {
  const desire = result.desire;
  if (desire === undefined) return conversation;
  return appendEvent(
    tx,
    conversation,
    {
      type: 'desire_scored',
      payload: {
        before: desire.before,
        score: desire.score,
        signals: desire.signals.slice(0, DESIRE_SIGNALS_MAX),
        weightsVersion: desire.weightsVersion,
      },
    },
    meta,
  );
}

/**
 * Journals his availability with the result it came with (ADR 0103, amendement du 13/11): given only when the agent's
 * record changed, so that the projection is the last `fan_availability_changed` and a rebuild finds it exactly.
 */
async function recordAvailability(
  tx: Transaction,
  conversation: Conversation,
  result: ComposeResult,
  meta: EventMeta,
): Promise<Conversation> {
  const record = result.fanAvailability;
  if (record === undefined) return conversation;
  return appendEvent(tx, conversation, { type: 'fan_availability_changed', payload: record }, meta);
}

/** Why the second pass after a wait has nothing to do: he wrote since (another job answers), or she did. */
function waitedOver(conversation: Conversation, waitedFor: Date): string | null {
  if (conversation.state !== 'idle') return `state ${conversation.state}`;
  if (conversation.lastInboundAt?.getTime() !== waitedFor.getTime()) return 'fan_wrote';
  const answered = conversation.lastOutboundAt;
  return answered !== null && answered.getTime() >= waitedFor.getTime() ? 'answered' : null;
}

/**
 * The conversation still waits for this answer: same state, no fan message since, nothing blocking. The second pass
 * after a wait (P3-11) finds it at rest, his message still the last one and still unanswered.
 */
async function stillPending(
  tx: Transaction,
  conversation: Conversation | null,
  logger: JobLogger,
  now: Date,
  waitedFor: Date | null = null,
) {
  if (conversation === null) {
    logger.warn({}, 'respond: conversation not found');
    return false;
  }
  if (waitedFor !== null) {
    const over = waitedOver(conversation, waitedFor);
    if (over !== null) {
      logger.info({ over }, 'respond: the wait is over');
      return false;
    }
  } else if (conversation.state !== 'pending') {
    logger.info({ state: conversation.state }, 'respond: nothing to answer');
    return false;
  }
  const blocked = await tx.gate.blockedReason(conversation);
  // Her session expired, his messages still come with the agency key (ADR 0050): in Copilote a person places the
  // draft by hand at the platform, so it is written. Nothing else is, and no send leaves (`send` reads the same gate).
  const drafted =
    blocked === 'session_expired' &&
    conversation.mode === 'copilot' &&
    (await tx.gate.isReadByKey(conversation, now));
  if (blocked !== null && !drafted) {
    logger.info({ blocked }, 'respond: blocked');
    return false;
  }
  // Not entrusted to her (ADR 0209): his message waits for a chatter.
  if (!(await answersHim(tx, conversation))) {
    logger.info({}, 'respond: not entrusted to the agent');
    return false;
  }
  return true;
}

/**
 * Care is not deferred (ADR 0088, relecture Agent du 12/11): out of her hours, a fan in distress is still answered,
 * when the code already knows it, an episode open or dark thoughts written plainly since her last reply. Nothing
 * leaves without a human, so deferring would only delay the moment someone sees it. A sign only the brain reads waits
 * for her opening.
 */
async function answersOutOfHours(tx: Transaction, conversation: Conversation): Promise<boolean> {
  if (conversation.careSince !== null) return true;
  const history = await tx.messages.history(conversation.id, HISTORY_LIMIT);
  const lastReply = history.findLastIndex((message) => message.author !== 'fan');
  return history.slice(lastReply + 1).some((message) => safetySigns(message.text).includes('self_harm'));
}

/**
 * No draft out of her hours (P3-14): the conversation stays `pending`, his message waits, and her next opening answers
 * it. Every deferral of hers points at one `conversation.reopen` job (its key), which answers all the fans who
 * wrote, the longest wait first. A wait she chose (P3-11) leaves the conversation at rest, so it keeps its own job,
 * at the opening, with `waitedFor`.
 */
async function deferReply(
  tx: Transaction,
  conversation: Conversation,
  until: Date,
  payload: JobPayload<'conversation.respond'>,
  at: Date,
): Promise<void> {
  await appendEvent(
    tx,
    conversation,
    { type: 'reply_deferred', payload: { reason: 'outside_hours', until: until.toISOString() } },
    { actor: 'system', correlationId: payload.correlationId, at },
  );
  if (payload.waitedFor !== undefined) {
    await tx.jobs.enqueue('conversation.respond', payload, {
      queueName: queueNameFor(conversation.id),
      jobKey: jobKeyFor('conversation.respond', conversation.id),
      runAt: until,
    });
    return;
  }
  await tx.jobs.enqueue(
    'conversation.reopen',
    { creatorId: conversation.creatorId, correlationId: payload.correlationId },
    { jobKey: reopenJobKey(conversation.creatorId), runAt: until },
  );
}

/**
 * A time-waster's answer waits (ADR 0135 § 6): the conversation stays pending and the same job runs at `until`, under
 * its key, so that a message of his meanwhile only brings it back to this wait. Codes only, never a status in a log.
 */
async function deferForTimeWaster(
  tx: Transaction,
  conversation: Conversation,
  until: Date,
  payload: JobPayload<'conversation.respond'>,
  at: Date,
): Promise<void> {
  await appendEvent(
    tx,
    conversation,
    { type: 'reply_deferred', payload: { reason: 'time_waster', until: until.toISOString() } },
    { actor: 'system', correlationId: payload.correlationId, at },
  );
  await tx.jobs.enqueue(
    'conversation.respond',
    {
      creatorId: payload.creatorId,
      conversationId: payload.conversationId,
      correlationId: payload.correlationId,
    },
    {
      queueName: queueNameFor(conversation.id),
      jobKey: jobKeyFor('conversation.respond', conversation.id),
      runAt: until,
    },
  );
}

/**
 * Her short silence holds (Charles 23/12/2026): the conversation stays pending and the same job runs at `until`, under
 * its key, so that a message of his meanwhile is read again (an apology, a purchase or dark thoughts end it) and
 * otherwise joins this wait. Codes only, never his words.
 */
async function deferForSilence(
  tx: Transaction,
  conversation: Conversation,
  silence: { readonly since: Date; readonly until: Date },
  payload: JobPayload<'conversation.respond'>,
  at: Date,
): Promise<void> {
  await appendEvent(
    tx,
    conversation,
    {
      type: 'reply_deferred',
      payload: {
        reason: 'short_silence',
        until: silence.until.toISOString(),
        since: silence.since.toISOString(),
      },
    },
    { actor: 'system', correlationId: payload.correlationId, at },
  );
  await tx.jobs.enqueue(
    'conversation.respond',
    {
      creatorId: payload.creatorId,
      conversationId: payload.conversationId,
      correlationId: payload.correlationId,
    },
    {
      queueName: queueNameFor(conversation.id),
      jobKey: jobKeyFor('conversation.respond', conversation.id),
      runAt: silence.until,
    },
  );
}

/**
 * Where her short silence stands at this turn: still holding, or ended, with whether this answer is her first word
 * since (she wrote at most her one line since it began). `null` when she never kept one.
 */
function silenceAt(
  silence: { readonly since: Date; readonly until: Date } | null,
  read: {
    readonly history: readonly { readonly author: string; readonly text: string; readonly at: Date }[];
    readonly lastPurchaseAt: Date | null;
    readonly careOpen: boolean;
  },
  now: Date,
): { readonly holds: boolean; readonly backFrom: boolean } | null {
  if (silence === null) return null;
  const since = silence.since.getTime();
  const after = read.history.filter((message) => message.at.getTime() >= since);
  const end = silenceEnd({
    since: silence.since,
    until: silence.until,
    now,
    fanTexts: after.filter((message) => message.author === 'fan').map((message) => message.text),
    lastPurchaseAt: read.lastPurchaseAt,
    careOpen: read.careOpen,
  });
  return {
    holds: end === null,
    backFrom: end !== null && after.filter((message) => message.author !== 'fan').length <= 1,
  };
}

/**
 * Out of her reply slots (P3-14), the opening of her next slot: no draft until then, whoever is on shift. A chatter on
 * shift is not bound by her hours, but answers in Reveal (ADR 0025): a draft of the agent at 4:00 would serve nobody,
 * and her hours exist so that she does not answer at 4:00. `null` when she may answer now.
 */
function closedUntil(her: HerHours | null, now: Date): Date | null {
  if (her === null || replyOpenAt(her.hours, her.timeZone, now, her.exceptions)) return null;
  const opening = nextReplyOpening(her.hours, her.timeZone, now, her.exceptions);
  // Her hours always have an active slot (the contract); stored hours that had none never put a job off to now.
  return opening.getTime() > now.getTime() ? opening : null;
}

type ScriptRunChange = NonNullable<Extract<ComposeResult, { kind: 'draft' }>['scriptRun']>;
type ScriptRunJournalEvent = NonNullable<ScriptRunChange['moved']>['events'][number];

/** One event of a run's journal, its payload naming the run (and the step, for a step's event). */
function scriptEventOf(event: ScriptRunJournalEvent, scriptRunId: StoredScriptRun['id']): EventBody {
  switch (event.type) {
    case 'script_started':
      return { type: 'script_started', payload: { scriptRunId } };
    case 'script_ended':
      return { type: 'script_ended', payload: { scriptRunId } };
    case 'script_step_sent':
      return { type: 'script_step_sent', payload: { scriptRunId, stepIndex: event.stepIndex } };
    case 'script_step_opened':
      return { type: 'script_step_opened', payload: { scriptRunId, stepIndex: event.stepIndex } };
    case 'script_step_refused':
      return { type: 'script_step_refused', payload: { scriptRunId, stepIndex: event.stepIndex } };
    case 'script_branch_taken':
      return {
        type: 'script_branch_taken',
        payload: {
          scriptRunId,
          stepIndex: event.stepIndex,
          stepRef: event.stepRef,
          chosenBy: event.chosenBy,
        },
      };
  }
}

/**
 * His script runs after this message (ADR 0098 § 2), in the turn's transaction: the stored run saved, a new one opened,
 * each change journaled, and a paid step in the draft as an offer. A run another turn closed meanwhile, or a second
 * one opened, is left as it is, journaled by no one.
 */
async function recordScriptRuns(
  tx: Transaction,
  conversation: Conversation,
  stored: StoredScriptRun | null,
  change: ScriptRunChange | undefined,
  meta: EventMeta,
): Promise<{ readonly conversation: Conversation; readonly step?: DraftScriptStep }> {
  if (change === undefined) return { conversation };
  let current = conversation;
  const journal = async (id: StoredScriptRun['id'], events: readonly ScriptRunJournalEvent[]) => {
    for (const event of events) current = await appendEvent(tx, current, scriptEventOf(event, id), meta);
    return true;
  };
  let written = false;
  if (change.moved !== undefined && stored !== null) {
    if (await tx.scriptRuns.save({ id: stored.id, run: change.moved.run })) {
      written = await journal(stored.id, change.moved.events);
    }
  }
  if (change.opened !== undefined) {
    const opened = await tx.scriptRuns.open(conversation.id, change.opened.run);
    if (opened !== null) written = await journal(opened.id, change.opened.events);
  }
  // The paid step is an offer only once its run was written: otherwise it is no one's step.
  if (change.offer !== undefined && written) {
    current = await appendEvent(
      tx,
      current,
      {
        type: 'offer_made',
        payload: { amountMinor: change.offer.amountMinor, currency: change.offer.currency },
      },
      meta,
    );
  }
  // The step goes with the draft only once its run was written, like the offer.
  return written && change.step !== undefined
    ? { conversation: current, step: change.step }
    : { conversation: current };
}

/**
 * His runs before the latest that went cold, and her teases about the latest when it went cold too (Charles 20/11):
 * read only when his latest run went cold, the one case she may tease him. `null`: nothing to read.
 */
async function scriptAbandonOf(
  tx: Transaction,
  conversationId: ConversationId,
  latest: StoredScriptRun | null,
): Promise<NonNullable<ComposeInput['scriptAbandon']> | null> {
  if (latest?.run.status !== 'stalled') return null;
  const stalled = await tx.scriptRuns.stalled(conversationId);
  return {
    earlier: stalled.filter((stored) => stored.id !== latest.id).map((stored) => stored.run),
    teased: await tx.events.abandonTeases(conversationId, latest.id),
  };
}

/**
 * `conversation.respond`, after the debounce (message-flow.md §1). Three steps, so that no lock is held while the
 * engine thinks (seconds): read the gates and the context; compose outside any transaction; re-lock and write,
 * unless the fan wrote again meanwhile (the next job answers) or a gate closed. With `wait`, the engine starts during
 * the usual wait and nothing is written before its end (`composeAhead`). Never sends anything: the
 * draft waits for an operator (copilot). Replayed after a crash, it finds the conversation past `pending`.
 */
export function createRespondJob({
  uow,
  clock,
  voice,
  fans,
  composer,
  replyHours,
  wait: pause,
  fanMemory = false,
}: RespondDeps) {
  return async (payload: JobPayload<'conversation.respond'>, logger: JobLogger): Promise<void> => {
    const waitedFor = payload.waitedFor === undefined ? null : new Date(payload.waitedFor);
    // Before the engine: if the lock closed (the live rate fell, the voice changed), automatic is over for her.
    const closed = await closeAutomaticIfLocked(uow, payload.creatorId, voice, {
      actor: 'system',
      correlationId: payload.correlationId,
      at: clock.now(),
    });
    if (closed) logger.info({}, 'respond: Automatique closed, back to the copilot');
    const draftId = newId(DraftIdSchema);
    const hours = replyHours === undefined ? null : await replyHours.of(payload.creatorId);
    const until = closedUntil(hours, clock.now());
    const read = await uow.inTenant(payload.creatorId, async (tx) => {
      const conversation = await tx.conversations.lock(payload.conversationId);
      if (conversation === null || !(await stillPending(tx, conversation, logger, clock.now(), waitedFor)))
        return null;
      if (until !== null && !(await answersOutOfHours(tx, conversation))) {
        await deferReply(tx, conversation, until, payload, clock.now());
        logger.info({ until: until.toISOString() }, 'respond: out of her hours, deferred');
        return null;
      }
      const scriptRun = await tx.scriptRuns.latest(conversation.id);
      return {
        conversation,
        history: await tx.messages.history(conversation.id, HISTORY_LIMIT),
        herRecent: await tx.messages.herRecent(HER_RECENT_LIMIT),
        stats: await tx.messages.fanStats(conversation.fanId, clock.now()),
        sales: await tx.events.salesState(conversation.id),
        scriptRun,
        scriptAbandon: await scriptAbandonOf(tx, conversation.id, scriptRun),
        // His custom order kept by its module (ADR 0159 § A.2); undefined when no store is wired.
        openCustomOrder: await tx.customOrders?.open(conversation.fanId),
        paidCams: (await tx.customOrders?.paidCams(conversation.fanId)) ?? [],
        lastInbound: lastInboundKey(conversation),
        flags: await tx.gate.fanFlags(conversation),
        unboughtRuns: await tx.scriptRuns.unbought(conversation.id),
        stalledRuns: await tx.scriptRuns.stalled(conversation.id),
        fanSigns: await tx.events.fanSignsSince(conversation.id, ALL_SIGNS_SINCE),
        timeWasterRecorded: await tx.events.timeWasterRecorded(conversation.id),
        shortSilence: await tx.events.shortSilence(conversation.id),
      };
    });
    if (read === null) return;
    // Her short silence (Charles 23/12/2026): code reads first whether what he wrote ends it (an apology, a purchase, a
    // word of distress); while it holds, the brain alone still reads his message and only a risk ends it (Sécurité
    // 23/12/2026). Her alert words and his age are still read on each message by their own jobs.
    const silence = silenceAt(
      read.shortSilence,
      {
        history: read.history,
        lastPurchaseAt: read.stats.lastPurchaseAt ?? null,
        careOpen: read.conversation.careSince !== null,
      },
      clock.now(),
    );
    const holding = silence?.holds === true ? read.shortSilence : null;
    // A time-waster waits his turn (ADR 0135 § 6), before any call to the AI: his next messages join this wait.
    const waitRead = {
      now: clock.now(),
      timeZone: hours?.timeZone ?? DEFAULT_TIME_ZONE,
      conversationId: read.conversation.id,
      fanId: read.conversation.fanId,
      setting: read.stats.timeWaster,
      flags: read.flags,
      careOpen: read.conversation.careSince !== null,
      firstMessageAt: read.stats.firstMessageAt,
      resumed: read.stats.resumed ?? null,
      spentMinor: Math.max(read.stats.spentMinor, read.stats.registerSpentMinor ?? 0),
      lastPurchaseAt: read.stats.lastPurchaseAt,
      unboughtRuns: read.unboughtRuns,
      stalledRuns: read.stalledRuns,
      fanSigns: read.fanSigns,
      history: read.history,
    };
    const wait = timeWasterWait(waitRead);
    // Where he stands with her rule, journaled when it moves: the measure counts from his entry (ADR 0135 § E).
    const change = timeWasterChange(read.timeWasterRecorded, wait);
    if (wait?.until != null && holding === null) {
      const until = wait.until;
      await uow.inTenant(payload.creatorId, async (tx) => {
        const locked = await tx.conversations.lock(payload.conversationId);
        if (locked === null || !(await stillPending(tx, locked, logger, clock.now(), waitedFor))) return;
        const at = clock.now();
        const conversation =
          change === null
            ? locked
            : await appendEvent(
                tx,
                locked,
                { type: 'fan_time_waster_changed', payload: change },
                { actor: 'system', correlationId: payload.correlationId, at },
              );
        await deferForTimeWaster(tx, conversation, until, payload, at);
      });
      logger.info({ level: wait.level, until: until.toISOString() }, 'respond: time-waster, deferred');
      return;
    }
    // Her facts come from the `fans` module, which reads them in its own transaction: outside the lock above.
    const notes = await fans.activeFacts(read.conversation.creatorId, read.conversation.fanId);
    const platformNote = await fans.platformNote(read.conversation.creatorId, read.conversation.fanId);
    const now = clock.now();
    const memories = fanMemory
      ? await fans.memoryLines(read.conversation.creatorId, read.conversation.fanId, now)
      : [];
    const input: ComposeInput = {
      creatorId: read.conversation.creatorId,
      conversationId: read.conversation.id,
      fanId: read.conversation.fanId,
      draftId,
      correlationId: payload.correlationId,
      now,
      platformAccountId: read.conversation.platformAccountId,
      platformConversationId: read.conversation.platformConversationId,
      history: read.history,
      fan: {
        ...read.stats,
        ...fanNotesOf(notes, read.history, platformNote),
        ...(memories.length > 0 && { memories }),
      },
      // His control group is answered as usual (ADR 0135 § E): only his signs are still read.
      ...(wait !== null &&
        (wait.group === 'treated' ? { timeWaster: wait.level } : { timeWasterControl: true })),
      // One reading of where he stands, for her rhythm above and the proof and his photo in the composer.
      standing: standingOf(waitRead),
      proofAsksBefore: proofAsksOf(waitRead),
      ...(read.shortSilence !== null && {
        shortSilence: {
          lastSince: read.shortSilence.since,
          backFrom: silence?.backFrom === true,
          ...(holding !== null && { holding: true }),
        },
      }),
      ...(waitedFor !== null && { waited: 1 }),
      ...(hours !== null && { hours: hours.hours, exceptions: hours.exceptions }),
      ...(read.conversation.desireScore !== null &&
        read.conversation.desireAt !== null && {
          desire: { score: read.conversation.desireScore, at: read.conversation.desireAt },
        }),
      ...(read.conversation.careSince !== null && {
        care: { since: read.conversation.careSince, helpGiven: read.conversation.careHelpAt !== null },
      }),
      ...(read.sales.customOrderOpen && { customOrderOpen: true }),
      ...(read.openCustomOrder !== undefined && { openCustomOrder: read.openCustomOrder }),
      ...(read.paidCams.length > 0 && { paidCams: read.paidCams }),
      ...(read.sales.usedObjectionReplies.length > 0 && {
        usedObjectionReplies: read.sales.usedObjectionReplies,
      }),
      ...((read.sales.meeting.given.length > 0 || read.sales.meeting.teased) && {
        meeting: read.sales.meeting,
      }),
      ...(read.herRecent.length > 0 && { herRecent: read.herRecent }),
      scriptRun: read.scriptRun?.run ?? null,
      ...(read.scriptAbandon !== null && { scriptAbandon: read.scriptAbandon }),
      fanAvailability: read.conversation.fanAvailability,
      saleTrouble: read.sales.saleTrouble,
    };
    const source = read.history.findLast((message) => message.author === 'fan') ?? null;

    const compose = async (abandoned?: AbortSignal): Promise<ComposeResult> => {
      if (composer === undefined) return EMPTY_DRAFT;
      try {
        return await composer.compose(abandoned === undefined ? input : { ...input, abandoned });
      } catch (error) {
        // The engine is expected to answer `held`; anything thrown counts as no model reachable.
        logger.warn({ err: error instanceof Error ? error.name : 'unknown' }, 'respond: composer failed');
        return { kind: 'held', reason: 'llm_unavailable', detail: [], costUsd: 0 };
      }
    };
    const result =
      pause === undefined
        ? await compose()
        : await composeAhead({
            compose,
            stands: () =>
              uow.inTenant(payload.creatorId, async (tx) => {
                const current = await tx.conversations.lock(payload.conversationId);
                return (
                  current !== null &&
                  lastInboundKey(current) === read.lastInbound &&
                  (await stillPending(tx, current, logger, clock.now(), waitedFor))
                );
              }),
            waitLeftMs: () => waitLeftMs(read.conversation.lastInboundAt, clock.now()),
            wait: pause,
          });
    if (result === null) {
      logger.info({ draftId }, 'respond: the turn is over, answer given up');
      return;
    }

    await uow.inTenant(payload.creatorId, async (tx) => {
      const locked = await tx.conversations.lock(payload.conversationId);
      if (locked === null || !(await stillPending(tx, locked, logger, clock.now(), waitedFor))) return;
      if (lastInboundKey(locked) !== read.lastInbound) {
        logger.info({ draftId }, 'respond: fan wrote again, result dropped');
        return;
      }
      // Her short silence still holds: nothing in his message ended it, which waits for its end.
      if (
        holding !== null &&
        (composer === undefined || (result.kind === 'held' && result.silenceHolds === true))
      ) {
        await deferForSilence(tx, locked, holding, payload, clock.now());
        logger.info({ until: holding.until.toISOString() }, 'respond: short silence, deferred');
        return;
      }
      // The platform or the vision failed for a moment: the conversation stays pending and the same job looks again.
      if (result.kind === 'held' && result.mediaRetry === true) {
        const tries = payload.mediaTries ?? 0;
        const again = nextMediaLook(tries, clock.now());
        if (again !== null) {
          await tx.jobs.enqueue(
            'conversation.respond',
            { ...payload, mediaTries: tries + 1 },
            {
              queueName: queueNameFor(locked.id),
              jobKey: jobKeyFor('conversation.respond', locked.id),
              runAt: again,
            },
          );
          logger.info({ tries: tries + 1 }, 'respond: his media not read, looked at again');
          return;
        }
      }
      const meta: EventMeta = { actor: 'ai', correlationId: payload.correlationId, at: clock.now() };
      let conversation = await recordAvailability(
        tx,
        await recordDesire(tx, locked, result, meta),
        result,
        meta,
      );
      if (change !== null) {
        conversation = await appendEvent(
          tx,
          conversation,
          { type: 'fan_time_waster_changed', payload: change },
          meta,
        );
      }
      // A time-waster's signs (ADR 0135), whatever the answer becomes: codes only, never his words.
      if (result.fanSigns !== undefined && result.fanSigns.length > 0) {
        conversation = await appendEvent(
          tx,
          conversation,
          { type: 'fan_signs_seen', payload: { signs: [...result.fanSigns] } },
          meta,
        );
      }
      // Her alerts that only let a human know (P4-01), whatever the answer becomes: named, never his words. One
      // already sounded since her last answer (a second pass after a wait, another message of his) is not again.
      const sounded =
        result.alerts === undefined || result.alerts.length === 0
          ? []
          : await tx.events.alertsSince(conversation.id, conversation.lastOutboundAt);
      for (const alert of unsounded(result.alerts ?? [], sounded)) {
        conversation = await appendEvent(
          tx,
          conversation,
          {
            type: 'alert_triggered',
            payload: { conversationId: conversation.id, trigger: alert.trigger, notify: alert.notify },
          },
          meta,
        );
      }
      // The care mode opens on the first sign (ADR 0088), on a draft or on a hold alike: « À traiter » and the reader
      // read it from the conversation, and only a manager or the owner closes it.
      const careSigns = (result.care?.signs ?? []).filter((sign) => sign !== 'care_open');
      if (result.care !== undefined && conversation.careSince === null && careSigns.length > 0) {
        conversation = await appendEvent(
          tx,
          conversation,
          {
            type: 'care_opened',
            payload: { conversationId: conversation.id, signs: careSigns.slice(0, 10) },
          },
          meta,
        );
      }
      // His custom order now waits for the team (ADR 0090 § A), whatever the answer becomes.
      if (result.customOrderOpened === true) {
        conversation = await appendEvent(
          tx,
          conversation,
          { type: 'custom_order_opened', payload: { conversationId: conversation.id } },
          meta,
        );
      }
      // The turn on his custom order (ADR 0159 § A.2), kept once per message of his, whatever the answer becomes.
      if (result.customOrderTurn !== undefined && source !== null && tx.customOrders !== undefined) {
        await tx.customOrders.record({
          fanId: conversation.fanId,
          inboundMessageId: source.platformMessageId,
          turn: result.customOrderTurn,
          at: meta.at,
        });
      }
      // No script left for him where one would open (ADR 0150 § 9): said once, until a script starts again for him.
      if (result.scriptsExhausted === true && !(await tx.events.scriptsExhaustedSaid(conversation.id))) {
        conversation = await appendEvent(
          tx,
          conversation,
          { type: 'scripts_exhausted', payload: { conversationId: conversation.id } },
          meta,
        );
      }
      // His script runs as his message and Reveal left them (ADR 0098); the step decided only with a draft.
      const scripted = await recordScriptRuns(tx, conversation, read.scriptRun, result.scriptRun, meta);
      conversation = scripted.conversation;
      if (result.kind === 'draft') {
        // She answered a sale gone wrong: the same trouble again soon after goes to a human (ADR 0156 § 4 and § 7).
        if (result.saleTrouble !== undefined) {
          conversation = await appendEvent(
            tx,
            conversation,
            { type: 'sale_trouble', payload: { conversationId: conversation.id, kind: result.saleTrouble } },
            meta,
          );
        }
        // She said what hurt her: her short silence begins (Charles 23/12/2026), read again at each message of his.
        if (result.shortSilenceUntil !== undefined) {
          conversation = await appendEvent(
            tx,
            conversation,
            {
              type: 'reply_deferred',
              payload: {
                reason: 'short_silence',
                until: result.shortSilenceUntil.toISOString(),
                since: meta.at.toISOString(),
              },
            },
            meta,
          );
        }
        // She teased him about the run he left: counted, so that she never says it more than due (Charles 20/11).
        if (result.abandonTeased === true && read.scriptRun !== null) {
          conversation = await appendEvent(
            tx,
            conversation,
            { type: 'script_abandon_teased', payload: { scriptRunId: read.scriptRun.id } },
            meta,
          );
        }
        // He asked to see her: the reason given, or her one tease, never again to him (Charles 21/11).
        const meetingAnswer = result.meetingAnswer;
        if (meetingAnswer?.kind === 'reason' || meetingAnswer?.kind === 'tease') {
          conversation = await appendEvent(
            tx,
            conversation,
            {
              type: 'meeting_answered',
              payload: {
                conversationId: conversation.id,
                reason: meetingAnswer.kind === 'reason' ? meetingAnswer.reason : null,
              },
            },
            meta,
          );
        }
        // The reply of her bank this draft was written with: never given to him again (ADR 0090 § B).
        if (result.objectionReply !== undefined) {
          conversation = await appendEvent(
            tx,
            conversation,
            {
              type: 'objection_reply_used',
              payload: {
                conversationId: conversation.id,
                objection: result.objectionReply.objection,
                replyId: result.objectionReply.replyId,
              },
            },
            meta,
          );
        }
        await tx.drafts.insert({
          id: draftId,
          conversationId: conversation.id,
          // One draft per fan message answered: a replay with the same last message cannot write a second one.
          idempotencyKey: await respondKey(tx, conversation.id, read.lastInbound),
          createdAt: meta.at,
          bubbles: result.bubbles,
          softViolations: result.softViolations,
          ...(result.retried !== undefined && { retried: result.retried }),
          ...(result.cleared !== undefined && { cleared: result.cleared }),
          ...(result.voice !== undefined && { voice: result.voice }),
          ...(result.personaVersionId !== undefined && { personaVersionId: result.personaVersionId }),
          facts: readProposedFacts(result.factsProposed ?? [], source, now),
          ...(scripted.step !== undefined && { scriptStep: scripted.step }),
          ...(result.copilot !== undefined && { copilot: result.copilot }),
          // Her French for the team (ADR 0168 § 9): kept beside the draft, never in what is sent nor in its key.
          ...(result.translation !== undefined && { translation: result.translation }),
        });
        await appendEvent(
          tx,
          conversation,
          {
            type: 'draft_created',
            payload: {
              draftId,
              status: 'pending',
              ...(result.care !== undefined && { care: { help: result.care.help } }),
            },
          },
          meta,
        );
        logger.info(
          { draftId, bubbles: result.bubbles.length, costUsd: result.costUsd, mode: conversation.mode },
          'respond: draft created',
        );
        return;
      }
      // After a wait, nothing written is nothing to wait for any more: a human answers him (P3-11).
      if (HANDOFF_REASONS.includes(result.reason) || waitedFor !== null) {
        const held = waitedFor !== null && !HANDOFF_REASONS.includes(result.reason);
        const detail = handoffDetail([held ? WAITED_NO_REPLY : result.reason, ...result.detail]);
        const cause = result.cause ?? DEFAULT_CAUSES[result.reason] ?? 'other';
        await appendEvent(
          tx,
          conversation,
          {
            type: 'handoff_requested',
            payload: {
              conversationId: conversation.id,
              cause,
              ...(held && { reason: WAITED_NO_REPLY_REASON }),
              detail: [...detail],
              ...(result.trigger !== undefined && { trigger: result.trigger }),
            },
          },
          meta,
        );
      } else {
        // She chose to wait (« attends, je reviens »): her answer is tried once more, unless he writes first.
        const retryAt =
          conversation.lastInboundAt === null ? null : deferredRespondAt(result.retryAt, meta.at);
        await appendEvent(
          tx,
          conversation,
          {
            type: 'reply_skipped',
            payload: {
              reason: 'no_reply',
              detail: result.detail.map((line) => line.slice(0, 500)).slice(0, 20),
              ...(retryAt !== null && { retryAt: retryAt.toISOString() }),
            },
          },
          meta,
        );
        if (retryAt !== null && conversation.lastInboundAt !== null) {
          await tx.jobs.enqueue(
            'conversation.respond',
            {
              creatorId: conversation.creatorId,
              conversationId: conversation.id,
              correlationId: payload.correlationId,
              waitedFor: conversation.lastInboundAt.toISOString(),
            },
            {
              queueName: queueNameFor(conversation.id),
              // His next message replaces it: the debounce answers that one instead.
              jobKey: jobKeyFor('conversation.respond', conversation.id),
              runAt: retryAt,
            },
          );
        }
      }
      logger.info({ reason: result.reason, costUsd: result.costUsd }, 'respond: held');
    });
    if (readsSomeoneElse(result))
      await stopOnDoubts(
        uow,
        payload.creatorId,
        { actor: 'system', correlationId: payload.correlationId, at: clock.now() },
        logger,
      );
  };
}
