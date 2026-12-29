import { DomainError } from '@impera/contracts';

/** A release or a part that is not there, or not hers. */
export class ReleaseNotFound extends DomainError {
  constructor() {
    super('release_not_found', 'Cette sortie n’existe pas');
  }
}

/** Only the owner, or an active manager for the creators of his list, handles a release (ADR 0205 § 3). */
export class ReleaseForbidden extends DomainError {
  constructor() {
    super('release_forbidden', 'Cette sortie n’est pas dans ta liste');
  }
}

/** The part no longer stands where the gesture expects it: someone moved it in between. */
export class ReleasePartMoved extends DomainError {
  constructor() {
    super('release_part_conflict', 'Cette partie a changé entre-temps, relis la sortie');
  }
}

/** Impera is asking Reveal for it right now: its text and hour are held until it knows. */
export class ReleasePartBeingProgrammed extends DomainError {
  constructor() {
    super(
      'release_part_programming_conflict',
      'Impera est en train de la programmer dans Reveal, réessaie dans quelques minutes',
    );
  }
}

/** Without the post, the Mass DM announces nothing (ADR 0205 § 1). */
export class MassDmWithoutPost extends DomainError {
  constructor() {
    super('release_mass_dm_unprocessable', 'Sans post, le Mass DM n’a rien à annoncer');
  }
}

/** Nobody can say it is online, or not, before its hour. */
export class ReleasePartNotOutYet extends DomainError {
  constructor() {
    super('release_part_early_unprocessable', 'Son heure n’est pas encore passée');
  }
}

/** An hour already past, or a Mass DM that would leave before the post it announces. */
export class ReleaseHourRefused extends DomainError {
  constructor(message: string) {
    super('release_hour_unprocessable', message);
  }
}

/** A Mass DM already received is not taken back (ADR 0205 § 4): the code never promises it. */
export class MassDmAlreadySent extends DomainError {
  constructor() {
    super('release_mass_dm_sent_conflict', 'Ce message est déjà parti, il ne se rattrape plus');
  }
}

/** Its media is no longer there, or is not soft enough for a part anyone can see (ADR 0205 § 5). */
export class ReleaseMediaRefused extends DomainError {
  constructor(message: string) {
    super('release_media_unprocessable', message);
  }
}
