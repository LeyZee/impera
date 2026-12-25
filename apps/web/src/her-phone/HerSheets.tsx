import type { JSX } from 'react';

import { closeSheet, useHerSheet, type HerSheet } from './store';

import { dayOf, readerZone } from '@/scheduling/time';
import { useNow } from '@/scheduling/useNow';
import { HerLimits } from '@/screens/today/her-limits/HerLimits';
import { ToAgencyCard } from '@/screens/today/to-agency/ToAgencyCard';
import { Dialog } from '@/shell/Dialog';

const TITLES: Readonly<Record<HerSheet, string>> = {
  agency: 'Écrire à l’agence',
  absence: 'Je serai absente',
  limits: 'Mes limites',
};

/** What she tells her team, over the page she is on: the same forms as on a computer, each in its window. */
export function HerSheets(): JSX.Element | null {
  const open = useHerSheet();
  const today = dayOf(useNow(), readerZone());
  if (open === null) return null;
  return (
    <Dialog title={TITLES[open]} onClose={closeSheet}>
      {open === 'agency' ? (
        <ToAgencyCard bare />
      ) : (
        <HerLimits key={open} bare today={today} first={open === 'absence' ? 'absence' : 'none'} />
      )}
    </Dialog>
  );
}
