import type {
  AgencySetupStep,
  AgentMode,
  CreatorId,
  CreatorSetupStep,
  MemberSetupStep,
  SetupNote,
  SetupState,
  TeamMemberId,
} from '@impera/contracts';

import type { CreatorSheet } from '@/creators/search';
import { notIssuedForOwner, notIssuedPlace } from '@/payroll/model';

/*
 * « Mise en route » as the screen says it: each step's words and where it is done. Whether it is done is the server's
 * (pilotage plan W1); nothing here decides it.
 */

/** Where a step is done: one of her sheets, a page of the CRM, or nowhere to go (done on the sheet itself, or by him). */
export type SetupTarget =
  /** `creatorId` null: the sheet of whichever creator the page opens on (the starting structure is the agency's). */
  | { readonly kind: 'sheet'; readonly sheet: CreatorSheet; readonly creatorId: CreatorId | null }
  | { readonly kind: 'dashboard'; readonly creatorId: CreatorId }
  | { readonly kind: 'file'; readonly memberId: TeamMemberId }
  /** A block of the sheet the card sits on, reached by scrolling to its id. */
  | { readonly kind: 'anchor'; readonly id: string }
  | {
      readonly kind: 'page';
      readonly to:
        | '/reglages/facturation'
        | '/reglages/ventes'
        | '/reglages/regles-de-paie'
        | '/reglages/modeles-ia'
        | '/reglages/securite'
        | '/notifications'
        | '/equipe/planning'
        | '/equipe/reveal'
        | '/aide/extension';
    };

export interface SetupLine {
  readonly key: string;
  readonly state: SetupState;
  readonly label: string;
  /** One sentence: why it matters when it is left, or what stands when it is done. */
  readonly hint: string | null;
  readonly target: SetupTarget | null;
  /** What the step's button says while it is left: « Régler » unless the step asks for another verb. */
  readonly verb: 'Régler' | 'Lancer' | 'Le guide' | 'Nouveau lien';
  /** An avertissement (amber): something that went wrong and waits on the agency, such as a link that died unused. */
  readonly warning: boolean;
  /**
   * The avertissement is an urgency (red): nothing reaches her fans until it is settled, as her Reveal session expired;
   * « À traiter », her header and the menu say the same fact in red (Design, 12/12).
   */
  readonly urgent?: true;
  /** The group the unfolded list puts it under (Design, #1213: 18 steps read as 4 groups); none for a short list. */
  readonly group?: SetupGroup;
}

/** A creator's steps, grouped as the owner thinks of them, in the order the groups are done. */
export type SetupGroup = 'Son compte' | 'Lyah' | 'Contenu' | 'Argent';

const CREATOR_GROUP: Readonly<Record<CreatorSetupStep['key'], SetupGroup>> = {
  platform_account: 'Son compte',
  access: 'Son compte',
  shifts: 'Son compte',
  night_alerts: 'Son compte',
  agent_session: 'Lyah',
  persona: 'Lyah',
  alert_keywords: 'Lyah',
  agent_hours: 'Lyah',
  agent_mode: 'Lyah',
  vault: 'Contenu',
  media_described: 'Contenu',
  scripts: 'Contenu',
  rhythm: 'Contenu',
  custom_prices: 'Argent',
  agency_rate: 'Argent',
  pay_rules: 'Argent',
  burned_fans: 'Argent',
  reliability_check: 'Argent',
};
const GROUP_ORDER: readonly SetupGroup[] = ['Son compte', 'Lyah', 'Contenu', 'Argent'];

/** The lines in their groups' order, each group's own order kept; lines without a group keep theirs. */
export const byGroup = (lines: readonly SetupLine[]): SetupLine[] =>
  lines.some((line) => line.group === undefined)
    ? [...lines]
    : GROUP_ORDER.flatMap((group) => lines.filter((line) => line.group === group));

const MODES: Readonly<Record<AgentMode, string>> = {
  auto: 'Automatique',
  copilot: 'Copilote',
  stop: 'Arrêt',
};

const accounts = (note: SetupNote | null): string | null =>
  note?.kind === 'accounts'
    ? `${String(note.done)} compte${note.done > 1 ? 's' : ''} sur ${String(note.total)}`
    : null;

/**
 * Her scripts the agent may offer: how many, against what her rhythm keeps in stock, and a side left bare when no
 * script plays there (Charles, 10/12: polyvalent scripts first, enough to last).
 */
