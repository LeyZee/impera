/**
 * How many accesses each unit of the API makes through the service role, which crosses creators (ADR 0087 § 5, lot b;
 * SEC-16). `service-role-ceiling.test.ts` counts them from the sources and wants exactly these numbers.
 *
 * A number here only goes down. Lowering one comes with the change that removed the access. Raising one is the
 * exception: the access truly crosses creators, the task card says why, and the security review reads it.
 */
export const SERVICE_ROLE_CEILING: Readonly<Record<string, number>> = {
  'modules/ai-budget': 2,
  // +1 for the forecast (ADR 0091 § 8): the owner's screen reads every creator's calls, sales and name, sums only.
  'modules/ai-usage': 10,
  'modules/alerts': 1,
  'modules/audit': 3,
  'modules/backups': 1,
  // +3 for the agency's key of the redirect service (INS-02): a table closed to the app role, read, kept and removed
  // through the owner's gesture; +1 for its re-sealing after a rotation of the encryption keys (ops command); +1 for
  // the hourly reading of the links' hours, which asks which creators have an attached link (identifiers only).
  // +12 on 24/12/2026 (INS-01, ADR 0120 § 1) for her Instagram account read only: the Meta application's secret, the
  // sealed tokens and the consent in progress live in tables closed to the app role (11: read and keep the
  // application, keep and use a consent once, read, connect, disconnect, renew, expire, record a reading), and their
  // re-sealing by the ops command after a rotation of the encryption keys (1). Her numbers and stories are written
  // under the app role, never through it.
  // +10 on 25/12/2026 (ADR 0177 § 1) for her X account, for the same reason: tables closed to the app role (9: read
  // and keep the application, keep and use a consent once, read, connect, disconnect, hold and end a renewal), and
  // their re-sealing by the ops command (1).
  // +7 on 26/12/2026 (ADR 0213 §§ 23-24), for the security review to read before the PR leaves its draft: the agency's
  // sending key lives in a table closed to the app role (5: read, keep, note its rights, remove, re-seal after a
  // rotation of the encryption keys); the rights of the reading key are noted beside it, in a table closed the same way
  // (1); until when the key writes is told to every account of the platform, over every creator, a date only (1).
  'modules/connectors': 69,
  // +1 for the cadence's hourly job (ADR 0128 § 16), which asks, creator by creator, whether a script asked of her still
  // waits before asking her next one for her stock: the same reading as `lastScriptRequest`, an existence only.
  'modules/content-drops': 15,
  'modules/contractors': 6,
  // +1 for `conversation.release_age_cleared` (recette L02-21): the job hands back, each minute and for no creator, a
  // conversation held for his age once a person confirmed it; a read only, each release written in her tenant.
  // +1 for the week's re-read of the fan cards (ADR 0085 § 7, amendement du 21/11): a job over every creator that lists
  // the conversations where the fan wrote this week and her card switch, identifiers only, read only.
  // +1 for `conversation.resume_stopped` (ADR 0195 § 2): each minute and for no creator, the agency's delay and the
  // conversations the system stopped that nobody took, identifiers only, in one read; each release in her tenant.
  'modules/conversations': 4,
  // +1 for « Écrire à l'agence » (recette 27/11, G4 and G13): who hears of her message and of its answer, her owners,
  // the active managers who work on her and her own accounts, names of accounts only (one door for these reads).
  'modules/creator-messages': 1,
  // A fan's cam looks for room in her dispos cam and her tasks (ADR 0159 § 5): one creator per call, read only, every
  // query bounded by her `creator_id`; those tables have no policy for the server's own reads.
  // +1 (ADR 0211): the hours a chatter may offer a fan for a cam. The same read (`hersFrom`), one creator per call, read
  // only; it gives back the free parts of her dispos cam and her time zone, never what keeps her busy.
  'modules/creator-tasks': 3,
  'modules/creator-week': 2,
  // The agent's turn reads the creator's own custom price grid (ADR 0159): one creator per call, read only. +1 (audit
  // des workflows du 06/12, point 1): the sweep of orders waiting for her answer past her delay, across creators, writes
  // only `custom_order_unanswered` to the outbox. +1 (Charles 18/12/2026, « Mettre en pause »): the same run reads,
  // across creators, which paid cams have a fan out of reach; each pause is then written under her own tenant, never
  // by the service role.
  'modules/custom-orders': 5,
  'modules/fans': 1,
  'modules/invoicing': 12,
  'modules/mcp': 1,
  'modules/media': 10,
  // +1 (ADR 0202, « Ton matin »): the morning's job, run for no person, lists the accounts of the creators not archived,
  // ids only, no data of a creator nor of a fan, read only; each morning is then read and kept under that account's own
  // context.
  'modules/morning-brief': 1,
  // +1 (trou 9 du 21/11): what the agency asked of each creator (requests, propositions, weeks validated) and her own
  // accounts, across creators, a half-hour window, read only.
  // Same door (avenant du 25/12/2026, ADR 0042 § 7): how many things wait on a creator at her moment, and of a paid order
  // its price, for her share alone; never a word of a fan nor who sold.
  // +1 (EQ-12, audit du 24/12/2026): what the team did in the last half hour and who is told of it, across creators and
  // members, read only: who, when and what kind, never a word anyone wrote nor an amount.
  'modules/notifications': 5,
  'modules/payroll': 10,
  // The agent reads the agency's active base style (ADR 0173) out of any session: one row, read only, no creator's data.
  'modules/persona': 1,
  'modules/providers': 7,
  // The Publications screen (ADR 0181, PUB-04) lists every creator not archived (id, name, time zone) for the owner's
  // view across creators; read only, owner route.
  'modules/publications': 1,
  'modules/redirect-links': 2,
  'modules/rewards': 7,
  // +1 (EQ-23): the incident notice reads its facts and the agency's recipients across creators, under withAdmin.
  // +1 for the light feedback (ADR 0170, 26/11): each member's last opened shift and whether it has its feedback,
  // across creators, bounded to the members named; read only.
  // +1 for « compte sans personne » (ADR 0094 § 1): its job reads every creator's planning, agent and last fan
  // message to publish one event per account and créneau.
  // +1 for « chatteur pas là » (ADR 0094 § 1, lot b): its job reads the agency's delay and every creator's shifts begun
  // that long ago, never taken, to publish one event per shift; it writes nothing but the outbox.
  // +1 for the daily reminder to reconnect the AI's sessions (OPS-24): its job reads the agency's hour and clock, one
  // row of settings, for no person.
  'modules/scheduling': 33,
  // +7 for our scripts created at the platform with the key (ADR 0161 § 13): its job lists, across creators, the
  // creations that wait, takes one under a lease, and writes what the platform answered (one door for the simple
  // changes, one for a creation, one for a removal); +1 read of the ids already ours on an account, +1 for the import,
  // a job too. The platform's ids and answers stay out of the app role's reach: it only moves the state a person asks.
  'modules/scripts': 18,
  // +1 for the agency's « Mise en route » (audit des workflows du 06/12, A1): the owner's route reads, as counts and
  // yes/no only, the AI and platform keys' presence, the owners' second factor and devices, out of the app role's reach
  // like the creators' and the members' setup already are. Read only, no person's data returned.
  'modules/supervision': 3,
  // +1 for a departure at its hour (ADR 0166 § 2): the owners in office, read only, so that a departure never depends
  // on the owner who set it still being one. +1 for the week's sample (ADR 0170 § 33, EQ-29): the weekly job writes the
  // drawn sample, its conversations and the agent's points, tables the app role may read but never write; +1 for the
  // job's reading of the draw's settings, one row of the agency's, for no person. +1 for the departures' check (ADR 0166
  // § 8): the hourly job reads the applied departures without « Accès Reveal retiré » and their members' Reveal
  // accounts as the team list saw them, for no creator, and writes nothing but the outbox.
  'modules/team': 5,
  // -4 on 27/11/2026 (ADR 0176): Telegram keeps the creators' channels only.
  // +3 on 24/12/2026 (ADR 0206 § 9): the invitations to her channel and how many came in by each live in two tables
  // closed to the app role, like the channel itself: find one, keep one, count them over a span. Each call is bounded
  // by one channel, found from the creator the route has already checked; totals by hour, never who came in.
  'modules/telegram': 9,
  // +1 for the extension version of each member in Équipe (ADR 0109, amendement du 06/12): the owner's screen reads,
  // across creators, each member's last extension version seen on a live link, versions and dates only.
  'modules/trends': 9,
  // +1 for the owner's weekly review (ADR 0194 § 1): its hourly job, run for no person, asks which account is the oldest
  // owner in office (an id only), then reads and freezes the week under his member context, never the service role.
  'modules/weekly-review': 1,
  // +2 for a live worker freeing its own locks on jobs whose completion was lost (recette COUV-14): Graphile's tables,
  // closed to the app role, as the release of dead workers' locks; −1: the agency's time zone read through one door
  // for every reader (recette 27/11). +2 for `pnpm ops:release-ai-account` (OPS-22): an operator command lists every
  // platform account and forgets one's session, across creators like the other ops commands of `ops.ts`.
  // -1 on 27/11/2026 (ADR 0176): no « mot de passe oublié » asked from the sign-in page.
  // +1 on 04/12/2026 (grande recette): the worker deletes a keyed run Graphile superseded then saw fail, in Graphile's
  // tables, closed to the app role, as the purge of the jobs given up on (`purgeSupersededJobs`).
  // +8 on 04/12/2026 (ADR 0187, « Voir comme »): the views and their length live in tables closed to the app role
  // (`view_as_sessions`, `view_as_settings`, SELECT/INSERT/column UPDATE only): opening, leaving, the reader that
  // applies the rule at each request, the job that closes those past their time, the owner's setting, and the reads
  // of the viewer's and the member's accounts that the rule compares, across the agency by nature.
  // +4 on 10/12/2026 (bilan robustesse): the worker tells the owners of a safety job or a burst of jobs given up on, an
  // `error` event of no tenant or of the job's creator, under a lock read across workers (2); the ops command lists and
  // puts back the jobs given up on, in Graphile's tables closed to the app role (2).
  // +1 on 10/12/2026 (ADR 0172, avenant du 10/12): how late the real fans' worker is, read in Graphile's tables, closed
  // to the app role, so that a simulated fan on the server waits for them (Sécurité, point 8). A date, no row.
  root: 68,
  scripts: 1,
  // -2 on 27/11/2026 (ADR 0176): no sales nor alerts wired to Telegram.
  wiring: 5,
};

