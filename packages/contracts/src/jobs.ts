import { z } from 'zod';

import { PlatformSchema } from './enums';
import { PlatformConversationIdSchema } from './ids';
import {
  CommissionStatementIdSchema,
  ContentDropFileIdSchema,
  ContentDropIdSchema,
  ContentRequestIdSchema,
  ConversationIdSchema,
  CreatorIdSchema,
  CreatorTaskIdSchema,
  MemberDepartureIdSchema,
  DraftIdSchema,
  EventIdSchema,
  FanIdSchema,
  InvoiceIdSchema,
  MediaAssetIdSchema,
  MessageIdSchema,
  PlatformAccountIdSchema,
  SalesLineIdSchema,
  SuggestionIdSchema,
  TeamMemberIdSchema,
  UserIdSchema,
} from './ids';
import { CurrencySchema } from './money';
import { PayPeriodSchema } from './pay-periods';
import { ScriptAfterMediaTriggerSchema } from './script-texts';
import { TELEGRAM_JOB_PAYLOADS } from './telegram';

/**
 * Graphile Worker job names and payloads (ADR 0006). A job that touches a conversation runs on the serial queue
 * `conv:<conversationId>`; a poll runs on `account:<platformAccountId>`, one at a time per account.
 */

/** The sales that wake his conversation for a word after it (ADR 0156 § 2): a step he bought, a tip. */
export const AFTER_SALE_TYPES = ['ppv', 'tip'] as const;
export type AfterSaleType = (typeof AFTER_SALE_TYPES)[number];

const conversationJob = z.object({
  creatorId: CreatorIdSchema,
  conversationId: ConversationIdSchema,
  correlationId: z.string().min(1),
});

export const JOB_NAMES = [
  'conversation.respond',
  'conversation.send',
  'conversation.follow_up',
  'conversation.after_sale',
  'conversation.script_after_media',
  'conversation.record_facts',
  'conversation.reopen',
  'conversation.watch_keywords',
  'conversation.check_age',
  'conversation.sweep_age',
  'conversation.measure_time_waster',
  'conversation.release_unavailable',
  'conversation.release_age_cleared',
  'conversation.resume_stopped',
  'conversation.settle_placed',
  'connector.dispatch',
  'connector.poll',
  'connector.reconcile',
  'connector.read_by_key',
  'connector.read_conversation',
  'connector.vault_sync',
  'fans.refresh_summary',
  'fans.read_card',
  'fans.reread_cards',
  'fans.reread_card',
  'fans.purge_facts',
  'rate_limit.purge',
  'view_as.close_expired',
  'backups.check',
  'rewards.evaluate',
  'rewards.evaluate_creator',
  'ai_usage.check_credits',
  'notifications.recap',
  'alerts.route',
  'alerts.agency',
  'alerts.remind_safety',
  'alerts.remind_sessions',
  'notifications.creator_sale',
  'notifications.creator_notices',
  'notifications.team_notices',
  'creator_tasks.remind',
  'custom_orders.deposit',
  'custom_orders.unanswered',
  'creator_questions.tick',
  'creator_tasks.suggestion_decided',
  'creator_week.plan',
  'weekly_review.compute',
  'morning_brief.announce',
  'morning_brief.announce_creators',
  'scheduling.make_shifts',
  'scheduling.lapse_swaps',
  'scheduling.check_agency_shares',
  'scheduling.check_uncovered',
  'scheduling.check_not_taken',
  'scheduling.check_reports',
  'scheduling.remind_reports',
  'scheduling.notify_incident',
  'team.apply_roles',
  'team.member_departure',
  'team.check_departures',
  'owners.watch',
  'payroll.recalculate',
  'payroll.recalculate_open',
  'payroll.fetch_exchange_rates',
  'payroll.issue_invoices',
  'payroll.requeue_invoice_issues',
  'payroll.render_invoice_pdf',
  'payroll.mirror_invoice_pdf',
  'payroll.lapse_invoice',
  'payroll.announce_invoice_contest',
  'payroll.sweep_invoice_acceptance',
  'payroll.remind_documents',
  'payroll.remind_due_invoices',
  'payroll.purge_refused_documents',
  'payroll.settle_documents',
  'payroll.lock_payout_certificate',
  'payroll.notify_payout_change',
  'media.describe',
  'media.describe_vault',
  'content_drops.receive_file',
  'content_drops.convert_file',
  'content_drops.erase_originals',
  'content_drops.drop_received',
  'content_drops.describe_file',
  'content_drops.summarize_script',
  'content_drops.describe_backlog',
  'content_drops.make_thumbnail',
  'content_drops.thumbnail_backlog',
  'instagram_captions.propose',
  'releases.prepare',
  'releases.watch',
  'scripts.ask_scripts',
  'scripts.import_platform_scripts',
  'scripts.settle_creations',
  'providers.check_credentials',
  'connector.read_sales',
  'connector.check_sales',
  'connector.copy_avatar',
  'connector.read_daily_stats',
  'connector.read_link_hours',
  'connector.read_fan_notes',
  'connector.count_online_fans',
  'connector.read_instagram',
  'telegram.dispatch_polls',
  'telegram.poll_updates',
  'telegram.channel_week',
  'telegram.channel_send',
] as const;
export const JobNameSchema = z.enum(JOB_NAMES);
export type JobName = z.infer<typeof JobNameSchema>;

/**
 * What each job does, in the owner's words: the Dashboard names a stuck job by it, never by its identifier (recette
 * 05/11, PRO-10).
 */
