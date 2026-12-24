import { useRef, type JSX, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react';

import { barAt, type Bar } from './scale';

import { dayMonth, longDay } from '@/scheduling/time';
import { stepAmount } from '@/screens/sales/earnings-view';

/** What tells a reading of the bars from a scroll of the page. */
const START_PX = 6;

/**
 * Her part, a bar a day: her finger slides across them and the figure above says the day, the page still scrolls under
 * it. The arrows read them too.
 */
export function Bars({
  bars,
  lit,
  at,
  onRead,
}: {
  bars: readonly Bar[];
  /** The bar in ink at rest: today, or the day shown. */
  lit: number | null;
  /** The bar being read. */
  at: number | null;
  onRead: (at: number | null) => void;
}): JSX.Element {
  const from = useRef<number | null>(null);
  const reading = useRef(false);
  const top = Math.max(1, ...bars.map((bar) => bar.minor));
  const shown = bars[at ?? lit ?? bars.length - 1];
  const read = (event: ReactPointerEvent<HTMLElement>): void => {
    const area = event.currentTarget.getBoundingClientRect();
    onRead(barAt((event.clientX - area.left) / Math.max(1, area.width), bars.length));
  };
  const rest = (): void => {
    from.current = null;
    if (reading.current) onRead(null);
    reading.current = false;
  };
  const onKeyDown = (event: KeyboardEvent): void => {
    const step = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0;
    if (step === 0) return;
    event.preventDefault();
    const now = at ?? lit ?? bars.length - 1;
    onRead(at === null ? now : Math.max(0, Math.min(bars.length - 1, now + step)));
  };
  return (
    <div className="hp-bars">
      <div
        className="hp-bars__plot"
        role="slider"
        tabIndex={0}
        aria-label="Ta part, jour par jour"
        aria-valuemin={1}
        aria-valuemax={bars.length}
        aria-valuenow={(at ?? lit ?? bars.length - 1) + 1}
        aria-valuetext={
          shown === undefined ? '' : `${longDay(shown.day)}, ${stepAmount(shown.minor, shown.currency)}`
        }
        data-reading={at !== null || undefined}
        onKeyDown={onKeyDown}
        onBlur={rest}
        onPointerDown={(event) => {
          from.current = event.clientX;
        }}
        onPointerMove={(event) => {
          const slid = from.current !== null && Math.abs(event.clientX - from.current) > START_PX;
          if (!reading.current && !slid && event.pointerType !== 'mouse') return;
          reading.current = true;
          read(event);
        }}
        onPointerUp={rest}
        onPointerCancel={rest}
        onPointerLeave={rest}
      >
        {bars.map((bar, index) => (
          <i
            key={bar.day}
            data-lit={(at === null ? index === lit : index === at) || undefined}
            style={{ height: `${String((Math.max(0, bar.minor) / top) * 100)}%`, '--nv-i': index }}
          />
        ))}
      </div>
      <p className="hp-bars__axis" aria-hidden="true">
        <span>{bars[0] === undefined ? '' : dayMonth(bars[0].day)}</span>
        <span>{dayMonth(bars.at(-1)?.day ?? bars[0]?.day ?? '1970-01-01')}</span>
      </p>
    </div>
  );
}
