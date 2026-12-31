import type {
  SalesFeedAccountChoice,
  SalesFeedCapability,
  SalesFeedChatterLink,
  SalesFeedKeyRights,
  SalesFeedModelLink,
  SalesFeedStatus,
  SendingKeyBlock,
  SendingKeyView,
} from '@impera/contracts';

/** Small view rules of Réglages › Plateformes, kept out of the components so they are tested. */

/**
 * The dot of a feed, with the Services page's colours: red when reading stopped (the key must be connected again),
 * amber when the last read hit a passing problem (Reveal busy or away: it resumes on its own), hollow without a key.
 */
export type FeedDot = 'ok' | 'off' | 'low' | 'bad';
export function dotOf(status: SalesFeedStatus): FeedDot {
  if (status.state === 'not_connected') return 'off';
  if (status.state === 'needs_reconnect') return 'bad';
  return status.lastErrorKind === null ? 'ok' : 'low';
}

const DAY_TIME = new Intl.DateTimeFormat('fr-FR', {
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
});

/** « 2 nov. à 14:05 », « 1er nov. à 09:30 ». */
export function dayTime(iso: string): string {
  const parts = DAY_TIME.formatToParts(new Date(iso));
  const part = (type: Intl.DateTimeFormatPartTypes): string =>
    parts.find((p) => p.type === type)?.value ?? '';
  const day = part('day') === '1' ? '1er' : part('day');
  return `${day} ${part('month')} à ${part('hour')}:${part('minute')}`;
}

/** « à l’instant », « il y a 12 min », « il y a 3 h », then the day and the time. */
export function ago(iso: string, now: Date): string {
  const minutes = Math.floor((now.getTime() - new Date(iso).getTime()) / 60_000);
  if (minutes < 1) return 'à l’instant';
  if (minutes < 60) return `il y a ${String(minutes)} min`;
  if (minutes < 24 * 60) return `il y a ${String(Math.floor(minutes / 60))} h`;
  return `le ${dayTime(iso)}`;
}

/** The line under the name: the server's sentence, then when the register was last read while it is read. */
export function lineOf(status: SalesFeedStatus, now: Date): string {
  if (status.state !== 'connected' || status.lastReadAt === null) return status.message;
  return `${status.message} Dernière lecture ${ago(status.lastReadAt, now)}.`;
}

const CAPABILITIES: Record<SalesFeedCapability, string> = {
  sales: 'Ventes',
  stats: 'Statistiques',
  team: 'Équipe',
  webhooks: 'Réception instantanée',
};
export const capabilityLabel = (capability: SalesFeedCapability): string => CAPABILITIES[capability];

/** The sales of models nobody linked yet: counted nowhere until the owner links them (ADR 0050 § 3). */
export function quarantineLine(count: number): string {
  return count > 1
    ? `${String(count)} ventes attendent un modèle relié : elles ne comptent nulle part tant que tu ne l’as pas relié ci-dessous.`
    : '1 vente attend un modèle relié : elle ne compte nulle part tant que tu ne l’as pas relié ci-dessous.';
}

/** On a model's row: linking it moves these sales into the register, dated when they enter it. */
export function modelQuarantineLine(count: number): string {
  return count > 1
    ? `${String(count)} ventes en attente : relier ce modèle les fait entrer au registre.`
    : '1 vente en attente : relier ce modèle la fait entrer au registre.';
}

/**
 * What the webhook block says. No delivery for hours only means no sale, so silence is never a warning; a refused
 * delivery since it was registered is the one case where the owner has something to do: register it again.
 */
export type WebhookView =
  { kind: 'none' } | { kind: 'active'; line: string } | { kind: 'rejected'; line: string; warning: string };
export function webhookViewOf(webhook: SalesFeedStatus['webhook'], now: Date): WebhookView {
  if (webhook === null) return { kind: 'none' };
  const received =
    webhook.lastDeliveryAt === null
      ? 'aucune vente reçue par ce chemin pour l’instant'
      : `dernière vente reçue ${ago(webhook.lastDeliveryAt, now)}`;
  const line = `Active depuis le ${dayTime(webhook.createdAt)} · ${received}.`;
  if (webhook.lastRejectedAt === null) return { kind: 'active', line };
  return {
    kind: 'rejected',
    line,
    warning: `Un envoi de Reveal a été refusé le ${dayTime(webhook.lastRejectedAt)} : sa signature ne correspond pas au secret gardé. Réinscris le webhook. En attendant, les ventes arrivent toujours dans la minute, rien n’est perdu.`,
  };
}

/** « @lina · Lina », the creator's name when the account has one. */
export function accountLabel(account: SalesFeedAccountChoice): string {
  return account.creatorDisplayName === ''
    ? `@${account.handle}`
    : `@${account.handle} · ${account.creatorDisplayName}`;
}

/** « Lina (@lina) », the handle alone when the platform gives no name. */
export function modelLabel(model: SalesFeedModelLink): string {
  return model.displayName === '' ? `@${model.handle}` : `${model.displayName} (@${model.handle})`;
}

/**
 * The accounts a model can take: every account, those already linked to another model shown but not choosable (the
 * server refuses them, `sales_feed_model_conflict`), with the model they count for.
 */
