import { DomainError, type CreatorId } from '@impera/contracts';

/** Error codes of the module (`TEAM_MEMBER_ERROR_CODES`, api.md § Erreurs): the suffix gives the HTTP status. */
export class MemberNotFound extends DomainError {
  constructor() {
    super('member_not_found', 'Membre introuvable');
  }
}

export class MemberConflict extends DomainError {
  constructor() {
    super('member_conflict', 'Un compte existe déjà avec cet e-mail');
  }
}

export class MemberLeftConflict extends DomainError {
  constructor() {
    super('member_left_conflict', 'Ce membre a quitté l’équipe : sa fiche ne change plus');
  }
}

export class CommissionPresetNotFound extends DomainError {
  constructor() {
    super('commission_preset_not_found', 'Préréglage de commission introuvable');
  }
}

export class CommissionPresetConflict extends DomainError {
  constructor() {
    super('commission_preset_conflict', 'Ce préréglage a déjà un taux qui commence ce jour-là');
  }
}

export class CommissionRateConflict extends DomainError {
  constructor() {
    super('commission_rate_conflict', 'Ce membre a déjà un taux qui commence ce jour-là');
  }
}

export class CommissionDateInvalid extends DomainError {
  constructor() {
    super('commission_date_invalid', 'Un taux commence aujourd’hui au plus tôt, jamais avant');
  }
}

/** A new rate starts a period (Charles, 28/10): no period is paid at two rates, nothing is computed again backwards. */
export class CommissionStartInvalid extends DomainError {
  constructor() {
    super(
      'commission_date_invalid',
      'Un nouveau taux commence le 1er ou le 16 d’un mois, aujourd’hui au plus tôt',
    );
  }
}

/** A change of role starts a period, like a rate (Charles, 28/10): no period is paid under two roles. */
export class RoleDateInvalid extends DomainError {
  constructor() {
    super(
      'role_date_invalid',
      'Un changement de rôle commence le 1er ou le 16 d’un mois, aujourd’hui au plus tôt',
    );
  }
}

export class RoleChangeConflict extends DomainError {
  constructor() {
    super('role_change_conflict', 'Ce membre a déjà un rôle qui commence ce jour-là');
  }
}

export class TeamShareInvalid extends DomainError {
  constructor() {
    super('team_share_invalid', 'Seul un manager a une part du net de l’équipe');
  }
}

export class CreatorNotFound extends DomainError {
  constructor(missing: readonly CreatorId[]) {
    super('creator_not_found', 'Créatrice introuvable', { details: { missing } });
  }
}

/**
 * The notes and the presets are read by the owner and the active managers (ADR 0024): a chatter, or a manager who is
 * not `active`, is refused rather than shown an empty list. Same code as the role guard of `auth.ts`.
 */
export class TeamScopeForbidden extends DomainError {
  constructor() {
    super('role_forbidden', 'Réservé au propriétaire et aux managers actifs');
  }
}

/** The notes about a member are never his to read or write (ADR 0024), whatever his scope. */
export class OwnNotesForbidden extends DomainError {
  constructor() {
    super('role_forbidden', 'Les notes sur toi ne te sont pas lisibles');
  }
}

/** Members, rates and presets are written by the owner only. */
export class OwnerOnly extends DomainError {
  constructor() {
    super('role_forbidden', 'Réservé au propriétaire');
  }
}

/** Which bound of an invitation an active manager went past (ADR 0076 § 3). */
export type InviteBound = 'role' | 'rate' | 'creators';

const INVITE_BOUND_TEXT: Readonly<Record<InviteBound, string>> = {
  role: 'Un manager invite un chatteur, jamais un manager',
  rate: 'Un manager choisit un barème du propriétaire, sans part du net de l’équipe',
  creators: 'Un manager ne donne que des créatrices de sa liste',
};

/**
 * An active manager invites a chatter at a preset of the owner's, with creators of his own list (ADR 0076 § 3): the
 * rest stays the owner's. Same code as the role guard, the bound in `details`.
 */
export class InviteOutOfBounds extends DomainError {
  constructor(bound: InviteBound) {
    super('role_forbidden', INVITE_BOUND_TEXT[bound], { details: { bound } });
  }
}

/** The platform account is already linked to another member: inviting it again would give him its sales. */
export class PlatformAccountLinked extends DomainError {
  constructor() {
    super('member_conflict', 'Ce compte de la plateforme est déjà relié à un autre membre');
  }
}

/**
 * A status never shuts an owner out (ADR 0096 § 2): the member who became the second owner keeps his record, and the
 * only way to take his access back is the removal with its notice, in Réglages › Sécurité.
 */
export class OwnerProtected extends DomainError {
  constructor() {
    super(
      'owner_protected_conflict',
      'Ce membre est propriétaire : son retrait se demande dans Réglages › Sécurité, avec un préavis de 72 h',
    );
  }
}

