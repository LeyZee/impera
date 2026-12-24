import {
  CreatorIdSchema,
  McpDraftRejectInputSchema,
  McpFanFlagInputSchema,
  McpGestureResultSchema,
  McpHandoffInputSchema,
  McpSetModeInputSchema,
  McpTaskCreateInputSchema,
  newId,
  SuggestionIdSchema,
} from '@impera/contracts';

import type { GestureBy, GesturePort } from '../domain/ports';

import type { ServedTool, ToolContext } from './dispatch';

function byOf({ creatorId, grant, requestId }: ToolContext): GestureBy {
  if (creatorId === null) throw new Error('a gesture on a creator called without one');
  return { userId: grant.userId, creatorId: CreatorIdSchema.parse(creatorId), correlationId: requestId };
}

/** The ids among a gesture's arguments, for its line in the journal: never its reason, a title nor an amount. */
const idsOf =
  (...names: readonly string[]) =>
  (input: Record<string, unknown>): Readonly<Record<string, string>> =>
    Object.fromEntries(
      names.flatMap((name) => {
        const value = input[name];
        return typeof value === 'string' ? [[name, value]] : [];
      }),
    );

const KEY =
  '`idempotencyKey` : une clé neuve par geste ; la même clé rend la même réponse, sans rien refaire. Rend l’état avant et après.';

/**
 * The gestures (ADR 0026 § 5): each calls the command of the CRM's own screen, as the access's person. Brakes only slow
 * down; a task is proposed to her. No argument is a text a fan, a prompt or a notification would ever get, but a
 * task's title and purpose, which she reads as plain text.
 */
export function gestureTools(port: GesturePort): Readonly<Record<string, ServedTool>> {
  return {
    draft_reject: {
      description: `Refuse un brouillon en attente : il ne partira pas, et la conversation attend une personne. Sans retour. Ne l’écrit pas, ne le corrige pas. ${KEY}`,
      input: McpDraftRejectInputSchema,
      output: McpGestureResultSchema,
      subject: idsOf('conversationId', 'draftId'),
      run(context, input) {
        const { conversationId, draftId, reason } = McpDraftRejectInputSchema.parse(input);
        return port.rejectDraft(byOf(context), { conversationId, draftId, reason });
      },
    },
    conversation_handoff: {
      description: `Passe une conversation à une personne : l’agent de chatting n’y répond plus tant qu’une personne ne la lui rend pas. ${KEY}`,
      input: McpHandoffInputSchema,
      output: McpGestureResultSchema,
      subject: idsOf('conversationId'),
      run(context, input) {
        const { conversationId, reason } = McpHandoffInputSchema.parse(input);
        return port.handOff(byOf(context), { conversationId, reason });
      },
    },
    agent_set_mode: {
      description: `Rend l’agent de chatting plus prudent : \`copilot\` (chaque réponse validée par une personne) ou \`stop\`, pour la créatrice ; \`copilot\` pour une seule conversation. Jamais l’inverse. ${KEY}`,
      input: McpSetModeInputSchema,
      output: McpGestureResultSchema,
      subject: idsOf('conversationId'),
      run(context, input) {
        const { mode, conversationId } = McpSetModeInputSchema.parse(input);
        return port.setMode(byOf(context), { mode, conversationId: conversationId ?? null });
      },
    },
    fan_flag_set: {
      description: `Pose une limite qui protège un fan : ventes gelées, rien d’explicite, fragile, ne plus lui écrire, ou un plafond de dépense en centimes, posé ou baissé. Seule une personne la lève. ${KEY}`,
      input: McpFanFlagInputSchema,
      output: McpGestureResultSchema,
      subject: idsOf('fanId'),
      run(context, input) {
        const ask = McpFanFlagInputSchema.parse(input);
        return port.brakeFan(
          byOf(context),
          ask.fanId,
          ask.flag === 'spendingLimitMinor'
            ? { flag: ask.flag, limitMinor: ask.limitMinor }
            : { flag: ask.flag },
        );
      },
    },
    creator_task_create: {
      description: `Propose une tâche à la créatrice, dans son agenda ; elle l’accepte ou non. Jamais un tournage. ${KEY}`,
      input: McpTaskCreateInputSchema,
      output: McpGestureResultSchema,
      run(context, input) {
        const { when, category, title, purpose } = McpTaskCreateInputSchema.parse(input);
        return port.suggestTask(byOf(context), {
          id: newId(SuggestionIdSchema),
          when,
          category,
          title,
          purpose: purpose ?? null,
          dropCategory: null,
          reelBrief: null,
        });
      },
    },
  };
}
