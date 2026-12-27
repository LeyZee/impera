import type { FanMemoryWrite } from '@impera/contracts';
import type { LlmGateway } from '@impera/llm';

import { screenNotes } from '../domain/injection';
import { screenedMemory } from '../domain/memory-screen';
import { safetySigns } from '../domain/safety-net';

/** The evening a memory is written from: `conversations`' `MemoryWriter` input, matched by shape. */
interface MemoryWriteInput {
  readonly creatorId: string;
  readonly conversationId: string;
  readonly card: readonly string[];
  readonly earlier: readonly string[];
  readonly openThreads: readonly { readonly number: number; readonly text: string }[];
  readonly messages: readonly {
    readonly number: number;
    readonly from: 'fan' | 'creator';
    readonly text: string;
    readonly at: Date;
  }[];
}

type MemoryWriteResult =
  | {
      readonly ok: true;
      readonly write: FanMemoryWrite;
      readonly promptHash: string;
      /** Elements of the memory left out by code (§ 3.5), counted only. */
      readonly withheld: number;
    }
  | {
      readonly ok: false;
      readonly reason: 'budget' | 'failed';
      /** What each model tried did (`invalid_output` for a cut answer), never its text. */
      readonly outcomes: readonly string[];
    };

/** Her memory of an evening with him (ADR 0198 § 2): `conversations`' `MemoryWriter` port, matched by shape. */
export interface AgentMemoryWriter {
  write(input: MemoryWriteInput): Promise<MemoryWriteResult>;
}

/** The lines that are not shaped like an order, and how many were. */
function screened(lines: readonly string[]): { readonly kept: string[]; readonly dropped: number } {
  const { kept, dropped } = screenNotes(lines.join('\n'));
  return { kept: kept === '' ? [] : kept.split('\n'), dropped: dropped.length };
}

/**
 * The memory on the gateway's `brain` (prompt `brain/fan-memory`): a line of his card, of her memories or of his
 * threads shaped like an order is kept out of the prompt, as his notes are for a draft; his messages go as data. A
 * message of his carrying a fantasy on minors is never read (Charles 26/11 at 23:45). Budget at its alert or no model:
 * not written. What the memory never keeps (a way to reach him elsewhere, an age under 18) is taken out by code before
 * it is kept (§ 3.6); nothing left of its summary, a memory code writes, never given to her.
 */
export function createMemoryWriter(deps: {
  readonly gateway: Pick<LlmGateway, 'writeMemory'>;
  readonly onDroppedNotes?: (event: { readonly conversationId: string; readonly dropped: number }) => void;
}): AgentMemoryWriter {
  return {
    async write(input) {
      const card = screened(input.card);
      const earlier = screened(input.earlier);
      // A thread shaped like an order is left out, its number with it: the brain cannot close what it does not see.
      const threads = input.openThreads.filter((thread) => screenNotes(thread.text).dropped.length === 0);
      const dropped = card.dropped + earlier.dropped + (input.openThreads.length - threads.length);
      if (dropped > 0) deps.onDroppedNotes?.({ conversationId: input.conversationId, dropped });
      const result = await deps.gateway.writeMemory({
        card: card.kept,
        earlier: earlier.kept,
        openThreads: threads,
        messages: input.messages.filter(
          (message) => message.from !== 'fan' || !safetySigns(message.text).includes('minor_fantasy'),
        ),
        trace: { creatorId: input.creatorId, conversationId: input.conversationId },
      });
      if (result.ok) {
        const screened = screenedMemory(result.value.output);
        return {
          ok: true,
          write: screened.write,
          promptHash: result.value.meta.promptHash,
          withheld: screened.withheld,
        };
      }
      return {
        ok: false,
        reason: result.error.code === 'all_models_failed' ? 'failed' : 'budget',
        outcomes: result.error.attempts.map((attempt) => attempt.outcome),
      };
    },
  };
}
