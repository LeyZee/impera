import type { AgeState } from '@impera/contracts';

/** The word for his disputed age, the same on the reader's badge, his line, the sheet's band and its summary. */
export const AGE_DISPUTED_LABEL = 'Âge contesté';

/**
 * Where his age stands, in the sheet's words wherever it shows (Design, 04/12): « Âge contesté » in red under a strong
 * suspicion or once « Bloquer et signaler » is decided, « Âge à vérifier » in amber for a mere doubt (or limits that
 * cannot be read), « Bloqué et signalé » in plain ink once nothing waits.
 */
export const AGE_BADGES: Readonly<Record<AgeState, { readonly label: string; readonly pill: string }>> = {
  disputed: { label: AGE_DISPUTED_LABEL, pill: 'tr-status--danger' },
  doubt: { label: 'Âge à vérifier', pill: 'nv-status--error' },
  reported: { label: 'Bloqué et signalé', pill: 'nv-status--idle' },
};
