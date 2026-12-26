import { LINK_PLACEMENTS } from '@impera/contracts';
import { niceTicks } from '@impera/design-system';
import type { JSX } from 'react';

import { changePercent, clicksText, hourText, robotShare, type HoursView } from './hours';
import { PLACEMENT_LABELS } from './model';

import { CountUp } from '@/screens/dashboard/parts';
import { Answer } from '@/shell/answer/Answer';
import { Columns } from '@/shell/figures/figures';
import { useFloatingTip } from '@/shell/figures/tip';

const formatCount = (value: number): string => Math.round(value).toLocaleString('fr-FR');

/** From this share of robot visits on, the screen says it; below, the tip of each hour is enough. */
const MANY_ROBOTS = 30;

/**
 * Diffusion › Sources, its answer (INS-02 lot e3): her clicks over the last 24 hours against the day before, and the
 * hours beside it. Where they came from is in each hour's tip and in her links right under. Robots are never clicks.
 */
export function LinkHours({ view }: { view: HoursView }): JSX.Element {
  const change = changePercent(view.clicks, view.clicksBefore);
  const robots = robotShare(view.pageviews, view.robots);
  return (
    <Answer
      label="Clics sur 24 h"
      value={<CountUp value={view.clicks} format={formatCount} />}
      beside={<Hours view={view} />}
    >
      {change === null ? (
        'Aucun clic la veille.'
      ) : change === 0 ? (
        'Autant que la veille.'
      ) : (
        <>
          <b>
            {change > 0 ? '+' : '−'}
            {String(Math.abs(change))}&nbsp;%
          </b>{' '}
          sur la veille.
        </>
      )}
      {robots >= MANY_ROBOTS ? ` ${String(robots)}\u00a0% des visites sont des robots, déjà écartés.` : null}
    </Answer>
  );
}

/** The last 24 hours, one column each; the hour still running is hatched. */
function Hours({ view }: { view: HoursView }): JSX.Element {
  const tip = useFloatingTip();
  const max = Math.max(0, ...view.columns.map((column) => column.total));
  const ticks = niceTicks(Math.max(max, 3), 3);
  const last = view.columns.length - 1;
  return (
    <>
      <Columns
        label={`Clics heure par heure sur 24 h, au plus ${clicksText(max)} : flèches pour passer d’une heure à l’autre`}
        top={ticks.at(-1) ?? 1}
        ticks={ticks.map((value) => ({ value, text: formatCount(value) }))}
        columns={view.columns.map((column, i) => {
          const from = hourText(column.hour);
          const title = column.open
            ? `${from}, heure en cours`
            : `De ${from} à ${hourText(new Date(column.hour.getTime() + 3_600_000))}`;
          return {
            key: column.key,
            label: (i % 6 === 0 && last - i >= 5) || i === last ? from : '',
            says: `${title} : ${clicksText(column.total)}`,
            parts: [
              { key: 'clicks', colour: 'var(--nv-ink-muted)', value: column.total, hatched: column.open },
            ],
            handlers: tip.bind(
              {
                title: `${title} : ${clicksText(column.total)}`,
                rows: [
                  ...LINK_PLACEMENTS.flatMap((placement, p) => {
                    const clicks = column.clicks[p] ?? 0;
                    return clicks > 0 ? [[PLACEMENT_LABELS[placement], formatCount(clicks)] as const] : [];
                  }),
                  ['Pages vues', formatCount(column.pageviews)],
                  ['Robots écartés', formatCount(column.robots)],
                ],
              },
              { beside: true },
            ),
          };
        })}
      />
      {tip.element}
    </>
  );
}
