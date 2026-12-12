import { DomainError, type PayRulesSourceRefusal, type ShiftId } from '@impera/contracts';

/** Error codes of the module (`SCHEDULING_ERROR_CODES`, api.md § Erreurs): the suffix gives the HTTP status. */
export class ShiftNotFound extends DomainError {
  constructor() {
    super('shift_not_found', 'Shift introuvable');
  }
}

export class ShiftTemplateNotFound extends DomainError {
  constructor() {
    super('shift_template_not_found', 'Modèle de shift introuvable');
  }
}

export class MemberNotFound extends DomainError {
  constructor() {
    super('member_not_found', 'Membre introuvable');
  }
}

export class CreatorNotFound extends DomainError {
  constructor() {
    super('creator_not_found', 'Créatrice introuvable');
  }
}

/** Nothing new is planned on an archived creator (ADR 0071 § 2): the owner reopens her first. */
export class CreatorArchived extends DomainError {
  constructor() {
    super('creator_archived_conflict', 'Cette créatrice est archivée : on ne la planifie plus');
  }
}

export class PlatformAccountNotFound extends DomainError {
  constructor() {
    super('platform_account_not_found', 'Ce compte n’est pas un compte de cette créatrice');
  }
}

export class MemberNotActive extends DomainError {
  constructor() {
    super('member_left_conflict', 'Ce membre n’est pas actif : il ne reçoit pas de shift');
  }
}

/** A shift that starts before the member's first day: pay would find no rate of theirs for it. */
export class MemberNotJoined extends DomainError {
  constructor(joinedOn: string) {
    super('member_not_joined_conflict', 'Ce membre n’est pas encore arrivé dans l’équipe à cette date', {
      details: { joinedOn },
    });
  }
}

export class MemberCreatorConflict extends DomainError {
  constructor() {
    super('member_creator_conflict', 'Ce membre ne travaille pas sur cette créatrice');
  }
}

export class ShiftMemberConflict extends DomainError {
  constructor(shiftId: string | null) {
    super('shift_member_conflict', 'Ce membre a déjà un shift à ce moment-là', {
      details: shiftId === null ? {} : { shiftId },
    });
  }
}

export class ShiftAccountConflict extends DomainError {
  constructor(shiftId: string | null) {
    super('shift_account_conflict', 'Ce compte a déjà un membre à ce moment-là', {
      details: shiftId === null ? {} : { shiftId },
    });
  }
}

export class ShiftEnded extends DomainError {
  constructor() {
    super('shift_ended_conflict', 'Ce shift est fini : il ne change plus');
  }
}

/** « Je prends mon poste » before the shift's access window opens (`starts_at` − the planning's margin). */
export class ShiftCheckInEarly extends DomainError {
  constructor() {
    super('shift_check_in_early_conflict', 'Ton poste n’est pas encore ouvert');
  }
}

/** « Je prends mon poste » while the feedback of his last shift is still due (retour léger, 26/11): it comes first. */
export class ShiftCheckInFeedbackDue extends DomainError {
  constructor(shiftId: ShiftId) {
    super('shift_check_in_feedback_due_conflict', 'Fais d’abord le retour de ton shift précédent', {
      details: { shiftId },
    });
  }
}

export class ShiftStarted extends DomainError {
  constructor() {
    super(
      'shift_started_conflict',
      'Ce shift a commencé : on peut seulement le finir plus tôt, l’arrêter ou l’annuler',
    );
  }
}

export class ShiftRangeInvalid extends DomainError {
  constructor() {
    super(
      'shift_range_invalid',
      'Un shift commence et finit à la minute pile, finit après son début et dure 24 heures au plus',
    );
  }
}

export class PlanningRangeInvalid extends DomainError {
  constructor() {
    super('planning_range_invalid', 'La période lue finit après son début et dure six semaines au plus');
  }
}

/** The range of a leaves read (`LEAVE_QUERY_MAX_DAYS`). */
export class LeaveRangeInvalid extends DomainError {
  constructor() {
    super('planning_range_invalid', 'La période lue finit après son début et dure un an au plus');
  }
}

export class ShiftTemplateDateInvalid extends DomainError {
  constructor() {
    super('shift_template_date_invalid', 'Un modèle commence aujourd’hui au plus tôt');
  }
}

