import { z } from 'zod';

import type { ConversationHolder } from './conversations';
import type { AgentStatus } from './dashboard';
import type { ConversationMode, ConversationState } from './enums';
import { FanFlagsSchema } from './fans';

/**
 * Who answers this fan now (audit des workflows, point 8): one word, read the same way by every screen and by the
 * server, never recomposed apart. `lyah`: she writes and sends alone. `lyah_proposes`: she writes, a person approves
 * before it leaves (Copilote). `chatter`: a person holds the conversation, or the chatters write alone (Copilote, drafts off). `nobody`: nobody will answer him unless
 * someone acts: a handoff no person took, a conversation paused or in error, or Lyah not running for this creator.
 */
export const RESPONDERS = ['lyah', 'lyah_proposes', 'chatter', 'nobody'] as const;
export const ResponderSchema = z.enum(RESPONDERS);
export type Responder = z.infer<typeof ResponderSchema>;

/**
 * Nobody writes to him (ADR 0178): his age in doubt or a « Bloquer et signaler » decided. Unreadable flags mute him
 * (fail closed, relecture Sécurité du 04/12): never listed as one to answer by mistake.
 */
export function ageMutedOf(flags: unknown): boolean {
  const read = FanFlagsSchema.safeParse(flags);
  return (
    !read.success ||
    (read.data.ageDisputed !== undefined && read.data.ageDisputed.weak !== true) ||
    read.data.minorReport !== undefined
  );
}

/** What the answer is read from: the conversation, as its summary gives it, and her agent's state. */
export interface ResponderFacts {
  readonly state: ConversationState;
  readonly mode: ConversationMode;
  /** Who holds it (EQ-13): `null` when no person does. */
  readonly heldBy: ConversationHolder | null;
  /** Nobody writes to him (ADR 0178): his age in doubt or a report decided. */
  readonly ageMuted: boolean;
  /** Her agent's state; `null` when the reader cannot know it: Lyah is then taken as running. */
  readonly agentStatus: AgentStatus | null;
  /** The agency entrusts him to the agent (ADR 0209); otherwise his messages are the chatters'. */
  readonly entrusted: boolean;
}

/** The agent states where Lyah writes; every other one (an Arrêt, a session to capture, no persona…) writes nothing. */
const LYAH_WRITES: ReadonlySet<AgentStatus> = new Set<AgentStatus>(['auto', 'copilot', 'no_scripts']);

/**
 * The first that holds: a fan nobody may write to: nobody; a person who holds it answers, whatever the rest; a
 * conversation in human hands nobody took, paused or in error: nobody; a fan not
 * entrusted to the agent: a chatter, unless a draft of hers still waits; an agent that writes nothing: nobody; then Copilote whenever a person must approve (her mode, or a draft waiting), else Lyah.
 */
export function responderOf(facts: ResponderFacts): Responder {
  if (facts.ageMuted) return 'nobody';
  if (facts.heldBy !== null) return 'chatter';
  if (facts.state === 'human' || facts.state === 'paused' || facts.state === 'error') return 'nobody';
  if (!facts.entrusted && facts.state !== 'awaiting_approval') return 'chatter';
  if (facts.agentStatus !== null && !LYAH_WRITES.has(facts.agentStatus)) return 'nobody';
  if (facts.agentStatus === 'copilot' || facts.mode === 'copilot' || facts.state === 'awaiting_approval') {
    return 'lyah_proposes';
  }
  return 'lyah';
}
