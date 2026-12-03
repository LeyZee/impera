import { describe, expect, it } from 'vitest';

import { previewKey, previewMessage, previewsDue } from '../week-preview';

const now = new Date('2026-11-30T17:00:00Z');
const post = (id: string, at: string, patch: { locked?: boolean; state?: 'planned' | 'sent' } = {}) => ({
  id,
  at: new Date(at),
  kind: 'main' as const,
  locked: patch.locked ?? false,
  state: patch.state ?? 'planned',
});

describe('the owners’ preview of a post of her channel (ADR 0162 § 3.2)', () => {
  it('tells of the posts nobody read yet, leaving within the preview, never after their hour', () => {
    const posts = [
      post('soon', '2026-11-30T17:40:00Z'),
      post('read', '2026-11-30T17:40:00Z', { locked: true }),
      post('gone', '2026-11-30T16:59:00Z'),
      post('later', '2026-11-30T18:30:00Z'),
      post('sent', '2026-11-30T17:20:00Z', { state: 'sent' }),
    ];
    expect(previewsDue(posts, now, 60).map((one) => one.id)).toEqual(['soon']);
    expect(previewsDue(posts, now, 120).map((one) => one.id)).toEqual(['soon', 'later']);
  });

  it('says her name and the hour on her clock, never the text, and opens her channel’s card', () => {
    const message = previewMessage({
      creatorId: '0192f3a0-0000-7000-8000-0000000000c1',
      creatorName: 'Nora',
      kind: 'main',
      at: new Date('2026-11-30T18:48:00Z'),
      timeZone: 'Europe/Paris',
      publishWithoutValidation: true,
    });
    expect(message.title).toBe('Canal de Nora : le post du soir part à 19:48');
    expect(message.body).toContain('il part quand même');
    expect(message.url).toBe('/creatrices?onglet=telegram&creatrice=0192f3a0-0000-7000-8000-0000000000c1');
    expect(
      previewMessage({
        creatorId: 'x',
        creatorName: 'N'.repeat(60),
        kind: 'poll',
        at: new Date('2026-11-30T09:05:00Z'),
        timeZone: 'Europe/Paris',
        publishWithoutValidation: false,
      }).title.length,
    ).toBeLessThanOrEqual(80);
  });

  it('keys the preview by the post: a replay asks nothing more', () => {
    expect(previewKey('p1')).toBe(previewKey('p1'));
    expect(previewKey('p1')).not.toBe(previewKey('p2'));
  });
});
