import { BurnedFansSettingSchema, type BurnedFansSetting } from '@impera/contracts';

export type BurnKey = keyof BurnedFansSetting;

/** The four numbers of the rule (ADR 0186), in the words of the definition he validated on 27/11, with their unit. */
export const BURN_FIELDS: readonly (readonly [BurnKey, string, string])[] = [
  ['silenceDays', 'Perdu après un silence de', 'jours'],
  ['acquiredMinMessages', 'Acquis s’il a écrit au moins', 'messages'],
  ['acquiredMinDays', 'sur au moins', 'jours différents'],
  ['attributionHours', 'Attribué à qui a écrit dans les', 'heures autour'],
];

export type BurnTexts = Readonly<Record<BurnKey, string>>;

const EMPTY: BurnTexts = {
  silenceDays: '',
  acquiredMinMessages: '',
  acquiredMinDays: '',
  attributionHours: '',
};

export const burnTextsOf = (setting: BurnedFansSetting | null): BurnTexts =>
  setting === null
    ? EMPTY
    : {
        silenceDays: String(setting.silenceDays),
        acquiredMinMessages: String(setting.acquiredMinMessages),
        acquiredMinDays: String(setting.acquiredMinDays),
        attributionHours: String(setting.attributionHours),
      };

const whole = (text: string): number => (/^\d+$/u.test(text.trim()) ? Number(text.trim()) : Number.NaN);

/** The rule typed, or why it cannot be saved, in his words. */
export function burnSettingOf(
  texts: BurnTexts,
): { readonly setting: BurnedFansSetting } | { readonly problem: string } {
  const parsed = BurnedFansSettingSchema.safeParse({
    silenceDays: whole(texts.silenceDays),
    acquiredMinMessages: whole(texts.acquiredMinMessages),
    acquiredMinDays: whole(texts.acquiredMinDays),
    attributionHours: whole(texts.attributionHours),
  });
  if (!parsed.success)
    return {
      problem:
        'Un nombre entier par case : de 1 à 90 jours de silence, 1 à 1 000 messages, 1 à 90 jours, 1 à 168 heures.',
    };
  return { setting: parsed.data };
}