export const JOB_LABELS: Readonly<Record<JobName, string>> = {
  'conversation.respond': 'Réponse aux fans',
  'conversation.send': 'Envoi des messages',
  'conversation.follow_up': 'Relances des fans',
  'conversation.after_sale': 'Mot d’après-achat',
  'conversation.script_after_media': 'Messages après le média d’une étape de script',
  'conversation.record_facts': 'Mémoire des fans',
  'conversation.reopen': 'Reprise à l’ouverture de ses heures',
  'conversation.watch_keywords': 'Mots d’alerte lus quand l’IA ne répond pas',
  'conversation.check_age': 'Âge du fan relu dans ses messages enregistrés',
  'conversation.sweep_age': 'Âge des fans relu dans les conversations enregistrées',
  'conversation.measure_time_waster': 'Règle des time wasters mesurée contre son témoin',
  'conversation.release_unavailable': 'Conversations rendues par un membre absent',
  'conversation.release_age_cleared': 'Conversations rendues à Lyah après une fausse alerte d’âge',
  'conversation.resume_stopped': 'Conversations rendues à Lyah après un arrêt que personne n’a repris',
  'conversation.settle_placed': 'Brouillons placés dans Reveal',
  'connector.dispatch': 'Lecture des comptes Reveal',
  'connector.poll': 'Lecture d’un compte Reveal',
  'connector.reconcile': 'Vérification des envois Reveal',
  'connector.read_by_key': 'Lecture des conversations Reveal par la clé',
  'connector.read_conversation': 'Lecture d’une conversation ouverte dans le copilote',
  'connector.vault_sync': 'Synchronisation du coffre Reveal',
  'fans.refresh_summary': 'Souvenirs des fans écrits par l’IA',
  'fans.read_card': 'Fiche des fans remplie par l’IA',
  'fans.reread_cards': 'Relecture de la semaine des fiches des fans',
  'fans.reread_card': 'Relecture d’une conversation pour la fiche du fan',
  'fans.purge_facts': 'Nettoyage de la mémoire des fans',
  'rate_limit.purge': 'Nettoyage des limites de connexion',
  'view_as.close_expired': 'Fin des « Voir comme » arrivés à leur terme',
  'backups.check': 'Vérification des sauvegardes',
  'rewards.evaluate': 'Gains du jeu des chatteurs',
  'rewards.evaluate_creator': 'Gains de la créatrice après son geste',
  'ai_usage.check_credits': 'Vérification des crédits IA',
  'notifications.recap': 'Récapitulatif des notifications',
  'alerts.route': 'Alertes de l’équipe',
  'alerts.agency': 'Alertes de l’agence',
  'alerts.remind_safety': 'Relance des relais de sécurité',
  'alerts.remind_sessions': 'Rappel de reconnexion des sessions',
  'notifications.creator_sale': 'Notification de vente à la créatrice',
  'notifications.creator_notices': 'Demandes, propositions et semaine dites à la créatrice',
  'notifications.team_notices': 'Planning, réponses et demandes dites à l’équipe',
  'creator_tasks.remind': 'Rappels de l’agenda',
  'custom_orders.deposit': 'Acompte des commandes reconnu au pourboire du fan',
  'custom_orders.unanswered': 'Commandes de fans sans réponse de la créatrice',
  'creator_questions.tick': 'Questions de l’équipe à la créatrice',
  'creator_tasks.suggestion_decided': 'Réponse à une suggestion d’agenda',
  'creator_week.plan': 'Semaine de la créatrice',
  'weekly_review.compute': 'Bilan de la semaine du propriétaire',
  'morning_brief.announce': 'Point du matin du propriétaire',
  'morning_brief.announce_creators': 'Bilan du matin des créatrices',
  'scheduling.make_shifts': 'Création des shifts réguliers',
  'scheduling.lapse_swaps': 'Échanges de shift expirés',
  'scheduling.check_agency_shares': 'Contrôle des pourcentages de l’agence',
  'scheduling.check_uncovered': 'Comptes sans personne',
  'scheduling.check_not_taken': 'Shifts non pris',
  'scheduling.check_reports': 'Rapports de fin de shift comparés à Reveal',
  'scheduling.remind_reports': 'Rappels du rapport de fin de shift',
  'scheduling.notify_incident': 'Incident de fin de shift signalé à l’agence',
  'team.apply_roles': 'Rôles de l’équipe',
  'team.member_departure': 'Départ d’un membre',
  'team.check_departures': 'Départs sans accès Reveal retiré',
  'owners.watch': 'Propriétaires : préavis de retrait et alertes',
  'payroll.recalculate': 'Calcul de la paie',
  'payroll.recalculate_open': 'Calcul de la paie en cours',
  'payroll.fetch_exchange_rates': 'Taux de change du jour',
  'payroll.issue_invoices': 'Émission des factures',
  'payroll.requeue_invoice_issues': 'Reprise des factures',
  'payroll.render_invoice_pdf': 'PDF des factures',
  'payroll.mirror_invoice_pdf': 'Copie des PDF de factures',
  'payroll.lapse_invoice': 'Factures expirées',
  'payroll.announce_invoice_contest': 'Contestation de facture',
  'payroll.sweep_invoice_acceptance': 'Acceptation des factures',
  'payroll.remind_documents': 'Rappels de documents',
  'payroll.remind_due_invoices': 'Rappels de factures dues',
  'payroll.purge_refused_documents': 'Nettoyage des documents refusés',
  'payroll.settle_documents': 'Règlement des documents',
  'payroll.lock_payout_certificate': 'Attestation de paiement',
  'payroll.notify_payout_change': 'Où te verser changé',
  'media.describe': 'Description des médias',
  'media.describe_vault': 'Description des médias du coffre',
  'content_drops.receive_file': 'Réception des fichiers de contenu',
  'content_drops.convert_file': 'Conversion des vidéos',
  'content_drops.erase_originals': 'Nettoyage des originaux de contenu',
  'content_drops.drop_received': 'Dépôt reçu pour une idée',
  'content_drops.describe_file': 'Description des médias déposés',
  'content_drops.summarize_script': 'Synthèse des scripts tournés',
  'content_drops.describe_backlog': 'Rattrapage des descriptions',
  'instagram_captions.propose': 'Légendes proposées pour ses Reels',
  'releases.prepare': 'Sorties préparées depuis ses séances',
  'releases.watch': 'Séances retirées et retraits de Reveal à faire',
  'content_drops.make_thumbnail': 'Vignettes des médias déposés',
  'content_drops.thumbnail_backlog': 'Rattrapage des vignettes',
  'scripts.ask_scripts': 'Demandes de scripts',
  'scripts.import_platform_scripts': 'Import des scripts Reveal',
  'scripts.settle_creations': 'Scripts créés dans Reveal',
  'providers.check_credentials': 'Vérification des clés des services',
  'connector.read_sales': 'Lecture des ventes Reveal',
  'connector.check_sales': 'Contrôle des ventes Reveal',
  'connector.read_daily_stats': 'Statistiques quotidiennes Reveal',
  'connector.read_link_hours': 'Vues et clics des liens de redirection',
  'connector.read_fan_notes': 'Notes et présence des fans dans Reveal',
  'connector.count_online_fans': 'Compte des fans en ligne',
  'connector.read_instagram': 'Chiffres Instagram',
  'connector.copy_avatar': 'Copie de la photo d’une créatrice',
  'telegram.dispatch_polls': 'Lecture de Telegram',
  'telegram.poll_updates': 'Réponses reçues sur Telegram',
  'telegram.channel_week': 'Semaine du canal Telegram',
  'telegram.channel_send': 'Posts du canal Telegram',
};

/**
 * The jobs of no creator that still stop her agent when they are stuck (recette 05/11, PRO-10): the reading of the
 * Reveal accounts. Any other job of no creator (pay, Telegram, backups) is the agency's, never her agent's health.
 */
export const AGENT_SYSTEM_JOBS: readonly JobName[] = ['connector.dispatch'];

/**
 * The safety jobs (bilan robustesse 10/12): what reads her alert words and a fan's age, and what rings a safety relay
 * again. A run given up on is never silent: the worker tells the owners (`safety_job_abandoned`, an `error` event read
 * by the agency's alerts), at most once an hour per job and creator.
 */
export const SAFETY_JOBS = [
  'conversation.watch_keywords',
  'conversation.check_age',
  'conversation.sweep_age',
  'alerts.remind_safety',
] as const satisfies readonly JobName[];
export type SafetyJob = (typeof SAFETY_JOBS)[number];

export function isSafetyJob(task: string): task is SafetyJob {
  return SAFETY_JOBS.some((job) => job === task);
}