/** Planning is the owner's and the active managers' (ADR 0024). */
export class PlanningForbidden extends DomainError {
  constructor() {
    super('role_forbidden', 'Seuls le propriétaire et les managers actifs planifient');
  }
}

/** The planning and the reports are read by the owner and the team's accounts, never a creator (`readsTeamSchedule`). */
export class TeamScheduleReadForbidden extends DomainError {
  constructor() {
    super('role_forbidden', 'Le planning et les rapports se lisent depuis un compte de l’agence');
  }
}

/** The settings are the owner's alone. */
export class OwnerOnly extends DomainError {
  constructor() {
    super('role_forbidden', 'Seul le propriétaire règle le planning');
  }
}

/**
 * No shift on a member during their approved leave (ADR 0031). The leave is named only to someone who reads it: never
 * to the colleague who accepts an exchange from a requester on leave.
 */
export class MemberOnLeave extends DomainError {
  constructor(leaveRequestId: string | null) {
    super('member_on_leave_conflict', 'Ce membre est en congé à ce moment-là', {
      details: leaveRequestId === null ? {} : { leaveRequestId },
    });
  }
}

export class LeaveRequestNotFound extends DomainError {
  constructor() {
    super('leave_request_not_found', 'Demande de congé introuvable');
  }
}

/** The same `id` was recorded with other values. */
export class LeaveRequestConflict extends DomainError {
  constructor() {
    super('leave_request_conflict', 'Cette demande de congé existe déjà avec d’autres valeurs');
  }
}

export class LeaveOverlap extends DomainError {
  constructor(leaveRequestId: string | null) {
    super(
      'leave_overlap_conflict',
      'Un autre congé en attente ou validé couvre déjà une partie de ces jours',
      {
        details: leaveRequestId === null ? {} : { leaveRequestId },
      },
    );
  }
}

export class LeaveDecided extends DomainError {
  constructor() {
    super('leave_decided_conflict', 'Cette demande de congé a déjà sa réponse, ou ce congé est fini');
  }
}

/** Approving while shifts of the member still cover the leave: they go to someone else first. */
export class LeaveShifts extends DomainError {
  constructor(shiftIds: readonly string[]) {
    super('leave_shifts_conflict', 'Des shifts du membre tombent encore pendant ce congé', {
      details: { shiftIds: [...shiftIds] },
    });
  }
}

export class LeaveOwnDecision extends DomainError {
  constructor() {
    super('leave_own_decision_forbidden', 'Un manager ne décide pas de son propre congé');
  }
}

export class LeaveDateInvalid extends DomainError {
  constructor() {
    super('leave_date_invalid', 'Un congé commence aujourd’hui au plus tôt');
  }
}

/** A pending request of someone else is refused, never withdrawn by the agency. */
export class LeaveNotWithdrawable extends DomainError {
  constructor() {
    super('role_forbidden', 'Une demande en attente se refuse : seul son membre la retire');
  }
}

export class ShiftSwapNotFound extends DomainError {
  constructor() {
    super('shift_swap_not_found', 'Échange introuvable');
  }
}

/** The same `id` was recorded with other values. */
export class ShiftSwapConflict extends DomainError {
  constructor() {
    super('shift_swap_conflict', 'Cet échange existe déjà avec d’autres valeurs');
  }
}

export class ShiftSwapOpen extends DomainError {
  constructor(shiftSwapRequestId: string | null) {
    super('shift_swap_open_conflict', 'Cette proposition attend déjà sa réponse', {
      details: shiftSwapRequestId === null ? {} : { shiftSwapRequestId },
    });
  }
}

export class ShiftSwapAnswered extends DomainError {
  constructor() {
    super('shift_swap_answered_conflict', 'Cet échange n’est plus proposé');
  }
}

export class ShiftSwapLapsed extends DomainError {
  constructor() {
    super(
      'shift_swap_lapsed_conflict',
      'Cet échange ne tient plus : un des shifts a commencé, a été annulé, ou a changé de mains ou d’heures',
    );
  }
}

export class ShiftSwapRevert extends DomainError {
  constructor() {
    super(
      'shift_swap_revert_conflict',
      'Cet échange ne revient plus en arrière : un des shifts a commencé, ou a changé de mains ou d’heures',
    );
  }
}

