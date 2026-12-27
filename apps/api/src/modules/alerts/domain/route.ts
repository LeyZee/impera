import {
  CREATOR_ALERT_ROLES,
  isClosedToChatters,
  isCreatorAlertLocked,
  PUSH_TITLE_MAX,
  type CreatorAlertCode,
  type CreatorAlertLine,
  type CreatorAlertMode,
  type CreatorAlertRole,
  type PushMessage,
} from '@impera/contracts';

import type { HeldWhy, SaleSaid } from './classify';
import { creatorAlertLines } from './creator-alerts';

/** The weight of each mode: an agency alert takes, for each role, the loudest of her creators' choices. */
const LOUDNESS: Readonly<Record<CreatorAlertMode, number>> = { off: 0, muted: 1, deliver: 2 };

/** The mode of each role for one alert, read through `creatorAlertLines`: a locked alert is « reçoit » whatever a row says. */
export function modesFor(
  code: CreatorAlertCode,
  lines: readonly CreatorAlertLine[],
): Readonly<Record<CreatorAlertRole, CreatorAlertMode>> {
  // The lock holds here too, whatever line was handed over (relecture Sécurité): never read off a row alone.
  if (isCreatorAlertLocked(code))
    return { owner: 'deliver', manager: 'deliver', chatter_on_shift: 'deliver' };
  const line = lines.find((l) => l.code === code) ?? creatorAlertLines([]).find((l) => l.code === code);
  if (line === undefined) throw new Error(`creator alert without a line: ${code}`);
  // Never to a chatter (ADR 0094 § 3), whatever line was handed over: the steering alerts are the agency's.
  return isClosedToChatters(code) ? { ...line.routes, chatter_on_shift: 'off' } : line.routes;
}

/**
 * An alert of the agency, of no creator (the AI budget): for each role, the loudest mode among the creators' tabs, so
 * that it reaches anyone one of them asks for, once (ADR 0150 § 7). With no creator, the defaults of the code.
 */
export function agencyModesFor(
  code: CreatorAlertCode,
  linesByCreator: readonly (readonly CreatorAlertLine[])[],
): Readonly<Record<CreatorAlertRole, CreatorAlertMode>> {
  if (linesByCreator.length === 0) return modesFor(code, []);
  const pick = (role: CreatorAlertRole): CreatorAlertMode =>
    linesByCreator
      .map((lines) => modesFor(code, lines)[role])
      .reduce((loudest, mode) => (LOUDNESS[mode] > LOUDNESS[loudest] ? mode : loudest), 'off');
  return { owner: pick('owner'), manager: pick('manager'), chatter_on_shift: pick('chatter_on_shift') };
}

/** The roles an alert reaches, each with whether it rings or comes silent. `off` reaches nobody. */
export function reachedRoles(
  modes: Readonly<Record<CreatorAlertRole, CreatorAlertMode>>,
): { readonly role: CreatorAlertRole; readonly silent: boolean }[] {
  return CREATOR_ALERT_ROLES.flatMap((role) =>
    modes[role] === 'off' ? [] : [{ role, silent: modes[role] === 'muted' }],
  );
}

/** What the notification says: her name and the alert, never a fan's name nor his words (ADR 0020). */
const TITLES: Readonly<Record<CreatorAlertCode, string>> = {
  safety_handoff: 'Relais urgent',
  identity_doubt: 'Doute sur la personne',
  sale: 'Vente détectée',
  offer_proposed: 'Offre proposée',
  custom_order_deposit: 'Acompte reconnu seul',
  custom_order_unanswered: 'Commande sans réponse',
  custom_order_held: 'Cam à reprendre',
  custom_order_late: 'Vidéo en retard',
  script_price: 'Prix d’un script changé',
  scripts_exhausted: 'Plus de script pour ce fan',
  her_alerts: 'Alerte',
  agent_stopped: 'Lyah s’est arrêtée',
  ai_budget: 'Budget IA',
  session_expired: 'Session Reveal expirée',
  uncovered_account: 'Compte sans personne',
  shift_not_taken: 'Chatteur pas là',
};