export const JOB_PAYLOADS = {
  /**
   * Her answer to his last message (message-flow.md §1). `waitedFor` only on the second pass after she chose to wait
   * (« attends, je reviens », P3-11): his message she waited on; one of his since replaces this job.
   */
  'conversation.respond': conversationJob.extend({ waitedFor: z.iso.datetime().exactOptional() }),
  'conversation.send': conversationJob.extend({ draftId: DraftIdSchema }),
  /**
   * A follow-up to a fan who went silent after her answer (P3-10): `anchorAt` is his last message, which the delays
   * of `persona.follow_ups` count from; `step` is the index of the delay. A message of his since moves the anchor and
   * the job does nothing.
   */
  'conversation.follow_up': conversationJob.extend({
    anchorAt: z.iso.datetime(),
    step: z.number().int().min(0).max(4),
  }),
  /**
   * A fresh sale of his woke his conversation (ADR 0156 § 2): a step he bought or a tip, recorded by the sales ledger in
   * the transaction of its line under the key `conversation.after_sale:<saleId>`. The sale names his account and his
   * platform id, not the conversation: the job finds it, and a fan nobody knows wakes nothing.
   */
  'conversation.after_sale': z.object({
    creatorId: CreatorIdSchema,
    platformAccountId: PlatformAccountIdSchema,
    platformFanId: z.string().min(1),
    saleId: SalesLineIdSchema,
    saleType: z.enum(AFTER_SALE_TYPES),
    occurredAt: z.iso.datetime(),
    correlationId: z.string().min(1),
  }),
  /**
   * A message after the media of a step of her script (ADR 0112 § 9 bis): « juste après », or the one nudge of a paid
   * step. Queued by `conversation.send` once the step left, at the owner's delay, under the key
   * `conversation.script_after_media:<conversationId>:<scriptRef>:<stepIndex>:<trigger>`. A message of his since, a run that moved
   * or ended, or anything that stops her writing: it falls, never put off.
   */
  'conversation.script_after_media': conversationJob.extend({
    scriptRef: z.string().min(1),
    stepRef: z.string().min(1),
    stepIndex: z.number().int().min(0),
    /** When the step left: his messages are read against it. */
    stepSentAt: z.iso.datetime(),
    trigger: ScriptAfterMediaTriggerSchema,
  }),
  /**
   * What she learnt about the fan becomes facts (P3-02): the facts the brief proposed for a draft a human approved,
   * or the note a chatter left on giving the conversation back. `at` fixes the note's slot, so a replay rewrites
   * nothing.
   */
  'conversation.record_facts': conversationJob.extend({
    source: z.discriminatedUnion('kind', [
      z.object({ kind: z.literal('draft'), draftId: DraftIdSchema }),
      z.object({
        kind: z.literal('operator_note'),
        note: z.string().min(1).max(300),
        at: z.iso.datetime(),
        /** Who left it, shown on his card (trou béant 17); absent from a job queued before 21/11. */
        userId: UserIdSchema.optional(),
      }),
    ]),
  }),
  /**
   * Her next reply slot opened (P3-14): the fans who wrote while she was out of her hours are answered, the longest
   * wait first. One per creator (`reopenJobKey`): every deferral out of her hours points at it.
   */
  'conversation.reopen': z.object({
    creatorId: CreatorIdSchema,
    correlationId: z.string().min(1),
    /** Only the fans who wrote since then are answered; absent, every fan who waits. */
    writtenSince: z.iso.datetime().optional(),
  }),
  /**
   * Her alert words read in what he wrote while the agent does not answer him: at once when a human holds him, her
   * agent is off or her session expired, five minutes later otherwise (what the agent's turn did not reach). The team
   * and she are told; nothing is paused or sent.
   */
  'conversation.watch_keywords': conversationJob,
  /**
   * The safety net read over his stored messages, whoever answers him: after a live message of his (the recent ones),
   * or after messages read late (`whole`: all of them, once they have settled). One per conversation and per reach.
   */
  'conversation.check_age': conversationJob.extend({ whole: z.boolean() }),
  /** Once a day: every stored conversation is read again by the age watch. */
  'conversation.sweep_age': z.object({}),
  /** Once a day: each creator's time-waster rule measured against its control group, stopped if it loses fans. */
  'conversation.measure_time_waster': z.object({}),
  /** Each minute: the conversations still held by a member who is no longer `active` are handed back (EQ-13). */
  'conversation.release_unavailable': z.object({}),
  /**
   * Each minute: a conversation the agent handed over for his age, whose age a person then confirmed with no doubt left,
   * goes back to the agent (ADR 0178 § 3, recette L02-21). Never one where « Bloquer et signaler » was decided.
   */
  'conversation.release_age_cleared': z.object({}),
  'conversation.resume_stopped': z.object({}),
  /**
   * The window of a draft placed from the copilot panel closed (ADR 0086 § 5): what left of it decides its verdict,
   * nothing left and it expires. One per draft (`settlePlacedJobKey`); a draft decided before is left as it is.
   */
  'conversation.settle_placed': conversationJob.extend({ draftId: DraftIdSchema }),
  'connector.dispatch': z.object({}),
  'connector.poll': z.object({
    creatorId: CreatorIdSchema,
    platformAccountId: PlatformAccountIdSchema,
    correlationId: z.string().min(1),
  }),
  /** The conversations read with the agency key while the account's session is expired (ADR 0050, 24/12/2026). */
  'connector.read_by_key': z.object({
    creatorId: CreatorIdSchema,
    platformAccountId: PlatformAccountIdSchema,
    correlationId: z.string().min(1),
  }),
  'connector.reconcile': z.object({
    creatorId: CreatorIdSchema,
    platformAccountId: PlatformAccountIdSchema,
    correlationId: z.string().min(1),
  }),
  /**
   * One conversation read by its id (recette du 16/11) : the copilot panel opened one the polls never read, calm since
   * before the account's first poll. On the account's queue; replayable, the ingestion is idempotent.
   */
  'connector.read_conversation': z.object({
    creatorId: CreatorIdSchema,
    platformAccountId: PlatformAccountIdSchema,
    platformConversationId: PlatformConversationIdSchema,
    correlationId: z.string().min(1),
  }),
  /**
   * The account's vault mirrored in the CRM (ADR 0099 § 2 to 4, fiche vault-sync): folders, media and the platform's
   * order, read only, never a file nor a model call. On the account's queue, after its poll; replayable, writes nothing
   * when nothing moved. Asked by the owner (`POST /v1/creators/:creatorId/vault/sync`), never by a cron for now.
   */
  'connector.vault_sync': z.object({
    creatorId: CreatorIdSchema,
    platformAccountId: PlatformAccountIdSchema,
    correlationId: z.string().min(1),
  }),
  /**
   * Her memory of an evening with him (ADR 0198 § 2): debounced per conversation, each message of his puts it
   * `FAN_MEMORY.quietHours` later. Replayable: the memory is unique per conversation and last message it covers.
   */
  'fans.refresh_summary': conversationJob.extend({ fanId: FanIdSchema }),
  /**
   * The AI reads his new messages in a conversation and fills his card (ADR 0085 § 7), whoever answers him: debounced
   * per conversation, when he has been silent `FAN_CARD_READ.silenceMinutes` or has written `FAN_CARD_READ.burst`
   * messages, at most once every `FAN_CARD_READ.spacingMinutes` (`cardReadRunAt`). Replayable: it reads from where the
   * last read stopped, and the facts it proposes are written once.
   */
  'fans.read_card': conversationJob,
  /**
   * Each week (crontab, ADR 0085 § 7, amendement du 21/11): one `fans.reread_card` per conversation where he wrote in
   * the last `FAN_CARD_REREAD.activeDays`, for creators whose fan card is on, spaced `FAN_CARD_REREAD.spacingSeconds`.
   */
  'fans.reread_cards': z.object({}),
  /**
   * A batch of the weekly re-read of one conversation, from its start (`after` null) or after the message `after`;
   * the next batch is enqueued under the same key, so the pass goes on to the end. `startedAt` is when the week's pass
   * began: out of the day's room, it tries again later, and gives up `FAN_CARD_REREAD.giveUpDays` after.
   */
  'fans.reread_card': conversationJob.extend({
    after: MessageIdSchema.nullable(),
    startedAt: z.iso.datetime(),
  }),
  'fans.purge_facts': z.object({}),
  'rate_limit.purge': z.object({}),
  'view_as.close_expired': z.object({}),
  'backups.check': z.object({}),
  /** What each chatter earned since the last run (ADR 0104 § 12 to § 15): replayable, a gain is written once. */
  'rewards.evaluate': z.object({}),
  /** Her gains right after a tick or a drop arrived (ADR 0107 § 14, CRE-06): replayable, a gain is written once. */
  'rewards.evaluate_creator': z.object({ creatorId: z.uuid() }),
  'ai_usage.check_credits': z.object({}),
  /** At the end of an account's quiet hours: one notification for all it held (CR-01). Keyed by account. */
  'notifications.recap': z.object({ userId: z.string().min(1) }),
  /**
   * Each minute (crontab, ADR 0150 lot 2): the alerts of the outbox's recent window, to the roles each creator's tab
   * chooses. Re-reading the window is harmless: a notification is once per account, reason and event.
   */
  'alerts.route': z.object({}),
  /**
   * The agency's alerts to its owners (27/11/2026, Telegram back to the channels only): each minute re-reads the last
   * half hour of the outbox; a notification is once per account, reason and event.
   */
  'alerts.agency': z.object({}),
  /** A safety relay nobody took rings again every 5 minutes for an hour; once per account and reminder. */
  'alerts.remind_safety': z.object({}),
  /**
   * Every five minutes (crontab): the daily reminder to reconnect the AI's platform sessions at the agency's hour, once
   * more an hour later, and 2 h before a token's expiry; once per account, day and token.
   */
  'alerts.remind_sessions': z.object({}),
  /**
   * A fresh sale told to her own accounts (CRM-04 lot d2, ADR 0042 § 7): the `sale_detected` that the sales ledger
   * published, enqueued in the same transaction under the key `notifications.creator_sale:<saleId>`. The job reads her
   * part and its currency from the event, never its seller.
   */
  'notifications.creator_sale': z.object({ eventId: EventIdSchema }),
  /**
   * Every five minutes (trou 9 du 21/11): what the agency asked of a creator in the last half hour (a request for
   * content, a script, a proposition for her agenda, her week validated) told to her accounts, once each, on the sort
   * she may turn off. A run missed is caught by the next one within the half hour.
   */
  'notifications.creator_notices': z.object({}),
  /**
   * EQ-12 (audit du 24/12/2026): what the creators, the members and the agency did in the last half hour, told to
   * whoever has the next gesture (`notifications` module), once per account and object.
   */
  'notifications.team_notices': z.object({}),
  /**
   * The reminder she chose for a task at an hour (CR-05 lot b3): enqueued with the task's write under the key
   * `creator_tasks.remind:<taskId>`, at its start less her minutes. `startsAt` is the start it was scheduled for: a
   * move replaces the job, and a job left from before rings nothing.
   */
  'creator_tasks.remind': z.object({ taskId: CreatorTaskIdSchema, startsAt: z.iso.datetime() }),
  /**
   * A tip of his, or its refund, read by the sales ledger (ADR 0159 § 5, Charles 06/12/2026): enqueued in the
   * transaction of its line under the key `custom_orders.deposit:<saleId>`. A tip that covers what his one order she
   * said yes to asks moves it to « Acompte reçu »; a refund of a tip taken so is told to the agency. Amounts stay in
   * the job, never in a log nor the audit.
   */
  /**
   * Every five minutes (audit des workflows du 06/12, point 1): each fan's order still waiting for her answer past her
   * « Temps pour répondre » is told to the agency once (`custom_order_unanswered`). Nothing while no delay is typed.
   */
  'custom_orders.unanswered': z.object({}),
  'creator_questions.tick': z.object({}),
  'custom_orders.deposit': z.object({
    creatorId: CreatorIdSchema,
    platformAccountId: PlatformAccountIdSchema,
    platformFanId: z.string().min(1),
    saleId: SalesLineIdSchema,
    platformSaleId: z.string().min(1),
    event: z.enum(['sale', 'refund']),
    grossInclVatMinor: z.number().int(),
    currency: CurrencySchema,
    occurredAt: z.iso.datetime(),
    correlationId: z.string().min(1),
  }),
  /**
   * Her gesture on one of the agency's suggestions (VEI-01 d2): enqueued in the transaction of her accept or decline,
   * under the key `creator_tasks.suggestion_decided:<suggestionId>`, once per suggestion. `day` is the day of the task
   * she accepted, in her zone (the day she decided for a routine or a decline). The agenda only announces it; the
   * trend watch handles it (an idea's shoot becomes a content request, or the idea is declined) and does nothing for a
   * suggestion that no idea became.
   */
  'creator_tasks.suggestion_decided': z.object({
    creatorId: CreatorIdSchema,
    suggestionId: SuggestionIdSchema,
    state: z.enum(['accepted', 'declined']),
    day: z.iso.date(),
  }),
  /**
   * Each hour (ADR 0140 § 2): for each creator whose Sunday 18 h has passed in her zone, the week after computed as a
   * draft for the owner. Replayable: one week per creator, a draft already there is kept.
   */
  'creator_week.plan': z.object({}),
  /**
   * The owner's weekly review (ADR 0194 § 1): each hour, the week just over computed once his hour of Monday has come,
   * and frozen. Replayable: one snapshot per week, a snapshot already there is kept.
   */
  'weekly_review.compute': z.object({}),
  /**
   * « Ton point du matin est prêt » (ADR 0202 § 1): each hour, to each owner who turned it on and whose hour has come.
   * Replayable: once per account and morning.
   */
  'morning_brief.announce': z.object({}),
  'morning_brief.announce_creators': z.object({}),
  'scheduling.make_shifts': z.object({}),
  'scheduling.lapse_swaps': z.object({}),
  /**
   * On the 2nd and the 17th (CRM-04 lot d3): the fortnight just over, in the agency's zone, for each creator with an
   * agency percentage on it. Her part read on the platform is compared with the percentage, and
   * `agency_share_mismatch` is published once per account, fortnight and currency when they differ by more than
   * rounding explains. Then, for each creator, the agency's share read on the platform is compared with the fortnight
   * before, and `agency_share_changed` is published the same way when it moved by more than a point (ADR 0054 § 5).
   * It writes nothing else.
   */
  'scheduling.check_agency_shares': z.object({}),
  /**
   * Every five minutes (ADR 0094 § 1, lot a): the créneaux that began with no chatter in post and the agent not in
   * Automatique, on an account a fan wrote to in the 24 hours before; `account_uncovered` once per account and créneau.
   * It writes nothing else.
   */
  'scheduling.check_uncovered': z.object({}),
  /**
   * Every five minutes (ADR 0094 § 1, lot b): the shifts begun the agency's delay ago whose member has not taken them,
   * one `shift_not_taken` each. Off while the agency has set no delay.
   */
  'scheduling.check_not_taken': z.object({}),
  'scheduling.check_reports': z.object({}),
  /**
   * Every five minutes (ADR 0077): the member of a shift ended without its report is reminded on his phone, 15 minutes
   * after its end, then 12 hours after. Each reminder rings once (`notification_deliveries`); a run missed is caught by
   * the next one within its window, never later.
   */
  'scheduling.remind_reports': z.object({}),
  // The creator rides with the feedback so that the read of its facts is bounded to her (Sécurité, #992).
  'scheduling.notify_incident': z.union([
    z.object({ shiftFeedbackId: z.uuid(), creatorId: z.uuid() }),
    // An incident of the end-of-shift report follows the same path (recette L08-A01).
    z.object({ shiftReportId: z.uuid(), creatorId: z.uuid() }),
  ]),
  /** Each member's record takes the role in force today (`member_roles`), a role dated for today taking effect. */
  'team.apply_roles': z.object({}),
  /**
   * At the hour a departure ends (ADR 0166 § 2): applied once, replayed it does nothing more. By the owner who set it,
   * or by an owner in office if he no longer is one; `scheduledBy` is checked against the departure before anything.
   */
  'team.member_departure': z.object({ departureId: MemberDepartureIdSchema, scheduledBy: UserIdSchema }),
  /**
   * Hourly (ADR 0166 § 8): each departure applied `DEPARTURE_REVEAL_ALERT_HOURS` ago and more, still without « Accès
   * Reveal retiré » and whose member Reveal's team list does not show removed, is said once (`departure_reveal_open`).
   * It writes nothing else.
   */
  'team.check_departures': z.object({}),
  /**
   * The owners (ADR 0096): a removal whose 72 hours of notice ended, uncancelled, is applied, and each change among the
   * owners or sign-in of one on a new device is told to the others in the app. Replayable: a removal is applied once, a
   * notification is unique per event and account.
   */
  'owners.watch': z.object({}),
  /**
   * The drafts of `period` computed again (EQ-04, ADR 0032), and those of the team's first open period when `period`
   * is closed: a report validated after its period's closing counts there. Enqueued by what changes a period's inputs,
   * under the key `payroll.recalculate:<period>` (one waiting job per period); a run that finds nothing new writes
   * nothing.
   */
  'payroll.recalculate': z.object({ period: PayPeriodSchema }),
  /** Every open period up to the current one computed again, the hour's safety net; pay's periods written first. */
  'payroll.recalculate_open': z.object({}),
  /**
   * The ECB's last 90 days of rates, each day written once (ADR 0033); a run that finds nothing new writes nothing. Not
   * strict: the cron adds `_cron` to the payload of every run it enqueues.
   */
  'payroll.fetch_exchange_rates': z.object({}),
  /**
   * The invoice of a validated statement and the credit notes its period owes (EQ-06, ADR 0036), in one transaction:
   * enqueued by the validation, under the key `payroll.issue_invoices:<statementId>`. Each document has its key, so a
   * rerun writes only what is missing; what cannot be issued is said to the owner (`invoice_not_issued`).
   */
  'payroll.issue_invoices': z.object({ statementId: CommissionStatementIdSchema }),
  /**
   * Tries again the statements whose invoice waits (EQ-06 lot 5a): those of the member (all of them when `memberId` is
   * `null`) for which `invoice_not_issued` was said, once his file, his prefix, the check of his file or his mandate
   * changes, or the agency's settings (`null`). Enqueued in the transaction that changes them, under the key
   * `payroll.requeue_invoice_issues:<memberId | all>`; it enqueues `payroll.issue_invoices` for each, which issues only
   * what is missing and says only a new reason.
   */
  'payroll.requeue_invoice_issues': z.object({ memberId: TeamMemberIdSchema.nullable() }),
  /**
   * The PDF of an issued invoice or credit note, rendered once from its frozen data and kept in the locked bucket
   * (ADR 0037 § 5): enqueued in the transaction that issues it, under the key `payroll.render_invoice_pdf:<id>`. A
   * rerun replaces nothing; the last attempt that fails tells the owner (`invoice_pdf_missing`).
   */
  'payroll.render_invoice_pdf': z.object({ invoiceId: InvoiceIdSchema }),
  /**
   * The same bytes copied to the second provider (ADR 0037 § 6), once the PDF's row is written: enqueued with it, under
   * the key `payroll.mirror_invoice_pdf:<id>`. Same rules: nothing replaced, the last failed attempt said.
   */
  'payroll.mirror_invoice_pdf': z.object({ invoiceId: InvoiceIdSchema }),
  /**
   * The tacit acceptance of a document nobody answered (EQ-06 lot 6, ADR 0039 § 1): enqueued in the transaction that
   * issues it, to run at its deadline, under the key `payroll.lapse_invoice:<id>`. A run before the deadline (another
   * clock) waits for it again; an answered document is left as it is.
   */
  'payroll.lapse_invoice': z.object({ invoiceId: InvoiceIdSchema }),
  /**
   * The owner told of a contest (`invoice_contested`, ADR 0039 § 2): enqueued in the transaction that records it, under
   * the key `payroll.announce_invoice_contest:<id>`. Said once per document, whatever the reruns; nothing once the
   * contest has ended.
   */
  'payroll.announce_invoice_contest': z.object({ invoiceId: InvoiceIdSchema }),
  /**
   * Each hour (crontab), the net under the two jobs above: a document still unanswered after its deadline is accepted
   * tacitly, an open contest without its alert is said, whatever became of their own job (failed, lost).
   */
  'payroll.sweep_invoice_acceptance': z.object({}),
  /**
   * Each hour (crontab, EQ-06 lot 5c-2): each document a contractor's regime asks for that comes to its end, or passed
   * it, with no newer one filed, is said once to the owner (`contractor_document_expiring`).
   */
  'payroll.remind_documents': z.object({}),
  /**
   * Each morning (crontab, EQ-06 lot 8): each invoice not settled yet that comes to its due date is said once to the
   * owner, `invoice_due_soon` from seven days before it, `invoice_overdue` from the day after, with what stops the
   * transfer that will pay it (ADR 0041).
   */
  'payroll.remind_due_invoices': z.object({}),
  /**
   * Each night (crontab, EQ-06 lot 5c-2, « ok purge a » de Charles): each refused document whose upload lock has ended
   * has its file erased from the bucket; its row and its check stay (`contractor_document_purges`).
   */
  'payroll.purge_refused_documents': z.object({}),
  /**
   * The reconciliation of a contractor's transfers with his documents (EQ-06 lot 7a): each document is settled by the
   * first statement its carry-overs lead to that ends its debt: paid (`paid` for an invoice, `imputed` for a credit
   * note), or validated at a cumulated total of zero, or below zero for an invoice (`compensated`, ADR 0038). Enqueued
   * when a statement is validated or paid and when documents are issued, under the key
   * `payroll.settle_documents:<memberId>`; each night for every contractor (`null`). Writes only what is missing.
   */
  'payroll.settle_documents': z.object({ memberId: TeamMemberIdSchema.nullable() }),
  /**
   * Lengthens, in both buckets, the lock of the tax residence certificate a transfer relied on (ADR 0041 § 6) to ten
   * years after the close of the fiscal year of the transfer, never shorter. Enqueued with the record of the transfer,
   * under the key `payroll.lock_payout_certificate:<statementId>`; each night for every transfer whose certificate is
   * not locked yet (`null`). A bucket that does not answer fails the run, never the transfer.
   */
  'payroll.lock_payout_certificate': z.object({ statementId: CommissionStatementIdSchema.nullable() }),
  /**
   * A member's « Où te verser » changed (ADR 0165 § 5): told to his own devices (his account, read with the write, so
   * that the job needs no service-role read), the version's id as its object.
   */
  'payroll.notify_payout_change': z.object({
    memberId: TeamMemberIdSchema,
    versionId: z.uuid(),
    userId: z.string().min(1),
    timeZone: z.string().min(1),
  }),
  'media.describe': z.object({
    creatorId: CreatorIdSchema,
    mediaAssetId: MediaAssetIdSchema,
    correlationId: z.string().min(1),
  }),
  /**
   * The media of an account's vault the owner asked to describe and that have no file yet, described by lots (ADR 0113
   * § 1, ADR 0145 § 5): each read from the platform into a folder of the job's own, described by the vision AI, reduced
   * to its picture, then erased. On the account's queue under `vaultDescribeJobKey`: one waiting run per account.
   * Queued by the owner's confirmed request and at the end of each vault sync (a request waiting for a file the sync
   * now lists); never on its own. A spent AI budget puts it off an hour. Replayable: a media linked is never taken again.
   */
  'media.describe_vault': z.object({
    creatorId: CreatorIdSchema,
    platformAccountId: PlatformAccountIdSchema,
    correlationId: z.string().min(1),
  }),
  /**
   * Her file's bytes are whole in the storage (CR-06 b): the job checks their size against what her phone declared and
   * marks the file received, then cleans it (metadata removed, format checked, fingerprint) into her library or finds
   * it a duplicate, and erases the raw bytes; its drop follows. One per file (job key), replayable step by step.
   */
  'content_drops.receive_file': z.object({
    creatorId: CreatorIdSchema,
    fileId: ContentDropFileIdSchema,
    correlationId: z.string().min(1),
  }),
  /**
   * Her video in a format the platforms do not read, converted into an H.264 MP4 (ADR 0070 § 3), in the queue
   * `content_drops:convert` where conversions pass one at a time: `content_drops.receive_file` hands it over and
   * never waits for it. Then as a receipt: format checked, fingerprint, medium or duplicate, raw bytes erased.
   */
  'content_drops.convert_file': z.object({
    creatorId: CreatorIdSchema,
    fileId: ContentDropFileIdSchema,
    correlationId: z.string().min(1),
  }),
  /**
   * Each hour (CR-06 c, ADR 0044 § 2, ADR 0055 § 7): a send left unfinished for 24 hours is refused, the agency is told
   * 7 days before an original goes, and the originals due are erased from the media storage (a withdrawn drop's at
   * once). Replayable: each step moves only what is still due, and says each thing once.
   */
  'content_drops.erase_originals': z.object({}),
  /**
   * A drop answering a content request has all its bytes (VEI-01 d3): enqueued in the transaction that writes
   * `content_drop_received`, under the key `content_drops.drop_received:<dropId>`, once per drop. Content drops only
   * announce it; the trend watch handles it (the idea that asked the request is `deposited`) and does nothing for a
   * request that no idea asked.
   */
  'content_drops.drop_received': z.object({
    creatorId: CreatorIdSchema,
    dropId: ContentDropIdSchema,
    requestId: ContentRequestIdSchema,
  }),
  /**
   * A photo or a video she dropped, kept as a new medium of her library, described by the vision AI with what the drop
   * says of it (ADR 0083 § 1). Enqueued in the transaction that keeps it, under `content_drops.describe_file:<id>`;
   * put off by itself when the day's budget is spent or the disk short. Nothing while her switch is off (§ 9).
   */
  'content_drops.describe_file': z.object({
    creatorId: CreatorIdSchema,
    mediaAssetId: MediaAssetIdSchema,
    correlationId: z.string().min(1),
  }),
  /**
   * A medium of hers was described: three captions are proposed for each live Reel that holds it, on a decision card
   * (ADR 0164 § 9). Enqueued after each description under `instagram_captions.propose:<id>`; put off by itself when the
   * day's budget is spent. Replayable: a Reel already asked is left alone.
   */
  'instagram_captions.propose': z.object({
    creatorId: CreatorIdSchema,
    mediaAssetId: MediaAssetIdSchema,
    correlationId: z.string().min(1),
  }),
  /** Every quarter of an hour: her next session described and validated becomes a release to read (ADR 0205 § 7). */
  'releases.prepare': z.object({}),
  /** Every minute: a session taken out of her drops takes its release back, and the owners hear of a removal nobody did (ADR 0205 § 4). */
  'releases.watch': z.object({}),
  /**
   * A script she sent, told step by step with its synthesis once each of its media is described (ADR 0083 § 6).
   * Enqueued when she sends it and after each of its media is described, under `content_drops.summarize_script:<id>`;
   * waits for the last description, puts itself off when the day's budget is spent. Nothing while her switch is off.
   */
  'content_drops.summarize_script': z.object({
    creatorId: CreatorIdSchema,
    dropId: ContentDropIdSchema,
    correlationId: z.string().min(1),
  }),
  /**
   * Each hour, and for one creator when her switch is turned on (ADR 0083 § 2, § 9): what waits for the vision or the
   * brain is enqueued again, each medium with no description of the prompt of now (none, or an older version and no
   * human's), each sent script with no synthesis of now. A job already waiting keeps its time.
   */
  'content_drops.describe_backlog': z.object({ creatorId: CreatorIdSchema.optional() }),
  /**
   * A photo or a video of her library gets its reduced picture for the agency's screen (ADR 0030 § 4, SC-04 lot c4),
   * whatever her switch of the descriptions. Enqueued in the transaction that keeps it, under
   * `content_drops.make_thumbnail:<id>`; tried once, made or not.
   */
  'content_drops.make_thumbnail': z.object({
    creatorId: CreatorIdSchema,
    mediaAssetId: MediaAssetIdSchema,
    correlationId: z.string().min(1),
  }),
  /** Each hour: each photo and video of a live drop never tried, its original still held, gets its picture's job. */
  'content_drops.thumbnail_backlog': z.object({}),
  /**
   * Each hour (SC-02, ADR 0056 § 2): each creator whose next script is due within the lead gets her request, with the
   * next structure of her queue that does not touch her limits, frozen. Replayable: one request per due day.
   */
  'scripts.ask_scripts': z.object({}),
  /**
   * The account's native scripts mirrored from the platform (ADR 0099 § 1 time 2): steps in the platform's order, prices
   * as they are, a script gone deactivated. Asked with each vault sync the owner asks, never by a cron for now;
   * replayable, writes nothing when nothing changed but the day's totals of its steps (ADR 0129 § 12).
   */
  'scripts.import_platform_scripts': z.object({
    creatorId: CreatorIdSchema,
    platformAccountId: PlatformAccountIdSchema,
    correlationId: z.string().min(1),
  }),
  /**
   * Every other minute (ADR 0161 § 13): a creation at Reveal whose answer was lost is looked for, then asked again only
   * when it is not there; a script taken back is deleted there once no fan is in the middle of it. Replayable.
   */
  'scripts.settle_creations': z.object({}),
  'providers.check_credentials': z.object({}),
  /**
   * Each minute (crontab, ADR 0050 § 3): every connected sales feed reads its register after the stored cursor, the
   * lines and the cursor written in one transaction. Replayable: a line already recorded is skipped.
   */
  'connector.read_sales': z.object({
    /** Enqueued by a webhook delivery: read now. Without it (the minute's crontab), a feed whose webhook works waits
     * for its hourly catch-up (ADR 0050 § 3). */
    woken: z.boolean().optional(),
  }),
  /**
   * The automatic check of a fortnight after a switch to the platform's net (CRM-04 lot b3): the crontab's, on the 2nd
   * and the 17th, checks the fortnight just over; a mismatch enqueues `recheck` 24 hours later, which alone publishes
   * `sales_feed_mismatch` when the register and the statistics still differ. Nothing is kept in `sales_feed_checks`.
   */
  'connector.check_sales': z.object({
    recheck: z.object({ platform: PlatformSchema, from: PayPeriodSchema }).optional(),
  }),
  /**
   * Each hour (ADR 0081 § 3): the platform's statistics of each linked creator account's day, today and yesterday, or
   * the 31 last days at 5 h in the platform's zone and until a reading of 31 days went through since the key was
   * verified. Counters only, rewritten at each reading; no call once fewer than 100 of the day's 500 are left.
   */
  'connector.read_daily_stats': z.object({}),
  /**
   * Each hour (ADR 0120 § 3): the page views, clicks and robots of every redirect link its owner attached, hour by
   * hour, one creator at a time. Totals only; an hour once closed is never written again.
   */
  'connector.read_link_hours': z.object({}),
  /**
   * Each hour (ADR 0018, avenant du 25/12/2026): the team's notes about every fan of each linked account, read with the
   * agency key once a day; the hours between only finish what a stop of the platform left. A note unchanged is not
   * written again.
   */
  'connector.read_fan_notes': z.object({}),
  /**
   * Each quarter of an hour (« Ses fans en ligne », 26/12/2026): how many fans of each linked account are online, one
   * number and never who. A reading that fails leaves a hole; the next quarter is the retry.
   */
  'connector.count_online_fans': z.object({}),
  /**
   * Each hour (ADR 0120 § 2): the recent media of every connected Instagram account, their numbers where a step is to
   * fill, and the stories online. A step kept is never written again, so a run replayed adds nothing.
   */
  'connector.read_instagram': z.object({}),
  /**
   * The photo of a creator just imported from a platform (CRM-07 a2b, ADR 0069 § 3): read again from the platform's
   * model list, fetched, re-encoded and kept in the media bucket under `creators/<id>/avatar`. Replayable: the object
   * is written over and `creators.avatar_key` set to the same key.
   */
  'connector.copy_avatar': z.object({
    platform: PlatformSchema,
    platformModelId: z.string().min(1).max(200),
    creatorId: CreatorIdSchema,
  }),
  ...TELEGRAM_JOB_PAYLOADS,
} as const satisfies Record<JobName, z.ZodType>;

