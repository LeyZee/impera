import type { FanFlags } from '@impera/contracts';
import type { JSX, ReactNode } from 'react';

import { isWeak } from '../age-case/model';
import './age.css';

/** Nobody writes to him, as the server's own rule (ADR 0178 § 7: never for a weak signal): his doubt, his strong suspicion, or « Bloquer et signaler » decided. */
export const isAgeMuted = (flags: FanFlags): boolean =>
  (flags.ageDisputed !== undefined && !isWeak(flags)) || flags.minorReport !== undefined;

/** The words of the banner, for whoever reads his conversation. */
export function stopText(flags: FanFlags): { strong: boolean; text: string } {
  if (flags.minorReport !== undefined)
    return {
      strong: true,
      text:
        flags.minorReport.reportedAt === undefined
          ? 'Bloquer et signaler est décidé. Personne ne lui écrit, ni dans Impera ni dans Reveal.'
          : 'Bloqué et signalé. Il reste en sourdine dans Impera ; la conversation est gardée comme preuve.',
    };
  if (flags.ageDisputed?.strong === true)
    return {
      strong: true,
      text: 'Forte suspicion de mineur. Personne ne lui écrit, ni dans Impera ni dans Reveal, tant qu’un propriétaire ou un manager n’a pas tranché.',
    };
  if (isWeak(flags))
    return {
      strong: false,
      text: 'Un indice dans ses messages peut être un âge sous 18 ans. Lyah reste neutre : rien de sexuel, aucune vente. Un chatteur peut lui répondre, avec prudence.',
    };
  return {
    strong: false,
    text:
      flags.ageLiftRequest === undefined
        ? 'Doute sur son âge. Personne ne lui écrit, ni Lyah ni les chatteurs, tant qu’un propriétaire ou un manager n’a pas levé le doute.'
        : 'Doute sur son âge, levée demandée. Personne ne lui écrit en attendant la réponse d’un propriétaire ou d’un manager.',
  };
}

/**
 * « Ne lui écris pas. » at the top of his conversation (scenes 6 and 12): red for a strong suspicion, amber for a
 * doubt; « Âge à vérifier. » for a weak signal, which cuts nobody. The sends are already refused by the server; this says it before anyone tries, in Reveal too.
 */
export function AgeStop({ flags, children }: { flags: FanFlags; children?: ReactNode }): JSX.Element | null {
  if (!isAgeMuted(flags) && !isWeak(flags)) return null;
  const { strong, text } = stopText(flags);
  const muted = isAgeMuted(flags);
  return (
    <div className={`ag-stop${strong ? '' : ' ag-stop--doubt'}`} role={muted ? 'alert' : 'status'}>
      <span className="ag-stop__i" aria-hidden="true">
        <svg viewBox="0 0 24 24">
          <circle cx="12" cy="12" r="8.5" />
          <path d={muted ? 'M6 18 18 6' : 'M12 7.5v5.5M12 16.2v.3'} />
        </svg>
      </span>
      <div>
        <b>{muted ? 'Ne lui écris pas.' : 'Âge à vérifier.'}</b>
        <span>{text}</span>
        {children}
      </div>
    </div>
  );
}
