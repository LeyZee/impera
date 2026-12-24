import type { InstagramAccountStatus } from '@impera/contracts';

import { dayTime } from '@/settings/sales-feed/view';

export type Dot = 'off' | 'ok' | 'low' | 'bad';

/** Red when she has to connect again, amber when something will stop or has stopped reading, green otherwise. */
export function dotOf(account: InstagramAccountStatus): Dot {
  if (account.state === 'not_connected') return 'off';
  if (account.state === 'expired') return 'bad';
  return account.state === 'expiring' || account.readingAlert ? 'low' : 'ok';
}

/** One dot for the whole card: the worst of the accounts. */
export function cardDotOf(accounts: readonly InstagramAccountStatus[]): Dot {
  const dots = accounts.map(dotOf);
  return (['bad', 'low', 'ok'] as const).find((dot) => dots.includes(dot)) ?? 'off';
}

const PARIS_DAY = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', dateStyle: 'short' });
const PARIS_HOUR = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', timeStyle: 'short' });

/** « 14:05 » as recent screens write it, « 14 h 05 ». */
const spacedHour = (text: string): string => text.replace(/(\d{2}):(\d{2})/u, '$1 h $2');

/** « lu aujourd’hui à 14:25 », « lu le 2 nov. à 14:05 ». */
function lastReadOf(iso: string, now: Date): string {
  const at = new Date(iso);
  return PARIS_DAY.format(at) === PARIS_DAY.format(now)
    ? `lu aujourd’hui à ${spacedHour(PARIS_HOUR.format(at))}`
    : `lu le ${spacedHour(dayTime(iso))}`;
}

/** The line under her name: the account, then what is true of its reading. */
export function accountLineOf(account: InstagramAccountStatus, now: Date): string {
  if (account.state === 'not_connected') return 'Pas branchée';
  const read =
    account.state === 'expired'
      ? 'accès expiré'
      : account.readingAlert
        ? 'lecture en panne'
        : account.state === 'expiring'
          ? 'accès bientôt expiré'
          : account.lastReadAt === null
            ? 'première lecture dans l’heure'
            : lastReadOf(account.lastReadAt, now);
  return account.username === null ? read : `@${account.username} · ${read}`;
}

/** The card's one sentence once something is connected: it follows the worst of the accounts. */
export function connectedLineOf(accounts: readonly InstagramAccountStatus[]): string {
  if (accounts.some((account) => account.state === 'expired'))
    return 'Un accès a expiré : rebranche le compte.';
  if (accounts.some((account) => account.readingAlert))
    return 'La lecture est en panne sur un compte. Les chiffres ne bougent plus.';
  if (accounts.some((account) => account.state === 'expiring'))
    return 'Un accès expire bientôt : rebranche le compte.';
  return 'Lu tout seul toutes les heures. L’accès se renouvelle sans toi.';
}

/** What the button beside her account offers, `null` when there is nothing to connect. */
export function connectLabelOf(account: InstagramAccountStatus): 'Connecter' | 'Rebrancher' | null {
  if (account.state === 'not_connected') return 'Connecter';
  return account.state === 'connected' ? null : 'Rebrancher';
}
