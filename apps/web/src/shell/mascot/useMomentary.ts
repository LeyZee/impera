import { useEffect, useRef, useState } from 'react';

/**
 * True for `ms` after `key` changes to a new value, never on the first one: a read or a sale seen at the page's
 * opening is not news. `null` is never news either.
 */
export function useMomentary(key: string | number | null, ms: number): boolean {
  const seen = useRef(key);
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (key === null || key === seen.current) return undefined;
    const first = seen.current === null;
    seen.current = key;
    if (first) return undefined;
    setOn(true);
    const timer = window.setTimeout(() => {
      setOn(false);
    }, ms);
    return () => {
      window.clearTimeout(timer);
    };
  }, [key, ms]);
  return on;
}
