import type {
  PreparedBranch,
  PreparedScriptContent,
  PreparedScriptCreation,
  PreparedScriptView,
} from '@impera/contracts';

import type { EditorMedia } from './media';
import { conditionLabel, copyVerdictOf } from './model';

import { durationLine } from '@/creators/vault/model';

/**
 * « Vers Reveal » (ADR 0161 § 13, « ok maquette » de Charles, 24/12): where a script written in Impera stands on its
 * way to Reveal, and what is asked of the person now. Pure: the server says the state, these say it for a person.
 */

const count = (n: number, one: string, many: string): string => `${String(n)} ${n === 1 ? one : many}`;

/** How many scripts Reveal holds for one of ours: one per branch of each step. */
export const revealCount = (content: PreparedScriptContent): number =>
  content.steps.reduce((sum, step) => sum + step.branches.length, 0);

/** « 4 étapes, dont une à 2 branches »: all there is to say to whoever copies it, in one script of that many steps. */
export function stepsLine(content: PreparedScriptContent): string {
  const steps = content.steps.length;
  const branched = content.steps.filter((step) => step.branches.length > 1);
  const [only] = branched;
  const detail =
    only === undefined
      ? ''
      : steps === 1
        ? ` à ${String(only.branches.length)} branches`
        : branched.length === 1
          ? `, dont une à ${String(only.branches.length)} branches`
          : `, dont ${String(branched.length)} à plusieurs branches`;
  return `${count(steps, 'étape', 'étapes')}${detail}`;
}

/** « 4 étapes, dont une à 2 branches : Reveal les range en 5 scripts. », once created with the key. */
export function shapeLine(content: PreparedScriptContent): string {
  const total = revealCount(content);
  return total === 1
    ? '1 étape : un seul script dans Reveal.'
    : `${stepsLine(content)} : Reveal les range en ${String(total)} scripts.`;
}

/** « 1 photo », « 1 vidéo de 0:48 », « 2 photos, 1 vocal »: what a branch sells, from her vault. */
export function mediaLine(branch: PreparedBranch, media: ReadonlyMap<string, EditorMedia>): string {
  const items = branch.media.flatMap((one) => media.get(one.ref) ?? []);
  const of = (kind: 'image' | 'video' | 'audio') => items.filter((one) => one.media.kind === kind);
  const videos = of('video');
  const [video] = videos;
  const length = video?.media.durationSeconds ?? null;
  const parts = [
    ...(of('image').length > 0 ? [count(of('image').length, 'photo', 'photos')] : []),
    ...(videos.length === 1 && length !== null
      ? [`1 vidéo de ${durationLine(length)}`]
      : videos.length > 0
        ? [count(videos.length, 'vidéo', 'vidéos')]
        : []),
    ...(of('audio').length > 0 ? [count(of('audio').length, 'vocal', 'vocaux')] : []),
  ];
  return parts.length === 0 ? count(branch.media.length, 'média', 'médias') : parts.join(', ');
}

/** A media of the branch her vault no longer lists: what a refusal most often is about. */
export const mediaGone = (branch: PreparedBranch, media: ReadonlyMap<string, EditorMedia>): boolean =>
  media.size > 0 && branch.media.some((one) => media.get(one.ref)?.media.removed !== false);

/** « Branche 1 · S’il aime le rouge », under a step that has several. */
export function branchLine(content: PreparedScriptContent, branch: PreparedBranch, order: number): string {
  const { kind, text } = conditionLabel(branch.condition, content);
  return `Branche ${String(order + 1)} · ${branch.condition?.kind === 'none' ? kind : text}`;
}

/** « aujourd’hui à 14 h 10 », « hier à 9 h 05 », « le 12 décembre à 9 h 05 », in the reader's own time zone. */
export function whenLine(iso: string, now: Date): string {
  const at = new Date(iso);
  const day = (date: Date): string => date.toDateString();
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const hour = `${String(at.getHours())} h ${String(at.getMinutes()).padStart(2, '0')}`;
  if (day(at) === day(now)) return `aujourd’hui à ${hour}`;
  if (day(at) === day(yesterday)) return `hier à ${hour}`;
  const date = at.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' });
  return `le ${date.replace(/^1 /u, '1er ')} à ${hour}`;
}

/** « aujourd’hui vers 14 h 10 »: when Impera asked, as a person finds it in Reveal. */
export const aroundLine = (iso: string, now: Date): string => whenLine(iso, now).replace(' à ', ' vers ');

/** « depuis aujourd’hui », « depuis hier », « depuis le 12 décembre ». */
export const sinceDayLine = (iso: string, now: Date): string =>
  `depuis ${whenLine(iso, now).replace(/ à .*$/u, '')}`;

/** « Tu as changé l’étape 2. », « … les étapes 2 et 3. », or what is not a step. */
export function changedLine(steps: readonly number[]): string {
  if (steps.length === 0) return 'Tu as changé son nom, son idée ou son moment.';
  const names = steps.map((at) => String(at + 1));
  const last = names.pop() ?? '';
  return names.length === 0
    ? `Tu as changé l’étape ${last}.`
    : `Tu as changé les étapes ${names.join(', ')} et ${last}.`;
}

/** Why Reveal refused a script whole, when no step of it is named. */
export function refusedLine(creation: { readonly code: string }, content: PreparedScriptContent): string {
  return creation.code === 'too_many'
    ? `Celui-ci demande ${String(revealCount(content))} scripts, plus que Reveal n’en prend d’un coup. Retire des branches, ou coupe-le en deux.`
    : 'Reveal l’a refusé sans dire pourquoi. Relis ses textes, ses médias et ses prix, puis réessaie.';
}

