import {
  ConversationEventViewSchema,
  DashboardTodoSchema,
  DraftViewSchema,
  MessageViewSchema,
  type ConversationEventView,
  type DraftView,
  type MessageView,
} from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import {
  AGE_IN_DOUBT_TEXT,
  decisionError,
  retriedLine,
  offerOf,
  draftsOf,
  endsRun,
  isOutdated,
  isStopped,
  messageTime,
  careSinceText,
  stoppedText,
  threadOf,
  todoLabel,
  graveHandoffOf,
  whyHuman,
} from './reader-model';

/* Invented messages: no real fan. */
const CONVERSATION = '0192f3a0-0000-7000-8000-000000000001';
const DRAFT = '0192f3a0-0000-7000-8000-0000000000d1';

function message(n: number, patch: Partial<MessageView> = {}): MessageView {
  return MessageViewSchema.parse({
    id: `0192f3a0-0000-7000-8000-0000000001${String(n).padStart(2, '0')}`,
    direction: 'inbound',
    author: 'fan',
    text: `Message ${String(n)}`,
    media: [],
    priceMinor: null,
    currency: null,
    isPaid: false,
    draftId: null,
    platformCreatedAt: `2026-10-19T12:${String(n).padStart(2, '0')}:00Z`,
    ...patch,
  });
}

function event(seq: number, minute: number, body: Record<string, unknown>): ConversationEventView {
  return ConversationEventViewSchema.parse({
    seq,
    actor: 'system',
    createdAt: `2026-10-19T12:${String(minute).padStart(2, '0')}:30Z`,
    ...body,
  });
}

const apiError = (code: string, details: Record<string, unknown> = {}) => ({
  error: { code, message: 'x', details, requestId: 'r' },
});

