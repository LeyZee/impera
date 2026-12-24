import { describe, expect, it } from 'vitest';

import { mostlyLine, wordDiff } from './model';

describe('Lyah › À relire in words', () => {
  it('says what most were, only when one reason leads', () => {
    const line = (...counts: Parameters<typeof mostlyLine>[0]['counts']): string | null =>
      mostlyLine({ counts });
    expect(line({ reason: 'too_long', count: 2 }, { reason: 'edited', count: 3 })).toBe(
      'surtout des retouches',
    );
    expect(line({ reason: 'too_long', count: 2 }, { reason: 'edited', count: 2 })).toBeNull();
    expect(line({ reason: 'sounds_ai', count: 3 })).toBe('toutes « Sonne IA »');
    expect(line({ reason: 'none', count: 1 })).toBeNull();
    expect(line()).toBeNull();
  });

  it('marks the words a retouch took out and those it put in, never a space alone', () => {
    const diff = wordDiff(['Coucou toi, tu fais quoi ce soir ?'], ['Coucou toi 😘 tu fais quoi ?']);
    expect(diff.before).toEqual([
      { text: 'Coucou ', changed: false },
      { text: 'toi,', changed: true },
      { text: ' tu fais quoi ', changed: false },
      { text: 'ce soir', changed: true },
      { text: ' ?', changed: false },
    ]);
    expect(diff.after).toEqual([
      { text: 'Coucou ', changed: false },
      { text: 'toi 😘', changed: true },
      { text: ' tu fais quoi ?', changed: false },
    ]);
    // Joined back, each side reads as it was written, its bubbles on their own lines.
    const two = wordDiff(['Salut', 'ça va ?'], ['Salut', 'ça va ?']);
    expect(two.before.map((p) => p.text).join('')).toBe('Salut\nça va ?');
    expect(two.after.every((p) => !p.changed)).toBe(true);
  });
});