const BODIES: Readonly<Record<CreatorAlertCode, string>> = {
  safety_handoff: 'Lyah a passé la main : un humain doit reprendre la conversation.',
  identity_doubt: 'Le fan doute que ce soit elle : à reprendre par le chatteur en shift.',
  sale: 'Une vente vient d’être lue sur la plateforme.',
  offer_proposed: 'Une offre hors des scripts est en cours : à suivre.',
  custom_order_deposit:
    'Un pourboire du fan couvre ce que demande sa commande : « Acompte reçu ». À défaire si ce n’était pas ça.',
  custom_order_unanswered: 'Une commande de fan attend toujours sa réponse : vois avec elle.',
  custom_order_held: 'Une cam payée revient à l’agence : ouvre ses commandes.',
  custom_order_late: 'Une vidéo sur mesure ne sera pas livrée à temps : vois avec elle.',
  script_price: 'Le prix d’une étape n’est plus celui décidé : rien ne part avant correction.',
  scripts_exhausted: 'Ce fan est chaud mais n’a plus de script jouable.',
  her_alerts: 'Une de ses alertes s’est déclenchée.',
  agent_stopped:
    'Une garde, une panne, le plafond du jour ou un média qu’elle n’a pas pu voir l’a arrêtée : reprends la conversation. Sauf pour un média, elle reprendra seule après le délai réglé.',
  ai_budget: 'La dépense IA du jour franchit un seuil.',
  session_expired: 'Reconnecte la session pour que Lyah reprenne.',
  uncovered_account:
    'Un créneau commence sans chatteur et Lyah n’est pas en Automatique : des fans attendent.',
  shift_not_taken: 'Un shift a commencé et son chatteur n’a pas pris son poste : à joindre ou à remplacer.',
};

/** A paid cam back to the agency, by why: what a person of the agency does now (Charles 06/12 and 18/12/2026). */
const HELD_BODIES: Readonly<Record<HeldWhy, string>> = {
  paused: 'Une cam payée est mise en pause et sortie de son agenda : décide du remboursement.',
  no_show: 'Le fan n’est pas venu à sa cam : place-lui un autre créneau, sans remboursement.',
  lost: 'Le fan a manqué sa cam au-delà de ses reports : elle est perdue, sans remboursement.',
  no_slot: 'Le fan a payé sa cam, mais son heure n’est plus possible : trouve une autre heure avec lui.',
  her_away: 'Elle a un empêchement pour une cam payée : trouve une autre heure avec le fan.',
  unsaid: 'Une cam payée est finie et elle n’a pas dit comment ça s’est passé : vois avec elle.',
};

/** A tip taken as a deposit, then refunded: the order stays where it is, a person decides (ADR 0159 § 5). */
const DEPOSIT_REFUNDED = {
  title: 'Acompte remboursé',
  body: 'Le pourboire pris pour l’acompte d’une commande a été remboursé : la commande reste où elle est, à revoir.',
} as const;

/**
 * A relay for his age (ADR 0178 § 2): the opposite of « take the conversation ». Nobody writes to him, here or in
 * Reveal, and the owner or a manager decides. Never his words nor his name (ADR 0020).
 */
const MINOR_RELAY = {
  title: 'Âge à vérifier',
  body: 'Ne lui écris pas, ni ici ni dans Reveal. Un propriétaire ou un manager doit trancher.',
} as const;

const AMOUNT: Readonly<Record<SaleSaid['currency'], Intl.NumberFormat>> = {
  EUR: new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' }),
  USD: new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'USD' }),
};

/** Who sold, in a word after the amount: « (Lyah) », « (Théo) », « (sans vendeur) ». */
const SELLER_SHORT: Readonly<Record<SaleSaid['by'], (name: string | null) => string>> = {
  agent: () => ' (Lyah)',
  member: (name) => (name === null ? '' : ` (${name})`),
  unknown: () => ' (sans vendeur)',
};

