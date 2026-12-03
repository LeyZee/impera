import {
  CREATOR_WEEK_NOT_FOUND,
  CREATOR_WEEK_PLAN_UNPROCESSABLE,
  CREATOR_WEEK_VALIDATED_CONFLICT,
  DAY_ITEM_LATE_UNPROCESSABLE,
  DomainError,
  WEEK_ADJUSTMENT_UNPROCESSABLE,
} from '@impera/contracts';

/** No week computed for her yet, or a week of a creator out of the member's reach. */
export class CreatorWeekNotFound extends DomainError {
  constructor() {
    super(CREATOR_WEEK_NOT_FOUND, 'Aucune semaine n’est encore préparée pour elle');
  }
}

/** Another plan on a week already validated: it is in her agenda. */
export class CreatorWeekValidated extends DomainError {
  constructor() {
    super(CREATOR_WEEK_VALIDATED_CONFLICT, 'Cette semaine est déjà validée et partie chez elle');
  }
}

/** A shooting day outside the week. */
export class CreatorWeekPlanInvalid extends DomainError {
  constructor() {
    super(CREATOR_WEEK_PLAN_UNPROCESSABLE, 'Chaque jour de tournage doit tomber dans la semaine');
  }
}

/** Only the owner validates her week (ADR 0140 § 13); an active manager reads it; a chatter neither. */
export class CreatorWeekForbidden extends DomainError {
  constructor(gesture: 'read' | 'validate') {
    super(
      'creator_week_forbidden',
      gesture === 'read'
        ? 'Sa semaine se lit par le propriétaire et les managers'
        : 'Seul le propriétaire valide la semaine',
    );
  }
}

/** A line of her day ticked on a day other than today or yesterday, in her zone. */
export class DayItemLate extends DomainError {
  constructor() {
    super(DAY_ITEM_LATE_UNPROCESSABLE, 'Ta journée se coche le jour même ou le lendemain');
  }
}

/** A week of her to-do names her Monday; any other day is refused. */
export class WeekAdjustmentInvalid extends DomainError {
  constructor() {
    super(WEEK_ADJUSTMENT_UNPROCESSABLE, 'Une semaine se nomme par son lundi');
  }
}
