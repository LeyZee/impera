import {
  LYAH_PILLARS,
  type CreatorId,
  type DashboardTone,
  type LyahPillar,
  type LyahPillarKey,
  type LyahToday,
  type UserId,
} from '@impera/contracts';

import { usdToEurMinor, type UsdRate } from './fan-ranking';

/**
 * The hour a night of Lyah starts, in the agency's zone: she works the evening and the night, and a day cut at
 * midnight would split her work in two (maquette v3 du moniteur, 06/12/2026). A display convention of the card, not a
 * number of the method.
 */
const LYAH_NIGHT_STARTS_AT_HOUR = 18;

const HOUR_MS = 3_600_000;

/** What one creator's tenant gives over the window. */
export interface LyahCreatorFacts {
  /** Conversations where the AI sent at least one message. */
  readonly conversations: number;
  /** What the platform's register gives the agent's account, refunds off, by currency, in cents. */
  readonly salesEurMinor: number;
  readonly salesUsdMinor: number;
  /** The sales behind those cents, one refunded in full left out. */
  readonly sales: number;
  /** Fans whose last message waits for an answer for more than 30 minutes, nothing under way (the Dashboard's net). */
  readonly fansWaiting: number;
  /** Her AI calls' exact cost, every purpose, in millionths of a dollar. */
  readonly aiCostMicroUsd: number;
}

export interface LyahTodayReader {
  /** `undefined` when the reader's team scope does not read her (a scope of one's own). */
  read(input: {
    readonly creatorId: CreatorId;
    readonly userId: UserId;
    readonly from: Date;
    readonly to: Date;
  }): Promise<LyahCreatorFacts | undefined>;
}

/**
 * The night read at `now`: from the latest start of a night, at or before `now`, to `now`. At 14:00 it is still the
 * night that began yesterday at 18:00: the card keeps its last night until the next one starts. `startOfLocalDay` is
 * the budget's own midnight (clock changes included).
 */
export function lyahNight(
  now: Date,
  timeZone: string,
  startOfLocalDay: (at: Date, zone: string) => Date,
): { readonly from: Date; readonly to: Date } {
  const shifted = new Date(now.getTime() - LYAH_NIGHT_STARTS_AT_HOUR * HOUR_MS);
  const from = new Date(startOfLocalDay(shifted, timeZone).getTime() + LYAH_NIGHT_STARTS_AT_HOUR * HOUR_MS);
  return { from, to: now };
}

const GRAVITY: Readonly<Record<DashboardTone, number>> = { ok: 0, warn: 1, bad: 2 };

/** Whole euros from 10 € up; cents below, so a small night's AI never reads « 0 € ». */
const euros = (minor: number): string =>
  (minor / 100).toLocaleString('fr-FR', {
    style: 'currency',
    currency: 'EUR',
    minimumFractionDigits: minor < 1_000 ? 2 : 0,
    maximumFractionDigits: minor < 1_000 ? 2 : 0,
  });

function budgetTone(state: 'ok' | 'alert' | 'reached'): DashboardTone {
  if (state === 'reached') return 'bad';
  return state === 'alert' ? 'warn' : 'ok';
}

/**
 * The card from every creator's facts. The lights the server reads today: `responds` (fans waiting for her), `sells`
 * (what she sold, a figure without a verdict) and `profitable` (euros of sales for one euro of AI, its state the daily
 * cap's). `pleases` and `safe` come once their measures exist (fans gone after her message, doubts and guards).
 */
export function lyahToday(input: {
  readonly now: Date;
  readonly window: { readonly from: Date; readonly to: Date };
  readonly creators: readonly LyahCreatorFacts[];
  readonly usdRate: UsdRate | null;
  /** Dollars for one euro, the budget's rate: the AI's cost is counted the way the cap counts it. */
  readonly usdPerEur: number;
  readonly budgetState: 'ok' | 'alert' | 'reached';
  /** The words for the window in the sentence: « cette nuit » for the card, « ces 7 nuits » on Lyah › Aperçu. */
  readonly span?: string;
}): LyahToday {
  const span = input.span ?? 'cette nuit';
  const sum = (pick: (one: LyahCreatorFacts) => number): number =>
    input.creators.reduce((total, one) => total + pick(one), 0);
  const usdMinor = sum((one) => one.salesUsdMinor);
  const salesMinor =
    sum((one) => one.salesEurMinor) +
    (input.usdRate === null || usdMinor === 0 ? 0 : usdToEurMinor(usdMinor, input.usdRate.rateMicros));
  // Millionths of a dollar to cents of a dollar (÷ 10 000), then to cents of a euro at the budget's rate.
  const aiCostMinor = Math.round(sum((one) => one.aiCostMicroUsd) / 10_000 / input.usdPerEur);
  const salesPerAiEuro = aiCostMinor === 0 ? null : Math.round((salesMinor / aiCostMinor) * 10) / 10;
  const fansWaiting = sum((one) => one.fansWaiting);
  const conversations = sum((one) => one.conversations);

  const read: Partial<Record<LyahPillarKey, LyahPillar>> = {
    responds: {
      key: 'responds',
      available: true,
      state: fansWaiting > 0 ? 'warn' : 'ok',
      value: fansWaiting,
    },
  };
  // Green means measured and good: with nothing written nor sold over the window, there is nothing to judge.
  if (conversations > 0 || salesMinor > 0) {
    read.sells = { key: 'sells', available: true, state: 'ok', value: salesMinor };
  }
  // A ratio needs a spend; the cap still speaks without one once it warns or cuts.
  if (salesPerAiEuro !== null || input.budgetState !== 'ok') {
    read.profitable = {
      key: 'profitable',
      available: true,
      state: budgetTone(input.budgetState),
      value: salesPerAiEuro,
    };
  }
  const pillars = LYAH_PILLARS.map((key): LyahPillar => read[key] ?? { key, available: false });
  const state = pillars.reduce<DashboardTone>(
    (worst, one) => (one.available && GRAVITY[one.state] > GRAVITY[worst] ? one.state : worst),
    'ok',
  );

  let headline: string;
  if (input.budgetState === 'reached') {
    headline = 'Lyah est coupée : le plafond IA du jour est atteint, les chatteurs prennent le relais.';
  } else if (fansWaiting > 0) {
    headline =
      fansWaiting === 1
        ? '1 fan attend une réponse de Lyah depuis plus de 30 minutes.'
        : `${String(fansWaiting)} fans attendent une réponse de Lyah depuis plus de 30 minutes.`;
  } else if (input.budgetState === 'alert') {
    headline = 'Le plafond IA du jour approche : Lyah peut être coupée avant la fin de la nuit.';
  } else if (conversations === 0) {
    headline = `Lyah n’a encore écrit à personne ${span}.`;
  } else {
    headline = `Lyah va bien : ${euros(salesMinor)} vendus ${span} pour ${euros(aiCostMinor)} d’IA.`;
  }

  return {
    readAt: input.now.toISOString(),
    window: { from: input.window.from.toISOString(), to: input.window.to.toISOString() },
    state,
    headline,
    conversations,
    salesMinor,
    sales: sum((one) => one.sales),
    aiCostMinor,
    salesPerAiEuro,
    pillars,
  };
}
