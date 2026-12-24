import { VAT_MIN_SALES_MAX } from '@impera/contracts';
import { useQueryClient } from '@tanstack/react-query';
import type { JSX } from 'react';

import { CountSetting } from './CountSetting';
import { VAT_SAMPLE_QUERY_KEY, saveVatSample, useVatSample } from './api';

/** « 1 vente » or « 12 ventes ». */
const salesText = (count: number): string => `${String(count)} vente${count > 1 ? 's' : ''}`;

/**
 * « TVA sur peu de ventes » (Charles, 04/12, L01-16), in Réglages › Alertes: pay always takes the VAT its platform read
 * on a fortnight; under this many sales read, « À faire » tells the owner that it rests on few. The owner sets it;
 * until then nothing is said (no threshold is written in the code). One sample for the whole agency.
 */
export function VatSample({ index }: { index: number }): JSX.Element {
  const sample = useVatSample();
  const queryClient = useQueryClient();
  return (
    <CountSetting
      index={index}
      count={sample.data?.minSales}
      max={VAT_MIN_SALES_MAX}
      failed={sample.isError}
      onRetry={() => void sample.refetch()}
      onSave={async (minSales) => {
        await saveVatSample({ minSales });
        await queryClient.invalidateQueries({ queryKey: VAT_SAMPLE_QUERY_KEY });
      }}
      words={{
        name: 'TVA sur peu de ventes',
        does: 'La paie prend toujours la TVA que la plateforme a lue sur la quinzaine. Quand elle repose sur trop peu de ventes, «\u00a0À faire\u00a0» te le dit, avant la paie.',
        set: (count) => `Moins de ${salesText(count)} lues sur la quinzaine, pour toute l’agence`,
        todo: 'À régler : tant qu’aucun nombre n’est choisi, rien n’est dit.',
        label: 'Ventes lues sous lesquelles prévenir',
        unit: 'ventes',
        invalid: `Un nombre de ventes entre 1 et ${VAT_MIN_SALES_MAX.toLocaleString('fr-FR')}.`,
        hint: 'Un compte dont la quinzaine compte moins de ventes lues que ce nombre prend une ligne dans «\u00a0À faire\u00a0». La paie ne change pas.',
        stop: 'Ne plus prévenir',
      }}
    />
  );
}
