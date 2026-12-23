import { DomainError } from '@impera/contracts';

/** A brief is of a day already over: one to come would silence the mornings before it. */
export class MorningBriefDayInvalid extends DomainError {
  constructor() {
    super('morning_brief_day_unprocessable', 'Ce jour n’est pas encore passé');
  }
}
