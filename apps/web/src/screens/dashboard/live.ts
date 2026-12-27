import {
  type HandoffCause,
  type Dashboard as ApiDashboard,
  type DashboardFan,
  type CreatorId,
  type DashboardTodo,
} from '@impera/contracts';

import { eur } from './logic';
import type { AgencyState, AgentState, Dashboard, Fan, RevealSales, RevealSeller, Todo } from './model';

import { CAUSE_LABELS } from '@/agent/causes';
import { percent } from '@/agent/mode';
import { fansWaiting, queueEntries, toneOf, type QueueEntry } from '@/agent/queue';
import { revealReading } from '@/agent/reveal-reading';
import { frenchSpaces } from '@/lib/utils';
import { platformName } from '@/scheduling/model';
import { cityOf, clockAt, lengthOf, readerZone, withFirstOfMonth } from '@/scheduling/time';

/*
 * `GET /v1/dashboard` in the screen's words. The server measured everything; this file only writes it in French,
 * in the creator's time zone. Sales stay out until the Reveal connector observes purchases.
 */

/** What a handoff or a waiting draft is called on the screen, in the trade's words. */
const KIND_LABEL: Readonly<Record<DashboardTodo['kind'], string>> = {
  ...CAUSE_LABELS,
  awaiting_approval: 'À valider',
  send_failed: 'Envoi échoué',
  unanswered: 'Sans réponse',
  fragile_proposed: 'Le marquer fragile ?',
};

/** A line's name; an outage over says so (IA-07): never « IA indisponible » above « L’IA répond de nouveau ». */
const kindLabelOf = (todo: DashboardTodo): string =>
  todo.kind === 'llm_unavailable' && todo.voiceBack === true
    ? 'Lyah de retour'
    : todo.kind === 'send_failed' && todo.isUnsure === true
      ? 'Peut-être parti'
      : KIND_LABEL[todo.kind];

const plural = (n: number, one: string, many: string): string => `${String(n)} ${n > 1 ? many : one}`;

/** « 7,40 € »: the AI spend is small, its cents matter. */
const euroCents = (value: number): string =>
  [value.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }), '€'].join(' ');

/** « 1 min 40 » from minutes with a tenth; « 45 s » under a minute. */
export function replyDelay(minutes: number): string {
  const seconds = Math.round(minutes * 60);
  if (seconds < 60) return `${String(seconds)} s`;
  const rest = seconds % 60;
  return rest === 0
    ? `${String(Math.floor(seconds / 60))} min`
    : `${String(Math.floor(seconds / 60))} min ${String(rest).padStart(2, '0')}`;
}

/** « 17 h 06 », the time of a read, on this device's clock. */
export function clockOf(iso: string): string {
  const at = new Date(iso);
  return `${String(at.getHours())}\u00a0h\u00a0${String(at.getMinutes()).padStart(2, '0')}`;
}

/** « il y a 14 s », « il y a 3 min », « il y a 2 h », « il y a 4 j ». */
export function ago(iso: string, now: Date): string {
  const seconds = Math.max(0, Math.round((now.getTime() - new Date(iso).getTime()) / 1000));
  if (seconds < 60) return `il y a ${String(seconds)} s`;
  if (seconds < 3600) return `il y a ${String(Math.floor(seconds / 60))} min`;
  if (seconds < 86_400) return `il y a ${String(Math.floor(seconds / 3600))} h`;
  return `il y a ${String(Math.floor(seconds / 86_400))} j`;
}

/** « 3 semaines », « 2 mois », « 5 jours »: how long ago a fan first wrote. */
function since(iso: string, now: Date): string {
  const days = Math.max(0, Math.floor((now.getTime() - new Date(iso).getTime()) / 86_400_000));
  if (days < 14) return plural(Math.max(1, days), 'jour', 'jours');
  if (days < 60) return plural(Math.floor(days / 7), 'semaine', 'semaines');
  if (days < 365) return `${String(Math.floor(days / 30))} mois`;
  return plural(Math.floor(days / 365), 'an', 'ans');
}

