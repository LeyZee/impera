import { LinkRefSchema } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import { linkTrails, plainAddress, trailEnd, type ListedLink } from '../link-trail';

// Invented addresses (ADR 0010).
const ref = (n: number) => LinkRefSchema.parse(`lnk_${String(n).padStart(24, '0')}`);
const listed = (n: number, ...destinations: string[]): ListedLink => ({
  ref: ref(n),
  direct: false,
  addresses: [`https://liens.example/${String(n)}`],
  destinations,
});
const tracking = ['a', 'b'].map((id) => ({
  platform: 'reveal' as const,
  platformLinkId: id,
  url: `https://reveal.example/elle/${id}`,
}));

describe('where a redirect link leads (ADR 0207 § 7)', () => {
  it('reads one address however it is written, and keeps the case of its path', () => {
    for (const written of [
      'https://www.Liens.example/Abc/',
      'http://liens.example/Abc?utm=1',
      'https://liens.example/Abc#haut',
    ])
      expect(plainAddress(written)).toBe('liens.example/Abc');
    expect(plainAddress('https://liens.example/')).toBe('liens.example');
    expect(plainAddress('mailto:elle@liens.example')).toBeNull();
    expect(plainAddress('pas une adresse')).toBeNull();
  });

  it('follows the links of the service to the end, each end once, and leaves a loop', () => {
    const trails = linkTrails([
      listed(1, 'https://liens.example/2', 'https://liens.example/3'),
      listed(2, 'https://liens.example/3'),
      listed(3, 'https://reveal.example/elle/a', 'https://liens.example/1'),
      listed(4, 'https://liens.example/4'),
    ]);
    expect(trails.map((trail) => trail.ends)).toEqual([
      ['reveal.example/elle/a'],
      ['reveal.example/elle/a'],
      ['reveal.example/elle/a'],
      [],
    ]);
  });

  it('says one tracking link, several, Telegram, or nothing known', () => {
    const link = { platform: 'reveal', platformLinkId: 'a' };
    expect(trailEnd(['reveal.example/elle/a'], tracking)).toEqual({ kind: 'tracking_link', link });
    expect(trailEnd(['t.me/+x', 'reveal.example/elle/a'], tracking)).toEqual({ kind: 'tracking_link', link });
    expect(trailEnd(['reveal.example/elle/a', 'reveal.example/elle/b'], tracking)).toEqual({
      kind: 'several',
    });
    expect(trailEnd(['t.me/+x'], tracking)).toEqual({ kind: 'telegram' });
    // The profile without a tracking code is not a tracking link, nor is one whose address was not given.
    expect(trailEnd(['reveal.example/elle'], tracking)).toEqual({ kind: 'unknown' });
    expect(trailEnd([], [{ platform: 'reveal', platformLinkId: 'c', url: null }])).toEqual({
      kind: 'unknown',
    });
  });
});
