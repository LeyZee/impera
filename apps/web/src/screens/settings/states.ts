import { payRulesFor, type AccountPayRulesList } from '@impera/contracts';
import { useQuery } from '@tanstack/react-query';

import { usePayRules } from '@/reports/api';
import { useAiBudget } from '@/settings/ai-budget/api';
import { eurOf } from '@/settings/ai-budget/view';
import { useAlerts } from '@/settings/alerts/api';
import { isActive } from '@/settings/alerts/model';
import { useBackupStatusQuery } from '@/settings/backups/api';
import { exportViewOf } from '@/settings/backups/model';
import { useBillingSettings } from '@/settings/billing/api';
import { isReady } from '@/settings/billing/model';
import { vatGapOf } from '@/settings/pay/PayRulesSection';
import { newModelsQuery, salesFeedsQuery, stoppedFeeds } from '@/settings/sales-feed/api';
import { newModelsLabel } from '@/settings/sales-feed/importing';
import type { StateTone } from '@/shell/StateWord';
import type { ScreenPath } from '@/shell/nav';

/** Where a section of Réglages stands, said under its name in the list. */
export interface SettingsState {
  readonly text: string;
  readonly tone: StateTone;
}

const quiet = (text: string): SettingsState => ({ text, tone: 'quiet' });
const warn = (text: string): SettingsState => ({ text, tone: 'warn' });

/** « 1 alerte à toi », « 3 alertes à toi ». */
export const ownAlertsText = (count: number): string =>
  count === 0 ? 'Alertes du système seulement' : `${String(count)} alerte${count > 1 ? 's' : ''} à toi`;

/** « Un compte sans règles », « 2 comptes sans règles », then « TVA à corriger », « À jour ». */
export function payRulesState({ accounts, currentPeriod }: AccountPayRulesList): SettingsState {
  const inForce = accounts.map((entry) => ({ entry, rules: payRulesFor(entry.rules, currentPeriod) }));
  const missing = inForce.filter((one) => one.rules === null).length;
  if (missing > 0)
    return warn(missing === 1 ? 'Un compte sans règles' : `${String(missing)} comptes sans règles`);
  return inForce.some(
    ({ entry, rules }) => vatGapOf(rules, entry.account.platform, entry.observedVatBps) !== null,
  )
    ? warn('TVA à corriger')
    : quiet('À jour');
}

/**
 * What each section of Réglages has to say before it is opened (« ok maquette », 23/12): what waits, else what it
 * holds. A read that fails or is still on its way says what the section holds, never a wrong state.
 */
export function useSettingsStates(): Partial<Readonly<Record<ScreenPath, SettingsState>>> {
  const newModels = useQuery(newModelsQuery).data;
  const feeds = useQuery(salesFeedsQuery).data;
  const budget = useAiBudget().data;
  const rules = usePayRules().data;
  const billing = useBillingSettings().data;
  const alerts = useAlerts().data;
  const backups = useBackupStatusQuery().data;
  const found = newModels === undefined ? null : newModelsLabel(newModels);
  const backup = backups === undefined ? null : exportViewOf(backups, new Date());

  return {
    '/reglages/ventes':
      feeds !== undefined && stoppedFeeds(feeds).length > 0
        ? { text: 'Lecture des ventes arrêtée', tone: 'danger' }
        : found !== null
          ? warn(found)
          : quiet('Les ventes, les comptes'),
    '/reglages/telegram': quiet('Un par canal de créatrice'),
    '/reglages/modeles-ia':
      budget === undefined
        ? quiet('Services et plafond')
        : quiet(`Plafond de ${eurOf(budget.dailyCapMinor)} par jour`),
    '/reglages/agents-connectes': quiet('Les accès que tu donnes'),
    '/reglages/regles-de-paie': rules === undefined ? quiet('Minimum, délai, TVA') : payRulesState(rules),
    '/reglages/facturation':
      billing === undefined
        ? quiet('Ce que dit une facture')
        : billing.settings === null
          ? warn('À remplir')
          : isReady(billing.settings)
            ? quiet('Prête')
            : warn('Désignation à écrire'),
    '/reglages/alertes':
      alerts === undefined
        ? quiet('Alertes et délais')
        : quiet(ownAlertsText(alerts.custom.filter(isActive).length)),
    '/reglages/sauvegardes':
      backup === null
        ? quiet('Copie de chaque nuit')
        : { text: backup.title, tone: backup.tone === 'ok' ? 'quiet' : 'warn' },
    '/reglages/securite': quiet('Appareils, codes, comptes'),
  };
}
