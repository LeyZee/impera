import { DomainError, INBOX_SNOOZE_MAX_DAYS, INBOX_SNOOZE_UNPROCESSABLE } from '@impera/contracts';

/** A « Plus tard » in the past, or further than the limit. */
export class SnoozeRefused extends DomainError {
  constructor(reason: 'past' | 'too_far') {
    super(
      INBOX_SNOOZE_UNPROCESSABLE,
      reason === 'past'
        ? 'Choisis un moment à venir'
        : `Plus tard, c’est ${String(INBOX_SNOOZE_MAX_DAYS)} jours au plus`,
    );
  }
}
