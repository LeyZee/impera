import { tipPlacement } from '@impera/design-system';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type JSX } from 'react';
import { createPortal } from 'react-dom';

/*
 * The one floating tip of every chart and figure (audit des graphiques, 06/12): it lived in the Dashboard's parts and
 * seven screens borrowed it from there, with its look in the Dashboard's sheet. A screen binds it to whatever explains
 * itself under the mouse, the finger or the keyboard; the tip itself is glass, the one thing that floats.
 */

export interface TipContent {
  readonly title: string;
  readonly rows?: readonly (readonly [string, string])[];
  /** A line chart's rows: each row's series drawn as a short stroke before its label (dataviz: line keys). */
  readonly rowKeys?: readonly ('solid' | 'dashed')[];
  /** A stacked chart's rows: each row's layer colour as the legend's dot before its label. */
  readonly rowColours?: readonly (string | undefined)[];
  /** The rows whose layer is hatched, as in the legend: nobody knows where these come from. */
  readonly rowHatched?: readonly boolean[];
  /** As narrow as its words: a phone's curve tip, which must not hide the curve it reads. */
  readonly compact?: boolean;
  readonly text?: string;
  readonly note?: string;
  /** A quiet line under the figures: how to read them, never a warning. */
  readonly aside?: string;
}

/**
 * `above`: over the element's top edge at the pointer's x. `around`: under or over the element at a tap. `beside`:
 * beside the element on the side with more room, on hover too, so a tall chart's tip stays inside its card and never
 * covers the controls over it.
 */
export interface TipOptions {
  readonly above?: boolean;
  readonly around?: boolean;
  readonly beside?: boolean;
  /**
   * A curve's marker, in viewport x: the tip stays inside the element's box, beside the marker, and goes to its other
   * side near the edge, so it never covers the figures over the chart (recette DSH-04).
   */
  readonly marker?: number;
  /**
   * Inside the card the element sits in (its closest `nv-plate`, `article` or `section`): under the element, over it
   * when the card has no room under, centred on the pointer, never out of the card (Design 11/12, « Où vont les € »).
   */
  readonly inside?: boolean;
  /** The mouse places it as a tap does, where `around` or `inside` say, instead of following the pointer. */
  readonly still?: boolean;
  /** The tip is placed by this element instead of the one bound: a « ? » must not cover the figure it explains. */
  readonly anchor?: React.RefObject<Element | null>;
}

export interface FloatingTip {
  /**
   * Spread on any element that explains itself on hover or focus. `above` sets the tip over the element's top edge,
   * at the pointer's x, so a chart's tip never sits over the text beside it; a tap or the keyboard sets it beside the
   * element instead.
   */
  readonly bind: (
    content: TipContent,
    options?: TipOptions,
  ) => {
    onPointerMove: (event: React.PointerEvent) => void;
    onPointerDown: (event: React.PointerEvent) => void;
    onPointerLeave: (event: React.PointerEvent) => void;
    onFocus: (event: React.FocusEvent) => void;
    onBlur: () => void;
  };
  /** Shows a tip on an element without a pointer event: a chart read by the keyboard or its own pointer handler. */
  readonly show: (content: TipContent, element: Element, options?: TipOptions) => void;
  readonly hide: () => void;
  readonly element: JSX.Element;
}

/** The box a tip opened by a tap or the keyboard sits beside. */
interface Beside {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
}

interface PlacedTip {
  content: TipContent;
  x: number;
  y: number;
  above?: boolean;
  beside?: Beside;
  /** Under the box, or over it when the window has no room under: never on it (ADR 0106 § 13). */
  around?: Beside;
  /** Inside the box, beside the marker at this x. */
  marker?: { readonly box: Beside; readonly x: number };
  /** Over a phone's chart, at this x: never under the finger that reads it (« ok maquette graphiques », 11/12). */
  over?: { readonly box: Beside; readonly x: number };
  /** Inside this card, near this element, centred on this x. */
  inside?: { readonly card: Beside; readonly element: Beside; readonly x: number };
}

/** A phone's width: under it, a chart's tip opened by a tap or a slide sits over the whole chart. */
const NARROW = '(max-width: 640px)';

/** The chart an element reads in, when it is one (`data-readout` on the chart's root). */
function readoutOf(element: Element): Element | null {
  return element.closest('[data-readout]');
}

