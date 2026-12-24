import type { AgencyInsights } from '@impera/contracts';
import { useState, type JSX } from 'react';

import { Segment } from '../persona/fields';

import { useNow } from '@/scheduling/useNow';
import { wholeEuros } from '@/screens/dashboard/agency/Objectives';
import { PeriodBar } from '@/screens/dashboard/agency/PeriodBar';
import { ofUnit, type AgencySelection } from '@/screens/dashboard/agency/period';
import { againstWords, periodWord, quayMoney, todayOf } from '@/screens/dashboard/agency/quay-money';
import { Dialog } from '@/shell/Dialog';
import { Icon } from '@/shell/Icon';
import { Quay } from '@/shell/figures/quay/Quay';

const UNITS = [
  { value: 'day', label: 'Jour' },
  { value: 'week', label: 'Semaine' },
  { value: 'month', label: 'Mois' },
] as const;
type Unit = AgencySelection['unit'];

/**
 * Her revenue, the one lit place of her page (« Le canal », maquette de Charles, 21/12): the figure in ink, the period
 * under the hand, the running total as a lit curve. Nothing sold yet: the same place, out, and the way to begin.
 */
export function HerMonth({
  insights,
  selection,
  onSelection,
}: {
  insights: AgencyInsights;
  selection: AgencySelection;
  onSelection: (selection: AgencySelection) => void;
}): JSX.Element {
  const now = useNow();
  const [choosing, setChoosing] = useState(false);
  const { steps, before, names, axis, label } = quayMoney(insights, now);
  // To the euro, as every figure of the page; « Le détail de l’argent » keeps the cents.
  const figure = wholeEuros(insights.totals.current.revenueMinor);
  const today = todayOf(insights);
  const against = againstWords(insights);
  const units: { value: Unit; label: string }[] =
    selection.unit === 'custom' ? [...UNITS, { value: 'custom', label: 'Dates' }] : [...UNITS];
  return (
    <section className="ap-month" aria-label="Son chiffre d’affaires">
      <Quay label={label} steps={steps} before={before} format={wholeEuros} names={names} axis={axis}>
        <div className="ap-month__words">
          <p className="ap-month__what">
            Son chiffre d’affaires<span className="ap-month__when">, {names.now}</span>
          </p>
          <p className="ap-month__figure" data-long={figure.length > 8 || undefined}>
            {figure}
          </p>
          <p className="ap-month__gap">
            {today === null ? null : (
              <span>
                <b>{today > 0 ? `+${wholeEuros(today)}` : wholeEuros(today)}</b> aujourd’hui
                {against === null ? null : <span className="ap-month__comma">, </span>}
              </span>
            )}
            {against === null ? null : (
              // After « aujourd’hui, », it goes on with the sentence.
              <span>
                {today === null ? against : `${against.charAt(0).toLocaleLowerCase('fr')}${against.slice(1)}`}
              </span>
            )}
          </p>
          <div className="ap-month__period">
            <Segment<Unit>
              label="Période"
              value={selection.unit}
              options={units}
              onChange={(unit) => {
                onSelection(ofUnit(unit, insights));
              }}
            />
            <button
              type="button"
              className="nv-btn nv-btn--soft ap-month__open"
              aria-haspopup="dialog"
              aria-label={`Changer la période : ${periodWord(insights)}`}
              onClick={() => {
                setChoosing(true);
              }}
            >
              <span className="ap-month__word">{periodWord(insights)}</span>
              <Icon name="calendar" className="ap-month__dates" />
              <Icon name="next" className="ap-month__down" />
            </button>
          </div>
        </div>
      </Quay>
      {choosing ? (
        <Dialog
          title="La période"
          onClose={() => {
            setChoosing(false);
          }}
        >
          <div className="ap-period" data-period-folds="">
            <PeriodBar selection={selection} insights={insights} onChange={onSelection} />
            <button
              type="button"
              className="nv-btn nv-btn--neon"
              onClick={() => {
                setChoosing(false);
              }}
            >
              Voir {names.now}
            </button>
          </div>
        </Dialog>
      ) : null}
    </section>
  );
}

/** No sale in her register yet: the line out, and where to go on. */
export function NoSaleYet({
  setup,
  onSetup,
}: {
  /** Her « Mise en route », the owner's to read; null for anyone else, or once it is done. */
  setup: { readonly done: number; readonly total: number } | null;
  onSetup: () => void;
}): JSX.Element {
  return (
    <section className="ap-month" aria-label="Son chiffre d’affaires">
      <Quay
        label="Pas encore de vente"
        steps={[]}
        before={null}
        format={wholeEuros}
        names={{ now: '', before: '' }}
        axis={
          setup === null
            ? []
            : [
                `${String(setup.done)} ${setup.done > 1 ? 'étapes faites' : 'étape faite'} sur ${String(setup.total)}`,
              ]
        }
      >
        <p className="ap-month__none">Pas encore de vente</p>
        <p className="ap-month__what">Sa courbe s’allume à la première.</p>
        {setup === null ? null : (
          <button type="button" className="nv-btn nv-btn--neon ap-month__begin" onClick={onSetup}>
            Continuer sa mise en route
          </button>
        )}
      </Quay>
    </section>
  );
}
