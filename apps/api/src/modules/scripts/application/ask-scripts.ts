import { calendarDayAt, nextScriptDue, type CreatorId } from '@impera/contracts';

import { chooseStructure, scriptReason, stockAskDue } from '../domain/cadence';
import { disgustBlocks } from '../domain/disgusts';
import type { CadenceStore, LimitsOf, QueuedStructure, ScriptRequests, StockOf } from '../domain/ports';

export interface AskScriptsDeps {
  readonly cadences: CadenceStore;
  readonly requests: ScriptRequests;
  readonly limitsOf: LimitsOf;
  /** Her stock (ADR 0128 § C). Absent: the stock is not counted and asks nothing (a test of the calendar alone). */
  readonly stockOf?: StockOf;
  /** Told each creator whose run failed, with its cause, for the job's log: the count alone says nothing of why. */
  readonly onFailure?: (creatorId: CreatorId, error: unknown) => void;
}

/** What one run did, for the job's log line: counts only, never a name. */
export interface AskScriptsRun {
  readonly asked: number;
  /** Due, and nothing asked: no persona, nothing in her queue, or every structure touching her limits. */
  readonly warned: number;
  readonly failed: number;
}

type CreatorOutcome = 'asked' | 'warned' | 'not_due';

/**
 * `scripts.ask_scripts` (SC-02, ADR 0056 § 2), each hour: for each creator whose next script is due within the lead
 * (`nextScriptDue`, her own day), the first structure of her queue that touches none of her active persona's limits is
 * frozen and asked of her, then leaves her queue. Each step is replayable: the request is one per due day, a structure
 * already asked still in her queue (a run cut between the two) leaves it at the next run. One creator failing does not
 * stop the others: the next hour takes her again. Not due, her next script is asked now, origin `stock`, when her stock
 * says so (ADR 0128 § 16): never while another script asked of her waits, nor before the last one was due.
 */
export async function askScripts(deps: AskScriptsDeps, now: Date): Promise<AskScriptsRun> {
  let asked = 0;
  let warned = 0;
  let failed = 0;
  for (const creator of await deps.cadences.creators()) {
    try {
      const outcome = await askOne(deps, creator.id, calendarDayAt(now, creator.timeZone), now);
      if (outcome === 'asked') asked += 1;
      if (outcome === 'warned') warned += 1;
    } catch (error) {
      failed += 1;
      deps.onFailure?.(creator.id, error);
    }
  }
  return { asked, warned, failed };
}

async function askOne(
  deps: AskScriptsDeps,
  creatorId: CreatorId,
  today: string,
  now: Date,
): Promise<CreatorOutcome> {
  const { cadences, requests } = deps;
  const last = await requests.last(creatorId);
  const lastStructure = last === null ? null : await cadences.usable(creatorId, last.structureId);
  // A run cut after the request and before the queue: the structure asked leaves it now.
  if (last !== null && lastStructure !== null)
    await cadences.dequeue(creatorId, lastStructure.structureId, last.askedAt);
  const { days, stockFloor, stockShare, stockActiveDays } = await cadences.settings(creatorId);
  // Counted each hour, due or not: her screen shows the stock of the day (§ 17).
  const stockWants = await stockAsks(
    deps,
    creatorId,
    { floor: stockFloor, share: stockShare, activeDays: stockActiveDays },
    now,
  );
  const due = nextScriptDue(last?.dueOn ?? null, days, today);
  if (due !== null) return askNext(deps, creatorId, { due, origin: 'cadence', lastStructure }, now);
  if (!stockWants) return 'not_due';
  // Never two at once, and never before the last one asked was due: she has had the time to drop it (§ 16).
  if (last !== null && last.dueOn > today) return 'not_due';
  if (await requests.awaiting(creatorId)) return 'not_due';
  const stockDue = nextScriptDue(null, days, today);
  if (stockDue === null) return 'not_due';
  return askNext(deps, creatorId, { due: stockDue, origin: 'stock', lastStructure }, now);
}

/** Counts her stock and keeps what it found for her screen; whether it asks her next script now. */
async function stockAsks(
  deps: AskScriptsDeps,
  creatorId: CreatorId,
  settings: {
    readonly floor: number | null;
    readonly share: number | null;
    readonly activeDays: number | null;
  },
  now: Date,
): Promise<boolean> {
  if (deps.stockOf === undefined) return false;
  // A stock that could not be read asks nothing and never stops her calendar.
  // No floor or no days typed: nobody is short, the stock is still counted for her screen and « no playable script ».
  const stock = await deps
    .stockOf(creatorId, { floor: settings.floor ?? 0, activeDays: settings.activeDays }, now)
    .catch(() => null);
  if (stock === null) return false;
  await deps.cadences.recordStock(creatorId, stock, now);
  return stockAskDue(stock, settings.share);
}

/** The first structure of her queue clear of her limits, frozen and asked of her, then out of her queue. */
async function askNext(
  deps: AskScriptsDeps,
  creatorId: CreatorId,
  ask: {
    readonly due: string;
    readonly origin: 'cadence' | 'stock';
    readonly lastStructure: QueuedStructure | null;
  },
  now: Date,
): Promise<CreatorOutcome> {
  const { cadences, requests } = deps;
  const limits = await deps.limitsOf(creatorId);
  const choice = chooseStructure(await cadences.queue(creatorId), ask.lastStructure, limits);
  if (choice.outcome !== 'asked' && choice.outcome !== 'reused') {
    await cadences.record(creatorId, choice.outcome, choice.skipped, now);
    return 'warned';
  }
  const version = await cadences.freeze(choice.structureId);
  // Archived meanwhile: the next run reads her queue again.
  if (version === null) return 'not_due';
  // Saved between the reading and the freezing: what is frozen is what is asked, so it is read again.
  const blocks = limits === null ? [] : disgustBlocks(version.segments, limits);
  if (blocks.length > 0) {
    await cadences.record(
      creatorId,
      'blocked',
      [...choice.skipped, { structureId: choice.structureId, name: version.name, blocks }],
      now,
    );
    return 'warned';
  }
  await requests.ask({
    creatorId,
    dueOn: ask.due,
    reason: scriptReason(version.name),
    structureId: choice.structureId,
    structureVersionId: version.id,
    ...(ask.origin === 'stock' ? { origin: 'stock' } : {}),
  });
  if (choice.outcome === 'asked') await cadences.dequeue(creatorId, choice.structureId, null);
  await cadences.record(creatorId, choice.outcome, choice.skipped, now);
  return 'asked';
}
