import { CopilotAssistSchema, type CopilotAssist } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import { bandLines } from './band';
import { standingOf } from './standing';

/* Invented data (ADR 0010). */
const assist = (patch: Partial<CopilotAssist> = {}): CopilotAssist =>
  CopilotAssistSchema.parse({
    nextMove: null,
    reasons: [],
    sale: {
      script: null,
      nextStep: null,
      refusedSteps: [],
      usedObjections: [],
      customOrderOpen: false,
      offerPending: false,
    },
    signals: { desireTrend: null, followUpDue: false },
    cuts: [],
    buttons: [],
    clicksLeftToday: 30,
    ...patch,
  });

const since = '2026-10-02T10:00:00Z';

describe('the header lines (« ok maquette » du 24/12)', () => {
  it('says nothing when there is nothing to say', () => {
    expect(bandLines(standingOf({}, 'hot'), null, null)).toEqual({ stops: [], cares: [], signals: [] });
  });

  it('parts what forbids from what holds back', () => {
    const standing = standingOf(
      { salesFrozen: { reason: 'money_trouble', since }, fragile: true, spendingLimitMinor: 5000 },
      'hot',
    );
    expect(bandLines(standing, assist(), 'sales_frozen')).toMatchObject({
      stops: ['Ventes gelées'],
      cares: ['Fan fragile', 'Plafond 50\u00a0€'],
    });
  });

  it('names a cut only the server says, in its colour, and never twice', () => {
    expect(bandLines(standingOf({}, null), assist(), 'care').cares).toEqual(['Fan fragile']);
    expect(bandLines(standingOf({ fragile: true }, null), assist(), 'care').cares).toEqual(['Fan fragile']);
    expect(bandLines(standingOf({ fragile: true }, null), assist(), 'care_exit').cares).toEqual([
      'Fan fragile qui va mieux',
    ]);
    expect(bandLines(standingOf({}, null), assist(), 'do_not_contact').stops).toEqual(['Ne plus lui écrire']);
  });

  it('leaves a doubt on his age to its own alert, weak or real', () => {
    const real = standingOf({ ageDisputed: { since, by: 'human' } }, 'hot');
    expect(bandLines(real, assist(), 'age_doubt').stops).toEqual([]);
    const weak = standingOf({ ageDisputed: { since, by: 'policy', weak: true } }, 'hot');
    expect(bandLines(weak, assist(), 'age_check')).toEqual({ stops: [], cares: [], signals: [] });
  });

  it('gives the signals not to miss, and none under a cut', () => {
    const pending = assist({ signals: { desireTrend: null, followUpDue: true } });
    if (pending.sale === null) throw new Error('sale');
    const lively = { ...pending, sale: { ...pending.sale, offerPending: true } };
    expect(bandLines(standingOf({}, 'hot'), lively, null).signals).toEqual([
      'Relance due',
      'Offre sans réponse',
    ]);
    expect(bandLines(standingOf({}, 'hot'), lively, 'care').signals).toEqual([]);
  });

  it('says limits not read in amber, whatever else cuts', () => {
    const words = 'Impossible de lire ses limites pour l’instant';
    expect(bandLines(standingOf('unread', null), null, 'limits_unread').cares).toEqual([words]);
    expect(bandLines(standingOf('unread', null), assist(), 'care').cares).toEqual(['Fan fragile', words]);
  });
});
