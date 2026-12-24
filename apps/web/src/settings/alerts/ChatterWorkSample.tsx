import { CHATTER_WORK_MIN_COUNT_MAX } from '@impera/contracts';
import { useQueryClient } from '@tanstack/react-query';
import type { JSX } from 'react';

import { CountSetting } from './CountSetting';
import {
  CHATTER_WORK_ANCHOR,
  CHATTER_WORK_SAMPLE_QUERY_KEY,
  saveChatterWorkSample,
  useChatterWorkSample,
} from './api';

/**
 * « Comparer le travail d’un chatteur » (ADR 0092, avenant du 24/12/2026), in Réglages › Alertes: under this many fans,
 * PPV or replies, a figure of « Son travail dans Reveal » is not read against the period before. The owner's own.
 */
export function ChatterWorkSample({ index }: { index: number }): JSX.Element {
  const sample = useChatterWorkSample();
  const queryClient = useQueryClient();
  return (
    <CountSetting
      index={index}
      anchor={CHATTER_WORK_ANCHOR}
      count={sample.data?.minCount}
      max={CHATTER_WORK_MIN_COUNT_MAX}
      failed={sample.isError}
      onRetry={() => void sample.refetch()}
      onSave={async (minCount) => {
        await saveChatterWorkSample({ minCount });
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: CHATTER_WORK_SAMPLE_QUERY_KEY }),
          queryClient.invalidateQueries({ queryKey: ['team', 'platform-work'] }),
        ]);
      }}
      words={{
        name: 'Comparer le travail d’un chatteur',
        does: 'Dans la fiche d’un chatteur, ses chiffres de Reveal sont comparés à sa période d’avant. Sur trop peu de fans ou de PPV, l’écart ne veut rien dire : il n’est pas montré.',
        set: (count) => `À partir de ${String(count)}, pour toute l’agence`,
        todo: 'À régler : tant qu’aucun nombre n’est choisi, rien n’est comparé.',
        label: 'Minimum pour comparer',
        unit: 'fans, PPV ou réponses',
        invalid: `Un nombre entre 1 et ${CHATTER_WORK_MIN_COUNT_MAX.toLocaleString('fr-FR')}.`,
        hint: 'Sous ce nombre, sur une des deux périodes, la carte écrit «\u00a0Trop peu pour comparer\u00a0».',
        stop: 'Ne plus comparer',
      }}
    />
  );
}