/**
 * « lundi 19 octobre, 14 h 02 », in her time zone: the hours are written as everywhere else in the CRM (DASH-26). When the reader's clock reads another time, the city of hers follows
 * (« …, heure de Tokyo »): every time of the page is hers (recette 28/10, M15).
 */
function today(iso: string, timeZone: string, viewerZone: string): string {
  const at = (zone: string): string =>
    `${withFirstOfMonth(
      new Intl.DateTimeFormat('fr-FR', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        timeZone: zone,
      }).formatToParts(new Date(iso)),
    )}, ${clockAt(iso, zone)}`;
  const hers = at(timeZone);
  return hers === at(viewerZone) ? hers : `${hers}, heure de ${cityOf(timeZone)}`;
}

/**
 * The handoffs a guard set off: what the fan wrote or what the agent was about to write. Named one by one, so that a new
 * cause counts only once it is put here: a ceiling of spend reached, a voice that does not answer, no active persona or
 * a hand given for no named reason are relays, not guards, and their own cards say them.
 */
const GUARD_CAUSES = [
  'minor',
  'non_consent',
  'distress',
  'meeting',
  'manipulation',
  'guard',
  'keyword',
  'custom_alert',
  'identity_doubt',
] as const satisfies readonly HandoffCause[];

/** Over which span the reply delay is measured: the period of the page. */
const REPLY_SPAN: Readonly<Record<ApiDashboard['period'], string>> = {
  day: 'aujourd’hui',
  week: 'sur 7 jours',
  month: 'sur 30 jours',
};

