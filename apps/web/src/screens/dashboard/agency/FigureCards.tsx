import type { AgencyInsights } from '@impera/contracts';
import {
  useRef,
  useState,
  type JSX,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';

import { Change } from './Change';
import {
  beforeTitle,
  cardStanding,
  drawsCurves,
  measuresOf,
  smallCurveOf,
  stepTitle,
  type Measure,
  type MeasureKey,
} from './trend';
import { useNarrow } from './useNarrow';

import { Icon } from '@/shell/Icon';
import { SmallCurve } from '@/shell/figures/period/SmallCurve';
import { readoutNext, readoutStep } from '@/shell/figures/readout';
import type { FloatingTip } from '@/shell/figures/tip';

/**
 * The four figures under the revenue (maquette « façon Reveal », Charles 24/12): each with how it moved and its small
 * curve, and each opens on the large chart. The hand or the arrows read a day of the curve.
 */
export function FigureCards({
  insights,
  shown,
  onShow,
  tip,
}: {
  insights: AgencyInsights;
  shown: MeasureKey;
  onShow: (key: MeasureKey) => void;
  tip: FloatingTip;
}): JSX.Element {
  const [, ...cards] = measuresOf(insights);
  const drawn = drawsCurves(insights);
  const height = !drawn ? 'plain' : cards.some((one) => (one.read?.total ?? 0) > 0) ? 'curve' : 'bare';
  return (
    <div className="cnl-figures" data-height={height}>
      {cards.map((measure) => (
        <FigureCard
          key={measure.key}
          insights={insights}
          measure={measure}
          drawn={drawn}
          pressed={shown === measure.key}
          onPress={() => {
            onShow(shown === measure.key ? 'revenue' : measure.key);
          }}
          tip={tip}
        />
      ))}
    </div>
  );
}

function FigureCard({
  insights,
  measure,
  drawn,
  pressed,
  onPress,
  tip,
}: {
  insights: AgencyInsights;
  measure: Measure;
  drawn: boolean;
  pressed: boolean;
  onPress: () => void;
  tip: FloatingTip;
}): JSX.Element {
  const card = useRef<HTMLButtonElement>(null);
  const [at, setAt] = useState<number | null>(null);
  const narrow = useNarrow();
  const { read, format } = measure;
  const total = read?.total ?? null;
  const standing = cardStanding(insights, measure, narrow);
  const curve = drawn && read !== null && total !== null && total > 0 ? smallCurveOf(insights, read) : null;
  const pad = narrow ? 16 : 20;
  const last = curve === null ? -1 : curve.now.length - 1;

  const letGo = (): void => {
    setAt(null);
    tip.hide();
  };
  const readDay = (index: number): void => {
    const element = card.current;
    if (element === null || read === null || curve === null) return;
    const said = (value: number | null | undefined): string => (value == null ? '–' : format(value));
    setAt(index);
    tip.show(
      {
        title: stepTitle(insights, index),
        rows: [
          ['ce jour-là', said(read.steps[index])],
          [beforeTitle(insights, index), said(read.previousSteps[index])],
          ...(curve.weekly ? [['moyenne sur 7 jours', said(curve.now[index])] as const] : []),
        ],
        compact: narrow,
      },
      element,
      // Beside the card, whose figure and curve stay read; the dashed line marks the day.
      { beside: true },
    );
  };
  const onPointerMove = (event: ReactPointerEvent<HTMLButtonElement>): void => {
    // A finger presses the card, which opens its large chart: that one is read with the finger.
    if (event.pointerType !== 'mouse' || curve === null) return;
    const box = event.currentTarget.getBoundingClientRect();
    const span = Math.max(1, last, curve.before.length - 1);
    const place = Math.round(
      ((event.clientX - box.left - pad) / Math.max(1, box.width - 2 * pad - 4)) * span,
    );
    readDay(Math.min(last, Math.max(0, Number.isFinite(place) ? place : 0)));
  };
  const onKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>): void => {
    if (event.key === 'Escape') letGo();
    const step = curve === null ? null : readoutStep(event.key, last + 1);
    if (step === null) return;
    event.preventDefault();
    readDay(readoutNext(at, at === null && Math.abs(step) === 1 ? 0 : step, last + 1));
  };

  return (
    <button
      type="button"
      className="nv-plate cnl-figure"
      ref={card}
      disabled={curve === null}
      aria-pressed={pressed}
      onClick={onPress}
      onPointerMove={onPointerMove}
      onPointerLeave={letGo}
      onBlur={letGo}
      onKeyDown={onKeyDown}
    >
      <span className="cnl-figure__title">
        <Icon name={measure.icon} />
        <span>{measure.label}</span>
        {curve === null ? null : <Icon name="chart" />}
      </span>
      <b className="cnl-figure__value nv-num">{total === null ? '–' : format(total)}</b>
      <span className="cnl-figure__words">
        {standing.kind === 'moved' ? <Change change={standing.change} /> : null}
        {standing.text}
      </span>
      {curve === null ? null : (
        <SmallCurve
          now={curve.now}
          before={curve.before}
          tone={standing.kind !== 'moved' ? 'flat' : standing.change < 0 ? 'down' : 'up'}
          at={at}
          pad={pad}
        />
      )}
    </button>
  );
}
