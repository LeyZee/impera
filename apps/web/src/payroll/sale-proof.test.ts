import {
  ConversationIdSchema,
  CreatorIdSchema,
  newId,
  TeamMemberIdSchema,
  type SaleProof,
} from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import { mediaText, payStandText, proofSteps } from './sale-proof';

/** ADR 0101 §§ 31 to 35: the facts of a sale, in words. Everything is invented. */
const UN = newId(TeamMemberIdSchema);
const DEUX = newId(TeamMemberIdSchema);
const ZONE = 'Europe/Paris';
const nameOf = (id: string): string => (id === UN ? 'Théo' : 'Léa');
const plain = (value: string | null): string | null => value?.replace(/[\u00a0\u202f]/gu, ' ') ?? null;

const proof = (patch: Partial<SaleProof> = {}): SaleProof => ({
  platform: 'reveal',
  platformSaleId: 'vente-1',
  saleType: 'ppv',
  paidAt: '2026-12-13T20:47:00.000Z',
  missing: null,
  conversation: {
    id: newId(ConversationIdSchema),
    creatorId: newId(CreatorIdSchema),
    fanName: 'Fan inventé',
  },
  talks: [
    {
      by: { kind: 'member', memberId: UN },
      messages: 34,
      from: '2026-12-13T19:10:00.000Z',
      to: '2026-12-13T20:28:00.000Z',
    },
  ],
  send: {
    at: '2026-12-13T20:34:00.000Z',
    by: { kind: 'member', memberId: DEUX },
    priceMinor: 1_800,
    currency: 'EUR',
    media: ['image'],
    candidates: 1,
  },
  onShift: [UN, DEUX],
  ...patch,
});
const told = (one: SaleProof) =>
  proofSteps(one, nameOf, ZONE).map((step) => [plain(step.clock), plain(step.what), plain(step.detail)]);

describe('D’où vient cette vente', () => {
  it('tells the facts in the order they happened', () => {
    expect(told(proof())).toEqual([
      ['20 h 10', 'Théo lui parle', '34 messages jusqu’à 21 h 28'],
      ['21 h 34', 'Léa envoie le média', 'Une photo à 18,00 €'],
      ['21 h 47', 'Fan inventé paie', 'Théo et Léa sont en poste'],
    ]);
  });

  it('says the day of a message sent before the day he paid, and when several carry this price', () => {
    const send = proof().send;
    if (send === null) throw new Error('no send');
    const early = { ...send, at: '2026-12-11T10:00:00.000Z', candidates: 3 };
    expect(told(proof({ send: early }))[0]).toEqual([
      '11 déc.',
      'Léa envoie le média',
      '11 h, une photo à 18,00 €, le dernier de 3 messages à ce prix',
    ]);
  });

  it('says the day a talk ended when it ran past midnight', () => {
    const talk = {
      by: { kind: 'member' as const, memberId: UN },
      messages: 34,
      from: '2026-12-12T21:00:00.000Z',
      to: '2026-12-13T09:25:00.000Z',
    };
    expect(told(proof({ talks: [talk] }))[0]).toEqual([
      '12 déc.',
      'Théo lui parle',
      '22 h, 34 messages jusqu’au 13 déc., 10 h 25',
    ]);
  });

  it('never names a sender nobody knows, nor the author of a Mass DM', () => {
    const send = proof().send;
    if (send === null) throw new Error('no send');
    const unknown = { ...send, by: { kind: 'unknown' as const } };
    expect(told(proof({ send: unknown }))[1]?.[1]).toBe('Le média payant part');
    expect(told(proof({ saleType: 'mass_dm' }))[1]?.[1]).toBe('Le Mass DM part');
    expect(
      told(
        proof({
          talks: [
            {
              by: { kind: 'unknown' },
              messages: 1,
              from: '2026-12-13T19:10:00.000Z',
              to: '2026-12-13T19:10:00.000Z',
            },
          ],
        }),
      )[0],
    ).toEqual(['20 h 10', 'L’équipe lui parle', '1 message']);
  });

  it('says what is not found instead of filling the gap', () => {
    expect(told(proof({ send: null }))[0]?.slice(0, 2)).toEqual([null, 'Message introuvable']);
    // A tip carries no message: nothing is missing.
    expect(told(proof({ saleType: 'tip', send: null }))[0]?.[1]).toBe('Théo lui parle');
    const closed = proof({ missing: 'out_of_reach', conversation: null, talks: [], send: null, onShift: [] });
    expect(told(closed)).toEqual([
      [null, 'Conversation fermée pour toi', 'Cette créatrice n’est pas dans ta liste'],
      ['21 h 47', 'Le fan paie', ''],
    ]);
    const unread = proof({
      missing: 'no_conversation',
      conversation: null,
      talks: [],
      send: null,
      onShift: [],
    });
    expect(told(unread)[1]).toEqual(['21 h 47', 'Le fan paie', 'Personne n’est en poste']);
  });

  it('counts the media by kind', () => {
    expect(mediaText(['image', 'image', 'video'])).toBe('2 photos et une vidéo');
    expect(mediaText(['unknown'])).toBe('un média');
    expect(mediaText(['unknown', 'image'])).toBe('2 médias');
  });

  it('says where the sale stands in pay', () => {
    const sale = {
      decision: null,
      event: 'sale',
      given: null,
      reason: null,
      saleType: 'ppv',
      byAgent: false,
    } as const;
    const lea = { name: 'Léa', own: false };
    expect(payStandText(sale, lea, nameOf)).toBe('Compte pour Léa');
    expect(payStandText({ ...sale, reason: 'off_shift' }, lea, nameOf)).toBe('À décider sur sa carte');
    expect(payStandText({ ...sale, saleType: 'mass_dm' }, lea, nameOf)).toBe('Ne compte pour personne');
    expect(payStandText({ ...sale, decision: 'exclude' }, lea, nameOf)).toBe('Écartée');
  });
});
