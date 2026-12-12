import type { LyahToday } from '@impera/contracts';
import { Link } from '@tanstack/react-router';
import type { JSX } from 'react';

import { Chevron } from '../parts';

import type { CreatorLine } from './creator-lines';
import { TONE_CLASS, nightFigures, nightVerdict, pillarLines, sinceLabel, stoppedOf } from './lyah-today';

import { LyahMascot } from '@/shell/mascot/LyahMascot';

/**
 * « Lyah aujourd'hui » (Charles, 06/12): the night in progress in one card, beside what waits. Her face and the
 * server's sentence first, the night's figures, then her five lights; a light not read yet says so in grey, never a
 * made-up value. The card leads to Lyah, where each light is explained. The owner's alone, as the route is.
 */
export function LyahTodayCard({
  today,
  lines,
}: {
  today: LyahToday;
  /** The creators' lines the chip at the top of the page is read from: the card never says another state. */
  lines: readonly CreatorLine[];
}): JSX.Element {
  const figures = nightFigures(today);
  const verdict = nightVerdict(today, lines);
  return (
    <section
      className="nv-plate ovw-card ovw-lyah-today"
      data-area="lyah"
      style={{ gridArea: 'lyah' }}
      aria-labelledby="ovw-lyah-title"
    >
      <header className="ovw-card__head">
        <div className="ovw-card__title">
          <h2 className="nv-h3 ovw-card__h" id="ovw-lyah-title">
            Lyah aujourd’hui
          </h2>
          <p className="ovw-card__sub">{sinceLabel(today.window.from)}</p>
        </div>
        <Link to="/lyah" className="ovw-more nv-tap">
          Ouvrir Lyah
          <Chevron className="db-chev" />
        </Link>
      </header>
      <div className="ovw-lyah-today__verdict">
        {/* Decoration: the sentence beside her says her state in words. Shown whatever « Visage de Lyah » says (06/12). */}
        <LyahMascot mood={verdict.mood} calm={verdict.calm} compact className="ovw-lyah-today__face" />
        <p className="ovw-lyah-today__headline">
          <span
            className={`nv-dot${verdict.tone === null ? '' : ` ${TONE_CLASS[verdict.tone]}`}`}
            aria-hidden="true"
          />
          <span>{verdict.text}</span>
        </p>
      </div>
      {figures.length === 0 ? null : (
        <dl className="ovw-lyah-today__figs">
          {figures.map((fig) => (
            <div key={fig.label} className="ovw-lyah-today__fig">
              <dt>{fig.label}</dt>
              <dd className="nv-num">{fig.value}</dd>
            </div>
          ))}
        </dl>
      )}
      <ul className="nv-list ovw-lyah-today__lights" aria-label="Ses cinq voyants">
        {pillarLines(today.pillars, today.conversations > 0, stoppedOf(lines)).map((line) => (
          <li key={line.key} className="ovw-lyah-today__light" data-read={line.tone === null ? 'no' : 'yes'}>
            <span
              className={`nv-dot${line.tone === null ? '' : ` ${TONE_CLASS[line.tone]}`}`}
              aria-hidden="true"
            />
            <span className="ovw-lyah-today__label">{line.label}</span>
            <span className="ovw-lyah-today__value nv-num">{line.value}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
