import type { FanSourcesRead } from '@impera/contracts';
import { useState, type JSX } from 'react';

import { Glyph } from './Glyph';
import { usePublished } from './api';
import { daysChart, WHATS, type Mark, type What } from './days';
import { counted } from './words';

import { ViewChoice } from '@/scheduling/ViewChoice';
import { Icon } from '@/shell/Icon';
import { NetMark } from '@/shell/NetLogo';
import { Columns } from '@/shell/figures/figures';
import { useFloatingTip } from '@/shell/figures/tip';
import { Empty } from '@/shell/states';

const drawn = (mark: Mark): JSX.Element =>
  mark.kind === 'boost' ? (
    <Icon key="boost" name="up" />
  ) : mark.network === 'reveal' ? (
    <NetMark key="reveal" platform="reveal" base="nl-mark" eye="nl-rv" />
  ) : (
    <Glyph key={mark.network} net={mark.network} />
  );

/** Day by day: what came, from where, and what went out that day. */
export function DaysCard({
  creatorId,
  read,
  narrow,
}: {
  creatorId: string;
  read: FanSourcesRead;
  narrow: boolean;
}): JSX.Element {
  const [what, setWhat] = useState<What>('fans');
  const tip = useFloatingTip();
  const published = usePublished(
    creatorId,
    // Her posts are read week by week: a quarter of them would be thirteen calls for a mark nobody can place.
    read.days.length > 31 ? [] : read.days.map(({ day }) => day),
  );
  const chart = daysChart(read, what, published, narrow);
  const nothing = chart.steps.every(({ total }) => total === 0);
  const boosted = chart.steps.some(({ marks }) => marks.some(({ kind }) => kind === 'boost'));
  return (
    <section className="nv-plate nv-plate--pad src-card" aria-labelledby="src-days">
      <header className="src-head">
        <div>
          <h2 className="nv-h3" id="src-days">
            {chart.title}
          </h2>
          {chart.note === '' ? null : <p className="src-note">{chart.note}</p>}
        </div>
        <ViewChoice label="Ce que montrent les colonnes" options={WHATS} value={what} onChange={setWhat} />
      </header>
      {nothing ? (
        <Empty
          title={
            what === 'visits'
              ? 'Aucune visite comptée sur ces jours.'
              : 'Rien n’est venu de ses liens sur ces jours.'
          }
        />
      ) : (
        <>
          <ul className="src-legend">
            {chart.series.map((one) => (
              <li key={one.key}>
                <i
                  className="nv-key"
                  data-hatched={one.hatched ? '' : undefined}
                  style={{ '--_c': one.colour }}
                />
                {one.name}
              </li>
            ))}
            {chart.mean > 0 ? (
              <li>
                <i className="src-dash" />
                Moyenne
              </li>
            ) : null}
            {boosted ? (
              <li>
                <Icon name="up" size={16} />
                Boost
              </li>
            ) : null}
          </ul>
          <Columns
            label={`${WHATS.find(({ id }) => id === what)?.label ?? ''}, ${chart.title.toLowerCase()}. Les flèches passent d’une colonne à l’autre.`}
            top={chart.top}
            ticks={chart.ticks}
            {...(chart.mean > 0 && { mark: chart.mean })}
            columns={chart.steps.map((step) => ({
              key: `${what}-${step.key}`,
              label: step.label,
              says: `${step.title} : ${chart.say(step.total)}${step.marks.length === 0 ? '' : `, ${step.marks.map(({ words }) => words).join(', ')}`}`,
              parts: chart.series.map((one, i) => ({
                key: one.key,
                colour: one.colour,
                value: step.values[i] ?? 0,
                hatched: one.hatched,
              })),
              ...(step.marks.length > 0 && { below: <>{step.marks.map(drawn)}</> }),
              handlers: tip.bind(
                {
                  title: step.title,
                  rows: [
                    ...chart.series.map((one, i) => [one.name, chart.say(step.values[i] ?? 0)] as const),
                    ...(chart.series.length > 1 ? [['En tout', chart.say(step.total)] as const] : []),
                  ],
                  rowColours: chart.series.map((one) => one.colour),
                  rowHatched: chart.series.map((one) => one.hatched),
                  ...((step.marks.length > 0 || step.partial || step.short !== null) && {
                    aside: [
                      ...step.marks.map(({ words }) => words),
                      ...(step.short === null ? [] : [`${counted(step.short, 'jour')} seulement`]),
                      ...(step.partial ? ['Reveal n’a pas tout donné'] : []),
                    ].join(', '),
                  }),
                },
                { above: true },
              ),
            }))}
          />
        </>
      )}
      {tip.element}
    </section>
  );
}
