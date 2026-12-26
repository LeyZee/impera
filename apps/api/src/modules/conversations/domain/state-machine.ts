import { ConversationStateSchema, type ConversationState, type DraftStatus } from '@impera/contracts';

/**
 * What can happen to a conversation, and where it leads (message-flow.md). `drafting` is reserved for the engine
 * (P3): until then a draft is written in the same transaction that leaves `pending`. The same table drives the commands
 * and the rebuild of projections from the journal, so a state can always be explained by events.
 */
export type ConversationCommand =
  | 'receive_inbound'
  | 'create_draft'
  | 'approve'
  | 'reject'
  | 'reject_unanswered'
  | 'expire'
  | 'expire_unanswered'
  | 'send_verified'
  | 'send_failed_final'
  | 'send_left'
  | 'takeover'
  | 'handoff'
  | 'skip_reply'
  | 'answered_on_platform'
  | 'release'
  | 'release_waiting';

type Transitions = Readonly<Partial<Record<ConversationState, ConversationState>>>;

const TRANSITIONS: Readonly<Record<ConversationCommand, Transitions>> = {
  // A fan writes: the bot has something to answer, unless a human holds the conversation or it is paused. After a
  // send that failed for good, his new message gets a new draft; the failure stays in sight (recette CHAT-12).
  receive_inbound: {
    idle: 'pending',
    pending: 'pending',
    drafting: 'pending',
    awaiting_approval: 'pending',
    sending: 'pending',
    human: 'human',
    paused: 'paused',
    error: 'pending',
  },
  // From `idle` too: a follow-up to a fan who went silent after her answer (P3-10).
  create_draft: { pending: 'awaiting_approval', idle: 'awaiting_approval' },
  approve: { awaiting_approval: 'sending' },
  reject: { awaiting_approval: 'idle' },
  // Refused while he waits for an answer: a human holds it (recette CHAT-25), until he answers him in Copilote
  // (Charles 23/12), else until « Rendre la main ».
  reject_unanswered: { awaiting_approval: 'human' },
  // A draft that is no longer valid; a fan message that caused it already moved the conversation to pending.
  expire: { awaiting_approval: 'idle', pending: 'pending', sending: 'idle' },
  // A switch or an expired session stopped the answer before it left: the fan still waits, so does the conversation,
  // and the resume answers it like any fan who wrote during the stop (recette MOT-03).
  expire_unanswered: { awaiting_approval: 'pending', pending: 'pending', sending: 'pending' },
  send_verified: { sending: 'idle', pending: 'pending' },
  send_failed_final: { sending: 'error', pending: 'error' },
  // Nobody could tell whether it left, and it did: he has his answer. Anything that moved it since stands.
  send_left: {
    idle: 'idle',
    pending: 'pending',
    drafting: 'drafting',
    awaiting_approval: 'awaiting_approval',
    sending: 'sending',
    human: 'human',
    paused: 'paused',
    error: 'idle',
  },
  // From `human` too: a chatter takes a conversation the engine handed over, which closes its alert (ADR 0020).
  takeover: {
    idle: 'human',
    pending: 'human',
    drafting: 'human',
    awaiting_approval: 'human',
    sending: 'human',
    paused: 'human',
    error: 'human',
    human: 'human',
  },
  // The engine hands the conversation to the chatters (guard, budget, its own call): same reach as a takeover,
  // except a conversation a human already holds.
  handoff: {
    idle: 'human',
    pending: 'human',
    drafting: 'human',
    awaiting_approval: 'human',
    sending: 'human',
    paused: 'human',
    error: 'human',
  },
  // The engine has nothing to say, or no model answered: the fan's next message starts again.
  skip_reply: { pending: 'idle', drafting: 'idle' },
  // Someone on the creator's side (a chatter, the creator, an automation of the platform) answered him on the platform
  // while he waited for the agent: nothing of the agent goes over it (ADR 0110 § 2). Never while a draft is leaving.
  // From `human` too, only after a refused draft in Copilote (Charles 23/12): the command says so in the event.
  answered_on_platform: { pending: 'idle', drafting: 'idle', awaiting_approval: 'idle', human: 'idle' },
  release: { human: 'idle', error: 'idle' },
  // The hand comes back while he still waits for an answer: Lyah answers him at once (recette L02-15, Charles 04/12).
  release_waiting: { human: 'pending', error: 'pending' },
};

/** The state after `command`, or `null` when the command is not allowed in `state`. */
export function nextState(state: ConversationState, command: ConversationCommand): ConversationState | null {
  return TRANSITIONS[command][state] ?? null;
}

/** The states `command` is allowed in, in the contract's order: what a search for such conversations filters on. */
export function statesAllowing(command: ConversationCommand): readonly ConversationState[] {
  return ConversationStateSchema.options.filter((state) => nextState(state, command) !== null);
}

const DRAFT_TRANSITIONS: Readonly<Record<DraftStatus, readonly DraftStatus[]>> = {
  pending: ['approved', 'edited', 'rejected', 'expired'],
  approved: ['sent', 'failed', 'expired'],
  edited: ['sent', 'failed', 'expired'],
  rejected: [],
  sent: [],
  failed: [],
  expired: [],
};

export function canDraftBecome(from: DraftStatus, to: DraftStatus): boolean {
  return DRAFT_TRANSITIONS[from].includes(to);
}

/**
 * Sends tried per draft before the conversation goes to `error` and waits for a human (message-flow.md §3). Graphile
 * waits e^n seconds after the n-th failure: the last of 5 attempts comes about 85 s after the first, past the 30 s
 * a connector holds back a send it may have made (Reveal may list it late). With 3, a single outage of the platform
 * failed the draft for good while every retry was still held back (recette REV-01).
 */
export const MAX_SEND_ATTEMPTS = 5;

/** What `MAX_SEND_ATTEMPTS` was when `send_failed` did not say `isFinal` yet: those events are replayed with it. */
export const LEGACY_MAX_SEND_ATTEMPTS = 3;