function scriptsHint(day: number, night: number, total: number, wanted: number | null): string {
  const scripts = (n: number) => `${String(n)} ${n > 1 ? 'scripts' : 'script'}`;
  if (total === 0) return 'Aucun script prêt dans Reveal : Lyah discute, mais n’a rien à vendre.';
  const both = day + night - total;
  const ready = `${scripts(total)} ${total > 1 ? 'prêts' : 'prêt'} dans Reveal${
    both > 0 ? `, dont ${String(both)} jour et nuit` : ''
  }`;
  const target = wanted !== null && wanted > total ? ` sur ${String(wanted)} voulus dans son rythme` : '';
  const bare = day === 0 ? ' Aucun ne joue le jour.' : night === 0 ? ' Aucun ne joue la nuit.' : '';
  return `${ready}${target}.${bare}`;
}

export function creatorLines(creatorId: CreatorId, steps: readonly CreatorSetupStep[]): SetupLine[] {
  return creatorLinesUngrouped(creatorId, steps).map((line, index) => ({
    ...line,
    group: CREATOR_GROUP[steps[index]?.key ?? 'platform_account'],
  }));
}

function creatorLinesUngrouped(creatorId: CreatorId, steps: readonly CreatorSetupStep[]): SetupLine[] {
  const sheet = (name: CreatorSheet): SetupTarget => ({ kind: 'sheet', sheet: name, creatorId });
  return steps.map(({ key, state, note }): SetupLine => {
    const done = state === 'done';
    const line = (
      label: string,
      hint: string | null,
      target: SetupTarget | null,
      verb: SetupLine['verb'] = 'Régler',
    ): SetupLine => ({ key, state, label, hint, target, verb, warning: false });
    switch (key) {
      case 'platform_account':
        return line(
          'Son compte Reveal relié',
          done ? null : 'Importe-la depuis Réglages › Plateformes : ses ventes et ses shifts en dépendent.',
          { kind: 'page', to: '/reglages/ventes' },
        );
      case 'agent_session':
        if (note?.kind === 'agent_session' && note.session === 'expired') {
          return {
            ...line(
              'La session Reveal de Lyah',
              note.keyAnswers
                ? 'Expirée : les réponses validées partent par la clé, Lyah n’envoie plus seule. Resynchronise depuis la popup de l’extension.'
                : 'Expirée : Lyah ne répond plus à ses fans. Resynchronise depuis la popup de l’extension.',
              { kind: 'page', to: '/aide/extension' },
              'Le guide',
            ),
            warning: true,
            ...(note.keyAnswers ? {} : { urgent: true as const }),
          };
        }
        return line(
          'La session Reveal de Lyah',
          note?.kind === 'agent_session'
            ? 'Elle expire bientôt : resynchronise depuis la popup de l’extension.'
            : done
              ? null
              : 'À synchroniser depuis la popup de l’extension, sur son compte Reveal : sans elle, Lyah ne lit ni n’écrit rien.',
          { kind: 'page', to: '/aide/extension' },
          'Le guide',
        );
      case 'alert_keywords':
        return line(
          'Ses alertes',
          done ? null : 'Les mots qui font passer un fan à un humain : sans eux, personne n’est prévenu.',
          sheet('alerts'),
        );
      case 'vault':
        return line(
          'Son coffre dans Impera',
          done
            ? null
            : 'Choisis les dossiers de son coffre Reveal à importer : Lyah n’envoie que ce qu’elle connaît.',
          sheet('vault'),
        );
      case 'media_described':
        return line(
          'Ses médias décrits',
          note?.kind === 'media'
            ? note.waiting === 0
              ? `${String(note.total)} ${note.total > 1 ? 'médias décrits' : 'média décrit'}.`
              : `${String(note.waiting)} sur ${String(note.total)} ${note.waiting > 1 ? 'attendent' : 'attend'} une description validée\u00a0: Lyah ne les envoie pas.`
            : 'Aucun média encore dans Impera.',
          sheet('vault'),
        );
      case 'rhythm':
        return line(
          'Son rythme',
          done ? null : 'Ce qu’on attend d’elle chaque semaine : sans lui, sa semaine ne lui demande rien.',
          sheet('shoot'),
        );
      case 'burned_fans':
        return line(
          'Les nombres des fans brûlés',
          done ? null : 'Dans Compte › Fans brûlés : rien n’est compté tant qu’ils ne sont pas saisis.',
          sheet('profile'),
        );
      case 'persona':
        return line(
          'Sa persona',
          done ? null : 'Ce que Lyah sait d’elle et sa façon de parler.',
          sheet('persona'),
        );
      case 'scripts':
        return line(
          'Ses scripts prêts dans Reveal',
          note?.kind === 'scripts' ? scriptsHint(note.day, note.night, note.total, note.wanted) : null,
          sheet('scripts'),
        );
      case 'custom_prices':
        return line(
          'Sa grille sur mesure',
          done ? null : 'Sans elle, Lyah ne donne aucun prix pour une demande personnalisée.',
          sheet('custom'),
        );
      case 'agency_rate':
        return line(
          'La part de l’agence',
          note?.kind === 'share_read_on_platform'
            ? 'Lue chez Reveal : le pourcentage est facultatif.'
            : done
              ? null
              : 'Relie son compte Reveal pour la lire, ou règle le pourcentage.',
          sheet('rate'),
        );
      case 'access':
        if (note?.kind === 'invitation_expired') {
          return {
            ...line(
              'Son accès à son espace',
              'Son lien a expiré sans être ouvert.',
              sheet('access'),
              'Nouveau lien',
            ),
            warning: true,
          };
        }
        return line(
          'Son accès à son espace',
          state === 'waiting'
            ? 'Invitation envoyée, pas encore ouverte.'
            : done
              ? null
              : 'À créer : son lien d’invitation.',
          sheet('access'),
        );
      case 'pay_rules':
        return line(
          'Les règles de paie de ses comptes',
          done
            ? accounts(note)
            : [accounts(note), 'Sans elles, les rapports de fin de shift sont refusés.']
                .filter((part) => part !== null)
                .join(' · '),
          { kind: 'page', to: '/reglages/regles-de-paie' },
        );
      case 'night_alerts':
        return line(
          'Un téléphone qui sonne la nuit pour ses urgences',
          note?.kind === 'push_off'
            ? 'Les notifications ne sont pas branchées sur ce serveur : personne n’est prévenu la nuit.'
            : done
              ? null
              : 'Aucun propriétaire n’a activé les notifications sur un appareil : personne n’est prévenu la nuit.',
          { kind: 'page', to: '/notifications' },
        );
      case 'agent_hours':
        return line(
          'Les heures d’activité de Lyah',
          note?.kind === 'default_hours'
            ? 'Heures par défaut de l’agence : enregistre ses heures, même identiques, pour les confirmer.'
            : null,
          sheet('hours'),
        );
      case 'shifts':
        return line(
          'Ses shifts au planning',
          done ? null : 'Aucun shift sur ses comptes, ni prévu ni ces 14 derniers jours.',
          { kind: 'page', to: '/equipe/planning' },
        );
      case 'agent_mode':
        return line(
          'Le mode de Lyah',
          note?.kind === 'agent_mode'
            ? done
              ? MODES[note.mode]
              : 'Arrêt : Lyah ne prépare rien pour elle.'
            : null,
          { kind: 'dashboard', creatorId },
        );
      case 'reliability_check':
        return line(
          'La vérification de fiabilité',
          note?.kind === 'check_not_clean'
            ? 'La dernière vérification n’est pas propre.'
            : done
              ? null
              : 'À lancer sur une quinzaine finie où son compte était relié.',
          { kind: 'page', to: '/reglages/ventes' },
          'Lancer',
        );
    }
  });
}

