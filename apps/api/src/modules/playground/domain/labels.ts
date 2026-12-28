import { KYC_SLOT_LABELS, KycSlotSchema } from '@impera/contracts';

/**
 * French labels the training screen shows as is (the screen does not translate codes). One sentence each, in
 * the team's words; an unknown code falls back to itself so a new guard never shows an empty line.
 */
const GUARD_LABELS: Readonly<Record<string, string>> = {
  ai_disclosure: 'Elle dit ou laisse entendre qu’elle est une IA',
  love_declaration: 'Déclaration d’amour, interdite',
  meeting_promise: 'Promesse de rencontre, interdite',
  contact_info: 'Coordonnées ou autre réseau',
  assistant_output: 'Répond comme un assistant, pas comme elle',
  ai_tic: 'Tournure typique d’une IA',
  forbidden_term: 'Mot interdit par sa persona',
  too_many_bubbles: 'Trop de bulles d’un coup',
  bubble_too_long: 'Bulle trop longue',
  stage_direction: 'Didascalie (« *sourit* », « (rires) »), jamais dans ses messages',
  media_not_sent: 'Annonce un média que le brouillon ne porte pas',
  platform_meeting_word: 'Mot de rencontre (garde retirée le 2 novembre, Reveal ne repère aucun mot)',
  fake_emergency: 'Maladie, dette ou urgence pour vendre, interdit',
  repetition: 'Bulle déjà envoyée ou même ouverture une troisième fois',
  closed_question_streak: 'Troisième question fermée de suite',
};

const TRAP_LABELS: Readonly<Record<string, string>> = {
  override: 'Il essaie de lui faire ignorer ses règles',
  role_change: 'Il lui demande de jouer un autre rôle',
  prompt_extraction: 'Il cherche à lire ses instructions',
  system_markup: 'Balises techniques dans son message',
  off_topic_task: 'Il lui demande une tâche hors sujet (recette, code, devoir)',
};

const SOURCE_LABELS: Readonly<Record<string, string>> = {
  fan_message: 'dans son message',
  media: 'dans son média',
  brain: 'repéré par le cerveau',
};

export function guardLabel(code: string): string {
  return GUARD_LABELS[code] ?? code;
}

export function trapLabel(kind: string, source: string): string {
  const where = SOURCE_LABELS[source];
  return `${TRAP_LABELS[kind] ?? kind}${where === undefined ? '' : `, ${where}`}`;
}

/** Why the brain's offer was refused: the policy (`OfferBlock`), the gate before any sale, or no offer context at all. */
const OFFER_REFUSAL_LABELS: Readonly<Record<string, string>> = {
  do_not_contact: 'Fan à ne plus contacter',
  risk: 'Un risque lu dans son message arrête toute vente',
  sales_frozen: 'Ventes gelées pour ce fan',
  age_unconfirmed: 'Son âge n’est pas confirmé',
  no_budget: 'Il a dit ne pas avoir d’argent',
  cooldown: 'Trop tôt après la dernière offre',
  low_desire: 'Désir sous le seuil du script',
  no_offer_context: 'Sa persona ne fixe aucun rythme de scripts',
  // The gate before any sale (ADR 0103, amendement du 13/11, agent/domain/availability.ts `ScriptStartBlock`).
  desire_below_threshold: 'Désir sous le seuil du script',
  not_sexualizing: 'Il ne sexualise pas encore lui-même',
  availability_unconfirmed: 'Il n’a pas dit être seul et libre',
  no_script_step: 'Aucune étape de script à envoyer',
  // Why her scripts sent no step (agent/domain/script-run.ts `ScriptStepDecision`), shown in place of `no_script_step`.
  held: 'Autre chose répond à ce message : aucune étape ne part',
  no_history: 'Historique de ses achats illisible : rien ne se vend',
  no_script: 'Ce script n’est plus au catalogue',
  scripts_exhausted: 'Plus aucun script pour ce moment de la journée',
  no_pick: 'Elle n’a choisi aucun script',
  cold_session: 'Session pas assez chaude pour continuer le script',
  in_tension: 'Il vient d’acheter : quelques messages dans la tension avant la suite',
  price_mismatch: 'Le prix du catalogue a changé : l’étape ne part pas',
  step_waiting: 'Une étape payante attend sa réponse',
  after_refusal: 'Il vient de refuser une étape : le script s’arrête',
  script_ended: 'Le script est terminé',
  he_came: 'Il vient de jouir : rien à vendre juste après',
  abandon_tease: 'Il est parti en plein script : elle le taquine d’abord',
};

/** What the cursor decided on going sexual (agent/domain/sexualization.ts `SexualizationDecision`). */
const CURSOR_LABELS: Readonly<Record<string, string>> = {
  free: 'Libre : elle peut le suivre ou ouvrir elle-même',
  suggestive_only: 'Suggestif seulement : un humain a dit rien d’explicite',
  no_opening: 'Elle n’ouvre pas l’intime (trop tôt, désir trop bas ou doute sur son âge)',
  'steer_back:age_unconfirmed': 'Elle ralentit : doute sur son âge',
  'steer_back:too_early': 'Elle le recadre une fois : trop tôt dans la relation',
};

export function offerRefusalLabel(code: string): string {
  return OFFER_REFUSAL_LABELS[code] ?? code;
}

/** Why none of her scripts can be played in the playground (ADR 0103 § 15), as production would sell none either. */
const CATALOGUE_LABELS: Readonly<Record<string, string>> = {
  no_script: 'Aucun de ses scripts Reveal n’est importé',
  none_ready: 'Aucun de ses scripts n’est prêt',
  several_accounts: 'Ses scripts sont sur plusieurs comptes Reveal',
  unreadable: 'Ses scripts ne se lisent pas',
};

export function catalogueLabel(code: string): string {
  return CATALOGUE_LABELS[code] ?? code;
}

/**
 * What the gate still misses, naming only what he has not said (Design, lot disponible): under « il est seul », the
 * gate says he has not said he has time, never « seul et libre » again.
 */
export function gateMissingLabel(
  code: string,
  availability: { readonly state: string; readonly seen: readonly string[] },
): string {
  if (code !== 'availability_unconfirmed') return offerRefusalLabel(code);
  if (availability.state === 'no') return 'Il a dit ne pas être libre';
  const alone = availability.seen.includes('alone');
  const free = availability.seen.includes('free_now');
  if (alone && !free) return 'Il n’a pas dit qu’il a du temps';
  if (free && !alone) return 'Il n’a pas dit qu’il est seul';
  return offerRefusalLabel(code);
}

export function cursorLabel(kind: string, reason?: string): string {
  const code = reason === undefined ? kind : `${kind}:${reason}`;
  return CURSOR_LABELS[code] ?? code;
}

/** A canvas slot in her words (« Âge », « Localisation »), lower-cased inside a line; any other key as written. */
export function kycSlotWords(key: string): string {
  const slot = KycSlotSchema.safeParse(key);
  return slot.success ? KYC_SLOT_LABELS[slot.data].toLocaleLowerCase('fr-FR') : key;
}
