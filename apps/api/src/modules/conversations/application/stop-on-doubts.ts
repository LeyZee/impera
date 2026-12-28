import type { AlertTrigger, CreatorId } from '@impera/contracts';

import type { ComposeResult, EventMeta, JobLogger, UnitOfWork } from '../domain/ports';

const isDoubt = (trigger: AlertTrigger | undefined): boolean =>
  trigger?.matchedBy === 'rule' && trigger.alert.kind === 'system' && trigger.alert.code === 'identity_doubt';

/** Whether this turn read « c'est plus toi » (`feelsSomeoneElse`): the code's reading, never the brain's. */
export const readsSomeoneElse = (result: ComposeResult): boolean =>
  (result.alerts ?? []).some((alert) => isDoubt(alert.trigger)) ||
  (result.kind === 'held' && isDoubt(result.trigger));

/**
 * « Tout couper après » (ADR 0209): once as many fans as the owner set told her the same day that someone else writes,
 * the agent stops for all her fans, as his own « Couper » would. In its own transaction, after the turn: the creator is
 * locked before anything, as every change of her switch does.
 */
export async function stopOnDoubts(
  uow: UnitOfWork,
  creatorId: CreatorId,
  meta: EventMeta,
  logger: JobLogger,
): Promise<void> {
  await uow.inTenant(creatorId, async (tx) => {
    const stopAfter = (await tx.audience?.stopAfter()) ?? null;
    if (stopAfter === null || !(await tx.switches.lockCreator())) return;
    if ((await tx.switches.isOn()).creator) return;
    const doubts = await tx.events.someoneElseToday(meta.at);
    if (doubts < stopAfter) return;
    const reason = `Arrêt automatique : ${String(doubts)} fan${doubts > 1 ? 's' : ''} « c’est plus toi » aujourd’hui`;
    await tx.switches.setCreator({ active: true, reason, setBy: 'system' });
    await tx.events.publish(
      creatorId,
      {
        type: 'kill_switch_toggled',
        payload: { scope: 'creator', scopeId: creatorId, active: true, reason },
      },
      { ...meta, actor: 'system' },
    );
    logger.warn({ doubts }, 'respond: the agent stopped itself, too many fans feel someone else');
  });
}