export class ShiftSwapSelf extends DomainError {
  constructor() {
    super('shift_swap_self_invalid', 'Un échange se fait avec un collègue');
  }
}

/**
 * A member away from the team (suspended, on leave, sick, travelling) holds no shift any more (`holdsShift`): nothing of
 * theirs to offer a colleague, the agency places their shifts (recette 16/11, CHT-31).
 */
export class SwapRequesterAway extends DomainError {
  constructor() {
    super(
      'role_forbidden',
      'Un membre absent de l’équipe ne propose pas d’échange : l’agence replace ses shifts',
    );
  }
}

/** Only the colleague asked answers a swap; only its requester or the agency withdraws it. */
export class ShiftSwapNotYours extends DomainError {
  constructor() {
    super(
      'role_forbidden',
      'Seul le collègue sollicité répond à un échange, et il ne le retire pas : il le refuse',
    );
  }
}

/** End-of-shift reports (EQ-03, `SHIFT_REPORT_ERROR_CODES`). */
export class ShiftReportNotFound extends DomainError {
  constructor() {
    super('shift_report_not_found', 'Rapport introuvable');
  }
}

export class ShiftReportConflict extends DomainError {
  constructor() {
    super('shift_report_conflict', 'Ce rapport a déjà été envoyé avec d’autres valeurs');
  }
}

export class ShiftReportExists extends DomainError {
  constructor(shiftReportId: string) {
    super('shift_report_exists_conflict', 'Ce shift a déjà son rapport', { details: { shiftReportId } });
  }
}

export class ShiftReportEarly extends DomainError {
  constructor(opensAt: Date) {
    super('shift_report_early_conflict', 'Le rapport se fait à la fin du shift', {
      details: { opensAt: opensAt.toISOString() },
    });
  }
}

export class ShiftReportChanged extends DomainError {
  constructor(message = 'Ce rapport a changé depuis qu’il a été lu') {
    super('shift_report_changed_conflict', message);
  }
}

export class ShiftReportValidated extends DomainError {
  constructor(message = 'Un rapport validé ne change plus : il se corrige') {
    super('shift_report_validated_conflict', message);
  }
}

export class ShiftReportTotal extends DomainError {
  constructor() {
    super('shift_report_total_conflict', 'Cette correction ferait passer le total validé du shift sous zéro');
  }
}

/**
 * ADR 0073 § 5: the report differs from the platform, and its member has neither corrected nor explained it yet; a
 * person decides once they have, or from `explainBy`.
 */
export class ShiftReportGap extends DomainError {
  constructor(explainBy: string) {
    super(
      'shift_report_gap_conflict',
      'Ce rapport s’écarte de Reveal : son chatteur peut le corriger ou l’expliquer jusqu’à la fin du délai',
      { details: { explainBy } },
    );
  }
}

export class ShiftReportDetected extends DomainError {
  constructor() {
    super(
      'shift_report_detected_conflict',
      'Sur cette quinzaine, la paie de ce compte lit les ventes relevées, pas les rapports',
    );
  }
}

export class ShiftReportCurrency extends DomainError {
  constructor() {
    super(
      'shift_report_currency_conflict',
      'Ce compte ne se déclare pas dans cette devise sur cette quinzaine',
    );
  }
}

export class PayRulesMissing extends DomainError {
  constructor() {
    super(
      'pay_rules_missing_conflict',
      'Les règles de paie de ce compte ne sont pas posées pour cette quinzaine',
    );
  }
}

export class ShiftReportOwnReview extends DomainError {
  constructor() {
    super(
      'shift_report_own_review_forbidden',
      'Ce rapport se relit par quelqu’un d’autre : ton propre shift, ou ce que tu as envoyé',
    );
  }
}

export class ShiftReportForbidden extends DomainError {
  constructor() {
    super('shift_report_forbidden', 'Ce rapport est celui d’un autre membre');
  }
}

/** What Zod refuses at `POST`, held again on a change (`PATCH`): the same 400. */
export class ShiftReportInvalid extends DomainError {
  constructor(message: string) {
    super('request_invalid', message);
  }
}