/** Offered by Lyah as it is, nothing left to do. */
export const isPlaying = (creation: PreparedScriptCreation | null): boolean =>
  creation?.state === 'created' && creation.activatedAt !== null && !creation.changed && !creation.missing;

/** How long Reveal may keep what Impera takes away before a person is told: the server tries less often from there. */
const HELD_LATE_MS = 60 * 60 * 1000;

/** What Reveal does not take away, once it lasts; a silence of a moment settles by itself. */
export function heldLate(
  creation: PreparedScriptCreation | null,
  now: Date,
): Extract<PreparedScriptCreation, { state: 'retiring' }>['held'] {
  if (creation?.state !== 'retiring' || creation.held === null) return null;
  return now.getTime() - Date.parse(creation.held.since) >= HELD_LATE_MS ? creation.held : null;
}

/** On « Vers Reveal »: ready to go, or already on its way, there, or on its way out. */
export const isTowardsReveal = (view: PreparedScriptView): boolean =>
  view.state !== 'matched' && (view.state === 'ready_to_copy' || view.creation !== null);

interface RevealState {
  readonly text: string;
  readonly why: string;
  readonly todo: boolean;
  /** The normal next step of a script that goes well: asked of a person, but nothing is wrong. */
  readonly next?: true;
}

/**
 * In a few words, where a script stands towards Reveal and what is asked: `todo` when it waits for a person. `null` for
 * a script that has nothing to do with Reveal yet, or that an import recognised.
 */
export function revealState(view: PreparedScriptView, now: Date): RevealState | null {
  if (!isTowardsReveal(view)) return null;
  const { creation } = view;
  if (!view.creationOpen && creation?.state !== 'created') return closedState(view);
  if (creation === null)
    return copyVerdictOf(view)?.kind === 'not_recognised' && isBeingCopied(view)
      ? { text: 'Pas reconnu', why: 'Recopié à la main, avec une différence', todo: true }
      : { text: 'Prêt à partir', why: 'Pas encore dans Reveal', todo: true, next: true };
  switch (creation.state) {
    case 'checking':
      switch (creation.problem) {
        case 'unconfirmed':
          return { text: 'En vérification', why: 'Impera regarde s’il y est déjà', todo: false };
        case 'unreachable':
          return { text: 'En attente', why: 'Reveal ne répond pas, Impera réessaie', todo: false };
        case 'unclear':
          return { text: 'À vérifier', why: 'Reveal n’en a qu’une partie', todo: true };
        case 'missing_access':
        case 'unauthorized':
          return { text: 'Clé à changer', why: 'La clé Reveal ne suffit plus', todo: true };
      }
      break;
    case 'refused':
      return { text: 'Refusé', why: 'Reveal n’a rien créé', todo: true };
    case 'blocked':
      return { text: 'Clé à changer', why: 'La clé Reveal ne suffit pas', todo: true };
    case 'stopped':
      return copyVerdictOf(view)?.kind === 'not_recognised'
        ? { text: 'Pas reconnu', why: 'Recopié à la main, avec une différence', todo: true }
        : { text: 'Recopié à la main', why: 'Le prochain import le reconnaîtra', todo: false };
    case 'created':
      if (creation.missing)
        return { text: 'Plus dans Reveal', why: 'Effacé là-bas', todo: view.creationOpen };
      if (creation.changed)
        return { text: 'À remplacer', why: 'Reveal garde l’ancienne version', todo: true };
      return creation.activatedAt === null
        ? { text: 'À activer', why: 'Dans Reveal, pas encore proposé', todo: view.creationOpen, next: true }
        : { text: 'Dans Reveal', why: 'Lyah le propose', todo: false };
    case 'retiring':
      if (heldLate(creation, now) !== null)
        return { text: 'Retrait bloqué', why: 'Reveal ne l’efface pas', todo: true };
      return { text: 'Retrait en cours', why: 'Impera l’efface dès qu’aucun fan n’y est', todo: false };
  }
}

/** While the server writes nothing at Reveal: what is ready is copied by hand, what was under way waits. */
function closedState(view: PreparedScriptView): RevealState {
  const state = view.creation?.state;
  if (state === 'checking' || state === 'retiring')
    return { text: 'En pause', why: 'La création dans Reveal est fermée', todo: false };
  if (copyVerdictOf(view)?.kind === 'not_recognised' && (state === 'stopped' || isBeingCopied(view)))
    return { text: 'Pas reconnu', why: 'Recopié à la main, avec une différence', todo: true };
  return state === 'stopped'
    ? { text: 'Recopié à la main', why: 'Le prochain import le reconnaîtra', todo: false }
    : { text: 'À recopier', why: 'Pas encore dans Reveal', todo: true, next: true };
}

/** A person began to copy it by hand: Reveal has a script of its name, with something different. */
export const isBeingCopied = (view: PreparedScriptView): boolean =>
  (view.copyDifferences ?? []).some((one) => one.code !== 'name_not_found');

/** Her scripts that wait for a person on « Vers Reveal ». */
export const awaitingReveal = (views: readonly PreparedScriptView[], now: Date): PreparedScriptView[] =>
  views.filter((view) => revealState(view, now)?.todo === true);

/**
 * How many hours a script may wait for a person before it climbs into « À toi »: a display threshold for a task running
 * late, not a duration of the agency's sales method (Sécurité, #1199).
 */
export const REVEAL_WAIT_HOURS = 24;

/** Those that wait for a person since longer than `REVEAL_WAIT_HOURS`, from the last change of the script. */
export const lateForReveal = (views: readonly PreparedScriptView[], now: Date): PreparedScriptView[] =>
  awaitingReveal(views, now).filter(
    (view) => now.getTime() - Date.parse(view.updatedAt) >= REVEAL_WAIT_HOURS * 60 * 60 * 1000,
  );
