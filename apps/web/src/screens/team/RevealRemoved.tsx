import type { MemberDeparture } from '@impera/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { useState, type JSX } from 'react';

import { DEPARTURES_KEY, tickRevealRemoved, useDepartures } from './api';
import { ERROR_MESSAGES } from './model';

import { MEMBER_LEAD, useConfirmAgain } from '@/settings/services/ConfirmAgain';

/**
 * « Accès Reveal retiré » (ADR 0166 § 3), the owner's: Impera cannot remove a member's account in Reveal, so the owner
 * says he did, on the member's own page, where « À toi » sends him (audit des workflows, 24/12). Nothing once ticked.
 */
export function RevealRemoved({ memberId, name }: { memberId: string; name: string }): JSX.Element | null {
  const departures = useDepartures(true);
  const waiting = departures.data?.find(
    (one) => one.memberId === memberId && one.state === 'applied' && one.revealRemovedAt === null,
  );
  return waiting === undefined ? null : <Tick departure={waiting} name={name} />;
}

function Tick({ departure, name }: { departure: MemberDeparture; name: string }): JSX.Element {
  const client = useQueryClient();
  const confirm = useConfirmAgain();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const tick = async (): Promise<void> => {
    setBusy(true);
    setProblem(null);
    const outcome = await tickRevealRemoved(departure.id);
    // The card goes with the list read again: the button stays held until then.
    if (outcome.kind === 'ok') await client.invalidateQueries({ queryKey: DEPARTURES_KEY });
    setBusy(false);
    if (outcome.kind === 'reauth')
      confirm.ask(() => {
        void tick();
      });
    if (outcome.kind === 'refused') setProblem(ERROR_MESSAGES[outcome.code]);
    if (outcome.kind === 'failed')
      setProblem('Rien n’a changé : le serveur ne répond pas. Réessaie dans un instant.');
  };
  const prompt = confirm.prompt({ lead: MEMBER_LEAD, layout: 'inline', onBusyChange: setBusy });
  return (
    <section className="nv-note nv-note--warn tm-reveal-gone nv-enter" aria-label="Accès Reveal à retirer">
      <p className="nv-note__title">Accès Reveal à retirer</p>
      <span>
        {name} n’a plus accès à Impera, mais encore à Reveal. Retire son compte membre dans Reveal, puis
        dis-le ici.
      </span>
      {prompt ?? (
        <button
          type="button"
          className="nv-btn nv-btn--soft nv-btn--sm tm-reveal-gone__tick"
          disabled={busy}
          aria-busy={busy}
          onClick={() => {
            void tick();
          }}
        >
          Accès Reveal retiré
        </button>
      )}
      {problem === null ? null : (
        <p className="tm-warn" role="alert">
          {problem}
        </p>
      )}
    </section>
  );
}