/** An account's pay rules (EQ-03, `PAY_RULES_ERROR_CODES`). */
export class PayRulesConflict extends DomainError {
  constructor() {
    super('pay_rules_conflict', 'Ces règles ont déjà été posées avec d’autres valeurs');
  }
}

export class PayRulesPeriodConflict extends DomainError {
  constructor(accountPayRulesId: string) {
    super('pay_rules_period_conflict', 'Ce compte a déjà des règles à partir de cette quinzaine', {
      details: { accountPayRulesId },
    });
  }
}

export class PayRulesPeriodInvalid extends DomainError {
  constructor() {
    super(
      'pay_rules_period_invalid',
      'De nouvelles règles partent d’une quinzaine qui n’a pas commencé ; seules les premières d’un compte partent de la quinzaine en cours',
    );
  }
}

const SOURCE_REFUSALS: Record<PayRulesSourceRefusal, string> = {
  platform_without_net:
    'Cette plateforme ne donne pas de net : la paie de ce compte se lit dans les rapports',
  model_unlinked: 'Aucun modèle de la plateforme n’est relié à ce compte : ses ventes ne sont pas relevées',
  check_missing: 'Les ventes de cette plateforme n’ont jamais été vérifiées sur une quinzaine passée',
  check_not_clean:
    'La dernière vérification des ventes de cette plateforme ne concorde pas sur une quinzaine entière',
  check_not_before:
    'La dernière vérification doit porter sur la quinzaine de ces règles ou sur une quinzaine qui finit avant elles',
  period_closed:
    'Une quinzaine est déjà clôturée à partir de la quinzaine vérifiée : ces règles partent d’une quinzaine qui n’a pas commencé',
};

/** `detected` on an account that cannot be paid on its platform's net yet (ADR 0050 § 8, CRM-03). */
export class PayRulesSource extends DomainError {
  constructor(reason: PayRulesSourceRefusal) {
    super('pay_rules_source_conflict', SOURCE_REFUSALS[reason], { details: { reason } });
  }
}

export class PayRulesForbidden extends DomainError {
  constructor(message: string) {
    super('role_forbidden', message);
  }
}

/** The agency's percentage of a creator (CR-04, `AGENCY_RATE_ERROR_CODES`). */
export class AgencyRateConflict extends DomainError {
  constructor() {
    super('agency_rate_conflict', 'Ce pourcentage a déjà été posé avec d’autres valeurs');
  }
}

export class AgencyRateDayConflict extends DomainError {
  constructor(creatorAgencyRateId: string) {
    super('agency_rate_day_conflict', 'Cette créatrice a déjà un pourcentage à partir de ce jour', {
      details: { creatorAgencyRateId },
    });
  }
}

export class AgencyRateDayInvalid extends DomainError {
  constructor() {
    super(
      'agency_rate_day_invalid',
      'Un nouveau pourcentage part de demain au plus tôt ; seul le premier d’une créatrice part d’aujourd’hui',
    );
  }
}

export class AgencyRateForbidden extends DomainError {
  constructor() {
    super('role_forbidden', 'Seul le propriétaire lit et pose le pourcentage de l’agence');
  }
}

/** A calendar link is a member's (ADR 0045 § 5): the owner and a departed member have no shifts to send. */
export class CalendarLinkForbidden extends DomainError {
  constructor() {
    super('calendar_link_forbidden', 'Le lien de calendrier est réservé aux membres de l’équipe');
  }
}

/** A choice about her link when there is no live one: none made, or stopped. */
export class CalendarLinkNotFound extends DomainError {
  constructor() {
    super('calendar_link_not_found', 'Aucun lien de calendrier en service');
  }
}

/** Unknown, revoked, or its member left: one answer, so it tells nothing about which (CR-12). */
export class CalendarFeedNotFound extends DomainError {
  constructor() {
    super('calendar_feed_not_found', 'Ce lien de calendrier n’est plus valable');
  }
}

/** The mini feedback (ADR 0050 § 10, `SHIFT_FEEDBACK_ERROR_CODES`). */
export class ShiftFeedbackConflict extends DomainError {
  constructor() {
    super('shift_feedback_conflict', 'Ce feedback a déjà été envoyé avec d’autres valeurs');
  }
}