const SOLD_BY: Readonly<Record<SaleSaid['by'], string>> = {
  agent: 'Vendue par Lyah.',
  member: 'Vendue par le chatteur en poste.',
  unknown: 'Lue sur la plateforme, sans vendeur relié.',
};

/**
 * What her phone says when a fan wrote one of her persona’s words: that the team knows and takes care of it,
 * never who nor which word (they stay in the team's Suivi). Opens Aujourd'hui, her space.
 */
export function herWordsNotice(): PushMessage {
  return {
    title: 'Un de tes mots d’alerte',
    body: 'Un fan a écrit un de tes mots d’alerte. L’équipe est prévenue et s’en occupe.',
    url: '/aujourdhui',
  };
}

/** Where the notification opens: the planning for a créneau or a shift nobody holds, the conversation otherwise. */
function urlOf(code: CreatorAlertCode, conversationId: string | null): string {
  if (code === 'uncovered_account' || code === 'shift_not_taken') return '/equipe/planning';
  if (
    code === 'custom_order_deposit' ||
    code === 'custom_order_unanswered' ||
    code === 'custom_order_held' ||
    code === 'custom_order_late'
  )
    return '/creatrices';
  return conversationId === null ? '/suivi' : `/suivi?conversation=${conversationId}`;
}

export function alertMessage(
  code: CreatorAlertCode,
  creatorName: string | null,
  conversationId: string | null,
  silent: boolean,
  sale?: SaleSaid,
  /** The name of the member who sold, `null` when none is known: then « le chatteur en poste » (recette G19). */
  sellerName: string | null = null,
  /** A safety relay for his age: its own words, never « reprendre » (recette L08). */
  minor = false,
  /** A tip taken as a deposit and refunded since: its own words (ADR 0159 § 5). */
  depositRefunded = false,
  /** Why a paid cam comes back to the agency: its own words. */
  heldWhy: HeldWhy | null = null,
): PushMessage {
  if (code === 'custom_order_deposit' && depositRefunded)
    return {
      title: (creatorName === null
        ? DEPOSIT_REFUNDED.title
        : `${creatorName} · ${DEPOSIT_REFUNDED.title}`
      ).slice(0, PUSH_TITLE_MAX),
      body: DEPOSIT_REFUNDED.body,
      url: urlOf(code, conversationId),
      ...(silent && { silent: true }),
    };
  if (code === 'safety_handoff' && minor)
    return {
      title: (creatorName === null ? MINOR_RELAY.title : `${creatorName} · ${MINOR_RELAY.title}`).slice(
        0,
        PUSH_TITLE_MAX,
      ),
      body: MINOR_RELAY.body,
      url: urlOf(code, conversationId),
      ...(silent && { silent: true }),
    };
  // A sale says its amount in its title: fifteen « Vente détectée » alike said nothing (recette 27/11, G19).
  // Who sold goes in the title too (recette 04/12, L03-25): the inbox keeps only the title, and a chatter told of a
  // sale must read at once whether it is his.
  const what =
    code === 'sale' && sale !== undefined
      ? `Vente de ${AMOUNT[sale.currency].format(sale.grossMinor / 100)}${SELLER_SHORT[sale.by](sellerName)}`
      : TITLES[code];
  return {
    title: (creatorName === null ? what : `${creatorName} · ${what}`).slice(0, PUSH_TITLE_MAX),
    body:
      code === 'sale' && sale !== undefined
        ? sale.by === 'member' && sellerName !== null
          ? `Vendue par ${sellerName}.`
          : SOLD_BY[sale.by]
        : code === 'custom_order_held' && heldWhy !== null
          ? HELD_BODIES[heldWhy]
          : BODIES[code],
    url: urlOf(code, conversationId),
    ...(silent && { silent: true }),
  };
}