function agentState(api: ApiDashboard, now: Date, reader: DashboardReader): AgentState {
  const { reveal, voice, jobs, replies, guards, budget, liveRate, todos } = api;
  const reading = revealReading(reveal);
  // No account was ever linked: a step to come, not an outage.
  const unlinked = reading === 'unlinked';
  // The session holds but nobody reads it any more: never green, the last read says since when.
  const late = reading === 'late';
  const cut = reading === 'cut';
  const relayed = reading === 'relayed';
  const expired = reading === 'expired' || relayed;
  const relays = GUARD_CAUSES.reduce((sum, cause) => sum + guards.today[cause], 0);
  // « 64,5 % validés sans retouche, objectif 80 % »: the rate with what it aims at (DASH-16).
  const rateText =
    liveRate.rate === null ? 'pas encore mesuré' : `${percent(liveRate.rate)} validés sans retouche`;
  const rateOk = liveRate.rate !== null && liveRate.rate >= liveRate.target;
  // Null for a creator: the agency's spend is not hers (ADR 0023), and her fold leaves the card out.
  const spent = budget.spentToday;
  const budgetTone =
    spent === null ? 'ok' : spent >= budget.cap ? 'bad' : spent >= budget.alertAt ? 'warn' : 'ok';
  const lastRead = reveal.lastReadAt === null ? null : ago(reveal.lastReadAt, now);
  const waitingLong = replies.fansWaitingOver10Min;
  const dead = jobs.dead ?? 0;
  // Named, never counted: hers and what stops her agent first, then the agency's, which only the owner is sent (PRO-10).
  const hersStuck = jobs.stuck.filter((job) => !job.agency);
  const agencyStuck = jobs.stuck.filter((job) => job.agency);
  const stuckRows: [string, string][] =
    jobs.dead === null
      ? [['Tâches bloquées', 'pas lu']]
      : hersStuck.length === 0
        ? [['Tâches bloquées', 'aucune']]
        : hersStuck.map((job): [string, string] => [
            job.label,
            job.count === 1 ? 'bloquée' : `${String(job.count)} bloquées`,
          ]);
  const agencyRows = agencyStuck.map((job): [string, string] => [
    `Agence · ${job.label}`,
    job.count === 1 ? 'bloquée' : `${String(job.count)} bloquées`,
  ]);
  const firstStuck = hersStuck[0]?.label;
  const cards: AgentState['cards'] = [
    {
      id: 'reveal',
      tone: relayed ? 'warn' : cut || expired ? 'bad' : late ? 'warn' : unlinked ? 'idle' : 'ok',
      title: 'Connexion à Reveal',
      value: cut
        ? 'Lecture coupée'
        : expired
          ? 'Session expirée'
          : late
            ? 'Lecture en retard'
            : unlinked
              ? 'Pas encore reliée'
              : 'Connectée',
      sub: lastRead === null ? 'jamais lue' : `lue ${lastRead}`,
      rows: [
        ['Dernière lecture', lastRead ?? 'jamais'],
        ['Conversations suivies', String(reveal.conversations)],
      ],
      alarm: cut
        ? 'La lecture de Reveal est coupée'
        : expired
          ? 'Session Reveal expirée'
          : late
            ? 'Reveal est lu avec du retard'
            : 'La messagerie Reveal est déconnectée',
      // « Messagerie »: the sales key is another link, Réglages › Plateformes may show Reveal linked (choix de Charles 12/11).
      brief: cut
        ? 'Lecture Reveal coupée'
        : expired
          ? 'Session Reveal expirée'
          : `Messagerie Reveal ${late ? 'lue en retard' : unlinked ? 'pas encore reliée' : 'connectée'}`,
    },
    {
      id: 'voice',
      // No key is a step to take, not an outage: amber, and the tip says where the key goes.
      tone: voice.ok ? 'ok' : voice.keyMissing ? 'warn' : 'bad',
      title: 'IA qui écrit les messages',
      value: voice.ok ? 'En service' : voice.keyMissing ? 'Clé manquante' : 'Ne répond plus',
      // Réglages is the owner's alone: anyone else of the team reads who sets the key, as the hero says it.
      sub: voice.keyMissing
        ? reader === 'owner'
          ? 'à poser dans Réglages › Modèles et budget'
          : 'posée par le propriétaire dans Réglages › Modèles et budget'
        : voice.medianWriteMs === null
          ? 'temps pour écrire pas encore mesuré'
          : `écrit en ${(voice.medianWriteMs / 1000).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} s`,
      rows: [
        ...(voice.keyMissing
          ? [
              reader === 'owner'
                ? (['À poser dans', 'Réglages › Modèles et budget'] as const)
                : (['Posée par', 'le propriétaire, dans Réglages › Modèles et budget'] as const),
            ]
          : []),
        [
          'Temps pour écrire',
          voice.medianWriteMs === null
            ? 'pas encore mesuré'
            : `${(voice.medianWriteMs / 1000).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} s`,
        ],
        [
          'Pannes',
          voice.outagesLast7d === 0
            ? 'aucune en 7 j'
            : `${plural(voice.outagesLast7d, 'heure', 'heures')} en 7 j`,
        ],
      ],
      alarm: voice.keyMissing ? 'L’IA qui écrit attend sa clé' : 'L’IA qui écrit ne répond plus',
      brief: voice.ok ? 'IA en service' : voice.keyMissing ? 'IA : clé manquante' : 'IA : ne répond plus',
    },
    {
      id: 'activity',
      // A job the worker gave up on is work that will not happen until someone looks: amber.
      tone: waitingLong > 0 || dead > 0 ? 'warn' : 'ok',
      // Measured over the period chosen for the sales: the title says which (recette 28/10, M11).
      title: `Délai de réponse habituel ${REPLY_SPAN[api.period]}`,
      value:
        replies.medianReplyMinutes === null ? 'pas encore mesuré' : replyDelay(replies.medianReplyMinutes),
      sub:
        waitingLong > 0
          ? `${plural(waitingLong, 'fan attend', 'fans attendent')} plus de 10 min`
          : dead > 0
            ? hersStuck.length === 1 && firstStuck !== undefined
              ? `Bloqué : ${firstStuck}`
              : `${plural(dead, 'tâche bloquée', 'tâches bloquées')}, à regarder`
            : plural(replies.conversationsOpen, 'conversation en cours', 'conversations en cours'),
      rows: [
        ['Conversations en cours', String(replies.conversationsOpen)],
        ['Fans qui attendent plus de 10 min', String(waitingLong)],
        ...stuckRows,
        ...agencyRows,
      ],
      alarm:
        waitingLong > 0
          ? `${plural(waitingLong, 'fan attend', 'fans attendent')} depuis plus de 10 min`
          : hersStuck.length === 1 && firstStuck !== undefined
            ? `Bloqué : ${firstStuck}`
            : plural(dead, 'tâche est bloquée', 'tâches sont bloquées'),
      brief:
        waitingLong > 0
          ? `${plural(waitingLong, 'fan attend', 'fans attendent')} plus de 10 min`
          : dead > 0
            ? plural(dead, 'tâche bloquée', 'tâches bloquées')
            : plural(reveal.conversations, 'conversation', 'conversations'),
    },
    {
      // The handoffs the guards made, by cause: « Passages à l’humain », the glossary's word, never « gardes » (DASH-16).
      id: 'relays',
      brief: plural(relays, 'passage à l’humain', 'passages à l’humain'),
      tone: relays > 0 ? 'warn' : 'ok',
      title: 'Passages à l’humain',
      value: relays === 0 ? 'aucun aujourd’hui' : `${String(relays)} aujourd’hui`,
      // 27/11/2026: the team is told by an Impera notification, no longer by a Telegram group.
      sub: relays === 0 ? 'rien à reprendre' : 'l’équipe est prévenue par notification',
      rows: GUARD_CAUSES.filter((cause) => guards.today[cause] > 0).map((cause): [string, string] => [
        KIND_LABEL[cause],
        String(guards.today[cause]),
      ]),
    },
    {
      id: 'live-rate',
      // Said with what it measures and what it aims at: « pas encore mesuré » alone names nothing (DASH-16).
      brief:
        liveRate.rate === null
          ? 'taux en réel pas encore mesuré'
          : `${rateText}, objectif ${percent(liveRate.target)}`,
      tone: rateOk ? 'ok' : 'warn',
      title: 'Taux en réel',
      value: liveRate.rate === null ? 'pas encore mesuré' : `${percent(liveRate.rate)} sans retouche`,
      sub: `objectif ${percent(liveRate.target)}, sur ${plural(liveRate.decided, 'brouillon décidé', 'brouillons décidés')}`,
      rows: [
        ['Sur', plural(liveRate.decided, 'brouillon décidé', 'brouillons décidés')],
        [
          'Il y a 3 semaines',
          liveRate.threeWeeksAgo === null ? 'pas encore mesuré' : percent(liveRate.threeWeeksAgo),
        ],
        ['Automatique', `à partir de ${percent(liveRate.target)}`],
      ],
      gauge: { kind: 'rate', value: liveRate.rate ?? 0, mark: liveRate.target },
    },
  ];

  // Folded, only what is not green, each with its word; the rest is counted (recette 05/11, PRO-23).
  const notGreen = cards.filter((card) => card.tone !== 'ok');
  const green = cards.length - notGreen.length;
  const summary = [
    ...notGreen.map((card) => card.brief),
    ...(green === 0
      ? []
      : [
          notGreen.length === 0
            ? `tout va bien sur ${plural(green, 'point', 'points')}`
            : `le reste va bien (${plural(green, 'point', 'points')})`,
        ]),
  ].join(' · ');
  const base = {
    beat: {
      tone: relayed ? 'warn' : cut || expired ? 'bad' : late ? 'warn' : 'ok',
      lastReadAt: reveal.lastReadAt,
      cutSince: reveal.outage?.since ?? null,
    } as const,
    eyebrow: plural(reveal.conversations, 'conversation', 'conversations'),
    foldSummary: summary,
    cards,
    // Past its alert, the AI budget is said in the hero too: the agent will stop at its cap (DASH-06).
    ...(spent !== null && budgetTone !== 'ok'
      ? {
          budgetNote:
            budgetTone === 'bad'
              ? `Le budget IA du jour est atteint (${euroCents(spent)} sur ${eur(budget.cap)}) : Lyah ne propose plus rien jusqu’à demain.`
              : `À ${euroCents(spent)} sur ${eur(budget.cap)} de budget IA, Lyah s’arrêtera bientôt.`,
        }
      : {}),
  };
  // Reveal speaks first, but a voice down too is said in the same sentence, never only in the fold.
  const alsoVoice = voice.ok
    ? ''
    : voice.keyMissing
      ? ' L’IA qui écrit attend aussi sa clé.'
      : ' L’IA qui écrit ne répond pas non plus.';
  if (unlinked) {
    // The sales key and the messaging session are two links: Réglages › Plateformes may show Reveal linked while the
    // agent reads nothing yet, so the page names the one missing (recette socle 11/11, point 4 ; choix de Charles 12/11).
    // A key linked is not a read that goes through: a key refused or revoked stops the sales too, and the sentence
    // never says the opposite (recette L08-D02).
    const stopped = api.revealSales?.stopped ?? [];
    const salesLinked =
      api.revealSales === null
        ? ''
        : stopped.length > 0
          ? `Les ventes ${platformsText(stopped.map((one) => one.platform))} ne remontent plus non plus : la plateforme a refusé la clé, à reconnecter dans Réglages › Plateformes. `
          : `Les ventes ${platformsText(api.revealSales.platforms)}, elles, remontent déjà. `;
    return {
      ...base,
      tone: 'idle',
      headline: 'La messagerie Reveal n’est **pas encore reliée**',
      lead: `${salesLinked}Lyah commencera à lire les conversations dès que la session Reveal sera capturée depuis l’extension.${alsoVoice}`,
      // The way to do it exists: its guide, offered to the owner, who alone captures the session (ADM-18).
      action: 'Comment relier Reveal',
      actionTo: '/aide/reveal',
      foldTitle: 'Rien ne tourne encore',
    };
  }
  // An agent in trouble says so before anything that waits: Reveal first, it is what everything reads.
  // The read of Reveal cut (27/11/2026): the cause in plain words, the last read, the gesture when there is one.
  const lastClock = reveal.lastReadAt === null ? '' : ` Dernière lecture à ${clockOf(reveal.lastReadAt)}.`;
  if (reading === 'relayed') {
    return {
      ...base,
      tone: 'warn',
      headline: 'Session **expirée**, la clé prend le relais',
      promise: 'Tes réponses validées partent quand même.',
      lead: `Lyah n’envoie plus seule et ne voit plus les photos.${alsoVoice}`,
      action: 'Reconnecter Reveal',
      actionTo: '/aide/reveal',
      foldTitle: 'La clé d’envoi prend le relais',
      stalled: true,
    };
  }
  if (reading === 'expired') {
    return {
      ...base,
      tone: 'bad',
      headline: 'Session Reveal **expirée**',
      lead: frenchSpaces(
        `Lyah ne répond plus aux fans.${lastClock} Dans le profil Chrome de Lyah, reconnecte son compte Reveal, puis « Synchroniser » dans l’extension.${alsoVoice}`,
      ),
      action: 'Reconnecter Reveal',
      actionTo: '/aide/reveal',
      actionStrong: true,
      foldTitle: 'Quelque chose ne va pas',
    };
  }
  if (reveal.outage !== null) {
    const cause =
      reveal.outage.reason === 'format_changed'
        ? 'Reveal a changé sa façon de répondre : Lyah ne lit plus les fans et ne leur répond plus.'
        : 'Reveal ne répond plus : Lyah ne lit plus les fans et ne leur répond plus.';
    return {
      ...base,
      tone: 'bad',
      headline: 'La lecture de Reveal est **coupée**',
      lead: `${cause}${lastClock} Rien à réparer de ton côté : Impera s’en occupe. Vérifie qu’un chatteur est en poste.${alsoVoice}`,
      action: 'Voir qui est en poste',
      actionTo: '/equipe/planning',
      foldTitle: 'Quelque chose ne va pas',
    };
  }
  // The session holds, the read lags: Impera tries again by itself, the owners are told past 5 minutes.
  if (late && reveal.lastReadAt !== null) {
    return {
      ...base,
      tone: 'warn',
      stalled: true,
      headline: 'Reveal est lu **avec du retard**',
      lead: `Dernière lecture ${ago(reveal.lastReadAt, now)}. Impera réessaie seul ; si ça dure, tu es prévenu.${alsoVoice}`,
      foldTitle: 'Quelque chose ne va pas',
    };
  }
  if (voice.keyMissing) {
    return {
      ...base,
      tone: 'warn',
      stalled: true,
      headline: 'L’IA qui écrit **attend sa clé**',
      lead: 'Pose-la dans Réglages › Modèles et budget. D’ici là, les chatteurs répondent dans Reveal.',
      action: 'Poser la clé',
      actionTo: '/reglages/modeles-ia',
      leadWithoutAction:
        'Le propriétaire la pose dans Réglages. D’ici là, les chatteurs répondent dans Reveal.',
      foldTitle: 'Une étape reste à faire',
    };
  }
  if (!voice.ok) {
    return {
      ...base,
      tone: 'bad',
      headline: 'L’IA qui écrit **ne répond plus**',
      lead: 'Les conversations passent aux chatteurs dans Reveal jusqu’à son retour.',
      foldTitle: 'Quelque chose ne va pas',
    };
  }
  // Under an urgency the hero names where to start, without saying the line of « À traiter » again (DASH-10): a grave
  // fan first, then an AI outage, said for the fans it leaves without a reply (« urgent panne », 06/11).
  const urgent = todos.find((todo) => todo.tone === 'bad');
  const down = todos.filter((todo) => toneOf(todo) === 'bad' && todo.tone !== 'bad').length;
  return {
    ...base,
    tone: cards.some((card) => card.tone !== 'ok') ? 'warn' : 'ok',
    headline: '',
    lead:
      urgent !== undefined
        ? `Commence par ${urgent.title}.`
        : down > 0
          ? `Aucun modèle IA n’a répondu : ${down === 1 ? 'un fan attend' : `${fansWaiting(down)} attendent`} un chatteur.`
          : '',
    action: 'Voir l’urgence',
    foldTitle: 'Lyah fonctionne normalement',
  };
}