export class ShiftFeedbackExists extends DomainError {
  constructor() {
    super('shift_feedback_exists_conflict', 'Ce shift a déjà son feedback');
  }
}

export class ShiftFeedbackEarly extends DomainError {
  constructor(opensAt: Date) {
    super('shift_feedback_early_conflict', 'Le feedback se fait à la fin du shift', {
      details: { opensAt: opensAt.toISOString() },
    });
  }
}

export class ShiftFeedbackDeclared extends DomainError {
  constructor() {
    super(
      'shift_feedback_declared_conflict',
      'Sur cette quinzaine, la paie de ce compte lit les rapports : fais ton rapport de fin de shift',
    );
  }
}

export class ShiftFeedbackForbidden extends DomainError {
  constructor() {
    super('shift_feedback_forbidden', 'Seul le chatteur du shift fait son feedback');
  }
}

/** A signal linked to a conversation that is not among the fans of his shift (ADR 0170 § 2). */
export class ShiftFeedbackFanConflict extends DomainError {
  constructor() {
    super('shift_feedback_fan_conflict', 'Ce fan n’est pas dans la liste de ton shift');
  }
}

/** An answer to the closed question when it was not asked (ADR 0170 § 1). */
export class ShiftFeedbackReasonConflict extends DomainError {
  constructor() {
    super('shift_feedback_reason_conflict', 'La question sur les brouillons n’était pas posée pour ce shift');
  }
}

/** A feedback of a shift that is no longer his last one (retour léger, 26/11): it counts as missing, never caught up. */
export class ShiftFeedbackExpired extends DomainError {
  constructor() {
    super('shift_feedback_expired_conflict', 'Ce retour a expiré : un shift plus récent a pris sa place');
  }
}

/** A feedback the reader does not see, or one without an incident to follow: the same answer for both. */
export class ShiftFeedbackNotFound extends DomainError {
  constructor() {
    super('shift_feedback_not_found', 'Ce retour de fin de shift est introuvable');
  }
}

/** « Vu » and « Réglé » are the owner's and the active managers', never on their own incident. */
export class ShiftIncidentForbidden extends DomainError {
  constructor() {
    super(
      'shift_incident_forbidden',
      'Seuls le propriétaire et les managers suivent un incident, jamais le leur',
    );
  }
}

/** A version of the créneaux that does not exist, or that the reader may not see (ADR 0049 § 1). */
export class SlotVersionNotFound extends DomainError {
  constructor() {
    super('slot_version_not_found', 'Ce réglage des créneaux n’existe pas');
  }
}

/** Two versions never take effect at the same instant (`scheduling_slot_versions_effective_unique`). */
export class SlotVersionConflict extends DomainError {
  constructor() {
    super('slot_version_conflict', 'Un autre réglage des créneaux prend déjà effet à cet instant');
  }
}

/** A version that took effect is kept: the planning keeps its past (ADR 0049 § 1). */
export class SlotVersionEffective extends DomainError {
  constructor() {
    super(
      'slot_version_effective_conflict',
      'Ce réglage des créneaux a déjà pris effet : il ne se retire plus',
    );
  }
}

/** A version takes effect a Monday ahead, never in the past (ADR 0049 § 1: « Rien n'est rétroactif »). */
export class SlotVersionDateInvalid extends DomainError {
  constructor() {
    super('slot_version_date_invalid', 'Un réglage des créneaux prend effet un lundi à venir');
  }
}

/** What Zod refuses in a version of the créneaux, held again by the domain at the write (ADR 0049 § 1): the same 400. */
export class SlotVersionInvalid extends DomainError {
  constructor(message: string) {
    super('request_invalid', message);
  }
}

/** The same week of availability sent again with other plages, or for another member (ADR 0171). */
export class AvailabilityConflict extends DomainError {
  constructor() {
    super('availability_conflict', 'Ces dispos existent déjà avec d’autres plages');
  }
}

/** A gesture from the extension whose link names nobody (unknown, revoked, or its member left). */
export class SchedulingLinkUnauthenticated extends DomainError {
  constructor() {
    super('extension_link_unauthenticated', 'Extension non reliée : relie-la depuis le CRM');
  }
}
