const DAY_MS = 86_400_000;

/**
 * The latest 21:00 UTC already past: well inside a night of Lyah, summer or winter (it starts at 18:00 in Paris). A
 * test that dates a night's facts some minutes back from the real clock breaks in the minutes after that start.
 */
export function insideLyahNight(real = Date.now()): number {
  const today = Math.floor(real / DAY_MS) * DAY_MS + 21 * 3_600_000;
  return today <= real ? today : today - DAY_MS;
}
