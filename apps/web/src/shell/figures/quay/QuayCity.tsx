import { useEffect, useRef, type JSX } from 'react';

import { lightCity, type City, type CityPicture } from './city';

/** The canal of the Dashboard on its canvas, for the eye alone: the figure beside it says the same in words. */
export function QuayCityScene({ at, ...picture }: CityPicture & { at: number | null }): JSX.Element {
  const canvas = useRef<HTMLCanvasElement>(null);
  const city = useRef<City | null>(null);
  const { width, shape, drawing, lyah } = picture;
  // The figures come again as new objects at each read: only a change of theirs paints the houses again.
  const signature = JSON.stringify([width, shape, drawing, lyah]);
  const latest = useRef(picture);

  useEffect(() => {
    latest.current = picture;
  });
  useEffect(() => {
    const element = canvas.current;
    if (element === null) return undefined;
    const lit = lightCity(element);
    city.current = lit;
    if (lit === null) return undefined;
    const theme = new MutationObserver(lit.repaint);
    theme.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    return () => {
      theme.disconnect();
      lit.stop();
      city.current = null;
    };
  }, []);
  useEffect(() => {
    city.current?.draw(latest.current);
  }, [signature]);
  useEffect(() => {
    city.current?.read(at);
  }, [at]);

  return <canvas ref={canvas} className="quay__city" style={{ height: shape.scene }} aria-hidden="true" />;
}
