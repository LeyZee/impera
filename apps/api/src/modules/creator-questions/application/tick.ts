import type { CreatorId } from '@impera/contracts';

import { lateKey, lateNotice, roundKey } from '../domain/notice';
import type { Notify, QuestionPhones, QuestionRounds, RingMoment } from '../domain/ports';

export interface TickDeps {
  readonly rounds: QuestionRounds;
  readonly phones: QuestionPhones;
  /** `null` while push is off: what is late is still marked, so nothing old rings the day it comes on. */
  readonly notify: Notify | null;
  /** `null` with it. */
  readonly ringMoment: RingMoment | null;
  readonly creators: () => Promise<readonly CreatorId[]>;
}

/**
 * One run: her phone once at each of her moments when something new waits, the agency's once when a question drags. A
 * creator that fails never keeps the others from being asked; the run then fails at the end, so that it is seen.
 */
export async function tick(deps: TickDeps, now: Date): Promise<{ rang: number; late: number }> {
  let rang = 0;
  let late = 0;
  const failures: unknown[] = [];
  for (const creatorId of await deps.creators()) {
    try {
      const round = await deps.rounds.of(creatorId, now);
      if (round.ring !== null && deps.ringMoment !== null) {
        const { moment, questions } = round.ring;
        const phones = await deps.phones.hers(creatorId);
        if (await deps.ringMoment({ creatorId, key: roundKey(creatorId, moment), questions, phones }, now))
          rang += 1;
      }
      const [first] = round.late;
      if (first !== undefined) {
        if (deps.notify !== null) {
          const { creatorName, phones } = await deps.phones.agency(creatorId);
          const message = lateNotice(creatorId, creatorName, round.late.length);
          for (const phone of phones)
            await deps.notify({ ...phone, reason: 'team', objectKey: lateKey(first), message }, now);
        }
        // Marked once told: a run that fails in between tells it again, under the same key.
        await deps.rounds.toldLate(creatorId, round.late, now);
        late += round.late.length;
      }
    } catch (error) {
      failures.push(error);
    }
  }
  if (failures.length > 0) throw new AggregateError(failures, 'creator-questions: some creators failed');
  return { rang, late };
}
