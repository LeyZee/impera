import { describe, expect, it } from 'vitest';

import { EverydayReadingFromModelSchema } from './everyday-media';

describe('what the brain writes of an everyday subject (ADR 0203)', () => {
  it('reads a known subject by its id, whatever else is written', () => {
    expect(EverydayReadingFromModelSchema.parse({ ref: 'q2', label: 'le jardin', medium: 'photo' })).toEqual({
      ref: 'q2',
    });
  });

  it('reads a new subject by its name, a photo unless a video is said', () => {
    expect(EverydayReadingFromModelSchema.parse({ ref: null, label: ' en train de dessiner ' })).toEqual({
      label: 'en train de dessiner',
      medium: 'photo',
    });
    expect(EverydayReadingFromModelSchema.parse({ label: 'au piano', medium: 'video' })).toEqual({
      label: 'au piano',
      medium: 'video',
    });
  });

  it('reads nothing from an empty, too long or unknown answer, without failing', () => {
    for (const raw of [{}, { ref: 'x9' }, { label: '  ' }, { label: 'a'.repeat(41) }])
      expect(EverydayReadingFromModelSchema.parse(raw)).toBeNull();
  });
});