export function agencyLines(steps: readonly AgencySetupStep[]): SetupLine[] {
  return steps.map(({ key, state, note }): SetupLine => {
    const done = state === 'done';
    const line = (label: string, hint: string | null, target: SetupTarget | null): SetupLine => ({
      key,
      state,
      label,
      hint,
      target,
      verb: 'Régler',
      warning: false,
    });
    switch (key) {
      case 'ai_key':
        return line(
          'La clé du modèle de Lyah',
          done ? null : 'Sans clé qui marche, Lyah ne peut rien écrire.',
          { kind: 'page', to: '/reglages/modeles-ia' },
        );
      case 'platform_key':
        return line(
          'La clé Reveal de l’agence',
          done ? null : 'Elle lit les ventes, les créatrices et l’équipe.',
          { kind: 'page', to: '/reglages/ventes' },
        );
      case 'sales_webhook':
        return line(
          'Les ventes en direct',
          done
            ? null
            : 'Branche-les dans Réglages › Plateformes : sinon une vente n’arrive qu’à la lecture suivante.',
          { kind: 'page', to: '/reglages/ventes' },
        );
      case 'creators':
        return line('Tes créatrices importées', done ? null : 'Importe-les depuis Reveal, une par une.', {
          kind: 'page',
          to: '/reglages/ventes',
        });
      case 'platform_team':
        return line(
          'Ton équipe Reveal reliée',
          done ? null : 'Chaque vente est attribuée au chatteur relié à son compte Reveal.',
          { kind: 'page', to: '/equipe/reveal' },
        );
      case 'starter_structure':
        return line(
          'Ta structure de départ',
          done ? null : 'Les scripts de chaque créatrice partent d’elle.',
          { kind: 'sheet', sheet: 'structures', creatorId: null },
        );
      case 'owner_second_factor':
        return line(
          'Ta double authentification',
          done ? null : 'Chaque propriétaire en a une : ton compte ouvre tout.',
          // The owner's own security is in Réglages (his rail has no Moi): recette finale 12/12.
          { kind: 'page', to: '/reglages/securite' },
        );
      case 'owner_device':
        return line(
          'Un téléphone qui sonne pour les urgences',
          note?.kind === 'push_off'
            ? 'Les notifications ne sont pas branchées sur ce serveur : personne n’est prévenu.'
            : done
              ? null
              : 'Active les notifications sur ton téléphone.',
          { kind: 'page', to: '/notifications' },
        );
      case 'second_owner':
        return line(
          'Un second propriétaire',
          done ? null : 'Pour ne jamais perdre l’accès si un téléphone est perdu.',
          { kind: 'page', to: '/reglages/securite' },
        );
    }
  });
}

