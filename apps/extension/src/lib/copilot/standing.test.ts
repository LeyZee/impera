import { describe, expect, it } from 'vitest';

import { standingOf, withheldOf } from './standing';

describe('where things stand with him (ADR 0086 § 3.1)', () => {
  // Recette du 16/11, EXT-05: « Ne plus lui écrire » forbids any word, the other stops forbid an offer.
  it('says when nothing at all may go to him', () => {
    expect(standingOf({ doNotContact: true }, null)).toMatchObject({
      stops: ['Ne plus lui écrire'],
      noContact: true,
    });
    expect(
      standingOf({ salesFrozen: { reason: 'distress', since: '2026-11-08T18:00:00Z' } }, null).noContact,
    ).toBe(false);
    expect(standingOf('unread', null)).toMatchObject({ unread: true, noContact: false });
  });

  // ADR 0141 § 9: the panel cuts the sale and masks what is intimate by itself while his age is contested.
  it('says when his age is contested, in the glossary word', () => {
    expect(standingOf({ ageDisputed: { since: '2026-11-08T18:00:00Z', by: 'policy' } }, 'hot')).toMatchObject(
      { stops: ['Âge contesté'], ageDisputed: true },
    );
    expect(standingOf({}, null).ageDisputed).toBe(false);
    expect(standingOf('unread', null).ageDisputed).toBe(false);
  });

  // Charles 10/12, two levels: a weak signal is « Âge à vérifier », never a stop; a real doubt is the cut (lot 8).
  it('tells a weak signal from a real doubt, with when he wrote the message, never his words', () => {
    const at = '2026-12-09T21:41:00.000Z';
    const weak = standingOf(
      {
        ageDisputed: {
          since: at,
          by: 'policy',
          weak: true,
          sign: 'class',
          alert: { reason: 'age_sign', at },
        },
      },
      'hot',
    );
    expect(weak).toMatchObject({
      stops: [],
      ageDisputed: false,
      ageCheck: { level: 'weak', at: new Date(at), sign: 'class' },
    });
    expect(withheldOf(weak)).toBeNull();
    expect(withheldOf(weak, ['age_doubt'])).toBeNull();
    const real = standingOf({ ageDisputed: { since: at, by: 'human' } }, null);
    expect(real).toMatchObject({ ageDisputed: true, ageCheck: { level: 'real', at: null, sign: null } });
    expect(standingOf({}, null).ageCheck).toBeNull();
    expect(standingOf('unread', null).ageCheck).toBeNull();
  });

  // Bilan's review: closed by default, nothing to copy until his limits are read.
  it('withholds the text to copy unless his limits are read and allow a word', () => {
    expect(withheldOf(null)).toBe('unread');
    expect(withheldOf(standingOf('unread', null))).toBe('unread');
    expect(withheldOf(standingOf({ doNotContact: true }, null))).toBe('no_contact');
    expect(withheldOf(standingOf({}, null))).toBeNull();
    // The server's cuts forbid it as well, so the buttons never contradict the gesture above them.
    expect(withheldOf(standingOf({}, null), ['limits_unread'])).toBe('unread');
    expect(withheldOf(standingOf({}, null), ['do_not_contact'])).toBe('no_contact');
    expect(withheldOf(standingOf({}, null), ['age_doubt'])).toBe('age_doubt');
    expect(withheldOf(standingOf({}, null), ['care', 'sales_frozen'])).toBeNull();
    // Recette du 04/12, L11-01: his age in doubt, nobody writes to him, a draft from before the doubt included.
    expect(
      withheldOf(standingOf({ ageDisputed: { since: '2026-11-08T18:00:00Z', by: 'policy' } }, null)),
    ).toBe('age_doubt');
    expect(
      withheldOf(
        standingOf(
          { doNotContact: true, ageDisputed: { since: '2026-11-08T18:00:00Z', by: 'policy' } },
          null,
        ),
      ),
    ).toBe('no_contact');
    expect(
      withheldOf(standingOf({ salesFrozen: { reason: 'distress', since: '2026-11-08T18:00:00Z' } }, null)),
    ).toBeNull();
  });
});
