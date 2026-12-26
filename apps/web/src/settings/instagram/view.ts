import type { InstagramAccountStatus } from '@impera/contracts';

import { clockAt } from '@/scheduling/time';
import type { StateTone } from '@/shell/StateWord';

/** Red when she has to connect again, amber when something will stop or has stopped reading, grey otherwise. */
export function toneOf(account: InstagramAccountStatus): StateTone {
  if (account.state === 'expired') return 'danger';
  return account.state === 'expiring' || account.readingAlert ? 'warn' : 'quiet';
}

const PARIS = 'Europe/Paris';
const PARIS_DAY = new Intl.DateTimeFormat('fr-FR', { timeZone: PARIS, dateStyle: 'short' });
const PARIS_DATE = new Intl.DateTimeFormat('fr-FR', { timeZone: PARIS, day: 'numeric', month: 'short' });

/** « lu aujourd’hui à 14 h 25 », « lu le 2 nov. à 9 h », an hour written as everywhere else. */
function lastReadOf(iso: string, now: Date): string {
  const at = new Date(iso);
  return PARIS_DAY.format(at) === PARIS_DAY.format(now)
    ? `lu aujourd’hui à ${clockAt(at, PARIS)}`
    : `lu le ${PARIS_DATE.format(at).replace(/^1 /u, '1er ')} à ${clockAt(at, PARIS)}`;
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