/** Past 10 min a fan waits too long: his line says so in amber (DASH-11), as the fold counts him. */
const LATE_MINUTES = 10;

function todoOf(todo: DashboardTodo, timeZone: string, creatorId?: CreatorId): Todo {
  return {
    id: todo.id,
    tone: toneOf(todo),
    kind: kindLabelOf(todo),
    title: todo.title,
    why: frenchSpaces(todo.why),
    waiting: `depuis ${lengthOf(todo.waitingMinutes * 60_000)}`,
    late: todo.waitingMinutes > LATE_MINUTES,
    at: `Reçu à ${clockAt(todo.at, timeZone)}`,
    // Every line is handled in Suivi, on its conversation: a draft is decided there, a handoff given back there.
    conversationId: todo.conversationId,
    ...(todo.kind === 'custom_order' && creatorId !== undefined
      ? { customOrder: { creatorId, fanId: todo.fanId } }
      : {}),
  };
}

/** One failure of the agent behind several fans, one line (recette AGT-05): the cause, how many, the longest wait. */
function groupTodoOf(group: Extract<QueueEntry<DashboardTodo>, { kind: 'group' }>, timeZone: string): Todo {
  const line = todoOf(group.oldest, timeZone);
  return {
    ...line,
    id: `${group.cause}-group`,
    title: fansWaiting(group.todos.length),
    // It opens the latest of them: the oldest's conversation is no more his than the others'.
    conversationId: group.latest.conversationId,
  };
}