describe('threadOf', () => {
  it('says the agent stepped back because she has no active persona (recette G4)', () => {
    const items = threadOf({
      messages: [message(1)],
      events: [
        event(1, 1, {
          type: 'handoff_requested',
          payload: { conversationId: CONVERSATION, cause: 'persona_inactive' },
        }),
      ],
    });
    expect(items.flatMap((i) => (i.kind === 'note' ? [i.text] : []))).toEqual([
      'Lyah passe la main (Pas de persona active pour cette créatrice)',
    ]);
  });

  it('names each media by its kind, with what it shows once described (SUIVI-26)', () => {
    const [item] = threadOf({
      messages: [
        message(1, {
          text: '',
          media: [
            { kind: 'video', isLocked: true, description: 'Elle danse dans une chambre, lumière tamisée.' },
            { kind: 'image', isLocked: true, description: null },
          ],
          priceMinor: 4990,
          currency: 'EUR',
        }),
      ],
      events: [],
    });
    expect(item).toMatchObject({
      media: [
        { label: 'Vidéo', description: 'Elle danse dans une chambre, lumière tamisée.' },
        { label: 'Photo', description: null },
      ],
    });
  });

  it('reads oldest first, and notes where the agent stepped back or a draft was refused', () => {
    const items = threadOf({
      // The API pages newest first.
      messages: [
        message(3, { direction: 'outbound', author: 'human', text: 'Je suis là' }),
        message(1, { priceMinor: 1500, currency: 'EUR', isPaid: true }),
      ],
      events: [
        event(3, 2, {
          type: 'handoff_requested',
          payload: { conversationId: CONVERSATION, cause: 'distress', reason: 'Il parle de tout arrêter' },
        }),
        event(2, 1, {
          type: 'draft_rejected',
          payload: {
            draftId: '0192f3a0-0000-7000-8000-0000000000d1',
            status: 'rejected',
            reason: 'Trop froid',
          },
        }),
        event(1, 1, {
          type: 'draft_created',
          payload: { draftId: '0192f3a0-0000-7000-8000-0000000000d1', status: 'pending' },
        }),
      ],
    });
    expect(items.map((i) => (i.kind === 'note' ? `note: ${i.text}` : `${i.from}: ${i.text}`))).toEqual([
      'fan: Message 1',
      'note: Brouillon refusé : Trop froid',
      'note: Lyah passe la main (Détresse) : Il parle de tout arrêter',
      'creator: Je suis là',
    ]);
    expect(items[0]).toMatchObject({ ppv: { price: '15 €', isPaid: true } });
    expect(items[3]).toMatchObject({ author: 'human' });
  });

  it('notes an alert that let the agent go on, as calmly as the other notes', () => {
    const alert = '0192f3a0-0000-7000-8000-0000000000a1';
    const items = threadOf({
      messages: [message(1)],
      events: [
        event(2, 2, {
          type: 'alert_triggered',
          payload: {
            conversationId: CONVERSATION,
            trigger: { alert: { kind: 'system', code: 'service_request' }, matchedBy: 'rule' },
            notify: true,
          },
        }),
        event(1, 1, {
          type: 'alert_triggered',
          payload: {
            conversationId: CONVERSATION,
            trigger: { alert: { kind: 'custom', id: alert }, matchedBy: 'keyword', keyword: 'anniversaire' },
            notify: false,
          },
        }),
      ],
    });
    expect(items.map((i) => (i.kind === 'note' ? `note: ${i.text}` : `${i.from}: ${i.text}`))).toEqual([
      'fan: Message 1',
      'note: Alerte personnalisée (mot « anniversaire ») : Lyah continue',
      'note: Alerte « Demande de service » : Lyah continue',
    ]);
  });

  it('gives the latest handoff, for the line above the thread', () => {
    const events = [
      event(5, 9, { type: 'handoff_requested', payload: { conversationId: CONVERSATION, cause: 'meeting' } }),
      event(1, 1, { type: 'handoff_requested', payload: { conversationId: CONVERSATION, cause: 'minor' } }),
    ];
    expect(whyHuman({ events })).toBe('Lyah passe la main (Demande de rencontre)');
    expect(whyHuman({ events: [] })).toBeNull();
  });

  it('names the watched word that made the agent step back (IA-05)', () => {
    const events = [
      event(1, 1, {
        type: 'handoff_requested',
        payload: {
          conversationId: CONVERSATION,
          cause: 'keyword',
          trigger: { alert: { kind: 'system', code: 'keyword' }, matchedBy: 'keyword', keyword: 'bot' },
        },
      }),
    ];
    expect(whyHuman({ events })).toBe('Lyah passe la main (Mot surveillé : « bot »)');
  });

  // Recette 05/11, PRO-26: giving back a grave handoff asks for a confirmation.
  it('names a grave handoff while it is the latest change of hand, and only then', () => {
    const minor = event(5, 9, {
      type: 'handoff_requested',
      payload: { conversationId: CONVERSATION, cause: 'minor' },
    });
    const meeting = event(5, 9, {
      type: 'handoff_requested',
      payload: { conversationId: CONVERSATION, cause: 'meeting' },
    });
    expect(graveHandoffOf({ events: [minor] })).toBe('Mineur possible');
    expect(graveHandoffOf({ events: [meeting, minor] })).toBeNull();
    expect(graveHandoffOf({ events: [] })).toBeNull();
  });

  it('says a person took the hand, not an old handoff the hand was given back for', () => {
    const handoff = event(1, 1, {
      type: 'handoff_requested',
      payload: { conversationId: CONVERSATION, cause: 'meeting' },
    });
    const ended = event(2, 2, { type: 'takeover_ended', payload: { conversationId: CONVERSATION } });
    const started = event(3, 3, { type: 'takeover_started', payload: { conversationId: CONVERSATION } });
    expect(whyHuman({ events: [started, ended, handoff] })).toBe('Un humain a repris la main');
    expect(whyHuman({ events: [started] })).toBe('Un humain a repris la main');
    // Said to the person who holds it (EQ-13).
    expect(whyHuman({ events: [started] }, true)).toBe('Tu as repris la main');
  });

  it('says why a send failed for good, when the code is one a person can act on', () => {
    const failed = (error?: string) =>
      threadOf({
        messages: [],
        events: [
          event(1, 1, {
            type: 'send_failed',
            payload: {
              conversationId: CONVERSATION,
              draftId: DRAFT,
              idempotencyKey: 'k',
              attempt: 3,
              isFinal: true,
              ...(error === undefined ? {} : { error }),
            },
          }),
        ],
      }).map((i) => i.text);
    expect(failed('connector_session_expired')).toEqual([
      'L’envoi a échoué, rien n’est parti : la session Reveal a expiré',
    ]);
    expect(failed('send_error')).toEqual(['L’envoi a échoué, rien n’est parti']);
    expect(failed('connector_unavailable')).toEqual([
      'L’envoi a échoué, rien n’est parti : aucun connecteur n’est branché pour cette plateforme',
    ]);
    // A key every object has is not a code.
    expect(failed('toString')).toEqual(['L’envoi a échoué, rien n’est parti']);
    expect(failed()).toEqual(['L’envoi a échoué, rien n’est parti']);
  });

  it('writes the price of a paid media with its cents (ADR 0011)', () => {
    const [item] = threadOf({ messages: [message(1, { priceMinor: 4990, currency: 'EUR' })], events: [] });
    expect(item).toMatchObject({ ppv: { price: '49,90\u00a0€' } });
  });

  it('says once that his answer waits for her opening, on the reader’s clock (P3-14)', () => {
    // 12:01 and 12:05 in UTC are 14:01 and 14:05 in Paris; her slot opens the next morning, then the Monday after.
    const deferred = (seq: number, minute: number, until: string) =>
      event(seq, minute, { type: 'reply_deferred', payload: { reason: 'outside_hours', until } });
    const items = threadOf(
      {
        messages: [message(4), message(1)],
        events: [
          deferred(9, 6, '2026-10-26T08:00:00Z'),
          deferred(8, 5, '2026-10-20T07:00:00Z'),
          deferred(7, 1, '2026-10-20T07:00:00Z'),
        ],
      },
      'Europe/Paris',
    );
    expect(items.map((i) => i.text)).toEqual([
      'Message 1',
      'Hors de ses heures : la réponse attend l’ouverture de son créneau, demain à 9\u00a0h',
      'Message 4',
      'Hors de ses heures : la réponse attend l’ouverture de son créneau, lundi à 9\u00a0h',
    ]);
    const sameDay = threadOf(
      { messages: [], events: [deferred(1, 1, '2026-10-19T16:30:00Z')] },
      'Europe/Paris',
    );
    expect(sameDay.map((i) => i.text)).toEqual([
      'Hors de ses heures : la réponse attend l’ouverture de son créneau, à 18\u00a0h\u00a030',
    ]);
  });
});

