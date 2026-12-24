import { DomainError } from '@impera/contracts';

export class EverydayForbidden extends DomainError {
  constructor() {
    super('everyday_subjects_forbidden', 'Tu n’as pas accès à cette créatrice');
  }
}

export class EverydaySubjectNotFound extends DomainError {
  constructor() {
    super('everyday_subject_not_found', 'Cette demande n’existe plus');
  }
}
