import { CREATOR_ALERT_DEFAULTS, PushMessageSchema } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import { creatorAlertLines } from '../creator-alerts';
import { agencyModesFor, alertMessage, modesFor, reachedRoles } from '../route';

describe('who an alert reaches (ADR 0150 § A)', () => {
  it('reads her choice, the code’s default otherwise', () => {
    expect(modesFor('sale', [])).toEqual(CREATOR_ALERT_DEFAULTS.sale);
    const lines = creatorAlertLines([{ alertCode: 'sale', role: 'owner', mode: 'off' }]);
    expect(modesFor('sale', lines).owner).toBe('off');
  });

  it('rings « reçoit », comes silent in « sourdine », and reaches nobody in « rien »', () => {
    expect(reachedRoles({ owner: 'deliver', manager: 'muted', chatter_on_shift: 'off' })).toEqual([
      { role: 'owner', silent: false },
      { role: 'manager', silent: true },
    ]);
  });

  it('never reaches a chatter with a steering alert, whatever line is handed over (ADR 0094 § 3)', () => {
    expect(modesFor('uncovered_account', [])).toEqual({
      owner: 'deliver',
      manager: 'deliver',
      chatter_on_shift: 'off',
    });
    const forced = creatorAlertLines([]).map((line) =>
      line.code === 'uncovered_account'
        ? { ...line, routes: { owner: 'muted', manager: 'off', chatter_on_shift: 'deliver' } as const }
        : line,
    );
    expect(modesFor('uncovered_account', forced)).toEqual({
      owner: 'muted',
      manager: 'off',
      chatter_on_shift: 'off',
    });
    // A row the base would refuse is read « rien » for the chatters all the same.
    const stored = creatorAlertLines([
      { alertCode: 'uncovered_account', role: 'chatter_on_shift', mode: 'deliver' },
    ]).find((line) => line.code === 'uncovered_account');
    expect(stored?.routes.chatter_on_shift).toBe('off');
    expect(stored?.chattersClosed).toBe(true);
    expect(alertMessage('uncovered_account', 'Nora', null, false)).toMatchObject({
      title: 'Nora · Compte sans personne',
      url: '/equipe/planning',
    });
    expect(modesFor('shift_not_taken', [])).toEqual({
      owner: 'deliver',
      manager: 'deliver',
      chatter_on_shift: 'off',
    });
    expect(alertMessage('shift_not_taken', 'Nora', null, false)).toMatchObject({
      title: 'Nora · Chatteur pas là',
      url: '/equipe/planning',
    });
  });

  it('says a deposit read alone, or refunded since, never to a chatter by default (ADR 0159 § 5)', () => {
    expect(modesFor('custom_order_deposit', [])).toEqual({
      owner: 'deliver',
      manager: 'muted',
      chatter_on_shift: 'off',
    });
    expect(alertMessage('custom_order_deposit', 'Nora', null, false)).toMatchObject({
      title: 'Nora · Acompte reconnu seul',
      url: '/creatrices',
    });
    expect(
      alertMessage('custom_order_deposit', 'Nora', null, false, undefined, null, false, true),
    ).toMatchObject({ title: 'Nora · Acompte remboursé', url: '/creatrices' });
  });

  it('tells the agency an order waits past her time, never a chatter by default', () => {
    expect(modesFor('custom_order_unanswered', [])).toEqual({
      owner: 'deliver',
      manager: 'deliver',
      chatter_on_shift: 'off',
    });
    expect(alertMessage('custom_order_unanswered', 'Nora', null, false)).toMatchObject({
      title: 'Nora · Commande sans réponse',
      url: '/creatrices',
    });
  });

  it('says what to do with a paid cam back to the agency, never to a chatter by default', () => {
    expect(modesFor('custom_order_held', [])).toEqual({
      owner: 'deliver',
      manager: 'deliver',
      chatter_on_shift: 'off',
    });
    const said = (why: 'paused' | 'no_show' | 'lost' | 'no_slot') =>
      alertMessage('custom_order_held', 'Nora', null, false, undefined, null, false, false, why);
    expect(said('paused')).toMatchObject({ title: 'Nora · Cam à reprendre', url: '/creatrices' });
    expect(said('paused').body).toContain('remboursement');
    expect(said('no_show').body).toContain('autre créneau');
    expect(said('lost').body).toContain('perdue');
    expect(said('no_slot').body).toContain('autre heure');
  });

  it('tells the agency of a video that will be late, never a chatter by default', () => {
    expect(modesFor('custom_order_late', [])).toEqual({
      owner: 'deliver',
      manager: 'deliver',
      chatter_on_shift: 'off',
    });
    expect(alertMessage('custom_order_late', 'Nora', null, false)).toMatchObject({
      title: 'Nora · Vidéo en retard',
      body: 'Une vidéo sur mesure ne sera pas livrée à temps : vois avec elle.',
      url: '/creatrices',
    });
  });

  it('takes, for an alert of the agency, the loudest choice of her creators', () => {
    const quiet = creatorAlertLines([
      { alertCode: 'ai_budget', role: 'owner', mode: 'off' },
      { alertCode: 'ai_budget', role: 'manager', mode: 'off' },
    ]);
    const loud = creatorAlertLines([{ alertCode: 'ai_budget', role: 'manager', mode: 'muted' }]);
    expect(agencyModesFor('ai_budget', [quiet, loud])).toEqual({
      owner: 'deliver',
      manager: 'muted',
      chatter_on_shift: 'off',
    });
    expect(agencyModesFor('ai_budget', [])).toEqual(CREATOR_ALERT_DEFAULTS.ai_budget);
  });

  it('says her name and the alert, opens the conversation, and never carries a fan’s words', () => {
    const message = alertMessage('offer_proposed', 'Nora', '01900000-0000-7000-8000-000000000020', true);
    expect(PushMessageSchema.parse(message)).toEqual({
      title: 'Nora · Offre proposée',
      body: 'Une offre hors des scripts est en cours : à suivre.',
      url: '/suivi?conversation=01900000-0000-7000-8000-000000000020',
      silent: true,
    });
    expect(alertMessage('ai_budget', null, null, false)).toMatchObject({ title: 'Budget IA', url: '/suivi' });
    expect(alertMessage('sale', 'N'.repeat(200), null, false).title.length).toBeLessThanOrEqual(80);
  });

  it('says a sale’s amount and who sold it, never the fan (recette 27/11, G19)', () => {
    const said = (by: 'agent' | 'member' | 'unknown', seller: string | null = null) =>
      alertMessage(
        'sale',
        'Nora',
        null,
        true,
        { grossMinor: 2_500, currency: 'EUR', by, memberId: null },
        seller,
      );
    expect(said('agent')).toMatchObject({
      title: 'Nora · Vente de 25,00\u00a0€ (Lyah)',
      body: 'Vendue par Lyah.',
    });
    // Who sold in the title too, the inbox keeping only it (recette 04/12, L03-25).
    expect(said('member', 'Basile').title).toBe('Nora · Vente de 25,00\u00a0€ (Basile)');
    expect(said('member').title).toBe('Nora · Vente de 25,00\u00a0€');
    expect(said('unknown').title).toBe('Nora · Vente de 25,00\u00a0€ (sans vendeur)');
    // The member by his name; his name unknown, the one on shift (recette 27/11, G19).
    expect(said('member', 'Basile').body).toBe('Vendue par Basile.');
    expect(said('member').body).toBe('Vendue par le chatteur en poste.');
    expect(said('unknown').body).toBe('Lue sur la plateforme, sans vendeur relié.');
    expect(alertMessage('sale', 'Nora', null, false).title).toBe('Nora · Vente détectée');
  });
});