export type JobPayload<J extends JobName> = z.infer<(typeof JOB_PAYLOADS)[J]>;

/**
 * Attempts before Graphile gives a job up (it then stays in its table, counted by `/ready` as dead). Graphile's own
 * default is 25: a rerun of `respond` pays the LLM again, a broken payload would loop for a day. A cron job runs
 * once; the next tick is its retry.
 */
export const JOB_MAX_ATTEMPTS = {
  'conversation.respond': 3,
  // The same as `MAX_SEND_ATTEMPTS` (conversations): its last attempt is the one that closes a send as failed.
  'conversation.send': 5,
  'conversation.follow_up': 3,
  'conversation.after_sale': 3,
  // Its key holds one per step and trigger; a draft of the same key is never written twice.
  'conversation.script_after_media': 3,
  'conversation.record_facts': 3,
  'conversation.reopen': 3,
  // Safety jobs (`SAFETY_JOBS`, bilan robustesse 10/12): three attempts let a pooler saturated for a few seconds drop the
  // read of her alert words. Nine span about 1 h 20 (Graphile waits exp(n) seconds after the n-th failure), and the last
  // one tells the owners.
  'conversation.watch_keywords': 9,
  'conversation.check_age': 9,
  // Each day: a failed sweep would leave a day without the age watch, so it retries as the two above.
  'conversation.sweep_age': 9,
  // Each day: the next run is the retry.
  'conversation.measure_time_waster': 1,
  // Each minute: the next run is the retry.
  'conversation.release_unavailable': 1,
  // Each minute: the next run is the retry.
  'conversation.release_age_cleared': 1,
  // Each minute: the next run is the retry.
  'conversation.resume_stopped': 1,
  'conversation.settle_placed': 3,
  'connector.dispatch': 1,
  'connector.poll': 3,
  'connector.reconcile': 3,
  // The dispatcher asks again a minute later.
  'connector.read_by_key': 1,
  // Asked again by the panel while it stays unknown: no retry of its own.
  'connector.read_conversation': 1,
  'connector.vault_sync': 3,
  'fans.refresh_summary': 3,
  // Replayable: it reads from where the last read stopped (`conversations.card_read_through`).
  'fans.read_card': 3,
  // Each week: the next week is the retry; a conversation's own job carries the pass.
  'fans.reread_cards': 1,
  // Replayable: a batch read twice writes the same values once, and its cursor is in its payload.
  'fans.reread_card': 3,
  'fans.purge_facts': 1,
  'rate_limit.purge': 1,
  // Every minute: the next run is the retry.
  'view_as.close_expired': 1,
  'backups.check': 1,
  // Every ten minutes: the next run is the retry.
  'rewards.evaluate': 1,
  // Right after her gesture; the ten-minute run is the net.
  'rewards.evaluate_creator': 3,
  // Each hour: the next run is the retry; an alert is published once per episode.
  'ai_usage.check_credits': 1,
  'notifications.recap': 3,
  // The next minute re-reads the window: one try is enough.
  'alerts.route': 1,
  'alerts.agency': 1,
  'alerts.remind_safety': 1,
  'alerts.remind_sessions': 1,
  // Replayable: each account is told once per sale (`notification_deliveries`), so a retry tells only the ones missed.
  'notifications.creator_sale': 5,
  // Every five minutes, and each notification rings once: the next run is the retry.
  'notifications.creator_notices': 1,
  // Every minute, and each notification rings once: the next run is the retry.
  'notifications.team_notices': 1,
  // Replayable: told once per task and start (`notification_deliveries`).
  'creator_tasks.remind': 3,
  // Replayable: one tip moves one order at most (`custom_orders.deposit_sale_id` unique), a refund is told once.
  'custom_orders.deposit': 5,
  // Each five minutes: the next run is the retry, and an order is told once (unique index on its event).
  'custom_orders.unanswered': 1,
  'creator_questions.tick': 1,
  // Replayable: the request is written under the idea's id, the idea moves only from `suggested`.
  'creator_tasks.suggestion_decided': 5,
  // Each hour: the next run is the retry, and a week is written once.
  'creator_week.plan': 1,
  // Each hour: the next run is the retry, and a week is frozen once.
  'weekly_review.compute': 1,
  // Each hour: the next run is the retry, and an account is told once a morning.
  'morning_brief.announce': 1,
  'morning_brief.announce_creators': 1,
  'scheduling.make_shifts': 1,
  'scheduling.lapse_swaps': 1,
  // Twice a month, reading the register only: a failure is worth a retry, and the event is published once anyway.
  // Nine attempts: Graphile waits e^n seconds between them, so they cover about 1 h 20 instead of 10 s (grande recette
  // 04/12: three attempts let a one-minute outage drop the fortnight's check).
  'scheduling.check_agency_shares': 9,
  // Every five minutes, looking back a quarter of an hour: the next run is the retry, the event is published once.
  'scheduling.check_uncovered': 1,
  'scheduling.check_not_taken': 1,
  'scheduling.check_reports': 1,
  // Every five minutes, and each reminder rings once: the next run is the retry.
  'scheduling.remind_reports': 1,
  'scheduling.notify_incident': 3,
  'team.apply_roles': 1,
  'team.member_departure': 5,
  // Hourly, once per departure: the next run is the retry.
  'team.check_departures': 1,
  // Every minute: the next run is the retry.
  'owners.watch': 1,
  // A recalculation is replayable and writes nothing when nothing changed; the hourly one catches up anyway.
  'payroll.recalculate': 5,
  'payroll.recalculate_open': 1,
  // The ECB may be down for a minute; the next hour reads the 90 days again anyway.
  'payroll.fetch_exchange_rates': 3,
  // Replayable: each document has its key, and a failed run wrote nothing.
  'payroll.issue_invoices': 5,
  // Replayable: it only enqueues, and each enqueue replaces the waiting run of its statement.
  'payroll.requeue_invoice_issues': 5,
  // Graphile waits exp(n) seconds after the n-th failure: nine attempts span a little more than an hour (ADR 0037 § 5),
  // through a short outage of a bucket, before the last one tells the owner.
  'payroll.render_invoice_pdf': 9,
  'payroll.mirror_invoice_pdf': 9,
  // Replayable, and a few seconds each: a lapse or an alert already written is left as it is. Twenty-five attempts
  // span about four days (exp(n) seconds, at most exp(10) between two), through any outage at the deadline; the hourly
  // sweep catches a run that still failed, or a job lost.
  'payroll.lapse_invoice': 25,
  'payroll.announce_invoice_contest': 25,
  // Each hour: the next run is the retry.
  'payroll.sweep_invoice_acceptance': 1,
  // Each hour: the next run is the retry, and a document is said once.
  'payroll.remind_documents': 1,
  // Each morning, and replayable: an invoice is said once per type, and a day missed is caught up by the next one.
  'payroll.remind_due_invoices': 5,
  // Each night: the next night is the retry, and an erasure is recorded once its file is gone.
  'payroll.purge_refused_documents': 1,
  // Replayable: it writes only the settlements still missing, under the contractor's lock.
  'payroll.settle_documents': 5,
  // Replayable: a lock only lengthens, and the run records it once; the night's run takes again what failed.
  'payroll.lock_payout_certificate': 5,
  'payroll.notify_payout_change': 5,
  'media.describe': 3,
  // A storage or an ffmpeg that does not answer: a few tries; a spent budget is not a failure, the run puts itself off.
  'media.describe_vault': 3,
  // Graphile waits exp(n) seconds after the n-th failure: nine attempts span a little more than an hour, through a
  // short outage of the storage; a file left waiting is sent again by her phone.
  'content_drops.receive_file': 9,
  // As a receipt: a storage out, a machine short of disk or a conversion killed by its time limit are retried.
  'content_drops.convert_file': 9,
  // Each hour: the next run is the retry.
  'content_drops.erase_originals': 1,
  // Replayable: the idea moves only from `suggested`.
  'content_drops.drop_received': 5,
  // Every model failed (an outage, a refusal): a few tries; a spent budget is not a failure, the job puts itself off.
  'content_drops.describe_file': 5,
  // Every model failed: a few tries; a spent budget is not a failure, the job puts itself off.
  'instagram_captions.propose': 5,
  /** The next run finds the same session or the same removal: no retry of its own. */
  'releases.prepare': 1,
  'releases.watch': 1,
  // The same: every model failed, or its answer did not tell the script's steps; a spent budget puts it off.
  'content_drops.summarize_script': 5,
  // Each hour: the next run is the retry.
  'content_drops.describe_backlog': 1,
  // A storage or an ffmpeg that does not answer: a few tries; a file ffmpeg cannot read is not a failure.
  'content_drops.make_thumbnail': 5,
  // Each hour: the next run is the retry.
  'content_drops.thumbnail_backlog': 1,
  // Each hour: the next run is the retry.
  'scripts.ask_scripts': 1,
  // A platform that did not answer: a few tries; a failed read changes nothing for the account.
  'scripts.import_platform_scripts': 3,
  // Every other minute: the next run is the retry.
  'scripts.settle_creations': 1,
  'providers.check_credentials': 1,
  // Each minute: the next run is the retry, from the cursor the last committed read left.
  'connector.read_sales': 1,
  // Twice a month and its recheck: a refusal of the platform (429, outage) is worth a retry, and a mismatch is
  // published once per platform and fortnight whatever the attempts. Nine attempts cover about 1 h 20 (see above).
  'connector.check_sales': 9,
  // A platform or a storage out for a while: a few tries over some minutes, then her initials stay.
  'connector.copy_avatar': 5,
  // Each hour: the next run is the retry, and a reading is replayable (each row written over).
  'connector.read_daily_stats': 1,
  // Each hour as well: the next run is the retry, and an open hour is written over.
  'connector.read_link_hours': 1,
  // Each hour: the next run is the retry, and reading a note again writes nothing.
  'connector.read_fan_notes': 1,
  // Each quarter of an hour: a later try would count another moment.
  'connector.count_online_fans': 1,
  // Each hour: the next run is the retry, and a step kept is never written again.
  'connector.read_instagram': 1,
  'telegram.dispatch_polls': 1,
  'telegram.poll_updates': 1,
  // Each hour (ADR 0162): plans, refreshes and writes; replayable by its keys, the next run is the retry.
  'telegram.channel_week': 1,
  // Each minute: a post leaves `planned` before Telegram is called, so a retry never sends it twice.
  'telegram.channel_send': 1,
} as const satisfies Record<JobName, number>;

