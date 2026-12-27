import { DomainError } from '@impera/contracts';

/** A brief is of a day already over: one to come would silence the mornings before it. */
export class MorningBriefDayInvalid extends DomainError {
  constructor() {
    super('morning_brief_day_unprocessable', 'Ce jour n’est pas encore passé');
  }
}

/** An account of a creator that is linked to none: there is no morning of hers to read. */
export class CreatorMorningForbidden extends DomainError {
  constructor() {
    super('creator_forbidden', 'Ce compte n’est lié à aucune créatrice');
  }
}
