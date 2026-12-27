import type { LiveSend } from '@/screens/content/model';

/** Where a drop just sent is, all its files together. */
export interface SentShare {
  readonly share: number;
  readonly state: 'sending' | 'waiting' | 'done' | 'cut';
}

/** How much of a drop has left her phone, by weight: a video counts for what it weighs, not for one file. */
export function shareSent(files: readonly string[], sends: ReadonlyMap<string, LiveSend>): SentShare {
  const live = files.flatMap((id) => {
    const send = sends.get(id);
    return send === undefined ? [] : [send];
  });
  const total = live.reduce((sum, send) => sum + send.total, 0);
  const sent = live.reduce((sum, send) => sum + Math.min(send.sent, send.total), 0);
  const running = live.some((send) => send.phase !== 'done' && send.phase !== 'failed');
  const state = running
    ? live.some((send) => send.phase === 'waiting' || send.phase === 'stalled')
      ? 'waiting'
      : 'sending'
    : live.some((send) => send.phase === 'failed')
      ? 'cut'
      : live.length > 0
        ? 'done'
        : 'sending';
  return { share: state === 'done' ? 1 : total === 0 ? 0 : sent / total, state };
}
