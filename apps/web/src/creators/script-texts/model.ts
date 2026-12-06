import {
  SCRIPT_TEXT_DELAY_MAX_SECONDS,
  SCRIPT_TEXT_DELAY_MIN_SECONDS,
  type ScriptTextsBody,
} from '@impera/contracts';

/** The units the owner types a delay in; stored in seconds whatever he picks. */
export type DelayUnit = 'seconds' | 'minutes';

const SECONDS_PER_UNIT: Readonly<Record<DelayUnit, number>> = { seconds: 1, minutes: 60 };

export const DELAY_UNIT_OPTIONS: readonly { readonly value: DelayUnit; readonly label: string }[] = [
  { value: 'seconds', label: 's' },
  { value: 'minutes', label: 'min' },
];

export type DelayKey = 'justAfterSeconds' | 'unreadSeconds' | 'readNotBoughtSeconds';

/** The three messages after the media (ADR 0112 § 9 bis), in the editor's words. */
export const DELAY_FIELDS: readonly (readonly [DelayKey, string])[] = [
  ['justAfterSeconds', 'Juste après, au bout de'],
  ['unreadSeconds', 'Pas lu, au bout de'],
  ['readNotBoughtSeconds', 'Lu, pas acheté, au bout de'],
];

export interface DelayText {
  readonly amount: string;
  readonly unit: DelayUnit;
}

export interface ScriptTextsForm {
  readonly enabled: boolean;
  readonly delays: Readonly<Record<DelayKey, DelayText>>;
}

/** A stored delay in minutes when it falls on one exactly, in seconds otherwise; empty when unset. */
function delayTextOf(seconds: number | null): DelayText {
  if (seconds === null) return { amount: '', unit: 'minutes' };
  return seconds % 60 === 0
    ? { amount: String(seconds / 60), unit: 'minutes' }
    : { amount: String(seconds), unit: 'seconds' };
}

export function formOf(body: ScriptTextsBody): ScriptTextsForm {
  return {
    enabled: body.enabled,
    delays: {
      justAfterSeconds: delayTextOf(body.justAfterSeconds),
      unreadSeconds: delayTextOf(body.unreadSeconds),
      readNotBoughtSeconds: delayTextOf(body.readNotBoughtSeconds),
    },
  };
}

export const sameForms = (a: ScriptTextsForm, b: ScriptTextsForm): boolean =>
  a.enabled === b.enabled &&
  DELAY_FIELDS.every(
    ([key]) => a.delays[key].amount === b.delays[key].amount && a.delays[key].unit === b.delays[key].unit,
  );

const LIMITS = `entre ${String(SCRIPT_TEXT_DELAY_MIN_SECONDS)} s et ${String(SCRIPT_TEXT_DELAY_MAX_SECONDS / 3_600)} h`;

/**
 * What is saved, or why it cannot be, in his words: an empty delay never sends its message; a delay typed is a whole
 * number of seconds within the bounds. No value is suggested: he types them.
 */
export function bodyOf(
  form: ScriptTextsForm,
): { readonly body: ScriptTextsBody } | { readonly problem: string } {
  const seconds: Partial<Record<DelayKey, number | null>> = {};
  for (const [key, label] of DELAY_FIELDS) {
    const typed = form.delays[key].amount.trim();
    if (typed === '') {
      seconds[key] = null;
      continue;
    }
    if (!/^\d+$/u.test(typed)) return { problem: `${label} : un nombre entier, ${LIMITS}.` };
    const value = Number(typed) * SECONDS_PER_UNIT[form.delays[key].unit];
    if (value < SCRIPT_TEXT_DELAY_MIN_SECONDS || value > SCRIPT_TEXT_DELAY_MAX_SECONDS)
      return { problem: `${label} : ${LIMITS}.` };
    seconds[key] = value;
  }
  return {
    body: {
      enabled: form.enabled,
      justAfterSeconds: seconds.justAfterSeconds ?? null,
      unreadSeconds: seconds.unreadSeconds ?? null,
      readNotBoughtSeconds: seconds.readNotBoughtSeconds ?? null,
    },
  };
}