export function memberLines(memberId: TeamMemberId, steps: readonly MemberSetupStep[]): SetupLine[] {
  return steps.map(({ key, state, note }): SetupLine => {
    const done = state === 'done';
    const line = (
      label: string,
      hint: string | null,
      target: SetupTarget | null,
      verb: SetupLine['verb'] = 'Régler',
    ): SetupLine => ({ key, state, label, hint, target, verb, warning: false });
    switch (key) {
      case 'invitation':
        if (note?.kind === 'invitation_expired') {
          return {
            ...line(
              'Son invitation',
              'Son lien a expiré sans être ouvert.',
              { kind: 'anchor', id: memberAccessId(memberId) },
              'Nouveau lien',
            ),
            warning: true,
          };
        }
        return line(
          'Son invitation',
          done ? null : 'Son lien n’est pas encore ouvert : il se gère plus bas, avec son accès.',
          null,
        );
      case 'second_factor':
        return line(
          'Sa double authentification',
          done ? null : 'À activer de son côté, dans Moi › Compte.',
          null,
        );
      case 'extension':
        return line(
          'Son extension',
          done ? null : 'À relier depuis son navigateur, en suivant le guide.',
          { kind: 'page', to: '/aide/extension' },
          'Le guide',
        );
      case 'platform_account':
        return line(
          'Son compte Reveal',
          done ? null : 'Ses ventes ne lui sont attribuées qu’une fois son compte chatteur relié.',
          { kind: 'page', to: '/equipe/reveal' },
        );
      case 'creators':
        return line('Ses créatrices', done ? null : 'À choisir avec « Modifier ».', null);
      case 'first_shift':
        return line('Son premier shift', done ? null : 'À poser au planning.', {
          kind: 'page',
          to: '/equipe/planning',
        });
      case 'billing': {
        // Only the owner reads this step: the server leaves it out of a manager's list.
        const reason = note?.kind === 'billing' ? note.reason : null;
        const place = notIssuedPlace(reason);
        return line(
          'Sa facturation',
          reason === null
            ? null
            : // Under a tax treaty the invoice goes out: it is the transfer that waits (ADR 0041).
              reason === 'tax_residence_missing' || reason === 'tax_residence_unverified'
              ? `Son premier versement serait bloqué\u00a0: ${notIssuedForOwner(reason)}.`
              : `Sa première facture ne partirait pas\u00a0: ${notIssuedForOwner(reason)}.`,
          place === 'billing'
            ? { kind: 'page', to: '/reglages/facturation' }
            : place === 'file'
              ? { kind: 'file', memberId }
              : null,
        );
      }
    }
  });
}

/** The id of the « Accès » block of a member's sheet, where his link is made. */
export const memberAccessId = (memberId: TeamMemberId): string => `acces-${memberId}`;

/** « 7 sur 10 » : what is done, never what is left. */
export const progressOf = (lines: readonly SetupLine[]): { done: number; total: number } => ({
  done: lines.filter((line) => line.state === 'done').length,
  total: lines.length,
});

/**
 * The step to do first: an avertissement (a link that died unused), then one to do, then one that waits on someone
 * else; none once all are done.
 */
export const nextOf = (lines: readonly SetupLine[]): SetupLine | undefined =>
  lines.find((line) => line.warning) ??
  lines.find((line) => line.state === 'todo') ??
  lines.find((line) => line.state === 'waiting');

/** The next step as « Mise en route » shows it, its lines in their groups' order: the same on a card as on a sheet. */
export const nextInGroups = (lines: readonly SetupLine[]): SetupLine | undefined => nextOf(byGroup(lines));