function fanOf(fan: DashboardFan, now: Date): Fan {
  return {
    id: fan.id,
    name: fan.name,
    conversationId: fan.conversationId,
    // Short enough for a phone's line (DASH-27).
    line: `depuis ${since(fan.firstSeenAt, now)}`,
    spent: fan.spent,
    byAgent: fan.byAgent,
  };
}

/** « 27 octobre », « 1er novembre » once `withFirstOfMonth` has read it. */
const ECB_DAY = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', timeZone: 'UTC' });

/**
 * How the best fans' dollars were counted (choix de Charles, 28/10): at the last ECB rate known, the one pay keeps,
 * or not at all while none is known. Nothing when no dollar sale falls in the period.
 */
export function usdNote(usdSales: ApiDashboard['usdSales']): string | undefined {
  if (!usdSales.seen) return undefined;
  if (usdSales.rate === null)
    return 'Les ventes en dollars ne sont pas comptées : aucun taux BCE n’est encore connu.';
  // An ECB day is a calendar day: read in UTC, it never shifts by a time zone.
  const day = withFirstOfMonth(ECB_DAY.formatToParts(new Date(`${usdSales.rate.day}T00:00:00Z`)));
  return `Dollars convertis en euros au taux BCE du ${day}.`;
}

/** « 5 ventes · 1 remboursement », « Aucune vente » when the period holds neither. */
function countsOf(figures: { readonly sales: number; readonly refunds: number }): string {
  const parts = [
    ...(figures.sales > 0 ? [plural(figures.sales, 'vente', 'ventes')] : []),
    ...(figures.refunds > 0 ? [plural(figures.refunds, 'remboursement', 'remboursements')] : []),
  ];
  return parts.length === 0 ? 'Aucune vente' : parts.join(' · ');
}

