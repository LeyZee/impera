import type {
  ContentDrop,
  ContentRequest,
  CreatorContent,
  CreatorId,
  DropCategory,
  ScriptCadence,
  ScriptStructure,
} from '@impera/contracts';

import { DROP_OUTPUTS, dueOf, namedDay } from '@/screens/content/model';

/**
 * Créatrices › Demandes (recette MED-09): what the agency asks of her, as the screen lays it out. Pure, so that what
 * it says is tested without a browser.
 */

/** What the agency may ask of her: what goes to an output she has (Reveal today, ADR 0055 § 1), and a script. */
export const ASKABLE_CATEGORIES: readonly DropCategory[] = [
  ...DROP_OUTPUTS.flatMap((output) => output.categories),
  'script',
];

export type RequestStanding = 'todo' | 'redo' | 'shooting' | 'dropped' | 'done' | 'refused' | 'cancelled';

export const STANDING_LABELS: Readonly<Record<RequestStanding, string>> = {
  todo: 'À faire',
  redo: 'À refaire',
  shooting: 'En tournage',
  dropped: 'Déposée',
  done: 'Faite',
  refused: 'Refusée',
  cancelled: 'Annulée',
};

export interface RequestRow {
  readonly request: ContentRequest;
  readonly standing: RequestStanding;
  /** « Pour mardi », « En retard depuis le 3 nov. »: in her days. */
  readonly due: { readonly text: string; readonly late: boolean };
  /** Her script's structure, by the library's name; `null` for another category or a structure gone. */
  readonly structureName: string | null;
  /** Only a request nothing answers yet is the agency's to cancel (recette MED-07). */
  readonly cancellable: boolean;
}

function standingOf(request: ContentRequest, drops: ReadonlyMap<string, ContentDrop>): RequestStanding {
  if (request.state === 'refused') return 'refused';
  if (request.state === 'cancelled') return 'cancelled';
  // Sent back by the team, or nothing of her drop kept (trou 7 du 21/11): asked of her again.
  if (request.dropId === null) return request.redo === null ? 'todo' : 'redo';
  const drop = drops.get(request.dropId);
  if (drop?.state === 'filling') return 'shooting';
  // Its drop said out by the team (« Publié », « Copié », « Rangé »): nothing more is under way (recette L08-B06).
  return drop === undefined || drop.exportedAt === null ? 'dropped' : 'done';
}

export interface RequestGroups {
  /** Open, the nearest day first. */
  readonly current: readonly RequestRow[];
  /** Answered by a drop the team said out (recette L08-B06), the latest first. */
  readonly done: readonly RequestRow[];
  /** Refused or cancelled, the latest first. */
  readonly closed: readonly RequestRow[];
}

/** Her requests as the agency reads them: what is under way, then what is closed. */
export function requestGroups(
  content: CreatorContent,
  structures: readonly ScriptStructure[],
  today: string,
): RequestGroups {
  const drops = new Map(content.drops.map((drop) => [drop.id, drop]));
  const names = new Map(structures.map((structure) => [structure.id, structure.current.name]));
  const rows = content.requests.map((request): RequestRow => {
    const standing = standingOf(request, drops);
    return {
      request,
      standing,
      // A done request is never « en retard »: the date it was asked for, in grey (recette L08-B06, captures).
      due:
        request.state === 'open' && standing !== 'done'
          ? dueOf(request.dueOn, today)
          : { text: `Pour ${namedDay(request.dueOn, today)}`, late: false },
      structureName: request.structureId === null ? null : (names.get(request.structureId) ?? null),
      cancellable: standing === 'todo' || standing === 'redo',
    };
  });
  return {
    current: rows
      .filter((row) => row.request.state === 'open' && row.standing !== 'done')
      .sort((a, b) => a.request.dueOn.localeCompare(b.request.dueOn)),
    done: rows
      .filter((row) => row.request.state === 'open' && row.standing === 'done')
      .sort((a, b) => b.request.dueOn.localeCompare(a.request.dueOn)),
    closed: rows
      .filter((row) => row.request.state !== 'open')
      .sort((a, b) => b.request.createdAt.localeCompare(a.request.createdAt)),
  };
}

/** « Tous les 7 jours », « Tous les jours ». */
export const everyText = (days: number): string =>
  days === 1 ? 'Tous les jours' : `Tous les ${String(days)} jours`;

/**
 * What the cadence last did, in the agency's words: `warn` when it needs a hand (amber, never red: nothing is urgent,
 * a script is simply not asked).
 */
export function cadenceNote(
  cadence: Pick<ScriptCadence, 'outcome' | 'skipped'>,
): { readonly text: string; readonly warn: boolean } | null {
  switch (cadence.outcome) {
    case null:
      return null;
    case 'asked':
      return { text: 'Le dernier script est parti avec la prochaine structure de sa file.', warn: false };
    case 'reused':
      return { text: 'Sa file était vide : la dernière structure lui a été redemandée.', warn: true };
    case 'queue_empty':
      return { text: 'Aucune structure dans sa file : aucun script n’a été demandé.', warn: true };
    case 'no_persona':
      return { text: 'Elle n’a pas de persona active : aucun script n’a été demandé.', warn: true };
    case 'blocked':
      return {
        text: `Les structures de sa file touchent ses limites, aucune n’a été demandée : ${cadence.skipped
          .map((skip) => skip.name)
          .join(', ')}.`,
        warn: true,
      };
  }
}

export interface AskDraft {
  readonly category: DropCategory | '';
  readonly dueOn: string;
  readonly reason: string;
  readonly structureId: string;
}

export type AskField = 'category' | 'dueOn' | 'reason' | 'structureId';

/** Her request's sentence, at most: she reads it whole, never cut (recette CRE-32). */
export const REASON_MAX = 160;

/** Said as soon as the sentence is too long, a paste included: nothing is cut in silence (recette CRE-32). */
export const REASON_TOO_LONG = `${String(REASON_MAX)} caractères au plus.`;

/** What is missing or wrong before « Demander », in the form's words. */
export function askProblems(draft: AskDraft, today: string): Partial<Record<AskField, string>> {
  return {
    ...(draft.category === '' ? { category: 'Choisis ce que tu lui demandes.' } : {}),
    ...(draft.dueOn === ''
      ? { dueOn: 'Pour quel jour ?' }
      : draft.dueOn < today
        ? { dueOn: 'Ce jour est déjà passé pour elle : aujourd’hui ou plus tard.' }
        : {}),
    ...(draft.reason.trim() === ''
      ? { reason: 'Dis-lui en une phrase ce que tu attends.' }
      : draft.reason.trim().length > REASON_MAX
        ? { reason: REASON_TOO_LONG }
        : {}),
    ...(draft.category === 'script' && draft.structureId === ''
      ? { structureId: 'Choisis la structure du script.' }
      : {}),
  };
}

/** The structures of the library she may be asked: shared, or kept for her. */
export const askableStructures = (
  structures: readonly ScriptStructure[],
  creatorId: CreatorId,
): readonly ScriptStructure[] =>
  structures.filter(
    (structure) => structure.reservedCreatorId === null || structure.reservedCreatorId === creatorId,
  );
