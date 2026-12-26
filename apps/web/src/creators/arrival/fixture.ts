import {
  CreatorIdSchema,
  type ArrivalRate,
  type ArrivalSlot,
  type ArrivalSlotView,
  type ArrivalText,
  type FanArrival,
  type WelcomeAtPlatform,
  type WelcomeSlot,
  type WelcomeStep,
} from '@impera/contracts';

/* Invented creator, texts and figures: no real data. */

export const NORA = CreatorIdSchema.parse('0192f3a0-0000-7000-8000-0000000000a1');

export const rateOf = (more: Partial<ArrivalRate> = {}): ArrivalRate => ({
  from: '2026-11-30',
  to: '2026-12-13',
  arrived: 200,
  official: true,
  wrote: 60,
  touched: 40,
  touchedAnswered: 30,
  silent: 100,
  wroteAfter: { openers: 12, welcome_1: 48, welcome_2: 0, welcome_3: 0 },
  ...more,
});

export const textOf = (slot: ArrivalSlot, more: Partial<ArrivalText> = {}): ArrivalText => ({
  id: '0192f3a0-0000-7000-8000-0000000000b1',
  slot,
  texts: ['Bienvenue toi'],
  media: 'none',
  mediaSeconds: null,
  mediaRefs: [],
  delaySeconds: null,
  at: '2026-12-14T11:00:00.000Z',
  ...more,
});

const SLOTS: readonly ArrivalSlot[] = ['profile', 'openers', 'welcome_1', 'welcome_2', 'welcome_3'];

export const arrivalOf = (
  slots: Partial<Record<ArrivalSlot, Partial<ArrivalSlotView>>> = {},
  more: Partial<FanArrival> = {},
): FanArrival => ({
  creatorId: NORA,
  hours: 48,
  rate: rateOf(),
  trial: null,
  slots: SLOTS.map((slot) => ({ slot, inPlace: null, toPaste: null, seen: null, ...slots[slot] })),
  ...more,
});

export const stepOf = (slot: WelcomeSlot, text: string, more: Partial<WelcomeStep> = {}): WelcomeStep => ({
  slot,
  text,
  delaySeconds: 90,
  media: null,
  ...more,
});

/** Her welcome read at the platform: what it sends is what Impera holds, nothing waiting, unless said. */
export function welcomeOf(
  steps: readonly WelcomeStep[],
  more: Partial<WelcomeAtPlatform> = {},
): WelcomeAtPlatform {
  return {
    creatorId: NORA,
    access: 'ready',
    mayPut: true,
    current: [...steps],
    readAt: new Date().toISOString(),
    told: [...steps],
    changedThere: false,
    next: [...steps],
    problems: [],
    checking: false,
    refusal: null,
    cut: false,
    since: null,
    before: null,
    ...more,
  };
}
