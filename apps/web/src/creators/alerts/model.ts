import {
  CREATOR_ALERT_CODES,
  CREATOR_ALERT_FAMILIES,
  CREATOR_ALERT_FAMILY,
  CREATOR_ALERT_ROLES,
  type CreatorAlertCode,
  type CreatorAlertFamily,
  type CreatorAlertLine,
  type CreatorAlertMode,
  type CreatorAlertRole,
  type CreatorAlertRouting,
} from '@impera/contracts';

/** What each alert is, in the words of the tab (ADR 0150 § B): a title and one sentence. */
export const ALERT_TEXT: Readonly<
  Record<CreatorAlertCode, { readonly title: string; readonly sentence: string }>
> = {
  safety_handoff: {
    title: 'Relais de sécurité',
    sentence: 'Mineur possible, non-consentement, détresse, rencontre ou manipulation : Lyah passe la main.',
  },
  identity_doubt: {
    title: 'Doute sur son identité',
    sentence: 'Le fan doute que ce soit vraiment elle.',
  },
  sale: { title: 'Vente', sentence: 'Un achat lu dans le registre de la plateforme.' },
  offer_proposed: {
    title: 'Offre proposée',
    sentence: 'Quelque chose qui se vend hors des scripts, proposé par Lyah ou demandé par le fan.',
  },
  custom_order_deposit: {
    title: 'Acompte reconnu seul',
    sentence:
      'Un pourboire du fan couvre ce que demande sa commande acceptée, ou ce pourboire a été remboursé : à défaire si ce n’était pas ça.',
  },
  custom_order_held: {
    title: 'Cam à reprendre',
    sentence:
      'Une cam payée revient à l’agence : mise en pause, fan absent (un autre créneau sans remboursement) ou perdue après ses reports.',
  },
  custom_order_late: {
    title: 'Vidéo en retard',
    sentence:
      'Une vidéo sur mesure ne sera pas livrée à temps, dit par elle ou délai de livraison passé : l’agence voit avec elle.',
  },
  custom_order_unanswered: {
    title: 'Commande sans réponse',
    sentence:
      'Une commande de fan attend sa réponse depuis plus longtemps que le délai prévu : l’agence voit avec elle.',
  },
  script_price: {
    title: 'Prix d’un script changé',
    sentence: 'Le prix d’une étape sur la plateforme n’est plus celui décidé : l’étape ne part pas.',
  },
  scripts_exhausted: {
    title: 'Plus de script pour ce fan',
    sentence: 'Lyah ouvrirait un script et aucun ne reste pour lui.',
  },
  her_alerts: {
    title: 'Ses alertes et ses mots',
    sentence: 'Un mot de sa persona ou une de ses alertes personnalisées.',
  },
  agent_stopped: {
    title: 'Lyah s’est arrêtée',
    sentence:
      'Une garde, une panne du modèle ou le plafond du jour l’a passée à un humain. Sonne même la nuit ; elle reprend seule après le délai de Réglages › Qui prévenir, s’il est réglé.',
  },
  ai_budget: {
    title: 'Budget IA',
    sentence: 'Seuil, plafond atteint ou crédits bas : une fois par jour pour toute l’agence.',
  },
  session_expired: {
    title: 'Session expirée',
    sentence: 'La connexion à la plateforme a expiré : Lyah ne répond plus aux fans.',
  },
  uncovered_account: {
    title: 'Compte sans personne',
    sentence:
      'Un créneau commence sans chatteur et Lyah n’est pas en Automatique, alors que des fans ont écrit dans les 24\u00a0h.',
  },
  shift_not_taken: {
    title: 'Chatteur pas là',
    sentence:
      'Un shift a commencé et son chatteur n’a pas pris son poste, passé le délai réglé dans Réglages › Qui prévenir.',
  },
};

/** Her session expired while the sending key works: her approved answers leave all the same. */
export const SESSION_RELAYED =
  'La connexion à Reveal a expiré. Les réponses validées partent par la clé, Lyah n’envoie plus seule.';

export const FAMILY_TITLES: Readonly<Record<CreatorAlertFamily, string>> = {
  safety: 'Sécurité',
  sales: 'Ventes',
  conversation: 'Conversation',
  steering: 'Pilotage',
  system: 'Système',
};

export const ROLE_LABELS: Readonly<Record<CreatorAlertRole, string>> = {
  owner: 'Propriétaire',
  manager: 'Manager',
  chatter_on_shift: 'Chatteur en shift',
};

export const MODE_LABELS: Readonly<Record<CreatorAlertMode, string>> = {
  deliver: 'Reçoit',
  muted: 'Sourdine',
  off: 'Rien',
};

/** What each mode does, in each button's bubble. */
export const MODE_SENTENCES: Readonly<Record<CreatorAlertMode, string>> = {
  deliver: 'notification avec son',
  muted: 'notification sans son ni vibration',
  off: 'aucune notification, l’historique la garde',
};

export interface FamilyGroup {
  readonly family: CreatorAlertFamily;
  readonly lines: readonly CreatorAlertLine[];
}

/** Her lines by family, in the order of the contract; a family with no line is left out. */
export function byFamily(lines: readonly CreatorAlertLine[]): readonly FamilyGroup[] {
  const order = new Map(CREATOR_ALERT_CODES.map((code, index) => [code, index]));
  const sorted = [...lines].sort((a, b) => (order.get(a.code) ?? 0) - (order.get(b.code) ?? 0));
  return CREATOR_ALERT_FAMILIES.map((family) => ({
    family,
    lines: sorted.filter((line) => CREATOR_ALERT_FAMILY[line.code] === family),
  })).filter((group) => group.lines.length > 0);
}

/** Every role on « Rien »: the alert reaches nobody, said in amber on its line. */
export const reachesNobody = (routes: CreatorAlertRouting): boolean =>
  CREATOR_ALERT_ROLES.every((role) => routes[role] === 'off');

const ROLE_SHORT: Readonly<Record<CreatorAlertRole, string>> = {
  owner: 'toi',
  manager: 'manager',
  chatter_on_shift: 'chatteur',
};

/** Who an alert reaches, read without opening its line: « Toi, manager · chatteur en sourdine ». */
export function reachWords(line: CreatorAlertLine): string {
  if (line.locked) return 'Tout le monde, toujours';
  const of = (mode: CreatorAlertMode): string =>
    CREATOR_ALERT_ROLES.filter((role) => line.routes[role] === mode)
      .map((role) => ROLE_SHORT[role])
      .join(', ');
  const [rings, muted] = [of('deliver'), of('muted')];
  const said = [rings, muted === '' ? '' : `${muted} en sourdine`].filter((part) => part !== '').join(' · ');
  return said === '' ? 'Personne' : `${said.charAt(0).toUpperCase()}${said.slice(1)}`;
}

/** The routing with one role changed. */
export const withMode = (
  routes: CreatorAlertRouting,
  role: CreatorAlertRole,
  mode: CreatorAlertMode,
): CreatorAlertRouting => ({ ...routes, [role]: mode });
