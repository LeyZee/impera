import {
  DomainError,
  type CreatorId,
  type CurrentUser,
  type TicketErrorCode,
  type TicketHit,
} from '@impera/contracts';

const code = (name: TicketErrorCode): TicketErrorCode => name;

export class TicketNotFound extends DomainError {
  constructor() {
    super(code('ticket_not_found'), 'Demande introuvable');
  }
}

export class TicketSlotGone extends DomainError {
  constructor() {
    super(code('ticket_slot_conflict'), 'Ce créneau vient d’être pris, choisis-en un autre');
  }
}

/** Her next moment comes once the cam is over: said to him, never sent to her in vain. */
export class TicketReadTooLate extends DomainError {
  constructor() {
    super(code('ticket_late_conflict'), 'Elle la lirait après l’heure, choisis un autre créneau');
  }
}

export class TicketTouchesLimits extends DomainError {
  constructor(hits: readonly TicketHit[]) {
    super(code('ticket_limit_conflict'), 'Une case touche à ses limites', { details: { hits } });
  }
}

export class TicketDeclined extends DomainError {
  constructor() {
    super(code('ticket_declined_conflict'), 'Elle ne le fait pas');
  }
}

export class TicketAlreadyWaiting extends DomainError {
  constructor() {
    super(code('ticket_waiting_conflict'), 'Une demande de ce fan attend déjà sa réponse');
  }
}

export class TicketMoved extends DomainError {
  constructor() {
    super(code('ticket_moved_conflict'), 'Cette demande a changé entre-temps');
  }
}

/** Nobody writes to this fan any more: nothing is asked for him. */
export class TicketFanPaused extends DomainError {
  constructor() {
    super(code('ticket_fan_conflict'), 'On n’écrit plus à ce fan');
  }
}

/** Who asks for a fan: exactly who reads her chatter sheet (ADR 0153), checked at every gesture. */
export function assertAsksForFan(
  user: Pick<CurrentUser, 'role' | 'creatorIds' | 'shiftCreatorIds' | 'routedCreatorIds'>,
  creatorId: CreatorId,
): void {
  if (
    user.role === 'owner' ||
    (user.role !== 'creator' &&
      (user.creatorIds.includes(creatorId) || user.shiftCreatorIds.includes(creatorId)))
  )
    return;
  if (user.role !== 'creator' && user.routedCreatorIds.includes(creatorId))
    throw new DomainError(code('ticket_shift_forbidden'), 'Ses demandes s’ouvrent pendant ton shift');
  throw new DomainError('creator_forbidden', 'Tu ne travailles pas avec cette créatrice');
}