/**
 * The vision AI's tries on a dropped medium (recette créatrice, anomaly 2): the describing job's attempts, counted on
 * the medium (`media_assets.description_failures`); past them, it waits for the agency (« Réessayer », or written).
 */
export const DESCRIPTION_TRIES = JOB_MAX_ATTEMPTS['content_drops.describe_file'];

/** Jobs debounced per conversation: a new one replaces the pending one (`jobKeyMode: 'replace'`). */
export const DEBOUNCED_JOBS = [
  'conversation.respond',
  'conversation.follow_up',
  'fans.refresh_summary',
  'fans.read_card',
] as const;

export function queueNameFor(conversationId: string): `conv:${string}` {
  return `conv:${conversationId}`;
}

/** The one opening job of a creator (P3-14): a later deferral replaces it, it never runs twice for one opening. */
export function reopenJobKey(creatorId: string): string {
  return `conversation.reopen:${creatorId}`;
}

/**
 * The reopening at the end of her pause (ADR 0148 § 1): a key of its own, so that her hours, which move
 * `reopenJobKey`, never move it, and a new pause replaces it.
 */
export function pauseEndJobKey(creatorId: string): string {
  return `conversation.reopen:pause:${creatorId}`;
}

/** The one settling of a placed draft (ADR 0086 § 5): placed again, it is not scheduled twice. */
export function settlePlacedJobKey(draftId: string): string {
  return `conversation.settle_placed:${draftId}`;
}

