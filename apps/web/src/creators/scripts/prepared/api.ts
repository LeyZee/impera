import {
  ApiErrorSchema,
  BranchTextsSchema,
  PreparedScriptListSchema,
  PreparedScriptViewSchema,
  type BranchTexts,
  type CreatorId,
  type PlatformAccountId,
  type PreparedScriptContent,
  type PreparedScriptId,
  type PreparedScriptView,
} from '@impera/contracts';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

/**
 * Créatrices › Scripts › Scripts (ADR 0112 §§ 20-22): her scripts in preparation, read and written by the owner and an
 * active manager of her list. Every answer is parsed with the contract. Only the gestures of « Vers Reveal » write at
 * Reveal, by the server: scripts, never a message (ADR 0161 § 13).
 */

export const preparedKey = (creatorId: CreatorId) => ['creators', creatorId, 'prepared-scripts'] as const;

const base = (creatorId: CreatorId): string => `/v1/creators/${creatorId}/prepared-scripts`;

/** Her scripts in preparation, parsed with the contract; a refusal throws (« À toi » reads it for each creator). */
export async function fetchPreparedScripts(creatorId: CreatorId): Promise<readonly PreparedScriptView[]> {
  const response = await fetch(base(creatorId), { credentials: 'include' });
  if (!response.ok) throw new Error(`GET prepared-scripts: ${String(response.status)}`);
  return PreparedScriptListSchema.parse(await response.json());
}

/** While Impera checks a creation or waits to take one away, the screen reads again by itself. */
const FOLLOW_MS = 20_000;
const moving = (view: PreparedScriptView): boolean =>
  view.creation?.state === 'checking' || view.creation?.state === 'retiring';

export function usePreparedScripts(
  creatorId: CreatorId,
  /** « Vers Reveal » alone follows a creation on its way. */
  { follow = false }: { readonly follow?: boolean } = {},
): UseQueryResult<readonly PreparedScriptView[]> {
  return useQuery({
    queryKey: preparedKey(creatorId),
    queryFn: () => fetchPreparedScripts(creatorId),
    refetchInterval: (query) => (follow && query.state.data?.some(moving) === true ? FOLLOW_MS : false),
    retry: 1,
    retryDelay: 400,
  });
}

export type WriteOutcome =
  | { readonly kind: 'ok'; readonly view: PreparedScriptView }
  /** Saved by someone else since: the screen reads it again before anything else. */
  | { readonly kind: 'stale'; readonly message: string }
  | { readonly kind: 'refused'; readonly message: string };

export const WRITE_ERRORS = {
  failed: 'Le serveur ne répond pas. Réessaie dans un instant : rien n’a changé.',
  forbidden: 'Seuls le propriétaire et un manager actif écrivent ses scripts.',
} as const;

async function write(url: string, method: 'POST' | 'PUT', body?: unknown): Promise<WriteOutcome> {
  let response: Response;
  try {
    response = await fetch(url, {
      method,
      credentials: 'include',
      ...(body === undefined
        ? {}
        : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
    });
  } catch {
    return { kind: 'refused', message: WRITE_ERRORS.failed };
  }
  if (response.ok) {
    const view = PreparedScriptViewSchema.safeParse(await response.json().catch(() => null));
    return view.success ? { kind: 'ok', view: view.data } : { kind: 'refused', message: WRITE_ERRORS.failed };
  }
  const refusal = ApiErrorSchema.safeParse(await response.json().catch(() => null));
  if (refusal.success) {
    const { code, message } = refusal.data.error;
    if (code === 'prepared_script_stale_conflict') return { kind: 'stale', message: `${message}.` };
    if (code.startsWith('prepared_script_')) return { kind: 'refused', message: `${message}.` };
  }
  if (response.status === 403 || response.status === 404)
    return { kind: 'refused', message: WRITE_ERRORS.forbidden };
  return { kind: 'refused', message: WRITE_ERRORS.failed };
}

/** « Créer le brouillon », under the client's id: the same send replays. */
export const createPrepared = (
  creatorId: CreatorId,
  id: PreparedScriptId,
  platformAccountId: PlatformAccountId,
  content: PreparedScriptContent,
): Promise<WriteOutcome> => write(base(creatorId), 'POST', { id, platformAccountId, content });

/** A save on the revision read; a script « prêt à copier » goes back to editing. */
export const savePrepared = (
  creatorId: CreatorId,
  id: PreparedScriptId,
  basedOnRevision: number,
  content: PreparedScriptContent,
): Promise<WriteOutcome> => write(`${base(creatorId)}/${id}`, 'PUT', { basedOnRevision, content });

/** « Prêt pour Reveal », or back to editing. */
export const changePreparedState = (
  creatorId: CreatorId,
  id: PreparedScriptId,
  basedOnRevision: number,
  to: 'ready' | 'editing',
): Promise<WriteOutcome> => write(`${base(creatorId)}/${id}/${to}`, 'POST', { basedOnRevision });

/**
 * « Créer dans Reveal », « Remplacer dans Reveal », and « Annuler ma modification » (ADR 0161 § 13), on the revision
 * the person saw. An answer lost says nothing of what Reveal did: the caller reads the script again.
 */
export const createAtReveal = (
  creatorId: CreatorId,
  id: PreparedScriptId,
  basedOnRevision: number,
): Promise<WriteOutcome> => write(`${base(creatorId)}/${id}/creation`, 'POST', { basedOnRevision });
export const undoRevealChange = (
  creatorId: CreatorId,
  id: PreparedScriptId,
  basedOnRevision: number,
): Promise<WriteOutcome> => write(`${base(creatorId)}/${id}/creation/undo`, 'POST', { basedOnRevision });

/** « Activer pour Lyah », « Retirer de Reveal », « Je l’ai recopié », « Réessayer maintenant ». */
export type RevealMove = 'activate' | 'retire' | 'stop' | 'retry';
export const moveAtReveal = (
  creatorId: CreatorId,
  id: PreparedScriptId,
  to: RevealMove,
): Promise<WriteOutcome> => write(`${base(creatorId)}/${id}/creation/${to}`, 'POST');

export type TextsOutcome =
  | { readonly kind: 'ok'; readonly texts: BranchTexts }
  | { readonly kind: 'refused'; readonly message: string };

/** « Écrire les textes » of one branch (ADR 0100): nothing is saved, the texts go in the fields to be read. */
export async function writeBranchTexts(
  creatorId: CreatorId,
  id: PreparedScriptId,
  content: PreparedScriptContent,
  branchKey: string,
): Promise<TextsOutcome> {
  let response: Response;
  try {
    response = await fetch(`${base(creatorId)}/${id}/branch-texts`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ content, branchKey }),
    });
  } catch {
    return { kind: 'refused', message: WRITE_ERRORS.failed };
  }
  if (response.ok) {
    const texts = BranchTextsSchema.safeParse(await response.json().catch(() => null));
    return texts.success
      ? { kind: 'ok', texts: texts.data }
      : { kind: 'refused', message: WRITE_ERRORS.failed };
  }
  const refusal = ApiErrorSchema.safeParse(await response.json().catch(() => null));
  if (refusal.success && /^(branch_texts_|prepared_script_)/u.test(refusal.data.error.code))
    return { kind: 'refused', message: `${refusal.data.error.message}.` };
  if (response.status === 403) return { kind: 'refused', message: WRITE_ERRORS.forbidden };
  return { kind: 'refused', message: WRITE_ERRORS.failed };
}
