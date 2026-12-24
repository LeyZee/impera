import { DomainError } from '@impera/contracts';

/** Not the owner, nor an active manager who has her on his list: refused. */
export class ArrivalForbidden extends DomainError {
  constructor() {
    super('creator_forbidden', 'Créatrice hors de ton périmètre');
  }
}
