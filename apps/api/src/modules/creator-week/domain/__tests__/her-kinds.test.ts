import type { CreatorRhythm } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import { DEMO_RHYTHM } from '../../../../__tests__/support/rhythm';
import { herKinds } from '../her-kinds';

describe('each kind of line as she reads it (maquette « vue de Léa »)', () => {
  it('says about how long one takes, from her rhythm', () => {
    const kinds = herKinds(DEMO_RHYTHM, ['feed_shoot', 'reveal_story']);
    expect(kinds.feed_shoot?.minutesEach).toBe(DEMO_RHYTHM.minutesPerSession);
    // Her story rides on her video: no time of its own.
    expect(kinds.reveal_story?.minutesEach).toBe(0);
    expect(kinds.script).toBeUndefined();
  });

  it('lists the other networks the owner chose for its medium, once each, in the screen’s order', () => {
    const rhythm: CreatorRhythm = {
      ...DEMO_RHYTHM,
      outputs: {
        boudoir_session: [
          { format: 'telegram.post', extract: true },
          { format: 'reveal.subscriber_feed', extract: false },
          { format: 'reveal.mass_dm', extract: false },
          { format: 'x.photo', extract: true },
        ],
      },
    };
    expect(herKinds(rhythm, ['feed_shoot', 'mass_dm', 'instagram_reel'])).toMatchObject({
      // Its own network, Reveal, is never named again.
      feed_shoot: { serves: ['x', 'telegram'] },
      // No medium of its own, and none chosen: nothing guessed.
      mass_dm: { serves: [] },
      instagram_reel: { serves: [] },
    });
  });

  it('says nothing without a rhythm', () => {
    expect(herKinds(null, ['feed_shoot'])).toEqual({});
  });
});
