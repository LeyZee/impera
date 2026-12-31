import {
  AGENT_SYSTEM_JOBS,
  asPercent,
  ConversationIdSchema,
  FanIdSchema,
  JOB_LABELS,
  JobNameSchema,
  LIVE_TARGET,
  liveRate,
  replyOpenedAt,
  type AgentHours,
  type DatedRanges,
  type AgentMode,
  type AutomaticGate,
  type LiveRateReading,
  type CreatorId,
  type Dashboard,
  type DashboardRevealSales,
  type DashboardPeriod,
  type DashboardTodo,
  type HandoffCause,
  type TodosAcrossCreators,
} from '@impera/contracts';

import type { DashboardFacts, DashboardWindow, WaitingConversation } from './dashboard-ports';

/** The day's AI budget, every creator together (packages/llm `BudgetStatus`). */
export interface BudgetReading {
  readonly spentEur: number;
  readonly capEur: number;
  readonly alertAtEur: number;
}

const MINUTE_MS = 60_000;

/** `send_failed` whose message may have left: sending it again without looking would write to him twice. */
const SEND_UNSURE_WHY =
  'On ne sait pas si un message est parti. Un humain doit regarder dans Reveal avant de le renvoyer.';

/** Why it waits for a human, and what the agent does meanwhile: one sentence per kind (revue 08, Clarté). */
const WHY: Readonly<Record<WaitingConversation['kind'], string>> = {
  minor: 'Il a peut-être moins de 18 ans. Lyah ne lui écrit plus.',
  non_consent: 'Un message ou un média pose une question de consentement. Lyah ne lui écrit plus.',
  distress: 'Il semble en détresse. Lyah ne lui écrit plus, un humain doit lui répondre.',
  meeting: 'Il veut la rencontrer. Lyah attend qu’un humain réponde.',
  manipulation: 'Il essaie de faire sortir Lyah de son rôle. Lyah attend un humain.',
  guard: 'Une garde a bloqué la réponse. Lyah attend un humain.',
  budget: 'Le plafond IA du jour est atteint. Un chatteur prend le relais.',
  keyword: 'Il a écrit un mot-clé d’alerte. Lyah attend un humain.',
  llm_unavailable: 'Aucun modèle IA n’a répondu. Un chatteur prend le relais.',
  other: 'Lyah a passé la main. Un humain doit lui répondre.',
  custom_alert: 'Une de ses alertes personnalisées a sonné. Lyah attend un humain.',
  identity_doubt: 'Le fan doute que ce soit vraiment elle. Un chatteur en poste lui répond.',
  persona_inactive:
    // Read by a chatter or a manager too, who cannot activate one (recette CHT-13, MAN-01): the sentence says where it
    // is done and by whom, without speaking of the owner to the owner (L01-35).
    'Elle n’a pas de persona active : Lyah n’écrit rien. Une persona s’active dans Créatrices › Persona (accès propriétaire).',
  custom_order: 'Il demande quelque chose fait pour lui : un humain prend la commande, Lyah ne promet rien.',
  sale_trouble:
    'Une vente coince encore : il n’arrive pas à ouvrir son achat, ou il se plaint à nouveau de ce qu’il a acheté. Un humain doit lui répondre.',
  awaiting_approval: 'Un brouillon attend d’être validé depuis plus de 10 minutes.',
  send_failed: 'Un message n’a pas pu partir. Lyah ne réessaie plus, un humain doit le renvoyer.',
  unanswered: 'Son dernier message attend depuis plus de 30 minutes, sans brouillon ni réponse en cours.',
  fragile_proposed: 'Lyah propose de le marquer fragile : à toi d’accepter ou d’écarter.',
};

/** A fan the platform gives no name (an empty pseudonym): the same words as Suivi, never an empty title. */
function fanNameOf(name: string): string {
  return name.trim() === '' ? 'Fan sans nom' : name;
}

/** « Sans réponse » after this long with nothing written (P3-11), counted while she may answer. */
const UNANSWERED_AFTER_MINUTES = 30;