/**
 * Where a tap or the keyboard puts the tip: under the element, or beside it with `above`. A phone has no room over a
 * chart's column: there the tip covered the chart's title, under it the next card's (recette du 07/11).
 */
function placedOn(
  content: TipContent,
  bound: Element,
  options: TipOptions | undefined,
  pointerX?: number,
): PlacedTip {
  const element = options?.anchor?.current ?? bound;
  const box = element.getBoundingClientRect();
  const sides = { left: box.left, right: box.right, top: box.top, bottom: box.bottom };
  const chart = readoutOf(element);
  if (chart !== null && typeof matchMedia === 'function' && matchMedia(NARROW).matches) {
    const whole = chart.getBoundingClientRect();
    return {
      content,
      x: (box.left + box.right) / 2,
      y: whole.top,
      over: {
        box: { left: whole.left, right: whole.right, top: whole.top, bottom: whole.bottom },
        x: (box.left + box.right) / 2,
      },
    };
  }
  if (options?.inside === true) {
    const card = (element.closest('.nv-plate, article, section') ?? element).getBoundingClientRect();
    return {
      content,
      x: box.left,
      y: box.bottom,
      inside: {
        card: { left: card.left, right: card.right, top: card.top, bottom: card.bottom },
        element: sides,
        x: pointerX ?? (box.left + box.right) / 2,
      },
    };
  }
  if (options?.marker !== undefined) {
    return { content, x: options.marker, y: box.top, marker: { box: sides, x: options.marker } };
  }
  if (options?.around === true) return { content, x: box.left, y: box.bottom, around: sides };
  if (options?.above === true || options?.beside === true) {
    return {
      content,
      x: box.left,
      y: box.top,
      beside: { left: box.left, right: box.right, top: box.top, bottom: box.bottom },
    };
  }
  return { content, x: box.left, y: box.bottom };
}

const TIP_GAP = 8;
const TIP_MARGIN = 12;

/**
 * Beside a box, on the side with more room, its middle on the box's middle, kept inside the window. Exported for its
 * tests.
 */
export function besidePlacement(
  box: Beside,
  tip: { readonly width: number; readonly height: number },
  view: { readonly width: number; readonly height: number },
): { left: number; top: number } {
  const roomLeft = box.left - TIP_GAP - TIP_MARGIN;
  const roomRight = view.width - box.right - TIP_GAP - TIP_MARGIN;
  const wanted =
    roomRight >= tip.width || roomRight >= roomLeft ? box.right + TIP_GAP : box.left - TIP_GAP - tip.width;
  const left = Math.min(Math.max(TIP_MARGIN, wanted), view.width - tip.width - TIP_MARGIN);
  const middle = (box.top + box.bottom) / 2 - tip.height / 2;
  const top = Math.min(Math.max(TIP_MARGIN, middle), view.height - tip.height - TIP_MARGIN);
  return { left, top };
}

/**
 * Under a box, or over it when the window has no room under, never on it; its left edge on the box's, kept inside the
 * window. A tile's tip at a tap: covering the tile it explains hid it (recette du 13/11). Exported for its tests.
 */
export function aroundPlacement(
  box: Beside,
  tip: { readonly width: number; readonly height: number },
  view: { readonly width: number; readonly height: number },
): { left: number; top: number } {
  const below = box.bottom + TIP_GAP;
  const fitsBelow = below + tip.height <= view.height - TIP_MARGIN;
  const over = box.top - TIP_GAP - tip.height;
  const top = fitsBelow || over < TIP_MARGIN ? below : over;
  const left = Math.min(Math.max(TIP_MARGIN, box.left), view.width - tip.width - TIP_MARGIN);
  return { left: Math.max(TIP_MARGIN, left), top };
}

/**
 * Beside a curve's marker, inside the chart's box: right of the marker, left of it when the right has no room, its
 * middle on the box's middle, kept inside the window. Exported for its tests.
 */
export function markerPlacement(
  box: Beside,
  x: number,
  tip: { readonly width: number; readonly height: number },
  view: { readonly width: number; readonly height: number },
): { left: number; top: number } {
  const right = x + TIP_GAP;
  const wanted = right + tip.width <= box.right ? right : x - TIP_GAP - tip.width;
  const left = Math.min(Math.max(TIP_MARGIN, wanted), view.width - tip.width - TIP_MARGIN);
  const middle = (box.top + box.bottom) / 2 - tip.height / 2;
  const top = Math.min(Math.max(TIP_MARGIN, middle), view.height - tip.height - TIP_MARGIN);
  return { left, top };
}