const SELLER_NAME: Readonly<Record<Exclude<RevealSeller['kind'], 'member'>, string>> = {
  agent: 'Lyah',
  unlinked: 'Chatteur non relié',
  none: 'Sans chatteur',
};

/** Cents as euros for the screen: the server summed them, nothing is computed here. */
const euros = (minor: number): number => minor / 100;

type ApiRevealSales = NonNullable<ApiDashboard['revealSales']>;
type ApiSellerLine = NonNullable<ApiRevealSales['bySeller']>[number];

function sellerOf(line: ApiSellerLine): RevealSeller {
  const { seller } = line;
  const counts = countsOf(line);
  return {
    key: seller.kind === 'member' ? `member-${seller.memberId}` : seller.kind,
    kind: seller.kind,
    name: seller.kind === 'member' ? seller.name : SELLER_NAME[seller.kind],
    // A chatter of the platform nobody linked yet: his sales count for no one until the owner links him (ADR 0050 § 5).
    line: seller.kind === 'unlinked' ? `${counts} · à relier dans Équipe › Comptes Reveal` : counts,
    revenue: euros(line.revenueMinor),
    net: euros(line.netMinor),
    agency: euros(line.agencyMinor),
    creator: euros(line.creatorMinor),
  };
}

/** « Reveal », « Reveal et OnlyFans », « Reveal, OnlyFans et Instagram »: never a platform written in the code. */
function platformsText(platforms: readonly ApiRevealSales['platforms'][number][]): string {
  const names = platforms.map(platformName);
  const last = names.at(-1) ?? 'la plateforme';
  return names.length <= 1 ? last : `${names.slice(0, -1).join(', ')} et ${last}`;
}

