import type { JSX } from 'react';

import { useAgentMode } from '@/agent/useAgentMode';

/**
 * On the phone's bar, a red dot on the Dashboard's tab while the AI's read of Reveal is cut or her session expired (27/11/2026): the bar there
 * has no « Agent » pill, the dot says it on every screen. Still, without a word; the Dashboard says the rest.
 */
export function RevealCutMark(): JSX.Element | null {
  const view = useAgentMode();
  if (view.source !== 'live' || view.mode === 'stop') return null;
  if (view.reveal !== 'cut' && view.reveal !== 'expired' && view.reveal !== 'relayed') return null;
  return (
    <span
      className={`nv-rail__cut nv-dot nv-tone--${view.reveal === 'relayed' ? 'warn' : 'bad'}`}
      role="img"
      aria-label={view.reveal === 'cut' ? 'Lecture de Reveal coupée' : 'Session Reveal expirée'}
    />
  );
}