/**
 * Inside a card: under the element, over it when the card has no room under, as far down as the card allows otherwise;
 * centred on x, kept inside the card and the window. Exported for its tests.
 */
export function insidePlacement(
  card: Beside,
  element: Beside,
  x: number,
  tip: { readonly width: number; readonly height: number },
  view: { readonly width: number; readonly height: number },
): { left: number; top: number } {
  const floor = Math.min(card.bottom, view.height - TIP_MARGIN);
  const ceiling = Math.max(card.top, TIP_MARGIN);
  const below = element.bottom + TIP_GAP;
  const over = element.top - TIP_GAP - tip.height;
  const top =
    below + tip.height <= floor ? below : over >= ceiling ? over : Math.max(ceiling, floor - tip.height);
  const leftmost = Math.max(card.left, TIP_MARGIN);
  const rightmost = Math.min(card.right, view.width - TIP_MARGIN) - tip.width;
  const left = Math.max(leftmost, Math.min(rightmost, x - tip.width / 2));
  return { left, top };
}

/**
 * Over a chart, centred on the column or point it reads, kept inside the window; under the chart only when the window
 * has no room over it. A phone's tip: the finger sits on the chart, so over it is the one place it is read
 * (« ok maquette graphiques », 11/12). Exported for its tests.
 */
export function overPlacement(
  box: Beside,
  x: number,
  tip: { readonly width: number; readonly height: number },
  view: { readonly width: number; readonly height: number },
): { left: number; top: number } {
  const over = box.top - TIP_GAP - tip.height;
  const top = over >= TIP_MARGIN ? over : box.bottom + TIP_GAP;
  const left = Math.min(Math.max(TIP_MARGIN, x - tip.width / 2), view.width - tip.width - TIP_MARGIN);
  return { left: Math.max(TIP_MARGIN, left), top };
}

