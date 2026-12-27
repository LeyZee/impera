import { ApiErrorSchema } from '@impera/contracts';

/* A person's own setting, read and written: each choice saves at once, and a refusal is said in French. */

const OFFLINE = 'Impera ne répond pas. Vérifie ta connexion et réessaie.';
const NOT_SAVED = 'Pas enregistré. Réessaie dans un instant.';

/** A refusal said in French: the server's sentence, or the connection's. */
export class NotSaved extends Error {}

export async function readJson(url: string): Promise<unknown> {
  const response = await fetch(url, { credentials: 'include' });
  if (!response.ok) throw new Error(`GET ${url}: ${String(response.status)}`);
  return response.json();
}

/** Writes `body`; the server's answer, `null` when it says nothing back. */
export async function writeJson(url: string, body: unknown): Promise<unknown> {
  const response = await fetch(url, {
    method: 'PUT',
    credentials: 'include',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  }).catch(() => null);
  if (response === null) throw new NotSaved(OFFLINE);
  if (response.ok) return response.status === 204 ? null : response.json();
  const error = ApiErrorSchema.safeParse(await response.json().catch(() => null));
  throw new NotSaved(error.success ? error.data.error.message : NOT_SAVED);
}
