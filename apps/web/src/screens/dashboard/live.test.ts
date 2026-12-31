import { ConversationIdSchema, type DashboardTodo } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import { ago, fromApi, replyDelay, usdNote } from './live';
import { heroState } from './logic';

import { apiDashboard } from '@/test/fakes';

/** Spaces as typed: the screen writes no-break spaces before units and inside hours. */
const flat = (text: string | undefined): string => (text ?? '').replace(/\s/gu, ' ');

const card = (id: string, data = fromApi(apiDashboard())) => data.agent.cards.find((c) => c.id === id);

describe('fromApi', () => {
  it('says an AI outage once, in red, before what a person can act on (recette AGT-05, « urgent panne »)', () => {
    const [first] = apiDashboard().todos;
    if (first === undefined) throw new Error('the fake dashboard has a todo');
    const down = (n: number): DashboardTodo => ({
      ...first,
      tone: 'warn',
      kind: 'llm_unavailable',
      id: `down-${String(n)}`,
      waitingMinutes: 30 + n,
      conversationId: ConversationIdSchema.parse(`0192f3a0-0000-7000-8000-00000000020${String(n)}`),
    });
    const draft: DashboardTodo = {
      ...first,
      tone: 'warn',
      kind: 'awaiting_approval',
      id: 'draft',
      waitingMinutes: 1,
    };
    const data = fromApi(apiDashboard({ todos: [draft, down(1), down(2), down(3)] }));
    const { todos } = data;
    expect(todos.map((t) => [t.kind, t.title, t.tone])).toEqual([
      ['Lyah indisponible', '3 fans', 'bad'],
      ['À valider', first.title, 'warn'],
    ]);
    // The longest wait is the group's; it opens the latest conversation.
    expect(flat(todos[0]?.waiting)).toBe('depuis 33 min');
    expect(todos[0]?.conversationId).toBe(down(1).conversationId);
    // The hero counts it as an urgency and says what it leaves undone, never « Rien d’urgent ».
    const hero = heroState(data.agent, todos, 'copilot');
    expect(hero).toMatchObject({ tone: 'bad', headline: '**2 choses** t’attendent, dont une urgente' });
    expect(hero.lead).toBe('Aucun modèle IA n’a répondu : 3 fans attendent un chatteur.');
  });

  it('names an outage over « Lyah de retour », never « Lyah indisponible » above « Lyah répond de nouveau » (audit 27/11)', () => {
    const [first] = apiDashboard().todos;
    if (first === undefined) throw new Error('the fake dashboard has a todo');
    const back = (n: number): DashboardTodo => ({
      ...first,
      tone: 'warn',
      kind: 'llm_unavailable',
      voiceBack: true,
      id: `back-${String(n)}`,
      waitingMinutes: 10 + n,
      conversationId: ConversationIdSchema.parse(`0192f3a0-0000-7000-8000-00000000030${String(n)}`),
    });
    const { todos } = fromApi(apiDashboard({ todos: [back(1), back(2)] }));
    expect(todos.map((t) => [t.kind, t.tone])).toEqual([['Lyah de retour', 'warn']]);
  });

  it('writes the todos in the trade’s words, how long they wait, the hour at her time (DASH-11, DASH-26)', () => {
    const [todo] = fromApi(apiDashboard()).todos;
    expect(todo).toMatchObject({ kind: 'Mineur possible', title: 'Kévin', tone: 'bad' });
    expect(flat(todo?.at)).toBe('Reçu à 13 h 41');
    const todos = fromApi(
      apiDashboard({
        todos: apiDashboard().todos.flatMap((t) => [
          { ...t, id: 'fresh', waitingMinutes: 3 },
          { ...t, id: 'late', waitingMinutes: 19 },
        ]),
      }),
    ).todos;
    // The longest waiting first, whatever order the route gives (recette AGT-05).
    expect(todos.map((t) => t.id)).toEqual(['late', 'fresh']);
    const [late, fresh] = todos;
    expect([flat(fresh?.waiting), fresh?.late]).toEqual(['depuis 3 min', false]);
    expect([flat(late?.waiting), late?.late]).toEqual(['depuis 19 min', true]);
  });

  it('names a send that failed for good', () => {
    const todos = apiDashboard().todos.map(
      (t) => ({ ...t, tone: 'warn', kind: 'send_failed' }) satisfies typeof t,
    );
    const [todo] = fromApi(apiDashboard({ todos })).todos;
    expect(todo).toMatchObject({ kind: 'Envoi échoué', tone: 'warn' });
  });

  it('names a message left with no answer (P3-11)', () => {
    const todos = apiDashboard().todos.map(
      (t) => ({ ...t, tone: 'warn', kind: 'unanswered' }) satisfies typeof t,
    );
    const [todo] = fromApi(apiDashboard({ todos })).todos;
    expect(todo).toMatchObject({ kind: 'Sans réponse', tone: 'warn' });
  });

  it('writes the server’s figures the French way, nothing more', () => {
    // The agency's budget is said once, apart from her agent's health (recette 05/11, reco 18).
    expect(card('budget')).toBeUndefined();
    expect(flat(fromApi(apiDashboard()).agency.budget?.value)).toBe('7,40 € sur 20 €');
    expect(fromApi(apiDashboard()).agency.budget?.gauge).toEqual({ value: 37, mark: 80 });
    expect(card('live-rate')?.value).toBe('64,5 % sans retouche');
    expect(card('activity')?.value).toBe('1 min 42');
    expect(card('voice')?.rows[0]).toEqual(['Temps pour écrire', '3,1 s']);
    expect(card('reveal')?.rows[0]).toEqual(['Dernière lecture', 'il y a 14 s']);
  });

  it('lists only the handoffs that happened, and says the team is told by notification (DASH-16)', () => {
    expect(card('relays')?.title).toBe('Passages à l’humain');
    expect(card('relays')?.sub).toBe('l’équipe est prévenue par notification');
    expect(card('relays')?.rows).toEqual([['Mineur possible', '1']]);
  });

  it('counts only the guards, never a relay for the AI budget, a voice down, no active persona or no named reason', () => {
    const base = apiDashboard();
    const data = fromApi(
      apiDashboard({
        guards: {
          ...base.guards,
          today: {
            ...base.guards.today,
            minor: 1,
            budget: 3,
            llm_unavailable: 5,
            other: 2,
            custom_alert: 1,
            persona_inactive: 4,
          },
        },
      }),
    );
    expect(card('relays', data)?.value).toBe('2 aujourd’hui');
    expect(card('relays', data)?.rows.map(([label]) => label)).toEqual([
      'Mineur possible',
      'Alerte personnalisée',
    ]);
    expect(data.agent.foldSummary).toContain('2 passages à l’humain');
    expect(flat(data.agent.foldSummary)).toContain('64,5 % validés sans retouche, objectif 80 %');
  });

  it('says over which period the reply delay is measured, the one chosen for the sales', () => {
    expect(card('activity')?.title).toBe('Délai de réponse habituel aujourd’hui');
    expect(card('activity', fromApi(apiDashboard({ period: 'week' })))?.title).toBe(
      'Délai de réponse habituel sur 7 jours',
    );
    expect(card('activity', fromApi(apiDashboard({ period: 'month' })))?.title).toBe(
      'Délai de réponse habituel sur 30 jours',
    );
  });

  it('names the city of her clock only when the reader’s reads another time', () => {
    const at = (timezone: string, viewer: string): string =>
      fromApi(
        apiDashboard({ creator: { ...apiDashboard().creator, now: '2026-10-28T20:00:00Z', timezone } }),
        'owner',
        viewer,
      ).creator.now.replace(/\s/gu, ' ');
    // Hours written as everywhere in the CRM, « 21 h », « 0 h 44 » (DASH-26).
    expect(at('Europe/Paris', 'Europe/Paris')).toBe('mercredi 28 octobre, 21 h');
    // Another name, the same time: nothing to say.
    expect(at('Europe/Paris', 'Europe/Brussels')).toBe('mercredi 28 octobre, 21 h');
    expect(at('Pacific/Kiritimati', 'Europe/Paris')).toBe('jeudi 29 octobre, 10 h, heure de Kiritimati');
    expect(at('America/New_York', 'Europe/Paris')).toBe('mercredi 28 octobre, 16 h, heure de New York');
  });

  it('writes the first of a month « 1er » (PAIE-19)', () => {
    const now = fromApi(
      apiDashboard({
        creator: { ...apiDashboard().creator, now: '2026-11-01T13:00:00Z', timezone: 'Europe/Paris' },
      }),
      'owner',
      'Europe/Paris',
    ).creator.now.replace(/\s/gu, ' ');
    expect(now).toBe('dimanche 1er novembre, 14 h');
  });

  it('makes no sale up', () => {
    expect(fromApi(apiDashboard()).sales).toBeNull();
  });

  it('says how the best fans’ dollars were counted, and nothing without a dollar sale (choix de Charles, 28/10)', () => {
    expect(usdNote({ seen: true, rate: { day: '2026-10-27' } })).toBe(
      'Dollars convertis en euros au taux BCE du 27 octobre.',
    );
    expect(usdNote({ seen: true, rate: { day: '2026-11-01' } })).toBe(
      'Dollars convertis en euros au taux BCE du 1er novembre.',
    );
    expect(usdNote({ seen: true, rate: null })).toBe(
      'Les ventes en dollars ne sont pas comptées : aucun taux BCE n’est encore connu.',
    );
    expect(usdNote({ seen: false, rate: { day: '2026-10-27' } })).toBeUndefined();
    expect(fromApi(apiDashboard()).usdNote).toBeUndefined();
    expect(fromApi(apiDashboard({ usdSales: { seen: true, rate: null } })).usdNote).toContain('pas comptées');
  });

  it('keeps the best fans only, a waiting fan is read in Suivi', () => {
    expect(fromApi(apiDashboard()).fans.map((fan) => fan.name)).toEqual(['Théo']);
  });

  it('says where to start under an urgency, without repeating its line (DASH-10)', () => {
    const { agent, todos } = fromApi(apiDashboard());
    expect(agent.lead).toBe('Commence par Kévin.');
    expect(agent.lead).not.toContain(todos[0]?.why ?? '');
  });

  it('says the AI budget past its alert in a sentence, and the worst card in the fold (DASH-06)', () => {
    const near = fromApi(
      apiDashboard({ budget: { spentToday: 18.62, cap: 20, alertAt: 16, costPerEuroSold: null } }),
    );
    expect(flat(near.agent.budgetNote)).toBe('À 18,62 € sur 20 € de budget IA, Lyah s’arrêtera bientôt.');
    expect(near.agency.budget?.tone).toBe('warn');
    expect(flat(near.agency.budget?.sub)).toBe('alerte à 16 €, Lyah s’arrête à 20 €');
    expect(fromApi(apiDashboard()).agent.budgetNote).toBeUndefined();
  });

  it('says since when Reveal is disconnected, in the lead (DASH-18)', () => {
    const offline = fromApi(
      apiDashboard({
        reveal: {
          connected: false,
          lastReadAt: '2026-10-19T11:13:00Z',
          late: false,
          outage: null,
          keyAnswers: false,
          conversations: 0,
        },
      }),
    );
    // The last read as a clock time, never a second duration beside the card's (Design, 27/11/2026).
    expect(offline.agent.lead).toMatch(
      /^Lyah ne répond plus aux fans\. Dernière lecture à \d{1,2}\sh\s\d{2}\. /u,
    );
  });

  it('says in amber that the key takes over an expired session, what still leaves first (ADR 0213 § 27)', () => {
    const relayed = fromApi(
      apiDashboard({
        reveal: {
          connected: false,
          lastReadAt: '2026-10-19T11:13:00Z',
          late: false,
          outage: null,
          keyAnswers: true,
          conversations: 0,
        },
      }),
    );
    expect(relayed.agent).toMatchObject({
      tone: 'warn',
      headline: 'Session **expirée**, la clé prend le relais',
      promise: 'Tes réponses validées partent quand même.',
      action: 'Reconnecter Reveal',
    });
    expect(card('reveal', relayed)?.tone).toBe('warn');
    // Its sentence leads whatever waits in the list.
    expect(heroState(relayed.agent, relayed.todos, 'copilot').promise).toBe(relayed.agent.promise);
  });

  it('writes a best fan’s line short enough for a phone (DASH-27)', () => {
    expect(fromApi(apiDashboard()).fans[0]?.line).toMatch(/^depuis /u);
  });

  it('says a Reveal never linked is a step to come, in no colour, not an outage', () => {
    const unlinked = fromApi(
      apiDashboard({
        reveal: {
          connected: false,
          lastReadAt: null,
          late: false,
          outage: null,
          keyAnswers: false,
          conversations: 0,
        },
        voice: { ok: false, keyMissing: false, medianWriteMs: null, outagesLast7d: 0 },
      }),
    );
    // Its guide is one click away (ADM-18).
    expect(unlinked.agent).toMatchObject({
      tone: 'idle',
      headline: 'La messagerie Reveal n’est **pas encore reliée**',
      action: 'Comment relier Reveal',
      actionTo: '/aide/reveal',
    });
    expect(card('reveal', unlinked)).toMatchObject({ tone: 'idle', value: 'Pas encore reliée' });
    expect(unlinked.agent.foldSummary).toContain('Messagerie Reveal pas encore reliée');
    expect(unlinked.agent.lead).not.toContain('ventes');
    // Reveal speaks first, the voice is said in the same lead, not only in the fold.
    expect(unlinked.agent.lead).toContain('L’IA qui écrit ne répond pas non plus.');
  });

  it('says the sales already come in when only the messaging session is missing', () => {
    const figures = {
      sales: 1,
      refunds: 0,
      revenueMinor: 1000,
      netMinor: 1000,
      agencyMinor: 450,
      creatorMinor: 550,
    };
    const salesOnly = fromApi(
      apiDashboard({
        reveal: {
          connected: false,
          lastReadAt: null,
          late: false,
          outage: null,
          keyAnswers: false,
          conversations: 0,
        },
        revealSales: {
          platforms: ['reveal'],
          from: '2026-11-03',
          to: '2026-11-03',
          totals: figures,
          bySeller: null,
          usd: { seen: false, rate: null },
          refundsWithoutSale: 0,
          stopped: [],
        },
      }),
    );
    expect(salesOnly.agent.headline).toBe('La messagerie Reveal n’est **pas encore reliée**');
    expect(salesOnly.agent.lead).toMatch(/^Les ventes Reveal, elles, remontent déjà\. Lyah commencera/u);
  });

  it('never says the sales come in when the platform refused the key (recette L08-D02)', () => {
    const figures = {
      sales: 1,
      refunds: 0,
      revenueMinor: 1000,
      netMinor: 1000,
      agencyMinor: 450,
      creatorMinor: 550,
    };
    const refused = fromApi(
      apiDashboard({
        reveal: {
          connected: false,
          lastReadAt: null,
          late: false,
          outage: null,
          keyAnswers: false,
          conversations: 0,
        },
        revealSales: {
          platforms: ['reveal'],
          from: '2026-11-03',
          to: '2026-11-03',
          totals: figures,
          bySeller: null,
          usd: { seen: false, rate: null },
          refundsWithoutSale: 0,
          stopped: [
            {
              platform: 'reveal',
              message: 'La lecture des ventes est arrêtée : reconnecte la clé.',
              lastReadAt: '2026-11-03T13:48:00Z',
            },
          ],
        },
      }),
    );
    expect(refused.agent.lead).not.toContain('remontent déjà');
    expect(refused.agent.lead).toMatch(
      /^Les ventes Reveal ne remontent plus non plus : la plateforme a refusé la clé/u,
    );
    expect(refused.revealSales?.stopped).toHaveLength(1);
    expect(refused.revealSales?.stopped[0]).toMatch(
      /^Les ventes Reveal ne remontent plus : la plateforme a refusé la clé.* Dernière lecture à /u,
    );
  });

  it('says a missing key is a step to take, in amber, and where the key goes', () => {
    const noKey = fromApi(
      apiDashboard({ voice: { ok: false, keyMissing: true, medianWriteMs: null, outagesLast7d: 0 } }),
    );
    expect(noKey.agent).toMatchObject({
      tone: 'warn',
      stalled: true,
      headline: 'L’IA qui écrit **attend sa clé**',
      action: 'Poser la clé',
      actionTo: '/reglages/modeles-ia',
    });
    // The page has no « Services » heading: the lead names the page only.
    expect(noKey.agent.lead).toContain('Pose-la dans Réglages › Modèles et budget.');
    expect(card('voice', noKey)).toMatchObject({ tone: 'warn', value: 'Clé manquante' });
    expect(card('voice', noKey)?.rows[0]).toEqual(['À poser dans', 'Réglages › Modèles et budget']);
    // A manager does not hold Réglages: the card says who sets the key, as the hero does.
    const forTeam = fromApi(
      apiDashboard({ voice: { ok: false, keyMissing: true, medianWriteMs: null, outagesLast7d: 0 } }),
      'team',
    );
    expect(card('voice', forTeam)?.sub).toBe('posée par le propriétaire dans Réglages › Modèles et budget');
    expect(card('voice', forTeam)?.rows[0]).toEqual([
      'Posée par',
      'le propriétaire, dans Réglages › Modèles et budget',
    ]);
    // Never linked and no key: Reveal leads, the key is said in the same lead.
    const both = fromApi(
      apiDashboard({
        reveal: {
          connected: false,
          lastReadAt: null,
          late: false,
          outage: null,
          keyAnswers: false,
          conversations: 0,
        },
        voice: { ok: false, keyMissing: true, medianWriteMs: null, outagesLast7d: 0 },
      }),
    );
    expect(both.agent.lead).toContain('L’IA qui écrit attend aussi sa clé.');
  });

  it('names the jobs the worker gave up on in amber, and none when it could not count them', () => {
    const stuck = fromApi(
      apiDashboard({
        jobs: {
          dead: 3,
          stuck: [
            { label: 'Envoi des messages', count: 2, agency: false },
            { label: 'Lecture des comptes Reveal', count: 1, agency: false },
          ],
        },
      }),
    );
    expect(card('activity', stuck)).toMatchObject({ tone: 'warn' });
    expect(card('activity', stuck)?.rows).toContainEqual(['Envoi des messages', '2 bloquées']);
    expect(card('activity', stuck)?.rows).toContainEqual(['Lecture des comptes Reveal', 'bloquée']);
    expect(stuck.agent.foldSummary).toContain('3 tâches bloquées');
    const one = fromApi(
      apiDashboard({ jobs: { dead: 1, stuck: [{ label: 'Envoi des messages', count: 1, agency: false }] } }),
    );
    expect(card('activity', one)?.sub).toBe('Bloqué : Envoi des messages');
    expect(card('activity')?.rows).toContainEqual(['Tâches bloquées', 'aucune']);
    // The agency's pay, sent to the owner alone: named, never in her health (recette 05/11, PRO-10).
    const agency = fromApi(
      apiDashboard({
        jobs: { dead: 0, stuck: [{ label: 'Taux de change du jour', count: 1, agency: true }] },
      }),
    );
    expect(card('activity', agency)?.tone).toBe('ok');
    expect(card('activity', agency)?.rows).toContainEqual(['Agence · Taux de change du jour', 'bloquée']);
    expect(agency.agent.foldSummary).not.toContain('bloquée');
    const unread = fromApi(apiDashboard({ jobs: { dead: null, stuck: [] } }));
    expect(card('activity', unread)?.rows).toContainEqual(['Tâches bloquées', 'pas lu']);
    expect(card('activity', unread)?.tone).toBe('ok');
  });

  it('folds the health into what is not green, each with its word, and counts the rest (recette 05/11, PRO-23)', () => {
    const summary = fromApi(apiDashboard()).agent.foldSummary;
    expect(summary).not.toMatch(/€/u);
    expect(summary).toMatch(/(tout va bien|le reste va bien)/u);
  });

  it('opens every line in Suivi, on its conversation', () => {
    const [draft] = apiDashboard().todos;
    if (draft === undefined) throw new Error('the fixture has a todo');
    expect(fromApi(apiDashboard()).todos[0]?.conversationId).toBe(draft.conversationId);
    const [todo] = fromApi(
      apiDashboard({ todos: [{ ...draft, tone: 'warn', kind: 'awaiting_approval' }] }),
    ).todos;
    expect(todo).toMatchObject({ kind: 'À valider', conversationId: draft.conversationId });
  });

  it('says a Reveal no longer read in amber, never « Connectée » (recette 28/10, G8)', () => {
    const late = fromApi(
      apiDashboard({
        reveal: {
          connected: true,
          lastReadAt: '2026-10-19T11:30:00Z',
          late: true,
          outage: null,
          keyAnswers: false,
          conversations: 12,
        },
      }),
    );
    expect(card('reveal', late)).toMatchObject({ tone: 'warn', value: 'Lecture en retard' });
    expect(card('reveal', late)?.rows[0]).toEqual(['Dernière lecture', 'il y a 30 min']);
    expect(late.agent).toMatchObject({
      tone: 'warn',
      stalled: true,
      headline: 'Reveal est lu **avec du retard**',
      beat: { tone: 'warn', lastReadAt: '2026-10-19T11:30:00Z' },
    });
    expect(late.agent.lead).toBe(
      'Dernière lecture il y a 30 min. Impera réessaie seul ; si ça dure, tu es prévenu.',
    );
    expect(late.agent.foldSummary).toContain('Messagerie Reveal lue en retard');
    expect(card('reveal')).toMatchObject({ tone: 'ok', value: 'Connectée' });
  });

  it('says a read cut by Reveal itself, with nothing to repair but a chatter to check (décision du 27/11/2026)', () => {
    const cut = (reason: 'format_changed' | 'unreachable') =>
      fromApi(
        apiDashboard({
          reveal: {
            connected: true,
            lastReadAt: '2026-10-19T11:50:00Z',
            late: false,
            outage: { reason, since: '2026-10-19T11:52:00Z' },
            keyAnswers: false,
            conversations: 12,
          },
        }),
      );
    expect(cut('format_changed').agent).toMatchObject({
      tone: 'bad',
      headline: 'La lecture de Reveal est **coupée**',
      action: 'Voir qui est en poste',
      actionTo: '/equipe/planning',
      beat: { tone: 'bad', lastReadAt: '2026-10-19T11:50:00Z', cutSince: '2026-10-19T11:52:00Z' },
    });
    expect(cut('format_changed').agent.actionStrong).toBeUndefined();
    expect(cut('format_changed').agent.lead).toMatch(
      /^Reveal a changé sa façon de répondre : Lyah ne lit plus les fans et ne leur répond plus\. Dernière lecture à .+\. Rien à réparer de ton côté : Impera s’en occupe\. Vérifie qu’un chatteur est en poste\.$/u,
    );
    expect(cut('unreachable').agent.lead).toMatch(/^Reveal ne répond plus : /u);
    expect(card('reveal', cut('unreachable'))).toMatchObject({ tone: 'bad', value: 'Lecture coupée' });
    // A good read beats the orb, in green.
    expect(fromApi(apiDashboard()).agent.beat).toMatchObject({ tone: 'ok', cutSince: null });
  });

  it('names what « pas encore mesuré » is about in the summary (recette 28/10, M9)', () => {
    const unmeasured = fromApi(
      apiDashboard({ liveRate: { rate: null, target: 80, decided: 0, threeWeeksAgo: null } }),
    );
    expect(unmeasured.agent.foldSummary).toMatch(/(^| · )taux en réel pas encore mesuré( · |$)/u);
  });

  it('says first that Reveal is disconnected, then that the voice is down', () => {
    const offline = apiDashboard({
      reveal: {
        connected: false,
        lastReadAt: '2026-10-19T11:00:00Z',
        late: false,
        outage: null,
        keyAnswers: false,
        conversations: 0,
      },
    });
    expect(fromApi(offline).agent).toMatchObject({
      tone: 'bad',
      headline: 'Session Reveal **expirée**',
      action: 'Reconnecter Reveal',
      actionTo: '/aide/reveal',
      actionStrong: true,
      beat: { tone: 'bad' },
    });
    // The key may still bring the fans' words: never said « cut » (24/12/2026).
    expect(fromApi(offline).agent.lead).toMatch(/^Lyah ne répond plus aux fans\. Dernière lecture à /u);
    expect(card('reveal', fromApi(offline))).toMatchObject({ tone: 'bad', value: 'Session expirée' });
    expect(fromApi(offline).agent.foldSummary).not.toMatch(/coupée/u);
    const mute = apiDashboard({
      voice: { ok: false, keyMissing: false, medianWriteMs: null, outagesLast7d: 3 },
    });
    expect(fromApi(mute).agent).toMatchObject({ tone: 'bad', headline: 'L’IA qui écrit **ne répond plus**' });
    expect(card('voice', fromApi(mute))?.rows[1]).toEqual(['Pannes', '3 heures en 7 j']);
  });

  it('is calm when every card is', () => {
    const calm = apiDashboard({
      liveRate: { rate: 85, target: 80, decided: 140, threeWeeksAgo: 70 },
      guards: { ...apiDashboard().guards, today: { ...apiDashboard().guards.today, minor: 0 } },
    });
    expect(fromApi(calm).agent.tone).toBe('ok');
  });
});

describe('durations', () => {
  it('writes a reply delay in minutes and seconds', () => {
    expect(replyDelay(0.5)).toBe('30 s');
    expect(replyDelay(2)).toBe('2 min');
    expect(replyDelay(1.05)).toBe('1 min 03');
  });

  it('says how long ago, in the largest unit', () => {
    const now = new Date('2026-10-19T12:00:00Z');
    expect(ago('2026-10-19T11:57:00Z', now)).toBe('il y a 3 min');
    expect(ago('2026-10-19T09:00:00Z', now)).toBe('il y a 3 h');
    expect(ago('2026-10-15T12:00:00Z', now)).toBe('il y a 4 j');
  });
});
