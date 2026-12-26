import { fanCardEntry, fanValueText } from '@impera/contracts';
import type { JSX } from 'react';

import { useFanFlags } from './FanLimits';
import { FragileProposal, useFragileTodo } from './FragileProposal';
import { FanFlagsRefused } from './api';
import { useFanCard } from './card/api';
import { alertsOf } from './flags-model';
import { BLOCKED_LABEL } from './view';

import { Icon } from '@/shell/Icon';

/**
 * What a person must know before writing to him, above the thread and never folded (CHAT-23): what forbids in red, what
 * changes how one writes in amber, what he said he does not want. Limits that could not be read are said, never taken
 * for « nothing » (CHAT-03).
 */
export function FanAlerts({
  creatorId,
  fanId,
  blocked,
  canDecide,
  canSetLimits,
  sheetOpen,
}: {
  creatorId: string;
  fanId: string;
  /** Blocked on the platform by her side: nothing reaches him. */
  blocked: boolean;
  /** A creator reads his limits, never what is known of him (ADR 0023). */
  canDecide: boolean;
  canSetLimits: boolean;
  /** His sheet is beside the conversation: what he does not want is its first line, never said twice (25/12). */
  sheetOpen: boolean;
}): JSX.Element | null {
  const flags = useFanFlags(creatorId, fanId);
  const card = useFanCard(creatorId, fanId, canDecide);
  // The AI's proposal to mark him « fragile » (ADR 0085 § 9, lot b2): never to a creator, who sees nothing of him.
  const fragile = useFragileTodo(creatorId, fanId);
  const proposal = canDecide ? fragile : undefined;
  // His age has its own banner right above (`AgeStop`), a weak signal included: never said twice (Design, 04/12).
  const alerts =
    flags.data === undefined ? [] : alertsOf(flags.data.flags).filter((alert) => alert.age !== true);
  const refuses =
    card.data === undefined || sheetOpen ? null : fanCardEntry(card.data.fields, 'limits').current;
  const unread =
    flags.data !== undefined || !flags.isError
      ? null
      : flags.error instanceof FanFlagsRefused
        ? {
            label: 'Limites non lisibles',
            text: 'Demande à ton responsable avant de lui écrire dans Reveal.',
          }
        : { label: 'Limites non lues', text: 'Attends de les voir avant de lui écrire.' };
  if (!blocked && alerts.length === 0 && proposal === undefined && refuses === null && unread === null)
    return null;
  return (
    <ul className="tr-alerts" aria-label="Avant de lui écrire">
      {blocked ? (
        <li className="tr-alert tr-alert--stop">
          <Icon name="blocked" />
          <strong>{BLOCKED_LABEL}</strong>
          <span>Aucun message ne lui arrive : Lyah ne lui écrit plus.</span>
        </li>
      ) : null}
      {unread === null ? null : (
        <li className="tr-alert tr-alert--care">
          <Icon name="warning" />
          <strong>{unread.label}</strong>
          <span>{unread.text}</span>
        </li>
      )}
      {alerts.map((alert) => (
        <li key={alert.label} className={`tr-alert tr-alert--${alert.level}`}>
          <Icon name={alert.level === 'stop' ? 'blocked' : 'warning'} />
          <strong>{alert.label}</strong>
          <span>{alert.text}</span>
        </li>
      ))}
      {refuses === null ? null : (
        <li className="tr-alert tr-alert--care">
          <Icon name="blocked" />
          <strong>Il ne veut pas</strong>
          <span>{fanValueText('limits', refuses.items)}</span>
        </li>
      )}
      {proposal === undefined ? null : (
        <FragileProposal creatorId={creatorId} fanId={fanId} todo={proposal} canDecide={canSetLimits} />
      )}
    </ul>
  );
}
