import type {
  BurnedFansSettingView,
  CreatorAccount,
  CreatorAgencyRateList,
  CreatorAlertsView,
  TelegramChannelView,
  TimeWasterSetting,
} from '@impera/contracts';

import { reachesNobody } from './alerts/model';
import { percentOf } from './rate/model';

import { invitationState } from '@/screens/team/model';

/*
 * Where each subject of Compte stands, under its name in the list (« ok maquette », 23/12): what is set, what is not,
 * read from the same answers as the subjects themselves. Amber is for what keeps something from working.
 */

export interface AccountState {
  readonly state?: string;
  readonly warn?: boolean;
}

const LINKS = {
  'no-link': { state: 'Pas encore invitée', warn: true },
  valid: { state: 'Lien envoyé, pas encore ouvert' },
  expired: { state: 'Lien expiré', warn: true },
  'reset-sent': { state: 'Nouveau lien envoyé' },
  'signed-in': { state: 'Elle a son espace' },
} as const;

export function accountStates({
  account,
  rate,
  burned,
  timeWaster,
  alerts,
  telegram,
  now,
}: {
  /** `undefined` while it is not read, `null` before her first invitation. */
  account: CreatorAccount['account'] | undefined;
  rate: CreatorAgencyRateList | undefined;
  burned: BurnedFansSettingView | undefined;
  /** `null`: no rule, nobody is one. */
  timeWaster: TimeWasterSetting | null | undefined;
  alerts: CreatorAlertsView | undefined;
  telegram: TelegramChannelView | undefined;
  now: Date;
}): Readonly<Record<'access' | 'rate' | 'burned' | 'timeWaster' | 'alerts' | 'telegram', AccountState>> {
  const heard = alerts?.alerts.filter((line) => !reachesNobody(line.routes)).length ?? 0;
  return {
    access:
      account === undefined
        ? {}
        : account === null
          ? LINKS['no-link']
          : LINKS[invitationState(account, now).kind],
    rate:
      rate === undefined
        ? {}
        : rate.current === null
          ? { state: 'Lue chez Reveal' }
          : { state: `${percentOf(rate.current.agencyBps)} en vigueur` },
    burned:
      burned === undefined
        ? {}
        : burned.setting === null
          ? { state: 'À régler', warn: true }
          : { state: 'Règle en place' },
    timeWaster:
      timeWaster === undefined
        ? {}
        : timeWaster === null
          ? { state: 'Personne ne l’est' }
          : timeWaster.stoppedAt === undefined
            ? { state: 'Règle en place' }
            : { state: 'Arrêtée seule', warn: true },
    alerts:
      alerts === undefined
        ? {}
        : {
            state: `${String(heard)} ${heard > 1 ? 'actives' : 'active'} sur ${String(alerts.alerts.length)}`,
          },
    telegram:
      telegram === undefined
        ? {}
        : !telegram.saved
          ? { state: 'Pas encore relié' }
          : telegram.warnings.length > 0
            ? { state: 'Quelque chose le bloque', warn: true }
            : { state: 'En place' },
  };
}