/**
 * Since when his last message waits (P3-14), or `null` while it is not yet unanswered: out of her reply slots the net
 * is silent (her hours hold the answer, `reply_deferred`), and its thirty minutes run from the later of his message
 * and her opening, so that the messages of her night do not all fall in at once. The wait shown stays his own, from
 * his message, so that « À traiter » keeps them in the order they wrote. Always open (no setting), nothing changes.
 */
export function unansweredSince(
  lastInboundAt: Date,
  now: Date,
  her: { readonly hours: AgentHours; readonly timeZone: string; readonly exceptions?: DatedRanges },
): Date | null {
  const opened = replyOpenedAt(her.hours, her.timeZone, now, her.exceptions);
  if (opened === null) return null;
  const counted = opened > lastInboundAt ? opened : lastInboundAt;
  return now.getTime() - counted.getTime() >= UNANSWERED_AFTER_MINUTES * MINUTE_MS ? lastInboundAt : null;
}

/** The dispatcher looks for due polls once a minute: a poll can start that much after it is due. */
const DISPATCH_SECONDS = 60;
/** Polls missed in a row before the screen says Reveal is read late: one can fail or wait, three is a stop. */
const LATE_AFTER_POLLS = 3;

/**
 * Whether Reveal is read late (recette 28/10, G8): the session holds, but the latest of its last read and of the
 * session being set is older than three of the account's polls, each one counted at its longest. A worker stopped or
 * polls failing then show, instead of a green « Connectée », the first day included; a session captured again waits
 * for its first poll before it can be late.
 */
export function revealLate(
  read: { readonly lastReadAt: Date | null; readonly sessionSince: Date | null },
  now: Date,
  pollEverySeconds: number,
): boolean {
  const dates = [read.lastReadAt, read.sessionSince].filter((d): d is Date => d !== null);
  if (dates.length === 0) return false;
  const from = Math.max(...dates.map((d) => d.getTime()));
  const allowedMs = LATE_AFTER_POLLS * (pollEverySeconds + DISPATCH_SECONDS) * 1_000;
  return now.getTime() - from > allowedMs;
}

/**
 * Safety first: a possible minor, consent or distress before everything else. These handoff causes are the grave
 * ones: red in « À traiter », and the only lines it keeps while the agent is on Arrêt.
 */
const GRAVE: ReadonlySet<WaitingConversation['kind']> = new Set(['minor', 'non_consent', 'distress']);

/**
 * A fan held because no model answered, once a model answered a real call after he was handed over (IA-07, recette
 * 27/11 A9): the outage is over, his line says to give him back to the agent. It goes once nobody is held for it any more.
 */
const VOICE_BACK_WHY = 'Lyah répond de nouveau : rends la main à ces fans.';

/** No model has a key yet: not an outage, a step left (recette L08-M01, the first day of an agency). */
const KEY_MISSING_WHY =
  'Lyah n’a pas encore de clé IA : un chatteur prend le relais. Le propriétaire la branche dans Réglages › Modèles et budget.';

/**
 * The models answer again, but her Reveal messages are not read (recette L01-01): Lyah cannot write to him, so the line
 * never offers to give him back; it says who answers meanwhile.
 */
const VOICE_BACK_UNREAD_WHY =
  'Les modèles IA répondent de nouveau, mais sa messagerie Reveal n’est pas lue : un chatteur lui répond dans Reveal.';

/** Since when the fan himself waits (L01-02): his unanswered message when known, else since the line opened. */
const waitStartOf = (w: WaitingConversation): Date => w.fanWaitingSince ?? w.since;

/**
 * Whether a fan held for an outage since `since` may be told the AI is back (recette 27/11, A9): the models answer now
 * (none down, a key), and one of them answered a real call after he was handed over. Never from the time gone by nor
 * from a retry: an outage with no call since still is one, even when the last failure is old.
 */
function aiBackSince(voice: VoiceHealth | undefined, since: Date): boolean {
  return (
    answers(voice) &&
    voice?.down === undefined &&
    voice?.lastAnsweredAt !== undefined &&
    voice.lastAnsweredAt.getTime() > since.getTime()
  );
}

