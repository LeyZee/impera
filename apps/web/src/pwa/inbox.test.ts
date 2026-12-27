import { NOTIFICATION_REASONS, type NotificationInboxItem } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import { byDay, FAMILY_OF, linesOf } from './inbox';

const item = (
  id: number,
  at: string,
  quiet = false,
  reason: NotificationInboxItem['reason'] = 'reminder',
) => ({
  id: `00000000-0000-4000-8000-00000000000${String(id)}`,
  reason,
  title: `n${String(id)}`,
  body: null,
  url: '/agenda',
  quiet,
  grouped: false,
  at,
});

describe('« Tes notifications »', () => {
  it('groups by the reader’s day: today, yesterday, then the weekday', () => {
    const days = byDay(
      [
        item(1, '2026-11-21T10:00:00Z'),
        item(2, '2026-11-21T00:30:00Z'),
        item(3, '2026-11-20T22:00:00Z'),
        item(4, '2026-11-18T12:00:00Z'),
      ],
      new Date('2026-11-21T14:00:00Z'),
      'Europe/Paris',
    );
    // 23 h on the 20th in Paris is the 20th; 00 h 30 UTC on the 21st is 1 h 30 in Paris, the 21st.
    expect(days.map((day) => [day.label, day.items.length])).toEqual([
      ['Aujourd’hui', 2],
      ['Hier', 1],
      ['Mercredi 18 novembre', 1],
    ]);
  });

  it('gives every reason a family', () => {
    expect(Object.keys(FAMILY_OF).sort()).toEqual([...NOTIFICATION_REASONS].sort());
  });

  it('files what the agency raises apart from the alerts that Messages › Alertes lists', () => {
    expect(FAMILY_OF.creator_alert).toBe('alert');
    expect(FAMILY_OF.agent_stopped).toBe('alert');
    expect(FAMILY_OF.agency_alert).toBe('agency');
    expect(FAMILY_OF.agency_urgent).toBe('agency');
  });

  it('says the same notification once with how many, at the place of its newest', () => {
    const same = (id: number, url: string, quiet = false) => ({
      ...item(id, '2026-11-21T10:00:00Z', quiet, 'agency_alert'),
      title: 'Démo · Lyah attend un humain',
      url,
    });
    const lines = linesOf([
      same(1, '/suivi?conversation=a'),
      item(2, '2026-11-21T09:00:00Z'),
      same(3, '/suivi?conversation=b', true),
      same(4, '/suivi?conversation=c'),
    ]);
    expect(lines.map((line) => [line.item.title, line.count, line.url, line.quiet])).toEqual([
      ['Démo · Lyah attend un humain', 3, '/suivi', true],
      ['n2', 1, '/agenda', false],
    ]);
    expect(lines[0]?.item.id).toBe(same(1, '').id);
  });

  it('keeps the page of the same notifications when they all open it', () => {
    const lines = linesOf([
      item(1, '2026-11-21T10:00:00Z'),
      { ...item(2, '2026-11-21T09:00:00Z'), title: 'n1' },
    ]);
    expect(lines).toHaveLength(1);
    expect(lines[0]?.url).toBe('/agenda');
  });

  it('says once a title that came for two reasons, under the icon of the newest', () => {
    const vacant = (id: number, at: string, reason: NotificationInboxItem['reason']) => ({
      ...item(id, at, false, reason),
      title: 'Compte sans personne',
    });
    const lines = linesOf([
      vacant(1, '2026-11-21T10:00:00Z', 'agency_alert'),
      vacant(2, '2026-11-21T09:00:00Z', 'creator_alert'),
    ]);
    expect(lines.map((line) => [line.item.reason, line.count])).toEqual([['agency_alert', 2]]);
  });

  it('never groups the safety ones: each opens its own conversation', () => {
    const relay = (id: number, url: string) => ({
      ...item(id, '2026-11-21T10:00:00Z', false, 'safety_alert'),
      title: 'Démo · Relais de sécurité',
      url,
    });
    const lines = linesOf([relay(1, '/suivi?conversation=a'), relay(2, '/suivi?conversation=b')]);
    expect(lines.map((line) => [line.count, line.url])).toEqual([
      [1, '/suivi?conversation=a'],
      [1, '/suivi?conversation=b'],
    ]);
  });

  it('never groups the urgent ones of the agency either', () => {
    const urgent = (id: number) => ({
      ...item(id, '2026-11-21T10:00:00Z', false, 'agency_urgent'),
      title: 'Urgent · Sécurité',
    });
    expect(linesOf([urgent(1), urgent(2)]).map((line) => line.count)).toEqual([1, 1]);
  });

  it('says a creator’s sales of a day on one line, with the day’s total when the newest gives it', () => {
    const sale = (id: number, title: string, body: string, grouped: boolean) => ({
      ...item(id, `2026-11-21T1${String(9 - id)}:00:00Z`, grouped, 'sale'),
      title,
      body,
      grouped,
    });
    const day = [
      sale(1, '3 ventes aujourd’hui', '33 € pour toi', true),
      sale(2, '2 ventes aujourd’hui', '21 € pour toi', true),
      sale(3, 'Première vente du jour', '9 € pour toi', false),
    ];
    expect(linesOf(day, true)).toMatchObject([{ title: '3\u00a0ventes', body: '33 € pour toi', count: 1 }]);
    // One that rang on its own speaks of itself, never of the three.
    expect(linesOf([sale(0, 'Une nouvelle vente', '12 € pour toi', false), ...day], true)).toMatchObject([
      { title: '4\u00a0ventes', body: null },
    ]);
    expect(linesOf(day.slice(2), true)).toMatchObject([
      { title: 'Première vente du jour', body: '9 € pour toi' },
    ]);
    // The team's list keeps its lines as they are.
    expect(linesOf(day)).toHaveLength(3);
  });
});