describe('draftsOf', () => {
  const draft = (status: DraftView['status']): DraftView =>
    DraftViewSchema.parse({
      id: DRAFT,
      status,
      bubbles: ['Coucou'],
      finalBubbles: null,
      createdAt: '2026-10-19T12:01:00Z',
    });
  const finalFailure = event(4, 3, {
    type: 'send_failed',
    payload: { conversationId: CONVERSATION, draftId: DRAFT, idempotencyKey: 'k', attempt: 3, isFinal: true },
  });

  it('never says « Envoi en cours » and the failure at once: the final failure wins', () => {
    const read = draftsOf({
      detail: { state: 'sending', openDrafts: [draft('approved')], failedDraft: null, failedSend: null },
      events: [finalFailure],
    });
    expect(read).toEqual({
      state: 'error',
      sending: [],
      failed: draft('approved'),
      failure: null,
      failedAt: finalFailure.createdAt,
    });
  });

  it('keeps a draft on its way while nothing says it failed, and the failed one the server gives', () => {
    expect(
      draftsOf({
        detail: { state: 'sending', openDrafts: [draft('edited')], failedDraft: null, failedSend: null },
        events: [],
      }),
    ).toEqual({ state: 'sending', sending: [draft('edited')], failed: null, failure: null, failedAt: null });
    expect(
      draftsOf({
        detail: { state: 'error', openDrafts: [], failedDraft: draft('failed'), failedSend: null },
        events: [],
      }),
    ).toEqual({ state: 'error', sending: [], failed: draft('failed'), failure: null, failedAt: null });
  });
});

describe('retriedLine (IA-08)', () => {
  it('names the guards of the answer set aside, each once, and says nothing without one', () => {
    expect(retriedLine([])).toBeNull();
    expect(retriedLine(['ai_disclosure'])).toBe('1 réponse écartée : un aveu d’IA');
    expect(retriedLine(['ai_disclosure', 'contact_info', 'ai_disclosure'])).toBe(
      '1 réponse écartée : un aveu d’IA, des coordonnées',
    );
  });
});

