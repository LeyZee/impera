import { describe, expect, it } from 'vitest';

import { pastMediaNote } from '../past-media';

describe('pastMediaNote (ADR 0199)', () => {
  it('says nothing of a message without a media', () => {
    expect(pastMediaNote('fan', undefined)).toBeUndefined();
    expect(pastMediaNote('fan', [])).toBeUndefined();
  });

  it('counts what he sent, and forbids to describe it', () => {
    const note = pastMediaNote('fan', [{ kind: 'image' }, { kind: 'image' }, { kind: 'video' }]);
    expect(note).toContain('2 photos et une vidéo');
    expect(note).toContain('ne décris rien');
    expect(pastMediaNote('fan', [{ kind: 'audio' }])).toContain('un vocal');
    expect(pastMediaNote('fan', [{ kind: 'unknown' }])).toContain('un média');
  });

  it('says of hers whether he still has to buy it', () => {
    expect(pastMediaNote('creator', [{ kind: 'image', isLocked: true }])).toContain('pas encore acheté');
    expect(pastMediaNote('creator', [{ kind: 'image', isLocked: false }])).not.toContain('acheté');
  });
});