export interface AccountOption {
  readonly value: string;
  readonly label: string;
  /** Why it cannot be picked: the model it already serves. */
  readonly hint?: string;
  readonly disabled: boolean;
}
export function accountOptionsOf(
  model: SalesFeedModelLink,
  accounts: readonly SalesFeedAccountChoice[],
  models: readonly SalesFeedModelLink[],
): AccountOption[] {
  return accounts.map((account) => {
    const value = account.platformAccountId;
    if (account.linkedTo === null || account.linkedTo === model.platformModelId) {
      return { value, label: accountLabel(account), disabled: false };
    }
    const other = models.find((m) => m.platformModelId === account.linkedTo);
    const by = other === undefined ? 'un autre modèle' : `@${other.handle}`;
    return { value, label: accountLabel(account), hint: `relié à ${by}`, disabled: true };
  });
}

export const chatterName = (chatter: SalesFeedChatterLink): string =>
  `${chatter.firstName} ${chatter.lastName}`.trim() || chatter.platformChatterId;

/** What Impera reads with the key, by what it is for rather than by box of the platform's window. */
const NEEDS = [
  { name: 'Statistiques et ventes', rights: ['stats', 'sales'] },
  { name: 'Lire les conversations', rights: ['conversations'] },
  { name: 'Médias du coffre', rights: ['vault'] },
  { name: 'Scripts', rights: ['scripts', 'scripts_create'] },
] as const;

interface KeyRightRow {
  readonly name: string;
  readonly isOpen: boolean;
  readonly says: string;
}

const COUNTS = ['', 'un', 'deux', 'trois', 'quatre'] as const;
const LIST = new Intl.ListFormat('fr-FR');
const counted = (names: readonly string[], one: string, many: string): string =>
  names.length === 0
    ? ''
    : `${COUNTS[names.length] ?? String(names.length)} ${names.length === 1 ? one : many}, ${LIST.format(names)}`;

/** « Il manque un accès, « Médias du coffre », et un modèle, Inès. », or that all is there; the missing ones first. */
export function keyRightsOf(
  { needed, missingModels, readAt }: SalesFeedKeyRights,
  now: Date,
): { readonly line: string; readonly rows: readonly KeyRightRow[]; readonly isMissing: boolean } {
  const shut = new Set(needed.filter(({ open }) => !open).map(({ right }) => right));
  const needs = NEEDS.map(({ name, rights }) => ({ name, isOpen: !rights.some((right) => shut.has(right)) }));
  const closed = needs.filter((need) => !need.isOpen);
  const rows = [
    ...missingModels.map(({ displayName, handle }) => ({
      name: `${displayName} (@${handle})`,
      isOpen: false,
      says: 'Modèle pas dans la clé',
    })),
    ...closed.map((need) => ({ ...need, says: 'Pas coché' })),
    ...needs.filter((need) => need.isOpen).map((need) => ({ ...need, says: 'Oui' })),
  ];
  const missing = [
    counted(
      closed.map(({ name }) => `« ${name} »`),
      'accès',
      'accès',
    ),
    counted(
      missingModels.map(({ displayName }) => displayName),
      'modèle',
      'modèles',
    ),
  ].filter((part) => part !== '');
  return missing.length === 0
    ? { line: `Tout ce dont Impera a besoin. Vérifié ${ago(readAt, now)}.`, rows, isMissing: false }
    : { line: `Il manque ${missing.join(', et ')}.`, rows, isMissing: true };
}

/** Why nothing leaves though the key is kept, and what to do about it. */
const SENDING_BLOCKS: Readonly<Record<SendingKeyBlock, { readonly line: string; readonly hint: string }>> = {
  cannot_send: {
    line: 'Elle ne peut plus écrire aux fans. Rien ne part avec elle.',
    hint: 'Crée-en une avec « Envoi de messages » coché, puis remplace-la.',
  },
  too_wide: {
    line: 'Elle peut faire plus qu’écrire aux fans. Rien ne part avec elle.',
    hint: 'Crée-en une qui ne sait qu’écrire, puis remplace-la.',
  },
  reading_key_sends: {
    line: 'L’autre clé peut écrire aux fans aussi. Rien ne part.',
    hint: 'Remplace celle de la lecture des ventes par une clé qui n’écrit pas aux fans.',
  },
  unread: {
    line: 'Impera n’a pas pu vérifier ce que tes clés peuvent faire. Rien ne part.',
    hint: 'Il redemande tout seul dans l’heure.',
  },
};

export function sendingKeyWords(
  key: SendingKeyView,
  platform: string,
): { readonly line: string; readonly hint: string | undefined; readonly tone: 'quiet' | 'warn' } {
  if (key.state === 'none')
    return {
      line: `Aucune. Quand la session ${platform} expire, rien ne part.`,
      hint: undefined,
      tone: 'quiet',
    };
  if (key.state === 'blocked') return { ...SENDING_BLOCKS[key.why], tone: 'warn' };
  return {
    line: 'Prête, gardée chiffrée à part.',
    hint: `Elle sert seulement quand la session ${platform} a expiré.`,
    tone: 'quiet',
  };
}
