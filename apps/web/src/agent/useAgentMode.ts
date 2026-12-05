import { useLiveDashboard } from './live';
import type { AgentMode, AutomaticGate } from './mode';

/**
 * The agent's mode as the server gives it, or why there is none: `loading` until it answers, `unavailable` when it
 * fails, `empty` when no creator exists yet. Nothing here makes a mode up.
 */
export type AgentModeView =
  | {
      readonly source: 'live';
      readonly mode: AgentMode;
      readonly automatic: AutomaticGate;
      /** Why nothing runs whatever the mode, or null when Reveal is read and a voice answers. */
      readonly stalled: string | null;
      /** The read of Reveal for the bar's pill (27/11/2026): cut says itself in red, late in amber. */
      readonly reveal: 'ok' | 'late' | 'cut';
      /** Its last read: the pill's dot beats once at each one. */
      readonly lastReadAt: string | null;
      /** Whose agent: the pill names her when the account follows several (DASH-03). */
      readonly creatorName: string;
      /** Her id: the pill reads what runs for her on her card (recette 27/11, PRO-15). */
      readonly creatorId: string;
      /** Her sales of today read in Reveal's register, or null when it is not linked: Lyah's face smiles at a new one. */
      readonly salesToday: number | null;
    }
  | { readonly source: 'loading' | 'unavailable' | 'empty' };

/**
 * The one door to the agent's mode for the bar's pill: it reads the same `GET /v1/dashboard` as the Dashboard, so
 * both always say the same thing. The Dashboard's control writes it (`agent/write.ts`).
 */
export function useAgentMode(shown: string | null = null): AgentModeView {
  const live = useLiveDashboard('day', shown);
  if (live.kind === 'live') {
    const { reveal, voice } = live.data;
    // The Dashboard's own rule: never read once means not linked yet, read then lost means disconnected.
    const stalled = !reveal.connected
      ? reveal.lastReadAt === null
        ? 'la messagerie Reveal n’est pas encore reliée'
        : 'la messagerie Reveal est déconnectée'
      : reveal.late
        ? 'la messagerie Reveal n’est plus lue depuis plusieurs minutes'
        : voice.ok
          ? null
          : voice.keyMissing
            ? 'l’IA qui écrit attend sa clé'
            : 'l’IA qui écrit ne répond pas';
    const cut = reveal.outage !== null || (!reveal.connected && reveal.lastReadAt !== null);
    return {
      source: 'live',
      reveal: cut ? 'cut' : reveal.connected && reveal.late ? 'late' : 'ok',
      lastReadAt: reveal.lastReadAt,
      mode: live.data.mode,
      automatic: live.data.automatic,
      stalled,
      creatorName: live.data.creator.name,
      creatorId: live.data.creator.id,
      salesToday: live.data.revealSales?.totals.sales ?? null,
    };
  }
  // The pill never asks for one creator and no other (`exact`): `missing` cannot come back here.
  return { source: live.kind === 'missing' ? 'empty' : live.kind };
}
