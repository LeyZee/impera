import type { Dashboard } from '@impera/contracts';

/**
 * How Reveal is read, one rule for the Dashboard, the pill and the phone's dot. `unlinked`: no session yet, a step to
 * come. `expired`: the session ended, Lyah sends nothing, but the agency key may still bring the fans' messages, so it
 * is never said « cut ». `relayed`: it ended too, and the answers a person approves still leave with the sending key
 * (ADR 0213 § 27). `cut`: Reveal itself no longer answers, or no longer as Impera knows. `late`: it lags.
 */
type RevealReading = 'ok' | 'late' | 'unlinked' | 'expired' | 'relayed' | 'cut';

export function revealReading(reveal: Dashboard['reveal']): RevealReading {
  if (reveal.keyAnswers) return 'relayed';
  if (reveal.outage !== null) return reveal.outage.reason === 'session_expired' ? 'expired' : 'cut';
  if (!reveal.connected) return reveal.lastReadAt === null ? 'unlinked' : 'expired';
  return reveal.late ? 'late' : 'ok';
}
