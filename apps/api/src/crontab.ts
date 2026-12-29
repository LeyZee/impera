import { JOB_MAX_ATTEMPTS, type JobName } from '@impera/contracts';
import { sql, type Database } from '@impera/db';
import { parseCronItems, type CronItem, type ParsedCronItem } from 'graphile-worker';
import { z } from 'zod';

export interface CronJob extends CronItem {
  readonly task: JobName;
}

/**
 * Periodic jobs (ADR 0006). Each takes its attempts from the contract (`JOB_MAX_ATTEMPTS`), so a retry a job promises
 * happens (`crontab.test.ts`). In code rather than in a Graphile `crontab` file: the text format refuses dots in
 * task names (`connector.dispatch`), and here each entry is checked against the contract's job names.
 */
const CRON_JOBS: readonly CronJob[] = [
  // Enqueues one poll per platform account on its serial queue `account:<id>` (P0-06). No backfill: minutes
  // missed during an outage are not replayed, the next run polls everything anyway.
  {
    task: 'connector.dispatch',
    match: '* * * * *',
    options: { backfillPeriod: 0, maxAttempts: JOB_MAX_ATTEMPTS['connector.dispatch'] },
  },
  // Reveal's register of sales and refunds, read from its stored cursor (ADR 0050 § 3): Reveal's own advice is one
  // call a minute. No backfill: the cursor keeps the place, the next run reads what was missed.
  {
    task: 'connector.read_sales',
    match: '* * * * *',
    options: { backfillPeriod: 0, maxAttempts: JOB_MAX_ATTEMPTS['connector.read_sales'] },
  },
  // The automatic check of the sales feed (CRM-04 b3): on the 2nd and the 17th, the fortnight just over, in the
  // platform's zone; a mismatch is looked at again a day later. No backfill: a missed run waits for the next fortnight,
  // the manual check of Réglages stays.
  {
    task: 'connector.check_sales',
    match: '0 6 2,17 * *',
    options: { backfillPeriod: 0, maxAttempts: JOB_MAX_ATTEMPTS['connector.check_sales'] },
  },
  // The platform's daily statistics of each linked account (ADR 0081 § 3): the job picks its days in the platform's
  // zone, the 31 last at 5 h there, so the server's zone does not matter. No backfill: the next hour reads again.
  {
    task: 'connector.read_daily_stats',
    match: '7 * * * *',
    options: { backfillPeriod: 0, maxAttempts: JOB_MAX_ATTEMPTS['connector.read_daily_stats'] },
  },
  // The hours of every attached redirect link (ADR 0120 § 3): a quarter past, so that the hour just over is read ten
  // minutes after its end and closes. No backfill: the next hour reads the same window again.
  {
    task: 'connector.read_link_hours',
    match: '15 * * * *',
    options: { backfillPeriod: 0, maxAttempts: JOB_MAX_ATTEMPTS['connector.read_link_hours'] },
  },
  // The team's notes about the fans (ADR 0018, avenant du 25/12/2026): the job reads an account once a day, and tries
  // again each hour until it went through. No backfill: the next hour does it.
  {
    task: 'connector.read_fan_notes',
    match: '37 * * * *',
    options: { backfillPeriod: 0, maxAttempts: JOB_MAX_ATTEMPTS['connector.read_fan_notes'] },
  },
  // Her Instagram numbers (ADR 0120 § 2): hourly, so that the step of one hour is filled without knowing when she
  // publishes. No backfill: the next hour reads what is still due.
  {
    task: 'connector.read_instagram',
    match: '25 * * * *',
    options: { backfillPeriod: 0, maxAttempts: JOB_MAX_ATTEMPTS['connector.read_instagram'] },
  },
  // The agency's percentage of each creator against her part read on the register (CRM-04 lot d3): the same days,
  // half an hour later, the fortnight just over in the agency's zone. No backfill: a missed run waits for the next
  // fortnight, and the event is published once per account and fortnight anyway.
  {
    task: 'scheduling.check_agency_shares',
    match: '30 6 2,17 * *',
    options: { backfillPeriod: 0, maxAttempts: JOB_MAX_ATTEMPTS['scheduling.check_agency_shares'] },
  },
  // What a member no longer `active` still held (a takeover, a routed conversation) is handed back within the minute
  // (EQ-13): he already reads none of it. No backfill: the next run finds them all anyway.
  {
    task: 'conversation.release_unavailable',
    match: '* * * * *',
    options: { backfillPeriod: 0, maxAttempts: JOB_MAX_ATTEMPTS['conversation.release_unavailable'] },
  },
  // The week's re-read of the fan cards (ADR 0085 § 7, amendement du 21/11): Monday at 4 h, when the night spends
  // least; each conversation's batches then wait for the day's room. No backfill: a missed week waits for the next.
  {
    task: 'fans.reread_cards',
    match: '0 4 * * 1',
    options: { backfillPeriod: 0, maxAttempts: JOB_MAX_ATTEMPTS['fans.reread_cards'] },
  },
  // A conversation handed over for his age, whose age a person confirmed since, goes back to the agent within the
  // minute (ADR 0178 § 3): « La sourdine tombe, Lyah et les ventes reprennent ». No backfill: the next run finds them.
  {
    task: 'conversation.release_age_cleared',
    match: '* * * * *',
    options: { backfillPeriod: 0, maxAttempts: JOB_MAX_ATTEMPTS['conversation.release_age_cleared'] },
  },
  // Lyah stopped by the system (a guard, no model, the day's cap) and nobody took the conversation: back to her once
  // the agency's delay is past (ADR 0195 § 2). No backfill: the next run finds them.
  {
    task: 'conversation.resume_stopped',
    match: '* * * * *',
    options: { backfillPeriod: 0, maxAttempts: JOB_MAX_ATTEMPTS['conversation.resume_stopped'] },
  },
  // Every stored conversation read again by the age watch, by day: what it finds rings the team. No backfill: the
  // next run reads everything anyway.
  {
    task: 'conversation.sweep_age',
    match: '20 10 * * *',
    options: { backfillPeriod: 0, maxAttempts: JOB_MAX_ATTEMPTS['conversation.sweep_age'] },
  },
  // Each creator's time-waster rule measured against its control group, by day (ADR 0135 § E): stopped if the
  // treated lose more fans than the control. No backfill: the next run reads everything anyway.
  {
    task: 'conversation.measure_time_waster',
    match: '35 6 * * *',
    options: { backfillPeriod: 0, maxAttempts: JOB_MAX_ATTEMPTS['conversation.measure_time_waster'] },
  },
  // Re-checks the saved AI service keys (ADR 0016): credit, revoked keys, recovery after a refusal. No backfill:
  // the next run checks everything anyway.
  {
    task: 'providers.check_credentials',
    match: '*/15 * * * *',
    options: { backfillPeriod: 0, maxAttempts: JOB_MAX_ATTEMPTS['providers.check_credentials'] },
  },
  // Telegram notifications (ADR 0020). The scan is the trigger's safety net: an event whose trigger could not
  // enqueue is read within the minute. The polls read the groups the bots sit in; the digest decides each hour
  // whether it is morning somewhere; the purge drops the deliveries past their retention.
  // The minute's scan is a safety net: one try, the next minute is its retry (the trigger's own scan keeps the
  // contract's 25).
  // The alerts of each creator's tab (ADR 0150 lot 2): each minute re-reads the last half hour, an event rings once.
  {
    task: 'alerts.route',
    match: '* * * * *',
    options: { backfillPeriod: 0, maxAttempts: JOB_MAX_ATTEMPTS['alerts.route'] },
  },
  // The agency's alerts to the owners (27/11/2026), and the safety relays nobody took, rung again every 5 minutes.
  {
    task: 'alerts.agency',
    match: '* * * * *',
    options: { backfillPeriod: 0, maxAttempts: JOB_MAX_ATTEMPTS['alerts.agency'] },
  },
  {
    task: 'alerts.remind_safety',
    match: '* * * * *',
    options: { backfillPeriod: 0, maxAttempts: JOB_MAX_ATTEMPTS['alerts.remind_safety'] },
  },
  // The AI's platform sessions to reconnect (décision du 27/11/2026): at the agency's hour, an hour later if nothing
  // changed, and 2 h before a token dies. Each ring once per account, day and token: a run again rings nothing new.
  {
    task: 'alerts.remind_sessions',
    match: '*/5 * * * *',
    options: { backfillPeriod: 0, maxAttempts: JOB_MAX_ATTEMPTS['alerts.remind_sessions'] },
  },
  // ADR 0162: her channel's week, planned from Saturday 18 h, refreshed the day before at 18 h, written ahead.
  {
    task: 'telegram.channel_week',
    match: '5 * * * *',
    options: { backfillPeriod: 0, maxAttempts: JOB_MAX_ATTEMPTS['telegram.channel_week'] },
  },
  // Its posts at their drawn minute.
  {
    task: 'telegram.channel_send',
    match: '* * * * *',
    options: { backfillPeriod: 0, maxAttempts: JOB_MAX_ATTEMPTS['telegram.channel_send'] },
  },
  {
    task: 'telegram.dispatch_polls',
    match: '* * * * *',
    options: { backfillPeriod: 0, maxAttempts: JOB_MAX_ATTEMPTS['telegram.dispatch_polls'] },
  },
  // Her drops' originals (CR-06 c, ADR 0044 § 2): unfinished sends refused after 24 h, the agency told 7 days before an
  // original goes, the originals due erased, a withdrawn drop's within the hour. No backfill: the next run finds them.
  {
    task: 'content_drops.erase_originals',
    match: '20 * * * *',
    options: { backfillPeriod: 0, maxAttempts: JOB_MAX_ATTEMPTS['content_drops.erase_originals'] },
  },
  // What waits for the vision or the brain (ADR 0083 § 2, § 9): media dropped while her switch was off or described with
  // an older prompt, scripts whose synthesis is older than a description. No backfill: the next run finds them.
  {
    task: 'content_drops.describe_backlog',
    match: '35 * * * *',
    options: { backfillPeriod: 0, maxAttempts: JOB_MAX_ATTEMPTS['content_drops.describe_backlog'] },
  },
  // The reduced pictures of her media for the agency's screen (SC-04 lot c4): those never tried, their original held.
  // No backfill: the next run finds them.
  {
    task: 'content_drops.thumbnail_backlog',
    match: '50 * * * *',
    options: { backfillPeriod: 0, maxAttempts: JOB_MAX_ATTEMPTS['content_drops.thumbnail_backlog'] },
  },
  // Her scripts (SC-02, ADR 0056 § 2): each creator's next one asked a week before it is due, in her own day; one
  // request per due day, so a replay or a missed hour asks nothing twice. No backfill: the next run catches up.
  // Her week (ADR 0140 § 2): each creator whose Sunday 18 h has passed gets the week after as a draft for the owner,
  // refreshed each hour until he validates it. No backfill: the next hour computes it on the stock of then.
  {
    task: 'creator_week.plan',
    match: '50 * * * *',
    options: { backfillPeriod: 0, maxAttempts: JOB_MAX_ATTEMPTS['creator_week.plan'] },
  },
  // The owner's weekly review (ADR 0194 § 1): each hour, the week just over computed and frozen once his hour of
  // Monday has come in the agency's zone; a week already frozen is left as it was. No backfill: the next hour catches up.
  {
    task: 'weekly_review.compute',
    match: '40 * * * *',
    options: { backfillPeriod: 0, maxAttempts: JOB_MAX_ATTEMPTS['weekly_review.compute'] },
  },
  // « Ton point du matin » (ADR 0202 § 1): just after each hour, so that an owner's 9 o'clock rings at 9 o'clock.
  {
    task: 'morning_brief.announce',
    match: '2 * * * *',
    options: { backfillPeriod: 0, maxAttempts: JOB_MAX_ATTEMPTS['morning_brief.announce'] },
  },
  // « Ton matin » (ADR 0202, avenant): the same, each creator at her own hour, in her own zone.
  {
    task: 'morning_brief.announce_creators',
    match: '2 * * * *',
    options: { backfillPeriod: 0, maxAttempts: JOB_MAX_ATTEMPTS['morning_brief.announce_creators'] },
  },
  {
    task: 'scripts.ask_scripts',
    match: '25 * * * *',
    options: { backfillPeriod: 0, maxAttempts: JOB_MAX_ATTEMPTS['scripts.ask_scripts'] },
  },
  // The creations at Reveal left without an answer, and the scripts taken back (ADR 0161 § 13). No backfill: the next
  // run finds them all anyway.
  {
    task: 'scripts.settle_creations',
    match: '*/2 * * * *',
    options: { backfillPeriod: 0, maxAttempts: JOB_MAX_ATTEMPTS['scripts.settle_creations'] },
  },
  // No hourly identity of her native scripts any more (ADR 0161 § 5): the agent offers only the recognised copy of a
  // script of ours, with our description, and reads no identity. The identity job and its tasks are gone (21/11/2026).
  // Her facts about a fan last seen a year ago go (security.md, P3-02).
  {
    task: 'fans.purge_facts',
    match: '45 3 * * *',
    options: { backfillPeriod: 0, maxAttempts: JOB_MAX_ATTEMPTS['fans.purge_facts'] },
  },
  // The rate limiter's ended windows go, and the hashed IPs and accounts they counted with them (ADR 0027).
  {
    task: 'rate_limit.purge',
    match: '*/10 * * * *',
    options: { backfillPeriod: 0, maxAttempts: JOB_MAX_ATTEMPTS['rate_limit.purge'] },
  },
  // A « Voir comme » past its time is closed and its end written in the journal (EQ-19): a viewer who shut his tab
  // never asks again, and the journal must still say when the view ended.
  {
    task: 'view_as.close_expired',
    match: '* * * * *',
    options: { backfillPeriod: 0, maxAttempts: JOB_MAX_ATTEMPTS['view_as.close_expired'] },
  },
  // A daily export missing for 26 hours alerts the owner (ADR 0028 § 5); the next hour is the retry.
  {
    task: 'backups.check',
    match: '17 * * * *',
    options: { backfillPeriod: 0, maxAttempts: JOB_MAX_ATTEMPTS['backups.check'] },
  },
  // What each chatter earned in the game (ADR 0104 § 12 to § 15), noted within ten minutes of the fact; the reveal
  // waits for them to open the app, and nothing is ever sent to bring them back (§ 18).
  {
    task: 'rewards.evaluate',
    match: '*/10 * * * *',
    options: { backfillPeriod: 0, maxAttempts: JOB_MAX_ATTEMPTS['rewards.evaluate'] },
  },
  // AI credits under five days, under two or empty alert the owner, once per level and line (ADR 0091 § 4); a provider
  // that refuses for lack of credits or quota alerts once per episode, within five minutes (§ 6).
  {
    task: 'ai_usage.check_credits',
    match: '*/5 * * * *',
    options: { backfillPeriod: 0, maxAttempts: JOB_MAX_ATTEMPTS['ai_usage.check_credits'] },
  },
  // The running templates make their shifts four weeks ahead (EQ-02); each occurrence is made once, so the hour that
  // follows a failure, a member back from leave or a new day simply catches up.
  {
    task: 'scheduling.make_shifts',
    match: '41 * * * *',
    options: { backfillPeriod: 0, maxAttempts: JOB_MAX_ATTEMPTS['scheduling.make_shifts'] },
  },
  // A swap proposal lapses once one of its shifts started, was cancelled or changed hands or hours (ADR 0031). Each
  // acceptance and revert enqueues it too; the quarter hour catches a shift that started or was changed by hand.
  {
    task: 'scheduling.lapse_swaps',
    match: '*/15 * * * *',
    options: { backfillPeriod: 0, maxAttempts: JOB_MAX_ATTEMPTS['scheduling.lapse_swaps'] },
  },
  // A declared report against what the platform read during its shift (ADR 0073 § 4): every five minutes, the reports
  // whose comparison became complete (window over, a quarter of an hour, the register read to its end since) and
  // within the threshold are validated in the name of the automatic check. No backfill: the next run finds them all.
  {
    task: 'scheduling.check_reports',
    match: '*/5 * * * *',
    options: { backfillPeriod: 0, maxAttempts: JOB_MAX_ATTEMPTS['scheduling.check_reports'] },
  },
  // « Compte sans personne » (ADR 0094 § 1): the créneaux begun in the last quarter of an hour with nobody answering,
  // a fan having written in the 24 hours before; one event per account and créneau. No backfill: the next run looks back.
  {
    task: 'scheduling.check_uncovered',
    match: '1,6,11,16,21,26,31,36,41,46,51,56 * * * *',
    options: { backfillPeriod: 0, maxAttempts: JOB_MAX_ATTEMPTS['scheduling.check_uncovered'] },
  },
  // What the agency asked of a creator (trou 9 du 21/11): a request, a script, a proposition, her week validated, a fan's
  // order to answer (audit du 06/12, point 1), told to her accounts once each. The run looks back half an hour; no backfill, the next run finds them all.
  {
    task: 'notifications.creator_notices',
    match: '3,8,13,18,23,28,33,38,43,48,53,58 * * * *',
    options: { backfillPeriod: 0, maxAttempts: JOB_MAX_ATTEMPTS['notifications.creator_notices'] },
  },
  // What the team is told on its phones (EQ-12, audit du 24/12/2026): a shift given, moved or starting, a swap, a leave,
  // what a creator told her agency. Every minute, since a shift starts on one. The run looks back half an hour.
  {
    task: 'notifications.team_notices',
    match: '* * * * *',
    options: { backfillPeriod: 0, maxAttempts: JOB_MAX_ATTEMPTS['notifications.team_notices'] },
  },
  // The agency's net on a fan's order (audit du 06/12, point 1): each order past her « Temps pour répondre », one event per
  // order; nothing while no delay is typed. No backfill: the next run sees them all.
  {
    task: 'custom_orders.unanswered',
    match: '2,7,12,17,22,27,32,37,42,47,52,57 * * * *',
    options: { backfillPeriod: 0, maxAttempts: JOB_MAX_ATTEMPTS['custom_orders.unanswered'] },
  },
  // « Demander à la modèle » (ADR 0210): her phone once at each of her moments, the agency's once when a question drags.
  // No backfill: a moment missed by the worker is left to her next one.
  {
    task: 'creator_questions.tick',
    match: '0,5,10,15,20,25,30,35,40,45,50,55 * * * *',
    options: { backfillPeriod: 0, maxAttempts: JOB_MAX_ATTEMPTS['creator_questions.tick'] },
  },
  // « Chatteur pas là » (ADR 0094 § 1): the shifts whose member has not taken them the agency's delay after their start,
  // one event per shift; nothing while no delay is set. No backfill: the next run looks back.
  {
    task: 'scheduling.check_not_taken',
    match: '4,9,14,19,24,29,34,39,44,49,54,59 * * * *',
    options: { backfillPeriod: 0, maxAttempts: JOB_MAX_ATTEMPTS['scheduling.check_not_taken'] },
  },
  // The member of a shift ended without its report is reminded on his phone (ADR 0077): 15 minutes after its end, then
  // 12 hours after, each within its window. Each reminder rings once; no backfill, the next run finds them all.
  {
    task: 'scheduling.remind_reports',
    match: '*/5 * * * *',
    options: { backfillPeriod: 0, maxAttempts: JOB_MAX_ATTEMPTS['scheduling.remind_reports'] },
  },
  // Her releases (ADR 0205 § 7): her next session, described and validated, becomes one to read. No backfill: the next
  // run finds the same session.
  {
    task: 'releases.prepare',
    match: '*/15 * * * *',
    options: { backfillPeriod: 0, maxAttempts: JOB_MAX_ATTEMPTS['releases.prepare'] },
  },
  // A session taken out of her drops takes its release back within the minute, and the owners hear of a part still in
  // Reveal before its hour (ADR 0205 § 4). No backfill: the next minute reads everything again.
  {
    task: 'releases.watch',
    match: '* * * * *',
    options: { backfillPeriod: 0, maxAttempts: JOB_MAX_ATTEMPTS['releases.watch'] },
  },
  // The media of the parts Impera will program go into her vault at Reveal, apart from the minute's watch: a video takes
  // its time. No backfill: the next run finds what is left.
  {
    task: 'releases.shelve',
    match: '*/5 * * * *',
    options: { backfillPeriod: 0, maxAttempts: JOB_MAX_ATTEMPTS['releases.shelve'] },
  },
  // The owners (ADR 0096): a removal whose 72 hours ended is applied within the minute, and each change among the
  // owners is told to them in the app. No backfill: the next minute reads everything again.
  {
    task: 'owners.watch',
    match: '* * * * *',
    options: { backfillPeriod: 0, maxAttempts: JOB_MAX_ATTEMPTS['owners.watch'] },
  },
  // A role dated for a 1st or a 16th becomes the member's on that day (Charles, 28/10): each record takes the role in
  // force today, before the hour's recalculation. A run missed is caught up by the next one, no backfill.
  {
    task: 'team.apply_roles',
    match: '3 * * * *',
    options: { backfillPeriod: 0, maxAttempts: JOB_MAX_ATTEMPTS['team.apply_roles'] },
  },
  // A departure applied a day ago and more whose member's Reveal access was not seen removed is said to the owners
  // (ADR 0166 § 8, audit of 06/12): once per departure, a run missed is caught by the next one.
  {
    task: 'team.check_departures',
    match: '17 * * * *',
    options: { backfillPeriod: 0, maxAttempts: JOB_MAX_ATTEMPTS['team.check_departures'] },
  },
  // Pay's drafts of every open period, computed again each hour (EQ-04): what a report, a rate or a change of period
  // brought, should its own job have been missed. A run that finds nothing new writes nothing.
  {
    task: 'payroll.recalculate_open',
    match: '23 * * * *',
    options: { backfillPeriod: 0, maxAttempts: JOB_MAX_ATTEMPTS['payroll.recalculate_open'] },
  },
  // The invoices' acceptance (EQ-06 lot 6, ADR 0039): a document unanswered after its deadline is accepted tacitly, an
  // open contest without its alert is said, should their own job have failed or been lost. No backfill: the next hour
  // finds them all anyway.
  {
    task: 'payroll.sweep_invoice_acceptance',
    match: '29 * * * *',
    options: { backfillPeriod: 0, maxAttempts: JOB_MAX_ATTEMPTS['payroll.sweep_invoice_acceptance'] },
  },
  // The documents a contractor's regime asks for that come to their end (EQ-06 lot 5c-2): each said once to the owner, a
  // tax residence certificate from 1 December of its year. The next hour is the retry, no backfill.
  {
    task: 'payroll.remind_documents',
    match: '37 * * * *',
    options: { backfillPeriod: 0, maxAttempts: JOB_MAX_ATTEMPTS['payroll.remind_documents'] },
  },
  // The invoices not settled yet that come to their due date (EQ-06 lot 8): each said once to the owner seven days
  // before it, then the day after it, in the morning in Paris (06:21 UTC). A day missed is caught up by the next run,
  // which reads the due states again, no backfill; its retries are the contract's.
  {
    task: 'payroll.remind_due_invoices',
    match: '21 6 * * *',
    options: { backfillPeriod: 0, maxAttempts: JOB_MAX_ATTEMPTS['payroll.remind_due_invoices'] },
  },
  // The files of refused documents erased once their upload lock has ended (EQ-06 lot 5c-2, « ok purge a » de
  // Charles): their rows stay. The next night is the retry, no backfill.
  {
    task: 'payroll.purge_refused_documents',
    match: '51 3 * * *',
    options: { backfillPeriod: 0, maxAttempts: JOB_MAX_ATTEMPTS['payroll.purge_refused_documents'] },
  },
  // The reconciliation of transfers with documents (EQ-06 lot 7a), for every contractor once a night: its own job runs
  // when a statement is validated or paid or a document issued; this catches one that failed or was lost. Writes only what is
  // missing, no backfill.
  {
    task: 'payroll.settle_documents',
    match: '33 4 * * *',
    payload: { memberId: null },
    options: { backfillPeriod: 0, maxAttempts: JOB_MAX_ATTEMPTS['payroll.settle_documents'] },
  },
  // The lock of the certificates transfers relied on (ADR 0041 § 6), once a night: its own job runs with the record of
  // each transfer; this catches one a bucket failed or that was lost. Records only what is missing, no backfill.
  {
    task: 'payroll.lock_payout_certificate',
    match: '43 4 * * *',
    payload: { statementId: null },
    options: { backfillPeriod: 0, maxAttempts: JOB_MAX_ATTEMPTS['payroll.lock_payout_certificate'] },
  },
  // The waiting invoices tried again once a day, whatever their trigger (EQ-06 « ok pays »): a member whose country goes
  // back to that of his regime, or any change no trigger of this module sees (the team module never calls payroll),
  // lets his invoices go out within the day. Each statement that waited is enqueued under its own key (a run that waits
  // is replaced, never doubled) and a run issues only what is missing.
  {
    task: 'payroll.requeue_invoice_issues',
    match: '13 4 * * *',
    payload: { memberId: null },
    options: { backfillPeriod: 0, maxAttempts: JOB_MAX_ATTEMPTS['payroll.requeue_invoice_issues'] },
  },
  // The ECB's rates (ADR 0033), published around 16:00 CET each working day: read each hour, before the hour's
  // recalculation, so that a new rate reaches the drafts within the hour. The file holds 90 days: a run missed during
  // an outage is caught up by the next one, no backfill. Its retries are the contract's.
  {
    task: 'payroll.fetch_exchange_rates',
    match: '7 * * * *',
    options: { backfillPeriod: 0, maxAttempts: JOB_MAX_ATTEMPTS['payroll.fetch_exchange_rates'] },
  },
];

export function parsedCronJobs(jobs: readonly CronJob[] = CRON_JOBS): ParsedCronItem[] {
  return parseCronItems([...jobs]);
}

/** The moment as JSON writes it: the driver hands timestamps over as Postgres text. */
const KnownSinceSchema = z.object({ knownSince: z.iso.datetime({ offset: true }) });

/**
 * When a worker first carried a periodic job on this database: Graphile writes it in its known crontabs as that worker
 * starts, and the first run falls due within the next period. `null` if no worker ever carried it here. Graphile keeps
 * the table private, as it does the jobs `readiness.ts` reads; owner role.
 */
export async function cronKnownSince(
  adminDb: Pick<Database, 'execute'>,
  task: JobName,
): Promise<Date | null> {
  const result = await adminDb.execute(
    sql`select to_json(known_since) #>> '{}' as "knownSince" from graphile_worker._private_known_crontabs
        where identifier = ${task}`,
  );
  const [row] = result.rows;
  return row === undefined ? null : new Date(KnownSinceSchema.parse(row).knownSince);
}
