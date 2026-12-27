import {
  AgencyLinkHourSchema,
  AgencyRedirectLinkSchema,
  LINK_PLACEMENTS,
  type AgencyLinkHour,
  type AgencyRedirectLink,
  type LinkPlacement,
} from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import { changePercent, hoursView, ranked, robotShare } from './hours';

/* Invented links and counts only. */
const link = (id: string, name: string, set: object = {}): AgencyRedirectLink =>
  AgencyRedirectLinkSchema.parse({
    id,
    name,
    url: `https://liens.example.test/${name}`,
    destination: '',
    placement: 'story_daily',
    usageNote: '',
    enabled: true,
    attached: true,
    ...set,
  });
const STORY = link('0192f3a0-0000-7000-8000-0000000000e1', 'story');
const CANAL = link('0192f3a0-0000-7000-8000-0000000000e2', 'canal', { placement: 'telegram_channel' });
const LOOSE = link('0192f3a0-0000-7000-8000-0000000000e3', 'libre', { attached: false });
/** One place's clicks, in the order of the places, the others at zero. */
const only = (place: LinkPlacement, clicks: number): number[] =>
  LINK_PLACEMENTS.map((one) => (one === place ? clicks : 0));
const NOW = new Date('2026-11-26T15:20:00Z');
const hour = (of: AgencyRedirectLink, hoursAgo: number, clicks: number, robots = 0): AgencyLinkHour =>
  AgencyLinkHourSchema.parse({
    linkId: of.id,
    hour: new Date(Date.parse('2026-11-26T15:00:00Z') - hoursAgo * 3_600_000).toISOString(),
    pageviews: clicks * 2,
    clicks,
    robots,
    closed: hoursAgo > 0,
  });

describe('her clicks hour by hour (INS-02 lot e3)', () => {
  it('reads the last 24 hours by place, and sums the day before apart', () => {
    const view = hoursView(
      [hour(STORY, 30, 7), hour(STORY, 23, 2), hour(CANAL, 1, 4, 3), hour(STORY, 0, 1), hour(STORY, 60, 99)],
      [STORY, CANAL, LOOSE],
      NOW,
    );
    expect(view.columns).toHaveLength(24);
    expect(view.columns[0]?.key).toBe('2026-11-25T16:00:00.000Z');
    expect(view.columns[0]?.clicks).toEqual(only('story_daily', 2));
    expect(view.columns[22]?.clicks).toEqual(only('telegram_channel', 4));
    expect(view.columns[23]?.open).toBe(true);
    expect(view.columns[22]?.open).toBe(false);
    expect(view.clicks).toBe(7);
    expect(view.clicksBefore).toBe(7);
    expect(view.robots).toBe(3);
    expect([view.byLink.get(STORY.id), view.byLink.get(CANAL.id)]).toEqual([3, 4]);
  });

  it('ranks her links by their clicks, the ones switched off last', () => {
    const off = link('0192f3a0-0000-7000-8000-0000000000e4', 'ancien', { enabled: false });
    const clicks = new Map([
      [STORY.id, 3],
      [CANAL.id, 4],
      [off.id, 90],
    ]);
    expect(ranked([off, LOOSE, STORY, CANAL], clicks).map((one) => one.name)).toEqual([
      'canal',
      'story',
      'libre',
      'ancien',
    ]);
  });

  it('leaves out the hours of a link it does not know', () => {
    const stranger = link('0192f3a0-0000-7000-8000-0000000000e9', 'autre');
    expect(hoursView([hour(stranger, 2, 5)], [STORY], NOW).clicks).toBe(0);
  });

  it('compares with the day before only when there was one, and gives the robots share', () => {
    expect(changePercent(15, 10)).toBe(50);
    expect(changePercent(5, 10)).toBe(-50);
    expect(changePercent(5, 0)).toBeNull();
    expect(robotShare(90, 10)).toBe(10);
    expect(robotShare(0, 0)).toBe(0);
  });
});