export function accountQueueNameFor(platformAccountId: string): `account:${string}` {
  return `account:${platformAccountId}`;
}

/** The one waiting `media.describe_vault` of an account (ADR 0113 § 5): a sync, a lot or the hour never stack two. */
export function vaultDescribeJobKey(platformAccountId: string): string {
  return `media.describe_vault:${platformAccountId}`;
}

/** The one age check of a conversation per reach: a whole read never replaces, nor is replaced by, a recent one. */
export function checkAgeJobKey(conversationId: string, whole: boolean): string {
  return `conversation.check_age:${whole ? 'whole' : 'recent'}:${conversationId}`;
}

export function jobKeyFor(job: JobName, conversationId: string): string {
  return `${job}:${conversationId}`;
}

/** Seconds between two answers owed when a stop is lifted: the fans who waited are answered one after the other. */
export const RESUME_SPACING_SECONDS = 15;

/**
 * When the answer owed to the fan at `index` (0 = the one who has waited longest) runs after a stop is lifted:
 * the first right away, then one every `RESUME_SPACING_SECONDS`, so that a long stop does not wake every model call
 * and every send at the same second.
 */
export function resumeRunAt(index: number, now: Date): Date {
  return new Date(now.getTime() + index * RESUME_SPACING_SECONDS * 1_000);
}

/**
 * The background jobs that write a creator's rows under the app role, one creator at a time (ADR 0087, avenant du
 * 20/11/2026): a closed list. Each name has row policies written for it, which compare it with `app.job`; the door
 * (`withTenantJob`) refuses any other.
 */
export const TenantJobSchema = z.enum([
  'daily_stats',
  'media_insights',
  'link_hours',
  'drop_media',
  'telegram_channel',
  'creator_decisions',
  'creator_questions',
  'ask_scripts',
  'releases',
]);
export type TenantJob = z.infer<typeof TenantJobSchema>;
