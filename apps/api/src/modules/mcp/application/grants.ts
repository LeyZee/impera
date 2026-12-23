import {
  McpGrantIdSchema,
  McpTokenSchema,
  newId,
  type CreateMcpGrantBody,
  type McpGrant,
  type McpGrantCreated,
  type McpGrantId,
  type McpGrantList,
  type McpGrantRefusalKind,
} from '@impera/contracts';

import { grantProblems, type ActorView } from '../domain/access';
import type { GrantRecord, McpGrantStore, McpOwner, MintedToken } from '../domain/ports';

export interface GrantsDeps {
  readonly store: McpGrantStore;
  readonly mint: () => MintedToken;
  readonly hashOf: (token: string) => string;
  readonly now: () => Date;
  /** Whether the server serves the gestures (`MCP_GESTURES`): closed, no access is created with one. */
  readonly gesturesOpen: boolean;
}

type CreateGrantResult =
  | { readonly ok: true; readonly value: McpGrantCreated }
  | { readonly ok: false; readonly kind: McpGrantRefusalKind };

export interface GrantsApi {
  list(owner: McpOwner): Promise<McpGrantList>;
  /** The access and its token, once; a refusal by its kind when the capabilities break a rule of `grantProblems`. */
  create(
    owner: McpOwner,
    person: Pick<ActorView, 'role' | 'teamScope'>,
    body: CreateMcpGrantBody,
  ): Promise<CreateGrantResult>;
  revoke(owner: McpOwner, id: McpGrantId): Promise<boolean>;
  /**
   * The live access a token names, its last use stamped as its person; `null` for a token unknown, revoked or
   * expired, or when its person can no longer stamp it. The person's rights are not read here: the dispatcher reads them at every call (`resolveActor`).
   */
  grantOfToken(token: string): Promise<GrantRecord | null>;
}

const viewOf = (grant: GrantRecord): McpGrant => ({
  id: grant.id,
  label: grant.label,
  creatorId: grant.creatorId,
  capabilities: [...grant.capabilities],
  createdAt: grant.createdAt.toISOString(),
  expiresAt: grant.expiresAt.toISOString(),
  lastUsedAt: grant.lastUsedAt?.toISOString() ?? null,
  revokedAt: grant.revokedAt?.toISOString() ?? null,
  suspendedAt: grant.suspendedAt?.toISOString() ?? null,
});

/**
 * Réglages › Agents connectés (ADR 0026 § 3, ADR 0105): the owner lists, creates and revokes his agent accesses; the
 * transport finds the access of a token. No capability is ticked by default; an access lives 90 days at most.
 */
export function createGrants(deps: GrantsDeps): GrantsApi {
  return {
    list: async (owner) => ({
      items: (await deps.store.list(owner)).map(viewOf),
      gestures: deps.gesturesOpen,
    }),

    async create(owner, person, body) {
      const [problem] = grantProblems(body.capabilities, person, deps.gesturesOpen);
      if (problem !== undefined) return { ok: false, kind: problem };
      const minted = deps.mint();
      const created = await deps.store.create(owner, {
        id: newId(McpGrantIdSchema),
        label: body.label,
        creatorId: body.creatorId,
        capabilities: body.capabilities,
        tokenHash: minted.hash,
        days: body.days,
      });
      return { ok: true, value: { ...viewOf(created), token: minted.token } };
    },

    revoke: (owner, id) => deps.store.revoke(owner, id),

    async grantOfToken(token) {
      // Its form before its fingerprint: anything else is no token, and nothing is looked up for it.
      if (!McpTokenSchema.safeParse(token).success) return null;
      const grant = await deps.store.findByTokenHashUnscoped(deps.hashOf(token));
      if (grant?.revokedAt !== null || grant.suspendedAt !== null || grant.expiresAt <= deps.now())
        return null;
      // Stamped as its person: a person who may no longer write it (no longer the owner) gets nothing from it.
      return (await deps.store.touch(grant.userId, grant.id)) ? grant : null;
    },
  };
}
