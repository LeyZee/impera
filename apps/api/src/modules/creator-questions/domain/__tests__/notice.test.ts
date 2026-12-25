import { CreatorIdSchema } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import { lateNotice, roundNotice } from '../notice';

const CREATOR = CreatorIdSchema.parse('10000000-0000-4000-8000-000000000001');

describe('what a phone says of a question', () => {
  it('sends the agency to her sheet, where the late question is (recette 25/12)', () => {
    expect(lateNotice(CREATOR, 'Demo', 2)).toEqual({
      title: 'Demo · sans réponse',
      body: '2 questions de l’équipe attendent toujours ses réponses.',
      url: `/creatrices?onglet=persona&creatrice=${CREATOR}`,
    });
  });

  it('sends her to her day', () => {
    expect(roundNotice(1).url).toBe('/aujourdhui');
  });
});
