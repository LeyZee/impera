import { SENDER_LABEL_MAX, type ExternalMessage } from '@impera/contracts';

/**
 * The name kept on a stored message for who wrote it on the creator's side (ADR 0170 §§ 7 and 40): the platform's own,
 * unchanged, on an outbound message only. A blank name is none. A name longer than the column is cut at its bound, by
 * characters as Postgres counts them; the owner's links compare the same cut name, so nothing is lost.
 */
export function senderLabelOf(
  message: Pick<ExternalMessage, 'direction' | 'senderLabel'>,
): string | undefined {
  if (message.direction !== 'outbound' || message.senderLabel === undefined) return undefined;
  if (message.senderLabel.trim() === '') return undefined;
  return Array.from(message.senderLabel).slice(0, SENDER_LABEL_MAX).join('');
}