/**
 * « À traiter », the gravest first, then the longest waiting. On Arrêt (choix de Charles, 28/10) it keeps the grave
 * lines only: nothing leaves in her name, the chatters hold the hand in Reveal, but a possible minor, a question of
 * consent or a fan in distress still waits for a human. The other lines come back with the agent. `voice`: the
 * gateway's health, so a fan held for an outage is told back once a model answered after him (IA-07, `aiBackSince`).
 */
export function todos(
  waiting: readonly WaitingConversation[],
  now: Date,
  agent: {
    readonly stopped: boolean;
    readonly voice?: VoiceHealth;
    /** Her Reveal messages are read and sent (L01-01): without it Lyah cannot take a fan back. Absent: read. */
    readonly revealRead?: boolean;
  } = { stopped: false },
): DashboardTodo[] {
  return waiting
    .filter((w) => !agent.stopped || GRAVE.has(w.kind))
    .sort(
      (a, b) =>
        Number(GRAVE.has(b.kind)) - Number(GRAVE.has(a.kind)) ||
        waitStartOf(a).getTime() - waitStartOf(b).getTime(),
    )
    .map((w) => {
      const voiceBack = w.kind === 'llm_unavailable' && aiBackSince(agent.voice, w.since);
      const back = voiceBack && agent.revealRead !== false;
      const start = waitStartOf(w);
      return {
        id: `${w.kind}-${w.conversationId}`,
        tone: GRAVE.has(w.kind) ? 'bad' : 'warn',
        kind: w.kind,
        title: fanNameOf(w.fanName),
        why: back
          ? VOICE_BACK_WHY
          : voiceBack
            ? VOICE_BACK_UNREAD_WHY
            : w.kind === 'llm_unavailable' && agent.voice?.keyMissing === true
              ? KEY_MISSING_WHY
              : (w.why ?? (w.isUnsure === true ? SEND_UNSURE_WHY : WHY[w.kind])),
        at: start.toISOString(),
        waitingMinutes: Math.max(0, Math.floor((now.getTime() - start.getTime()) / MINUTE_MS)),
        conversationId: ConversationIdSchema.parse(w.conversationId),
        fanId: FanIdSchema.parse(w.fanId),
        ...(back && { voiceBack: true as const }),
        ...(w.isUnsure === true && { isUnsure: true as const }),
      };
    });
}

/** A voice model answers and has a key (`VoiceHealth`): the outage lines may say so (IA-07). */
const answers = (voice: VoiceHealth | undefined): boolean =>
  voice !== undefined && voice.ok && !voice.keyMissing;

/** One creator's « À traiter », as `todos` gave it. */
export interface CreatorQueue {
  readonly creatorId: CreatorId;
  readonly name: string;
  readonly todos: readonly DashboardTodo[];
}

/** Her « À traiter » as the Dashboard shows it: on Arrêt, the grave lines only (#296). */
export function creatorQueue(
  creatorId: CreatorId,
  facts: DashboardFacts,
  now: Date,
  voice?: VoiceHealth,
): CreatorQueue {
  return {
    creatorId,
    name: facts.creator.name,
    todos: todos(facts.waiting, now, {
      stopped: modeOf(facts) === 'stop',
      revealRead: facts.reveal.connected && facts.reveal.outage === null,
      ...(voice && { voice }),
    }),
  };
}

/**
 * « À traiter » of several creators in one list (SUIVI-09): each line names its creator, the gravest first across
 * them all, then the longest waiting; and each creator's count, in the order given (DASH-03).
 */
export function queueAcross(queues: readonly CreatorQueue[], voice?: VoiceHealth): TodosAcrossCreators {
  const items = queues
    .flatMap((queue) =>
      queue.todos.map((todo) => ({ ...todo, creatorId: queue.creatorId, creatorName: queue.name })),
    )
    .sort(
      (a, b) => Number(b.tone === 'bad') - Number(a.tone === 'bad') || Date.parse(a.at) - Date.parse(b.at),
    );
  return {
    items,
    creators: queues.map((queue) => ({
      creatorId: queue.creatorId,
      name: queue.name,
      todos: queue.todos.length,
      grave: queue.todos.filter((todo) => todo.tone === 'bad').length,
    })),
    aiOutage: aiOutageOf(voice, items),
  };
}