/** One floating `nv-tip` for the whole screen, placed under the pointer by `tipPlacement`. */
export function useFloatingTip(): FloatingTip {
  const [tip, setTip] = useState<PlacedTip | null>(null);
  const ref = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const element = ref.current;
    if (element === null || tip === null) return;
    if (tip.inside !== undefined) {
      const placed = insidePlacement(
        tip.inside.card,
        tip.inside.element,
        tip.inside.x,
        { width: element.offsetWidth, height: element.offsetHeight },
        { width: window.innerWidth, height: window.innerHeight },
      );
      element.style.left = `${String(placed.left)}px`;
      element.style.top = `${String(placed.top)}px`;
      return;
    }
    if (tip.over !== undefined) {
      const placed = overPlacement(
        tip.over.box,
        tip.over.x,
        { width: element.offsetWidth, height: element.offsetHeight },
        { width: window.innerWidth, height: window.innerHeight },
      );
      element.style.left = `${String(placed.left)}px`;
      element.style.top = `${String(placed.top)}px`;
      return;
    }
    if (tip.marker !== undefined) {
      const placed = markerPlacement(
        tip.marker.box,
        tip.marker.x,
        { width: element.offsetWidth, height: element.offsetHeight },
        { width: window.innerWidth, height: window.innerHeight },
      );
      element.style.left = `${String(placed.left)}px`;
      element.style.top = `${String(placed.top)}px`;
      return;
    }
    if (tip.around !== undefined) {
      const around = aroundPlacement(
        tip.around,
        { width: element.offsetWidth, height: element.offsetHeight },
        { width: window.innerWidth, height: window.innerHeight },
      );
      element.style.left = `${String(around.left)}px`;
      element.style.top = `${String(around.top)}px`;
      return;
    }
    if (tip.beside !== undefined) {
      const beside = besidePlacement(
        tip.beside,
        { width: element.offsetWidth, height: element.offsetHeight },
        { width: window.innerWidth, height: window.innerHeight },
      );
      element.style.left = `${String(beside.left)}px`;
      element.style.top = `${String(beside.top)}px`;
      return;
    }
    const place = tipPlacement(
      { x: tip.x, y: tip.y },
      { width: element.offsetWidth, height: element.offsetHeight },
      { width: window.innerWidth, height: window.innerHeight },
    );
    // Above an element: centred on the pointer, kept inside the window.
    const above = tip.above === true;
    const top = above ? Math.max(12, tip.y - element.offsetHeight - 10) : place.top;
    const left = above
      ? Math.min(Math.max(12, tip.x - element.offsetWidth / 2), window.innerWidth - element.offsetWidth - 12)
      : place.left;
    element.style.left = `${String(left)}px`;
    element.style.top = `${String(top)}px`;
  }, [tip]);

  const hide = useCallback(() => {
    setTip(null);
  }, []);

  // A tip opened by a tap stays until the next tap: caught before the element's own handler, which may reopen it.
  // The page scrolls under a tip placed in viewport coordinates: any scroll, wherever it happens, hides it too.
  const shown = tip !== null;
  // The title of the tip a tap just put out: a second tap on the same element closes it and leaves it closed.
  const closedByTap = useRef<string | null>(null);
  const openTitle = tip?.content.title ?? null;
  useEffect(() => {
    if (!shown) return undefined;
    const onDown = (event: PointerEvent): void => {
      if (event.pointerType === 'mouse') return;
      closedByTap.current = openTitle;
      // Only for this tap: the element's own handler reads it in the same dispatch, anything later finds it empty.
      setTimeout(() => {
        closedByTap.current = null;
      }, 0);
      hide();
    };
    document.addEventListener('pointerdown', onDown, true);
    addEventListener('scroll', hide, { capture: true, passive: true });
    return () => {
      document.removeEventListener('pointerdown', onDown, true);
      removeEventListener('scroll', hide, { capture: true });
    };
  }, [shown, hide, openTitle]);
  const bind = useCallback(
    (content: TipContent, options?: TipOptions) => ({
      onPointerMove: (event: React.PointerEvent) => {
        if (options?.beside === true || options?.marker !== undefined || options?.still === true) {
          setTip(placedOn(content, event.currentTarget, options, event.clientX));
          return;
        }
        if (options?.above === true) {
          setTip({
            content,
            x: event.clientX,
            y: event.currentTarget.getBoundingClientRect().top,
            above: true,
          });
          return;
        }
        setTip({ content, x: event.clientX, y: event.clientY });
      },
      // A finger has no hover: a tap shows the tip under the element (beside it with `above`), and the next tap
      // anywhere hides it.
      onPointerDown: (event: React.PointerEvent) => {
        if (event.pointerType === 'mouse') return;
        const again = closedByTap.current === content.title;
        closedByTap.current = null;
        if (again) return;
        setTip(placedOn(content, event.currentTarget, options, event.clientX));
      },
      onPointerLeave: (event: React.PointerEvent) => {
        if (event.pointerType === 'mouse') hide();
      },
      onFocus: (event: React.FocusEvent) => {
        setTip(placedOn(content, event.currentTarget, options));
      },
      onBlur: hide,
    }),
    [hide],
  );

  const content = tip?.content;
  // On the body: `tipPlacement` works in viewport coordinates, a transformed ancestor would shift it.
  const element = createPortal(
    <div
      className={`nv-tip nv-glass nv-glass--thick${content?.compact === true ? ' nv-tip--compact' : ''}${tip === null ? '' : ' is-on'}`}
      ref={ref}
      role="tooltip"
    >
      {content === undefined ? null : (
        <>
          <h4 className="nv-tip__title">{content.title}</h4>
          {content.text === undefined ? null : <p className="m-0">{content.text}</p>}
          {content.rows?.map(([label, value], i) => (
            <div className="nv-tip__row" key={label}>
              <span>
                {content.rowKeys?.[i] === undefined ? null : (
                  <i className="nv-tip__key" data-key={content.rowKeys[i]} aria-hidden="true" />
                )}
                {content.rowColours?.[i] === undefined ? null : (
                  <i
                    className="nv-key"
                    data-hatched={content.rowHatched?.[i] === true ? '' : undefined}
                    style={{ '--_c': content.rowColours[i], marginRight: 8, verticalAlign: 'middle' }}
                    aria-hidden="true"
                  />
                )}
                {label}
              </span>
              <b>{value}</b>
            </div>
          ))}
          {content.note === undefined ? null : <p className="nv-tip__note">{content.note}</p>}
          {content.aside === undefined ? null : <p className="nv-tip__aside">{content.aside}</p>}
        </>
      )}
    </div>,
    document.body,
  );
  const show = useCallback((content: TipContent, element: Element, options?: TipOptions) => {
    setTip(placedOn(content, element, options));
  }, []);
  return { bind, show, hide, element };
}