describe('decisionError', () => {
  it('says nobody writes to a fan whose age is in doubt, never to answer him in Reveal (ADR 0178 § 2)', () => {
    const said = decisionError(409, apiError('age_in_doubt_conflict', {}));
    expect(said).toContain('personne ne lui écrit');
    expect(said).toContain('propriétaire ou un manager');
    expect(said).not.toMatch(/réponds|rends la main/u);
  });

  it('tells a chatter to ask for the lift, a gesture he has, never to confirm an age (recette 04/12, L03-13)', () => {
    expect(AGE_IN_DOUBT_TEXT).toContain('un chatteur peut demander la levée');
    expect(AGE_IN_DOUBT_TEXT).not.toContain('Confirmer son âge');
  });

  it('says a creator without an active persona sends nothing, and where to activate one (recette G4)', () => {
    expect(decisionError(422, apiError('script_step_cut_unprocessable', { cut: 'sales_frozen' }))).toContain(
      'étape payante',
    );
    expect(decisionError(422, apiError('persona_inactive_unprocessable', {}))).toBe(
      'Ce message ne peut pas partir : cette créatrice n’a pas de persona active. Active une version dans Créatrices › Persona.',
    );
  });

  it('says which guard blocks a draft, in words', () => {
    expect(
      decisionError(422, apiError('draft_unprocessable', { guards: ['meeting_promise', 'contact_info'] })),
    ).toBe(
      'Ce message ne peut pas partir : une promesse de rencontre, des coordonnées. Retouche-le ou refuse-le.',
    );
    expect(decisionError(422, apiError('draft_unprocessable', { guards: ['discount'] }))).toBe(
      'Ce message ne peut pas partir : une remise ou une négociation. Retouche-le ou refuse-le.',
    );
    expect(decisionError(422, apiError('draft_unprocessable', { guards: ['explicit_before_age'] }))).toBe(
      'Ce message ne peut pas partir : du contenu explicite avant l’âge confirmé. Retouche-le ou refuse-le.',
    );
    expect(
      decisionError(422, apiError('draft_unprocessable', { guards: ['stage_direction', 'media_not_sent'] })),
    ).toBe(
      'Ce message ne peut pas partir : une didascalie (« *sourit* », « (rires) »), un média annoncé qui n’est pas joint. Retouche-le ou refuse-le.',
    );
    expect(
      decisionError(
        422,
        apiError('draft_unprocessable', {
          guards: ['meeting_promise', 'fake_emergency', 'not_a_guard'],
        }),
      ),
    ).toBe(
      'Ce message ne peut pas partir : une promesse de rencontre, une maladie, une dette ou une urgence pour vendre. Retouche-le ou refuse-le.',
    );
    expect(decisionError(422, apiError('draft_unprocessable'))).toBe(
      'Ce message ne peut pas partir : une garde le bloque. Retouche-le ou refuse-le.',
    );
  });

  it('says why nothing may leave, and blames the server only when it does not answer', () => {
    expect(decisionError(409, apiError('kill_switch_conflict'))).toContain('L’arrêt est actif');
    expect(decisionError(409, apiError('creator_archived_conflict'))).toContain('est archivée');
    expect(decisionError(409, apiError('session_expired_conflict'))).toContain('La session Reveal a expiré');
    expect(decisionError(409, apiError('draft_conflict'))).toContain('a changé entre-temps');
    // Only a chatter whose shift or handover closed gets a 403 there: never « only chatters decide ».
    expect(decisionError(403, apiError('forbidden'))).toBe(
      'Cette conversation n’est plus ouverte pour toi (shift terminé ou passation rendue).',
    );
    expect(decisionError(400, apiError('draft_invalid'))).toBe(
      'Ce message ne peut pas partir tel quel : une bulle est vide ou trop longue (2 000 caractères au plus, 10 bulles au plus).',
    );
    expect(decisionError(401, apiError('unauthorized'))).toBe('Ta session a expiré : reconnecte-toi.');
    expect(decisionError(503, null)).toBe(
      'Le serveur ne répond pas : rien n’a changé. Réessaie dans un instant.',
    );
    expect(decisionError(0, null)).toBe(
      'Le serveur ne répond pas : rien n’a changé. Réessaie dans un instant.',
    );
  });
});

describe('isOutdated', () => {
  it('is a decision that came too late: decided elsewhere, moved on, or gone', () => {
    expect(isOutdated(409, apiError('draft_conflict'))).toBe(true);
    expect(isOutdated(409, apiError('transition_conflict'))).toBe(true);
    expect(isOutdated(404, null)).toBe(true);
    expect(isOutdated(409, apiError('kill_switch_conflict'))).toBe(false);
    expect(isOutdated(422, apiError('draft_unprocessable'))).toBe(false);
    expect(isOutdated(0, null)).toBe(false);
  });
});

describe('todoLabel', () => {
  it('names each line of « À traiter », a send that failed for good included', () => {
    const todo = (kind: string) =>
      DashboardTodoSchema.parse({
        id: `${kind}-1`,
        tone: 'warn',
        kind,
        title: 'Fan',
        why: 'Pourquoi.',
        at: '2026-10-19T12:00:00Z',
        waitingMinutes: 3,
        conversationId: CONVERSATION,
        fanId: '0192f3a0-0000-7000-8000-000000000002',
      });
    expect(todoLabel(todo('send_failed'))).toBe('Envoi échoué');
    expect(todoLabel(todo('awaiting_approval'))).toBe('Réponse prête');
    expect(todoLabel(todo('unanswered'))).toBe('Sans réponse');
    // An AI outage, then over (IA-07).
    expect(todoLabel(todo('llm_unavailable'))).toBe('Lyah indisponible');
    expect(todoLabel({ ...todo('llm_unavailable'), voiceBack: true })).toBe('Lyah de retour');
  });
});