/** Unknown, withdrawn, or not addressed to the reader (EQ-12): the same answer for each, nothing to guess from it. */
export class AnnouncementNotFound extends DomainError {
  constructor() {
    super('announcement_not_found', 'Annonce introuvable');
  }
}

/** An active manager writes to the whole team or to the members of a creator of his own list (EQ-12). */
export class AnnouncementCreatorForbidden extends DomainError {
  constructor() {
    super('announcement_creator_forbidden', 'Tu n’écris qu’aux membres des créatrices de ta liste');
  }
}

/** Withdrawn by the owner or by its author alone (EQ-12). */
export class AnnouncementWithdrawForbidden extends DomainError {
  constructor() {
    super('announcement_withdraw_forbidden', 'Seuls son auteur et le propriétaire retirent une annonce');
  }
}

/** « Mon bilan » is a team member's: the owner and a creator have none (ADR 0170 § 12). */
export class ReviewMemberForbidden extends DomainError {
  constructor() {
    super('review_member_forbidden', 'Le bilan est celui d’un membre de l’équipe');
  }
}

/** A remark that is not his, or that does not exist: the same answer (ADR 0170 § 14). */
export class ReviewRemarkNotFound extends DomainError {
  constructor() {
    super('review_remark_not_found', 'Remarque introuvable');
  }
}

/** Only the owner or a manager of the creator settles a contest, never his own (ADR 0170 § 14). */
export class ReviewRulingForbidden extends DomainError {
  constructor() {
    super(
      'review_ruling_forbidden',
      'Seul le propriétaire ou un manager tranche, jamais sa propre contestation',
    );
  }
}

/** The owner's queue of remarks and his faults (ADR 0170 § 46): his alone. */
export class ReviewQueueForbidden extends DomainError {
  constructor() {
    super('review_queue_forbidden', 'Réservé au propriétaire');
  }
}

/** A fault is sent once its level and its words are entered (ADR 0170 § 28). */
export class ReviewFaultUnsaved extends DomainError {
  constructor() {
    super('review_fault_unsaved_conflict', 'Donne d’abord un niveau et un nom à cette faute');
  }
}

/** ADR 0166 § 1: one departure waiting per member, and only a waiting one is cancelled. */
export class MemberDepartureConflict extends DomainError {
  constructor(message = 'Ce membre a déjà un départ prévu') {
    super('member_departure_conflict', message);
  }
}

export class MemberDepartureDateInvalid extends DomainError {
  constructor(maxDays: number) {
    super(
      'member_departure_date_invalid',
      `L’heure de fin est maintenant ou plus tard, dans les ${String(maxDays)} jours`,
    );
  }
}

/** « Mon bilan » of a shift that is not his, or that does not exist: the same answer (ADR 0170 § 12). */
export class ReviewShiftNotFound extends DomainError {
  constructor() {
    super('review_shift_not_found', 'Shift introuvable');
  }
}

export class MemberDepartureNotFound extends DomainError {
  constructor() {
    super('member_departure_not_found', 'Départ introuvable');
  }
}

/** A sample that does not exist, is not pending any more, or is not the owner's: the same answer (ADR 0170 § 33). */
export class SampleNotFound extends DomainError {
  constructor() {
    super('sample_not_found', 'Échantillon introuvable ou déjà validé');
  }
}

/** A point outside the sample asked (ADR 0170 § 33). */
export class SamplePointNotFound extends DomainError {
  constructor() {
    super('sample_point_not_found', 'Point introuvable dans cet échantillon');
  }
}

/** « Mon bilan » of a period that is not his, or that does not exist: the same answer (ADR 0170 § 45). */
export class PeriodReviewNotFound extends DomainError {
  constructor() {
    super('period_review_not_found', 'Bilan introuvable');
  }
}

/** Scores that do not answer each question of the review exactly once. */
export class PeriodReviewAnswersInvalid extends DomainError {
  constructor() {
    super('period_review_answers_invalid', 'Donne une note à chaque question, une seule fois');
  }
}

/** Scores already given: the self-assessment is done once, before the review. */
export class PeriodReviewAnswersConflict extends DomainError {
  constructor() {
    super('period_review_answers_conflict', 'Tu as déjà noté cette période');
  }
}

/** Sentences before the scores, already written, or not as many as the review asks. */
export class PeriodReviewTakeawaysInvalid extends DomainError {
  constructor(count: number) {
    super(
      'period_review_takeaways_invalid',
      `Écris tes ${String(count)} phrases, après avoir noté ta période`,
    );
  }
}

/** The owner's links of the names on messages (ADR 0170 § 7): his alone. */
export class SenderLabelsForbidden extends DomainError {
  constructor() {
    super('role_forbidden', 'Réservé au propriétaire');
  }
}

export class SenderLabelLinkNotFound extends DomainError {
  constructor() {
    super('sender_label_link_not_found', 'Lien introuvable');
  }
}