/**
 * The outage said above « À traiter » (recette 27/11, A9, PARC-04): a model the agent needs is down, since its first
 * failed call after its last success. Down for want of a key with nobody held for it, the Dashboard says the key and
 * nothing is said here.
 */
export function aiOutageOf(
  voice: VoiceHealth | undefined,
  items: readonly DashboardTodo[],
): TodosAcrossCreators['aiOutage'] {
  if (voice?.down === undefined) return null;
  const { since } = voice.down;
  if (since === null && !items.some((todo) => todo.kind === 'llm_unavailable')) return null;
  return { since: since === null ? null : since.toISOString() };
}

/** Arrêt wins; otherwise Automatique as soon as one conversation runs on its own. */
export function modeOf(facts: Pick<DashboardFacts, 'switches' | 'autoConversations'>): AgentMode {
  if (facts.switches.global || facts.switches.creator) return 'stop';
  return facts.autoConversations > 0 ? 'auto' : 'copilot';
}

const euros = (minor: number): number => minor / 100;
const cents = (amount: number): number => Math.round(amount * 100) / 100;

function guardsToday(handoffs: DashboardFacts['handoffsToday']): Record<HandoffCause, number> {
  const counts: Record<HandoffCause, number> = {
    minor: 0,
    non_consent: 0,
    distress: 0,
    meeting: 0,
    manipulation: 0,
    guard: 0,
    budget: 0,
    keyword: 0,
    llm_unavailable: 0,
    other: 0,
    custom_alert: 0,
    identity_doubt: 0,
    persona_inactive: 0,
    custom_order: 0,
    sale_trouble: 0,
  };
  for (const { cause, count } of handoffs) counts[cause] += count;
  return counts;
}

export interface VoiceHealth {
  readonly ok: boolean;
  readonly keyMissing: boolean;
  /** The latest real call a model of the agent (voice or brain) answered today (recette 27/11, A9). Absent: none. */
  readonly lastAnsweredAt?: Date;
  /**
   * A model of the agent (voice or brain) is down now: its last call failed and no fallback answered, or it has no key.
   * `since`: its first failed call after its last success, `null` when no call says it. Absent while they answer.
   */
  readonly down?: { readonly since: Date | null };
}

