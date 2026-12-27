import { DomainError } from '@impera/contracts';

export class QuestionNotFound extends DomainError {
  constructor() {
    super('creator_question_not_found', 'Question introuvable');
  }
}

/** Neither her owner nor whoever may do this gesture. */
export class QuestionsForbidden extends DomainError {
  constructor(message = 'Réservé au propriétaire') {
    super('creator_question_forbidden', message);
  }
}

/** On her list of routed creators, but not on shift now: as for her chatter sheet (ADR 0153). */
export class QuestionsOffShift extends DomainError {
  constructor() {
    super('creator_question_shift_forbidden', 'Ses réponses s’ouvrent pendant ton shift');
  }
}

/** The owner typed no daily maximum: nobody asks her anything yet. */
export class QuestionsNotOpen extends DomainError {
  constructor() {
    super('creator_questions_closed_conflict', 'L’agence n’a pas encore ouvert les questions');
  }
}

/** She said she would rather not: the subject is never asked again. */
export class SubjectClosed extends DomainError {
  constructor() {
    super('creator_question_subject_conflict', 'Elle n’en parle pas');
  }
}

/** Taken back, closed or settled meanwhile: the gesture no longer applies. */
export class QuestionMoved extends DomainError {
  constructor() {
    super('creator_question_moved_conflict', 'Cette question a changé entre-temps');
  }
}

/** A `creator` session whose account is not linked to exactly one creator. */
export class CreatorAccountForbidden extends DomainError {
  constructor() {
    super('creator_forbidden', 'Ce compte n’est lié à aucune créatrice');
  }
}

/** She is not one of the creators the member works with. */
export class CreatorNotFollowed extends DomainError {
  constructor() {
    super('creator_forbidden', 'Tu ne travailles pas avec cette créatrice');
  }
}
