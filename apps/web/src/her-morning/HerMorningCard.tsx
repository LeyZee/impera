import type { CreatorMorning } from '@impera/contracts';
import { Link } from '@tanstack/react-router';
import type { JSX } from 'react';

import { useMorningSeen } from './api';
import { besideText, dayParts, dayText, sinceText, soldText } from './view';
import './her-morning.css';

import { minuteOf, readerZone } from '@/scheduling/time';
import { amountOf } from '@/screens/sales/view';
import { Icon } from '@/shell/Icon';
import { Columns } from '@/shell/figures/figures';
import { useFloatingTip } from '@/shell/figures/tip';

const TITLE_ID = 'her-morning-title';

/** « mardi 22 décembre » holds beside « C'est vu » on a phone; a longer day keeps its month short there. */
const LONG_DAY = 'mardi 22 décembre'.length;

/**
 * « Ton matin » on a creator's Aujourd'hui (maquette validée par Charles le 24/12): yesterday, what it left her, what she
 * sold, the night. It holds the top of the page until « C'est vu », or until the next morning takes its place. The button
 * is quiet: « Déposer » keeps the page's one lit place.
 */
export function HerMorningCard({ morning, now }: { morning: CreatorMorning; now: Date }): JSX.Element {
  const seen = useMorningSeen();
  const tip = useFloatingTip();
  const { creatorMinor, currency, complete } = morning;
  const day = dayParts(morning.day);
  const beside = besideText(morning);
  const sold = soldText(morning.sold);
  const since = complete ? sinceText(morning, Math.floor(minuteOf(now, readerZone()) / 60)) : null;
  const last = morning.days.length - 1;
  const top = Math.max(...morning.days.map((one) => one.creatorMinor));
  return (
    <section className="nv-plate hmo" aria-labelledby={TITLE_ID}>
      <header className="hmo__head">
        <h2 id={TITLE_ID} className="nv-h3 hmo__day">
          <Link to="/chiffres">
            <span>
              Hier, {day.kept}
              {day.rest === '' ? null : (
                <span className="hmo__rest" data-long={dayText(morning.day).length > LONG_DAY || undefined}>
                  {day.rest}
                </span>
              )}
            </span>
            <Icon name="next" />
          </Link>
        </h2>
        <button
          type="button"
          className="nv-btn nv-btn--soft hmo__seen"
          disabled={seen.isPending}
          onClick={() => {
            seen.mutate(morning.day);
          }}
        >
          C’est vu
        </button>
      </header>
      <div className="hmo__body">
        <div className="hmo__words">
          {creatorMinor > 0 ? (
            <p className="hmo__total">
              <span className="nv-num">{amountOf(creatorMinor, currency)}</span>{' '}
              <small>{complete ? 'pour toi' : 'pour toi, pour l’instant'}</small>
            </p>
          ) : (
            // Not read to its end, an empty day is not said yet.
            <p className="hmo__calm">{complete ? 'Un jour calme' : 'Ton bilan arrive'}</p>
          )}
          {beside === null ? null : (
            <p className="hmo__beside">
              {beside.gain === null ? null : <b>{beside.gain}</b>} {beside.text}
            </p>
          )}
        </div>
        {complete && top > 0 ? (
          <div className="hmo__days">
            <Columns
              label="Ta part des 8 derniers jours, flèches pour passer d’un jour à l’autre"
              top={top}
              ticks={[]}
              columns={morning.days.map((one, index) => {
                const figure = amountOf(one.creatorMinor, currency);
                return {
                  key: one.day,
                  label: '',
                  says: `${dayText(one.day)} : ${figure}`,
                  parts: [
                    {
                      key: 'part',
                      colour: index === last ? 'var(--nv-ink)' : 'var(--hmo-before)',
                      value: Math.max(0, one.creatorMinor),
                    },
                  ],
                  handlers: tip.bind(
                    { title: dayText(one.day), rows: [['Pour toi', figure]] },
                    { above: true },
                  ),
                };
              })}
            />
          </div>
        ) : null}
      </div>
      {sold === null && since === null ? null : (
        <ul className="hmo__facts">
          {sold === null ? null : (
            <li>
              <Icon name="forSale" />
              {sold}
            </li>
          )}
          {since === null ? null : (
            <li>
              <Icon name="money" />
              {since}
            </li>
          )}
        </ul>
      )}
      {seen.error === null ? null : (
        <p className="hmo__refusal" role="alert">
          {seen.error.message}
        </p>
      )}
      {tip.element}
    </section>
  );
}
