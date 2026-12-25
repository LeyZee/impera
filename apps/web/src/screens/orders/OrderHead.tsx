import type { CreatorCustomOrder } from '@impera/contracts';
import { useEffect, useRef, type JSX, type ReactNode } from 'react';

import { awaitsDrop, isPressing, isRedo, kindOf, standOf, stepsOf, titleOf } from './model';

import { OrderIcon, type OrderLook } from '@/fan-orders/OrderIcon';
import { StandWords } from '@/fan-orders/OrderLine';
import { useHerApp } from '@/her-phone/app-context';
import { Icon } from '@/shell/Icon';
import { UrgentTag } from '@/shell/WaitLine';

/** How an opened order sits: alone on the page, or beside the list, whose page has its title already. */
export type Place = 'page' | 'beside';

/** The arrow of an opened order: the round one of her phone's pages there, the site's elsewhere. */
export function OrderBack({ label, onClick }: { label: string; onClick: () => void }): JSX.Element {
  const herApp = useHerApp();
  return (
    <button
      type="button"
      className={herApp ? 'hp-round' : 'nv-iconbtn ah-quiet'}
      aria-label={label}
      onClick={onClick}
    >
      <Icon name="back" size={herApp ? 20 : 16} />
    </button>
  );
}

/** The way back, and « Urgent » while it is. Beside the list there is nothing to go back to. */
export function OrderTop({
  order,
  place,
  onClose,
}: {
  order: CreatorCustomOrder;
  place: Place;
  onClose: () => void;
}): JSX.Element | null {
  const urgent = isPressing(order);
  if (place === 'beside' && !urgent) return null;
  return (
    <div className="ah-flow__top at-top">
      {place === 'beside' ? null : <OrderBack label="Retour aux commandes" onClick={onClose} />}
      {urgent ? <UrgentTag /> : null}
    </div>
  );
}

/** Its icon, large, and a title: read first, and where the keyboard starts once it opens. */
export function OrderTitle({
  order,
  look,
  place,
  children,
}: {
  order: CreatorCustomOrder;
  look: OrderLook;
  place: Place;
  children: ReactNode;
}): JSX.Element {
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (place === 'beside') return;
    title.current?.focus({ preventScroll: true });
    window.scrollTo({ top: 0 });
  }, [place]);
  const Tag = place === 'beside' ? 'h2' : 'h1';
  return (
    <div className="ho-title">
      <OrderIcon kind={kindOf(order)} look={look} size="lg" />
      <Tag ref={title} tabIndex={-1} className={place === 'beside' ? 'nv-h2' : undefined}>
        {children}
      </Tag>
    </div>
  );
}

/** What it is, its four steps like a parcel's, and whose turn it is. */
export function OrderHead({
  order,
  zone,
  now,
  place,
}: {
  order: CreatorCustomOrder;
  zone: string;
  now: Date;
  place: Place;
}): JSX.Element {
  const stand = standOf(order, zone, now, true);
  const steps = stepsOf(order);
  return (
    <header className="ho-head">
      <OrderTitle order={order} look={stand.look} place={place}>
        {titleOf(order, zone, now).replace(/ de (?=\d)/u, ' de\u00a0')}
        {order.step === 'decide' && stand.look === 'full' ? '\u00a0?' : ''}
      </OrderTitle>
      {steps === null ? null : (
        <ol className="ho-track" aria-label="Où ça en est">
          {steps.names.map((name, index) => (
            <li
              key={name}
              data-done={index < steps.at || undefined}
              aria-current={index === steps.at ? 'step' : undefined}
            >
              {name}
            </li>
          ))}
        </ol>
      )}
      {isRedo(order, now) ? null : (
        <p className="ho-stand">
          <StandWords stand={stand} />
        </p>
      )}
      {/* The agency's word is why she opens it: it leads, and says « À refaire » itself. */}
      {awaitsDrop(order) && order.redo !== null ? (
        <div className="nv-note nv-note--warn">
          <p className="nv-note__title">À refaire</p>
          <p>{order.redo}</p>
        </div>
      ) : null}
    </header>
  );
}