/**
 * The whole on 20/11/2026, when the ceiling reached main (264): the sum of the units never goes above it again. Raised
 * since: 269 by her week (CR-16, +5), 270 by the agent's read of her custom price grid (ADR 0159, +1), then 273 with
 * the audit journal (EQ-18), which reads `audit_log`, out of RLS by design, for the owner alone (+3), then 276 with
 * the agency's key of the redirect service (INS-02), a table closed to the app role (+3), and 277 with its
 * re-sealing by the ops command after a rotation of the encryption keys (+1), and 278 with the forecast of the AI
 * bill (ADR 0091 § 8), the owner's sums of every creator's calls and sales in one read (+1), and 279 with each
 * member's extension version in Équipe (Charles 06/12), versions and dates only, for the owner alone (+1), and 283
 * with the bilan robustesse of 10/12/2026: the worker's alerts on jobs given up on and the ops command that puts them
 * back (+4), and 284 with Lyah's resume after a stop nobody took (ADR 0195 § 2), a job over every creator by nature
 * (+1), then 285 with the worker's lateness that a simulated fan on the server waits for (ADR 0172, avenant du
 * 10/12/2026, +1), then 286 with the owner's weekly review (ADR 0194 § 1), whose job asks which account is the oldest
 * owner in office, an id only (+1), then 287 with the agency's net under a fan's order left without her answer (audit
 * des workflows du 06/12, point 1), a job over every creator by nature that writes only its event to the outbox (+1),
 * then 288 with the same job reading which paid cams have a fan out of reach (Charles 18/12/2026), the pause itself
 * written under her tenant (+1), then 295 with our scripts created at the platform (ADR 0161 § 13), a job over every
 * creator that writes what the platform answered (+7), then 307 with her Instagram account read only (INS-01), three
 * tables closed to the app role (+12), then 310 with the invitations to her Telegram channel (ADR 0206 § 9), two tables
 * closed to the app role (+3), then 311 with what the team is told on its phones (EQ-12, audit du 24/12/2026), a job over
 * every creator and member by nature, read only (+1), then 312 with the creators' own morning (ADR 0202, « Ton matin »),
 * whose job lists their accounts over every creator, ids only (+1), then 313 with the hours a chatter may offer a fan for a
 * cam (ADR 0211), the free parts of one creator's dispos cam, read only (+1), then 315 with the two passes over every
 * creator's orders (ADR 0211 § 7), ids and hours read only, each written under its creator's tenant: what is not paid in
 * time closes, and a cam she has said nothing of is told to the agency (+2), then 325 with her X account (ADR 0177 § 1),
 * three tables closed to the app role (+10), then 332 with the agency's sending key (ADR 0213 §§ 23-24), a table closed to
 * the app role, the rights of both keys and the date told to each account (+7).
 */
export const SERVICE_ROLE_TOTAL_AT_START = 332;
