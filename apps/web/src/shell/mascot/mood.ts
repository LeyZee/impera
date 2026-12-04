import type { AgentMode, AgentStatus } from '@impera/contracts';

/**
 * Lyah's face (Charles, 04/12/2026): what she does, read at a glance in the bar. Each mood says a state the server
 * gives, never one made up. `writing` is drawn and ready, but no signal says yet that she is writing a reply: the bar
 * never shows it until the server does.
 */
export type LyahMood = 'idle' | 'writing' | 'thinking' | 'asleep' | 'needs_you' | 'happy';

export interface MoodInput {
  /** Whether the server answered (`useAgentMode`'s source). */
  readonly source: 'live' | 'loading' | 'unavailable' | 'empty';
  readonly mode: AgentMode | null;
  /** What runs for her, from her card; absent from an older server. */
  readonly status: AgentStatus | null | undefined;
  /** The bar pill's tone: `bad` is red (Reveal cut, no model answers), `warn` amber. */
  readonly tone: 'ok' | 'warn' | 'bad' | 'unknown';
  /** A sale of today came in at the last read. */
  readonly justSold: boolean;
  /** Reveal was read again just now. */
  readonly justRead: boolean;
}

const ASLEEP: ReadonlySet<AgentStatus> = new Set(['global_stop', 'paused', 'stopped', 'off_hours']);

/** Her mood, the first rule that holds: what needs someone always wins over a sale, a stop over a read. */
export function moodOf(input: MoodInput): LyahMood {
  if (input.source === 'loading') return 'thinking';
  if (input.source === 'unavailable') return 'needs_you';
  if (input.source === 'empty') return 'asleep';
  if (input.tone === 'bad') return 'needs_you';
  if (input.mode === 'stop' || (input.status != null && ASLEEP.has(input.status))) return 'asleep';
  if (input.tone === 'warn') return 'needs_you';
  if (input.justSold) return 'happy';
  if (input.justRead) return 'thinking';
  return 'idle';
}
