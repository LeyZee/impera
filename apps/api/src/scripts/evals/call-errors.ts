import type { LlmCallRecord } from '@impera/llm';

/** A provider's message, cut short, with anything that looks like a key or a token masked: it goes to a CI log. */
function cleanMessage(message: string): string {
  const masked = message
    .replace(/[A-Za-z0-9_-]{24,}/gu, '…')
    .replace(/\s+/gu, ' ')
    .trim();
  return masked.length > 160 ? `${masked.slice(0, 159)}…` : masked;
}

/**
 * The calls that failed in a run, grouped by model and outcome, each with its count and the provider's first message:
 * a key out of credit or revoked reads in one line (passe avant fusion du 10/12/2026 : « xai error » 57 fois, sans
 * savoir pourquoi). Successful calls and a cap that refused a call without calling are left out.
 */
export function callErrorLines(records: readonly LlmCallRecord[]): string[] {
  const groups = new Map<string, { count: number; message?: string }>();
  for (const record of records) {
    if (record.outcome === 'ok' || record.outcome === 'missing_key') continue;
    const key = `${record.provider}/${record.model} ${record.outcome}`;
    const group = groups.get(key) ?? { count: 0 };
    group.count += 1;
    if (group.message === undefined && record.errorMessage !== undefined && record.errorMessage !== '')
      group.message = cleanMessage(record.errorMessage);
    groups.set(key, group);
  }
  return [...groups].map(
    ([key, { count, message }]) => `${key} ×${String(count)}${message === undefined ? '' : ` : ${message}`}`,
  );
}