describe('the times and notes of the thread (CHAT-24)', () => {
  it('says when a message was written as a messenger does, in the reader’s clock', () => {
    const now = new Date('2026-11-05T15:00:00Z');
    expect(messageTime('2026-11-05T13:32:00Z', now, 'Europe/Paris')).toBe('14\u00a0h\u00a032');
    expect(messageTime('2026-11-04T21:00:00Z', now, 'Europe/Paris')).toBe('hier, 22\u00a0h');
    expect(messageTime('2026-11-01T09:05:00Z', now, 'Europe/Paris')).toBe('dim. 1er nov., 10\u00a0h\u00a005');
  });

  it('puts the time under the last bubble of a run only: the other side, a note or ten minutes end it', () => {
    const items = threadOf(
      {
        messages: [
          message(30, { direction: 'outbound', author: 'ai', text: 'Réponse' }),
          message(25, { text: 'Plus tard' }),
          message(2, { text: 'Deux' }),
          message(1, { text: 'Un' }),
        ],
        events: [],
      },
      'Europe/Paris',
    );
    expect(items.map((_, i) => endsRun(items, i))).toEqual([false, true, true, true]);
  });

  it('makes the agent’s handoff and a failed send stand out of the thread, never the quiet notes', () => {
    const items = threadOf({
      messages: [message(1)],
      events: [
        event(2, 2, {
          type: 'handoff_requested',
          payload: { conversationId: CONVERSATION, cause: 'keyword' },
        }),
        event(3, 3, { type: 'takeover_ended', payload: { conversationId: CONVERSATION } }),
      ],
    });
    expect(items.flatMap((i) => (i.kind === 'note' ? [[i.text, i.strong]] : []))).toEqual([
      ['Lyah passe la main (Mot surveillé)', true],
      ['La main revient à Lyah', false],
    ]);
  });

  it('tells the emergency stop apart, in the words of whoever reads (CHAT-07)', () => {
    expect(isStopped(apiError('kill_switch_conflict'))).toBe(true);
    expect(isStopped(apiError('draft_conflict'))).toBe(false);
    expect(isStopped(null)).toBe(false);
    expect(stoppedText(true)).toBe(
      'L’arrêt d’urgence est actif\u00a0: rien ne part pour l’instant. Préviens ton responsable si ça dure.',
    );
    expect(stoppedText(false)).toContain('Dashboard');
  });
});

describe('what leaves with a draft of her script (REV-03)', () => {
  it('says what it sells and for how much, the script and the step', () => {
    const step = { scriptName: 'Café inventé', stepIndex: 1, currency: 'EUR' as const, hasMedia: true };
    expect(offerOf({ ...step, stepName: 'Deuxième tasse', priceMinor: 900 })).toEqual({
      title: 'Propose « Deuxième tasse » à 9\u00a0€',
      step: 'Café inventé, étape 2',
      media: true,
      price: '9\u00a0€',
    });
    expect(offerOf({ ...step, stepName: null, priceMinor: 900 }).title).toBe(
      'Propose « Café inventé » à 9\u00a0€',
    );
    // An offered step sells nothing; a script gone from the catalogue is still hers.
    expect(offerOf({ ...step, scriptName: null, stepName: 'Teaser', priceMinor: 0 })).toMatchObject({
      title: null,
      step: 'Son script, étape 2',
      price: null,
    });
  });

  it('says nothing for words only, nor while the server does not say it', () => {
    expect(offerOf(null)).toEqual({ title: null, step: null, media: false, price: null });
    expect(offerOf(undefined).title).toBeNull();
    const words = { id: DRAFT, status: 'pending', bubbles: ['Coucou'], finalBubbles: null };
    expect(DraftViewSchema.parse({ ...words, createdAt: '2026-10-19T12:01:00Z' }).scriptStep).toBeUndefined();
  });
});

describe('his care mode’s banner (trou béant 4)', () => {
  it('says since which day, and how many days once it lasts', () => {
    const now = new Date('2026-11-21T15:00:00Z');
    expect(careSinceText('2026-11-21T08:00:00Z', now, 'Europe/Paris')).toBe('Mode soin depuis aujourd’hui');
    expect(careSinceText('2026-11-20T08:00:00Z', now, 'Europe/Paris')).toBe('Mode soin depuis hier');
    expect(careSinceText('2026-10-17T08:00:00Z', now, 'Europe/Paris')).toBe(
      'Mode soin depuis le samedi 17 octobre (35 jours)',
    );
  });
});
