import {
  ScriptStockActiveDaysSchema,
  ScriptStockFloorSchema,
  ScriptStockShareSchema,
  type ScriptCadence,
} from '@impera/contracts';

export type StockRule = Pick<ScriptCadence, 'stockFloor' | 'stockShare' | 'stockActiveDays'>;
export type StockKey = keyof StockRule;
export type StockTexts = Readonly<Record<StockKey, string>>;

export const stockTextsOf = (rule: StockRule): StockTexts => ({
  stockActiveDays: rule.stockActiveDays === null ? '' : String(rule.stockActiveDays),
  stockFloor: rule.stockFloor === null ? '' : String(rule.stockFloor),
  stockShare: rule.stockShare === null ? '' : String(rule.stockShare),
});

const SCHEMAS = {
  stockActiveDays: ScriptStockActiveDaysSchema,
  stockFloor: ScriptStockFloorSchema,
  stockShare: ScriptStockShareSchema,
} as const;

const TAKES: Readonly<Record<StockKey, string>> = {
  stockActiveDays: 'De 1 à 365 jours.',
  stockFloor: 'De 1 à 10 scripts.',
  stockShare: 'De 1 à 100 %.',
};

const HALF = 'Remplis les trois cases, ou aucune.';

/** The three numbers typed, or why they cannot be saved: all three make the rule, all empty turn it off. */
export function stockRuleOf(texts: StockTexts): { readonly rule: StockRule } | { readonly problem: string } {
  const keys = ['stockActiveDays', 'stockFloor', 'stockShare'] as const;
  const filled = keys.filter((key) => texts[key].trim() !== '');
  if (filled.length === 0) return { rule: { stockActiveDays: null, stockFloor: null, stockShare: null } };
  const values: Record<StockKey, number | null> = {
    stockActiveDays: null,
    stockFloor: null,
    stockShare: null,
  };
  for (const key of filled) {
    const text = texts[key].trim();
    const read = SCHEMAS[key].safeParse(/^\d+$/u.test(text) ? Number(text) : Number.NaN);
    if (!read.success) return { problem: TAKES[key] };
    values[key] = read.data;
  }
  return filled.length === keys.length ? { rule: values } : { problem: HALF };
}

const plural = (count: number, one: string, many: string): string =>
  `${String(count)} ${count > 1 ? many : one}`;

/** « 5 acheteurs sur 12 ont presque tout vu »: where her stock stands, as the hourly count last read it. */
export function stockLine(cadence: Pick<ScriptCadence, 'stock'> & StockRule): {
  readonly text: string;
  readonly warn: boolean;
  readonly long?: boolean;
} {
  const { stock } = cadence;
  if (stock === null) return { text: 'Pas encore compté', warn: false };
  if (stock.playable === 0) return { text: 'Aucun script à proposer', warn: true };
  if (cadence.stockFloor === null || stock.active === 0)
    return { text: playableText(stock.playable), warn: false };
  return stock.short === 0
    ? { text: 'Assez pour chaque acheteur', warn: false }
    : {
        text: `${plural(stock.short, 'acheteur', 'acheteurs')} sur ${String(stock.active)} ${stock.short > 1 ? 'ont' : 'a'} presque tout vu`,
        warn: true,
        long: true,
      };
}

export const playableText = (count: number): string =>
  plural(count, 'script à proposer', 'scripts à proposer');
