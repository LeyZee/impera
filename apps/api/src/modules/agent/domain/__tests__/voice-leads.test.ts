import { describe, expect, it } from 'vitest';

import { BRIEF } from '../../../../__tests__/support/llm';
import { isOrdinaryTurn, type OrdinaryTurnFacts } from '../voice-leads';

const brief = { ...BRIEF, intent: 'small_talk' as const, sentiment: 'neutral' as const, risks: [] };
const facts: OrdinaryTurnFacts = {
  brief,
  voiceBrief: { action: 'reply', replyBrief: brief.replyBrief },
  led: false,
  hasMedia: false,
};

describe('isOrdinaryTurn: only plain small talk is hers (essai du 23/12/2026)', () => {
  it('takes a plain message of his', () => {
    expect(isOrdinaryTurn(facts)).toBe(true);
  });

  it.each<[string, Partial<OrdinaryTurnFacts>]>([
    ['the brain failed', { brief: undefined }],
    ['code leads', { led: true }],
    ['he sent a media', { hasMedia: true }],
    ['a risk', { brief: { ...brief, risks: ['no_budget'] } }],
    ['a request for media', { brief: { ...brief, intent: 'asks_for_media' } }],
    ['a contact asked', { brief: { ...brief, intent: 'asks_personal_contact' } }],
    ['an unknown intent', { brief: { ...brief, intent: 'other' } }],
    ['heat', { brief: { ...brief, sentiment: 'aroused' } }],
    ['an occasion', { brief: { ...brief, occasion: 'says_love' } }],
    ['an alert', { brief: { ...brief, alertsSeen: ['a1'] } }],
    ['an offer', { voiceBrief: { action: 'offer', replyBrief: brief.replyBrief } }],
    ['a brief written by code', { voiceBrief: { action: 'reply', replyBrief: 'Écrit par le code.' } }],
  ])('leaves the turn led: %s', (_, change) => {
    expect(isOrdinaryTurn({ ...facts, ...change })).toBe(false);
  });
});