/** The sales read in the platforms' registers, in the screen's words (CRM-04 lot c). */
export function revealSalesOf(sales: ApiRevealSales): RevealSales {
  const dollars = usdNote(sales.usd);
  const where = platformsText(sales.platforms);
  return {
    where,
    revenue: euros(sales.totals.revenueMinor),
    net: euros(sales.totals.netMinor),
    agency: euros(sales.totals.agencyMinor),
    creator: euros(sales.totals.creatorMinor),
    counts: countsOf(sales.totals),
    sellers: sales.bySeller?.map(sellerOf) ?? null,
    stopped: sales.stopped.map(
      ({ platform, lastReadAt }) =>
        `Les ventes ${platformName(platform)} ne remontent plus : la plateforme a refusé la clé, à reconnecter dans Réglages › Plateformes.${lastReadAt === null ? '' : ` Dernière lecture à ${clockOf(lastReadAt)} : les chiffres s’arrêtent là.`}`,
    ),
    notes: [
      `Lus chez ${where} : les montants au centime, chaque remboursement retiré du jour de sa vente.`,
      ...(dollars === undefined ? [] : [dollars]),
      ...(sales.refundsWithoutSale === 0
        ? []
        : [
            `${plural(sales.refundsWithoutSale, 'remboursement porte', 'remboursements portent')} sur une vente plus ancienne que le registre : ${sales.refundsWithoutSale > 1 ? 'ils ne sont comptés' : 'il n’est compté'} nulle part.`,
          ]),
    ],
  };
}

