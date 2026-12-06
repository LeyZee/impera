import { isGrantedAtInstall, permissionPatternOf } from './crm-address';
import type { CrmSession } from './session';

/**
 * Linking the extension to a CRM (ADR 0067, amendement du 19/11 § 5): the browser is asked for that site alone, then
 * the CRM must answer `/v1/me` with an open session. Only then is the address saved; else nothing is, and the site is
 * given back if it was not already allowed. A new address forgets what the old one held, and gives back the old site
 * (avis Sécurité du 19/11): the old link is forgotten before the new address is saved, so that no code of the old CRM
 * is ever sent to the new one. A browser that cannot read, forget or store says so instead of leaving the popup waiting:
 * `storage` when nothing changed, `storage_unlinked` when the old link was already forgotten (to be linked again).
 * The session check does not tell a CRM from a site that imitates one: it only keeps the extension off a CRM where the
 * person is not signed in. What protects is elsewhere: the host shown in full, the first link only, the link code.
 */

/**
 * `down`: nothing answers, or the CRM answers unwell (5xx): the address may be right, the CRM is not up (EXT-04).
 * `storage`: the browser refused to read the saved address, forget the old link or save the new one; nothing changed.
 * `storage_unlinked`: the old link was forgotten, then the new address could not be saved.
 */
export type LinkFailure = 'denied' | 'signed_out' | 'down' | 'not_crm' | 'storage' | 'storage_unlinked';

export type Linked =
  { readonly state: 'linked' } | { readonly state: 'failed'; readonly failure: LinkFailure };

interface Pattern {
  readonly origins: string[];
}

export interface LinkDeps {
  readonly contains: (pattern: Pattern) => Promise<boolean>;
  /** Must be called inside the click: the browser's question needs the gesture. */
  readonly request: (pattern: Pattern) => Promise<boolean>;
  readonly remove: (pattern: Pattern) => Promise<unknown>;
  readonly readSession: (origin: string) => Promise<CrmSession>;
  /** The address in force; rejects when the browser cannot read it (never taken for « none »). */
  readonly saved: () => Promise<string | null>;
  readonly save: (origin: string) => Promise<void>;
  /** Forgets the link code and what the syncs left, tied to the old address; rejects when the browser could not. */
  readonly forget: () => Promise<void>;
  /** The address a hosted build was made for: its leave comes with the manifest and is never given back. */
  readonly builtIn: string | null;
}

/** Call it synchronously from the click: it asks the browser before its first `await`. */
export function linkCrm(next: string, deps: LinkDeps): Promise<Linked> {
  const atInstall = isGrantedAtInstall(next);
  const pattern = { origins: [permissionPatternOf(next)] };
  const had = atInstall ? Promise.resolve(true) : deps.contains(pattern).catch(() => false);
  const asked = atInstall ? Promise.resolve(true) : deps.request(pattern).catch(() => false);
  return (async (): Promise<Linked> => {
    const [before, granted] = await Promise.all([had, asked]);
    if (!granted) return { state: 'failed', failure: 'denied' };
    // A failure gives back the site just asked for, if it was not allowed before.
    const fail = async (failure: LinkFailure): Promise<Linked> => {
      if (!before) await deps.remove(pattern).catch(() => false);
      return { state: 'failed', failure };
    };
    const session = await deps.readSession(next);
    if (session.kind !== 'signed_in') {
      const signedOut = session.kind === 'signed_out' || session.kind === 'second_factor_required';
      const down =
        session.kind === 'server_down' || session.kind === 'unreachable' || session.kind === 'slow';
      return fail(signedOut ? 'signed_out' : down ? 'down' : 'not_crm');
    }
    let saved: string | null;
    let forgot = false;
    try {
      saved = await deps.saved();
      if (saved !== null && saved !== next) {
        await deps.forget();
        forgot = true;
      }
      await deps.save(next);
    } catch {
      return fail(forgot ? 'storage_unlinked' : 'storage');
    }
    // The site left behind is given back once the new address holds, unless the manifest grants it (avis Sécurité du
    // 19/11 sur #870).
    if (saved !== null && saved !== next && !isGrantedAtInstall(saved) && saved !== deps.builtIn) {
      await deps.remove({ origins: [permissionPatternOf(saved)] }).catch(() => false);
    }
    return { state: 'linked' };
  })();
}
