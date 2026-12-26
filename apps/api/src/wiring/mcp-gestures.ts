import {
  DomainError,
  type FanFlags,
  type McpCallRefusal,
  type McpGestureResult,
  type McpHandoffReason,
  type RejectReason,
} from '@impera/contracts';

import type { ConversationsModule } from '../modules/conversations';
import type { CreatorTasksModule } from '../modules/creator-tasks';
import type { FansModule, FlagBrake } from '../modules/fans';
import { McpReadRefused, type GesturePort } from '../modules/mcp';

/** What the chatters read in Suivi: sentences of ours, never an agent's (ADR 0026 § 5). */
const REJECTED: Readonly<Record<RejectReason, string>> = {
  sounds_ai: 'Refusé par un agent connecté : la réponse sonne faux',
  too_cold: 'Refusé par un agent connecté : trop froide',
  out_of_character: 'Refusé par un agent connecté : ce n’est pas elle',
  too_long: 'Refusé par un agent connecté : trop long',
  too_early_sexual: 'Refusé par un agent connecté : trop tôt',
  missed_sale: 'Refusé par un agent connecté : une occasion manquée',
  forgot_fact: 'Refusé par un agent connecté : elle oublie ce qu’il a dit',
  other: 'Refusé par un agent connecté',
};
const HANDED: Readonly<Record<McpHandoffReason, string>> = {
  fan_unhappy: 'Passée à une personne par un agent connecté : le fan est mécontent',
  question_unanswered: 'Passée à une personne par un agent connecté : une question reste sans réponse',
  answer_off: 'Passée à une personne par un agent connecté : une réponse tombe à côté',
  needs_person: 'Passée à une personne par un agent connecté',
};
const BY_AGENT = 'Par un agent connecté';

/** The modules' refusals that say « this would speed up or loosen »: everything else is told by its suffix. */
const ACCELERATING: readonly string[] = ['agent_brake_only_conflict', 'spending_limit_raised_conflict'];

function refusalOf(code: string): McpCallRefusal | null {
  if (ACCELERATING.includes(code)) return 'would_accelerate';
  if (code.endsWith('_not_found')) return 'not_found';
  if (code.endsWith('_forbidden')) return 'creator_forbidden';
  if (code.endsWith('_conflict')) return 'conflict';
  if (code.endsWith('_invalid')) return 'arguments_invalid';
  return null;
}

/** A module's refusal becomes the gesture's, kept under its key; anything else stays a fault. */
async function refusing<T>(gesture: () => Promise<T>): Promise<T> {
  try {
    return await gesture();
  } catch (error) {
    const refusal = error instanceof DomainError ? refusalOf(error.code) : null;
    if (refusal === null) throw error;
    throw new McpReadRefused(refusal);
  }
}

/** One limit of a fan as the journal keeps it: a code, an amount or whether it is set, never a reason. */
function stateOf(flags: FanFlags, flag: FlagBrake['flag']): McpGestureResult['before'] {
  if (flag === 'spendingLimitMinor') return { [flag]: flags.spendingLimitMinor ?? null };
  return { [flag]: flags[flag] !== undefined };
}

/**
 * The gestures of a connected agent (ADR 0026 § 5, ADR 0105), each by the command of the CRM's own screen, as the
 * access's person: no service role, no query of its own.
 */
export function gesturePort(deps: {
  readonly conversations: Pick<ConversationsModule, 'rejectDraft' | 'handOff' | 'setMode' | 'setAgentMode'>;
  readonly fans: Pick<FansModule, 'brakeFlag'>;
  readonly creatorTasks: Pick<CreatorTasksModule, 'suggestByAgent'>;
  readonly now: () => Date;
}): GesturePort {
  const { conversations, fans, creatorTasks, now } = deps;
  return {
    rejectDraft: (by, { conversationId, draftId, reason }) =>
      refusing(async () => {
        await conversations.rejectDraft({ ...by, conversationId, draftId, reason: REJECTED[reason] });
        return { changed: true, before: { draft: 'pending' }, after: { draft: 'rejected' } };
      }),
    handOff: (by, { conversationId, reason }) =>
      refusing(async () => {
        const { changed, before } = await conversations.handOff({
          ...by,
          conversationId,
          reason: HANDED[reason],
          detail: 'connected_agent',
        });
        return { changed, before: { state: before }, after: { state: 'human' } };
      }),
    setMode: (by, { mode, conversationId }) =>
      refusing(async () => {
        if (conversationId !== null) {
          // A conversation's lowest mode: there is nothing under it to raise from.
          const { before } = await conversations.setMode({ ...by, conversationId, mode: 'copilot' });
          return { changed: before !== 'copilot', before: { mode: before }, after: { mode: 'copilot' } };
        }
        const { before, mode: after } = await conversations.setAgentMode({
          ...by,
          mode,
          reason: BY_AGENT,
          brakeOnly: true,
        });
        return { changed: before !== after, before: { mode: before }, after: { mode: after } };
      }),
    brakeFan: (by, fanId, brake) =>
      refusing(async () => {
        const change: FlagBrake =
          brake.flag === 'spendingLimitMinor'
            ? { flag: brake.flag, value: brake.limitMinor }
            : brake.flag === 'salesFrozen'
              ? { flag: brake.flag, value: { reason: 'operator', since: now().toISOString() } }
              : { flag: brake.flag, value: true };
        const { changed, before, after } = await fans.brakeFlag(by.creatorId, fanId, change, {
          author: `human:${by.userId}`,
          correlationId: by.correlationId,
          reason: BY_AGENT,
        });
        return { changed, before: stateOf(before, brake.flag), after: stateOf(after, brake.flag) };
      }),
    suggestTask: (by, body) =>
      refusing(async () => {
        const made = await creatorTasks.suggestByAgent(by.creatorId, by.userId, body, now());
        return { changed: true, before: {}, after: { suggestionId: made.id, state: made.state } };
      }),
  };
}
