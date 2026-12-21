import type { BillingRegime } from '@impera/contracts';

import { useBillingRegimes, useContractorFile, useContractTexts } from './api';
import { fileToDos, profileToDo, regimeInForce, type FileToDo } from './model';

function regimeOf(
  file: Parameters<typeof regimeInForce>[0],
  regimes: readonly BillingRegime[],
): BillingRegime | null {
  const assigned = regimeInForce(file);
  return assigned === null ? null : (regimes.find((regime) => regime.id === assigned.regimeId) ?? null);
}

/**
 * What a member's own file waits on: Aujourd'hui's « À faire » lists it, and Moi opens on Dossier while some of it
 * holds back his invoices. `isPending` until the file and its regimes are read, or their read failed.
 */
export function useFileToDos(memberId: string | null): {
  readonly toDos: readonly FileToDo[];
  readonly isPending: boolean;
} {
  const file = useContractorFile(memberId);
  const regimes = useBillingRegimes();
  const texts = useContractTexts();
  // An empty file first, even before a regime is assigned: it is what holds his invoices back (CHA-09).
  const empty = file.data === undefined ? null : profileToDo(file.data);
  return {
    toDos: [
      ...(empty === null ? [] : [empty]),
      ...(file.data === undefined || regimes.data === undefined
        ? []
        : // The texts, once read, join the documents: a texts' read that fails never hides the rest.
          fileToDos(file.data, regimeOf(file.data, regimes.data.regimes), texts.data?.texts ?? [])),
    ],
    isPending: memberId !== null && (file.isPending || regimes.isPending || texts.isPending),
  };
}