/**
 * Who reads the Dashboard: the owner, who holds Réglages, or the rest of the team. Never the creator, who has her own
 * Aujourd'hui (ADR 0042 § 8).
 */
export type DashboardReader = 'owner' | 'team';

/**
 * The agency’s part (recette 05/11, reco 18): the day’s AI budget, one for every creator. Never in her agent’s
 * health, which it is not.
 */
function agencyOf({ budget }: ApiDashboard): AgencyState {
  const spent = budget.spentToday;
  const tone = spent === null ? 'ok' : spent >= budget.cap ? 'bad' : spent >= budget.alertAt ? 'warn' : 'ok';
  return {
    budget:
      spent === null
        ? null
        : {
            tone,
            value: `${euroCents(spent)} sur ${eur(budget.cap)}`,
            sub: `alerte à ${eur(budget.alertAt)}, Lyah s’arrête à ${eur(budget.cap)}`,
            gauge: {
              value: budget.cap > 0 ? Math.min(100, Math.round((spent / budget.cap) * 100)) : 0,
              mark: budget.cap > 0 ? Math.round((budget.alertAt / budget.cap) * 100) : 0,
            },
          },
  };
}

/** The server's Dashboard as the screen draws it. `sales` is null: nothing is invented in its place. */
export function fromApi(
  api: ApiDashboard,
  reader: DashboardReader = 'owner',
  viewerZone = readerZone(),
): Dashboard {
  const now = new Date(api.creator.now);
  const timeZone = api.creator.timezone;
  const dollars = usdNote(api.usdSales);
  return {
    creator: {
      name: api.creator.name,
      platform: 'Reveal',
      now: today(api.creator.now, timeZone, viewerZone),
    },
    agent: agentState(api, now, reader),
    todos: queueEntries(api.todos).map((entry) =>
      entry.kind === 'one' ? todoOf(entry.todo, timeZone, api.creator.id) : groupTodoOf(entry, timeZone),
    ),
    sales: null,
    revealSales: api.revealSales === null ? null : revealSalesOf(api.revealSales),
    fans: api.fans.map((fan) => fanOf(fan, now)),
    agency: agencyOf(api),
    ...(dollars === undefined ? {} : { usdNote: dollars }),
  };
}