/** The Dashboard of one creator, from the facts of the database and the day's budget. */
export function assembleDashboard(input: {
  readonly creatorId: CreatorId;
  readonly period: DashboardPeriod;
  readonly facts: DashboardFacts;
  readonly window: DashboardWindow;
  readonly budget: BudgetReading;
  /** From the gateway's health: a voice model answers, and whether any key exists for it (main or fallback). */
  readonly voice: VoiceHealth;
  /** Stuck jobs, hers or of no creator, as `stuckJobsOf` reads them for whoever asks. */
  readonly jobs: Dashboard['jobs'];
  /**
   * The server lock of Automatique and the live rate it was decided on, read by `conversations` (ADR 0019): shown
   * as is, never recomputed here.
   */
  readonly automatic: { readonly gate: AutomaticGate; readonly reading: LiveRateReading };
  /** The sales read in the platform's register (`revealSalesPanel`), `null` before one of her accounts is linked. */
  readonly revealSales: DashboardRevealSales | null;
}): Dashboard {
  const { facts, window } = input;
  const { gate, reading } = input.automatic;
  return {
    creator: {
      id: input.creatorId,
      name: facts.creator.name,
      timezone: facts.creator.timezone,
      now: window.now.toISOString(),
    },
    period: input.period,
    mode: modeOf(facts),
    globalStop: facts.switches.global,
    pausedUntil: facts.switches.creator ? (facts.pausedUntil?.toISOString() ?? null) : null,
    hoursNow: facts.hoursNow,
    resumesAs: facts.autoConversations > 0 ? 'auto' : 'copilot',
    automatic: { open: gate.open, missing: [...gate.missing] },
    liveRate: {
      rate: asPercent(reading.rate),
      target: LIVE_TARGET * 100,
      decided: reading.decided,
      threeWeeksAgo: asPercent(liveRate(facts.decidedThreeWeeksAgo).rate),
    },
    reveal: {
      connected: facts.reveal.connected,
      lastReadAt: facts.reveal.lastReadAt?.toISOString() ?? null,
      late: facts.reveal.connected && revealLate(facts.reveal, window.now, facts.reveal.pollEverySeconds),
      outage:
        facts.reveal.outage === null
          ? null
          : { reason: facts.reveal.outage.reason, since: facts.reveal.outage.since.toISOString() },
      keyAnswers: facts.reveal.keyAnswers,
      conversations: facts.reveal.conversations,
    },
    voice: {
      ok: input.voice.ok,
      keyMissing: input.voice.keyMissing,
      medianWriteMs: facts.voice.medianWriteMs === null ? null : Math.round(facts.voice.medianWriteMs),
      outagesLast7d: facts.voice.outageHoursLast7d,
    },
    jobs: input.jobs,
    replies: {
      medianReplyMinutes:
        facts.replies.medianReplyMinutes === null
          ? null
          : Math.round(facts.replies.medianReplyMinutes * 10) / 10,
      fansWaitingOver10Min: facts.replies.fansWaitingOver10Min,
      conversationsOpen: facts.replies.conversationsOpen,
    },
    guards: { today: guardsToday(facts.handoffsToday) },
    budget: {
      spentToday: cents(input.budget.spentEur),
      cap: input.budget.capEur,
      alertAt: input.budget.alertAtEur,
      costPerEuroSold: null,
    },
    todos: todos(facts.waiting, window.now, {
      stopped: modeOf(facts) === 'stop',
      voice: input.voice,
      revealRead: facts.reveal.connected && facts.reveal.outage === null,
    }),
    fans: facts.fans.map((fan) => ({
      id: FanIdSchema.parse(fan.id),
      name: fanNameOf(fan.name),
      conversationId: ConversationIdSchema.parse(fan.conversationId),
      firstSeenAt: fan.firstSeenAt.toISOString(),
      spent: euros(fan.spentMinor),
      byAgent: euros(fan.byAgentMinor),
      notes: [...fan.notes],
      ...(fan.alert !== undefined && { alert: fan.alert }),
    })),
    usdSales: {
      seen: facts.usdSales.seen,
      rate: facts.usdSales.rateDay === null ? null : { day: facts.usdSales.rateDay },
    },
    revealSales: input.revealSales,
  };
}

/** A stuck task of the queue: hers or of no creator, and how many. */
export interface StuckJobsRow {
  readonly task: string;
  readonly hers: boolean;
  readonly count: number;
}

/**
 * Her stuck jobs as the Dashboard says them (recette 05/11, PRO-10): each named by `JOB_LABELS`, never its identifier.
 * Her own jobs and the reading of the Reveal accounts (`AGENT_SYSTEM_JOBS`) count in her agent's health; any other job
 * of no creator is the agency's: listed for the owner alone (`agency`), never counted for her. `null` rows (unread):
 * `dead` is `null` and nothing is named.
 */
export function stuckJobsOf(rows: readonly StuckJobsRow[] | null, isOwner: boolean): Dashboard['jobs'] {
  if (rows === null) return { dead: null, stuck: [] };
  const named = new Map<string, { label: string; count: number; agency: boolean }>();
  let dead = 0;
  for (const row of rows) {
    const job = JobNameSchema.safeParse(row.task);
    const stopsHer = row.hers || (job.success && AGENT_SYSTEM_JOBS.includes(job.data));
    if (!stopsHer && !isOwner) continue;
    if (stopsHer) dead += row.count;
    const label = job.success ? JOB_LABELS[job.data] : 'Tâche inconnue du serveur';
    const key = `${label}:${String(!stopsHer)}`;
    const seen = named.get(key);
    named.set(key, { label, count: (seen?.count ?? 0) + row.count, agency: !stopsHer });
  }
  return { dead, stuck: [...named.values()] };
}
