import type { CreatorId, FanId, JobPayload, PlatformAccountId } from '@impera/contracts';

import { SendRefused } from '../../conversations';
import { agencyNoteBlock, type NoteSlotValue } from '../domain/agency-note';
import { ConnectorFailed, ConnectorUnavailable } from '../domain/errors';
import type { AccountStore, JobLogger } from '../domain/ports';

import type { ConnectorWrites } from './outbound-sender';

/** What the job reads of the fan (the `fans` module, through the composition root): who he is, his card's values. */
export interface FanNoteSource {
  read(
    creatorId: CreatorId,
    fanId: FanId,
  ): Promise<{
    readonly platformAccountId: PlatformAccountId;
    readonly platformFanId: string;
    /** His card's values he said or a chatter noted (ADR 0117 § 4); never a guess, never a disputed age. */
    readonly values: readonly NoteSlotValue[];
  } | null>;
}

export interface FanNoteDeps {
  readonly accounts: Pick<AccountStore, 'get'>;
  readonly fans: FanNoteSource;
  readonly writes: Pick<ConnectorWrites, 'writeFanNote'>;
}

/**
 * `connector.sync_fan_note` (ADR 0117, lot a en petit, 10/12/2026): his card's values written into the empty canvas
 * lines of his client note on the platform, through the write guard. A line that already holds a value is never
 * touched, whoever wrote it. Nothing of the note nor of the values is logged: the slots only. A closed guard, a lapsed
 * session or a platform without the capability is a skip, never a failure.
 */
export function createFanNoteJob(deps: FanNoteDeps) {
  return async (payload: JobPayload<'connector.sync_fan_note'>, logger: JobLogger): Promise<void> => {
    const skip = (reason: string) => {
      logger.info({ fanId: payload.fanId, reason }, 'fan note: skipped');
    };
    const fan = await deps.fans.read(payload.creatorId, payload.fanId);
    if (fan === null) {
      skip('unknown fan');
      return;
    }
    const block = agencyNoteBlock(fan.values);
    if (block === '') {
      skip('nothing known');
      return;
    }
    const account = await deps.accounts.get(payload.creatorId, fan.platformAccountId);
    if (account === null) {
      skip('unknown account');
      return;
    }
    if (account.sessionState !== 'valid' && account.sessionState !== 'warning') {
      skip(`session ${account.sessionState}`);
      return;
    }
    if (!account.config.writes) {
      skip('writes off');
      return;
    }
    try {
      await deps.writes.writeFanNote(
        { creatorId: account.creatorId, platformAccountId: account.id, platformFanId: fan.platformFanId },
        block,
        `fan-note:${payload.fanId}:${payload.correlationId}`,
      );
    } catch (error) {
      if (error instanceof SendRefused) {
        skip(error.code);
        return;
      }
      if (error instanceof ConnectorUnavailable) {
        skip('not supported');
        return;
      }
      // His conversation is no longer on the platform: nothing to fill, and a retry would not find it either.
      if (error instanceof ConnectorFailed && error.code === 'connector_not_found') {
        skip('not found');
        return;
      }
      throw error;
    }
    // ADR 0117 § 1: which lines were offered, never their value nor the note.
    logger.info({ fanId: payload.fanId, slots: fan.values.map((value) => value.slot) }, 'fan note: written');
  };
}
