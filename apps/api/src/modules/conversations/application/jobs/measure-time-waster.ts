import type { CreatorId } from '@impera/contracts';

import type { Clock, JobLogger } from '../../domain/ports';
import { compareTimeWasterGroups, type TimeWasterMeasureRead } from '../../domain/time-waster-measure';

export interface MeasureTimeWasterDeps {
  readonly clock: Clock;
  readonly everyCreator: () => Promise<readonly CreatorId[]>;
  readonly read: (creatorId: CreatorId) => Promise<TimeWasterMeasureRead>;
  /** Writes `stoppedAt` once; `false` when it was already there. */
  readonly stop: (creatorId: CreatorId, at: Date) => Promise<boolean>;
}

/**
 * `conversation.measure_time_waster`, once a day (ADR 0135 § E 22): each creator whose time-waster rule has a measure
 * set is read against its control group; once both groups have the fans asked for and the treated lose more of them
 * than the control by more than the points allowed, her rule stops (everyone back to her usual rhythm) until the owner
 * saves it again. A creator who cannot be read does not stop the others.
 */
export function createMeasureTimeWasterJob(deps: MeasureTimeWasterDeps) {
  return async (logger: JobLogger): Promise<void> => {
    let failed = 0;
    let stopped = 0;
    for (const creatorId of await deps.everyCreator()) {
      try {
        const { setting, entries } = await deps.read(creatorId);
        if (setting?.measure === undefined || setting.stoppedAt !== undefined) continue;
        const now = deps.clock.now();
        const { stop } = compareTimeWasterGroups(entries, setting.measure, now);
        if (stop && (await deps.stop(creatorId, now))) {
          stopped += 1;
          logger.warn({ creatorId }, 'measure_time_waster: rule stopped, the treated lose more fans');
        }
      } catch (error) {
        failed += 1;
        logger.warn(
          { creatorId, err: error instanceof Error ? error.name : 'unknown' },
          'measure_time_waster: failed',
        );
      }
    }
    logger.info({ stopped, failed }, 'measure_time_waster: rules measured');
  };
}
