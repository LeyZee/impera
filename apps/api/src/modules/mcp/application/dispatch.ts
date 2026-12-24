import {
  McpGestureResultSchema,
  McpIdempotencyKeySchema,
  McpWhoamiSchema,
  type McpCallRefusal,
  type McpCapability,
  type McpWhoami,
} from '@impera/contracts';
import { z } from 'zod';

import { decideCall, type ActorView } from '../domain/access';
import { MCP_CATALOGUE_VERSION, toolNamed, type McpToolSpec } from '../domain/catalogue';
import { McpReadRefused } from '../domain/errors';
import { MCP_GESTURES } from '../domain/never-exposed';
import type { GestureAnswer, GestureLedger, GrantRecord, McpCallRecord, McpJournal } from '../domain/ports';

/** What a served tool is given: the access, the person as read for this call, the creator it is confined to. */
export interface ToolContext {
  readonly grant: GrantRecord;
  readonly actor: ActorView;
  readonly creatorId: string | null;
  readonly requestId: string;
}

/**
 * A tool of the catalogue as served: its input (Zod, strict), what it says to the agent, and what it does. It calls
 * only what a module exports by its `index.ts` (ADR 0026 § 1), never the base.
 */
export interface ServedTool {
  readonly description: string;
  readonly input: z.ZodType<Record<string, unknown>>;
  /** An object: it is the call's `structuredContent`, which MCP wants as one. */
  readonly output: z.ZodType<Record<string, unknown>>;
  run(context: ToolContext, input: Record<string, unknown>): Promise<unknown>;
  /**
   * The identifiers the call touches, for its line in the journal (ADR 0026 § 8): ids only, never a name or a text.
   * Read from its validated input; none for a tool on the access or the agency.
   */
  subject?(input: Record<string, unknown>): Readonly<Record<string, string>>;
}

/** A tool as `tools/list` gives it. */
interface ListedTool {
  readonly name: string;
  readonly description: string;
  readonly input: z.ZodType;
}

interface McpCall {
  readonly grant: GrantRecord;
  readonly actor: ActorView;
  readonly name: string;
  readonly args: unknown;
  readonly requestId: string;
  readonly ip: string;
}

type McpCallResult =
  | { readonly ok: true; readonly value: Record<string, unknown> }
  | { readonly ok: false; readonly refusal: McpCallRefusal };

export interface McpDispatcher {
  /** The served tools this access holds the capability of; the call still decides on everything else. */
  list(grant: GrantRecord, actor: ActorView): readonly ListedTool[];
  call(call: McpCall): Promise<McpCallResult>;
}

export interface DispatcherDeps {
  readonly journal: McpJournal;
  /** Spends one read of the access (ADR 0026 § 8); `false` once its minute is spent. */
  readonly spendRead: (grant: GrantRecord) => Promise<boolean>;
  /**
   * Spends one gesture of the access, counted apart from its reads: `limited` once its minute is spent, `burst` once
   * it made too many in a row, and it is then suspended.
   */
  readonly spendGesture: (grant: GrantRecord) => Promise<'ok' | 'limited' | 'burst'>;
  readonly gestures: GestureLedger;
  /** Stops the access for good after a burst (ADR 0026 § 8). */
  readonly suspend: (grant: GrantRecord, ip: string) => Promise<void>;
  /** The tools served so far, by name; a name of the catalogue not here is `tool_unknown`. */
  readonly tools: Readonly<Record<string, ServedTool>>;
}

/** The creator a call names, when its input has one; the rule (`decideCall`) decides whether it may. */
const namedCreatorOf = (input: Record<string, unknown>): string | undefined =>
  typeof input['creatorId'] === 'string' ? input['creatorId'] : undefined;

const holds = (grant: GrantRecord, capability: McpCapability | null): boolean =>
  capability === null || grant.capabilities.includes(capability);

/**
 * The dispatcher of the MCP server (ADR 0026 § 4 and § 8): a name of the catalogue that is served, arguments that
 * validate, the rule of access on the person as read for this call, the read limit of the access, then the tool. Every
 * call, refused or not, has its line in the journal before anything is given back: a call that cannot be written down
 * gives nothing.
 */
export function createDispatcher(deps: DispatcherDeps): McpDispatcher {
  const served = (name: string): { spec: McpToolSpec; tool: ServedTool } | undefined => {
    const spec = toolNamed(name);
    const tool = spec === undefined ? undefined : deps.tools[spec.name];
    return spec === undefined || tool === undefined ? undefined : { spec, tool };
  };

  /**
   * A gesture under its key: run once, its answer kept before it is given. What a module refuses is an answer too; a
   * fault leaves the key without one, so nothing runs twice.
   */
  const runGesture = async (
    spec: McpToolSpec,
    tool: ServedTool,
    context: ToolContext,
    input: Record<string, unknown>,
  ): Promise<GestureAnswer & { readonly replayed: boolean }> => {
    if (!MCP_GESTURES.includes(spec.name)) throw new Error(`a gesture out of the closed list: ${spec.name}`);
    const { grant } = context;
    const { idempotencyKey, ...args } = input;
    const key = McpIdempotencyKeySchema.parse(idempotencyKey);
    const claim = await deps.gestures.claim({
      userId: grant.userId,
      grantId: grant.id,
      key,
      tool: spec.name,
      args,
    });
    if (claim.kind === 'reused') return { ok: false, refusal: 'idempotency_key_reused', replayed: false };
    if (claim.kind === 'unanswered') return { ok: false, refusal: 'outcome_unknown', replayed: false };
    if (claim.kind === 'answered') return { ...claim.answer, replayed: true };
    let answer: GestureAnswer;
    try {
      answer = { ok: true, result: McpGestureResultSchema.parse(await tool.run(context, input)) };
    } catch (error) {
      if (!(error instanceof McpReadRefused)) throw error;
      answer = { ok: false, refusal: error.refusal };
    }
    await deps.gestures.answer(grant.userId, grant.id, key, answer);
    return { ...answer, replayed: false };
  };

  return {
    list: (grant, actor) =>
      Object.entries(deps.tools).flatMap(([name, tool]) => {
        const spec = toolNamed(name);
        // An owner-only tool is the owner's, on an access of the agency, and an agency-only one is never listed on an
        // access bound to a creator: listed to no one `decideCall` would refuse.
        if (spec === undefined) return [];
        const listed =
          (spec.ownerOnly !== true || (grant.creatorId === null && actor.role === 'owner')) &&
          (spec.agencyOnly !== true || grant.creatorId === null);
        return listed && holds(grant, spec.capability)
          ? [{ name, description: tool.description, input: tool.input }]
          : [];
      }),

    async call(call) {
      const record = async (
        tool: string | null,
        outcome: McpCallRefusal | 'ok' | 'error',
        creatorId: string | null,
        subject: Readonly<Record<string, string>> = {},
        gesture?: McpCallRecord['gesture'],
      ) =>
        deps.journal.record({
          userId: call.grant.userId,
          grantId: call.grant.id,
          tool,
          outcome,
          creatorId,
          subject,
          ...(gesture !== undefined && { gesture }),
          requestId: call.requestId,
          ip: call.ip,
        });
      const refuse = async (
        tool: string | null,
        refusal: McpCallRefusal,
        creatorId: string | null = call.grant.creatorId,
      ): Promise<McpCallResult> => {
        await record(tool, refusal, creatorId);
        return { ok: false, refusal };
      };

      const found = served(call.name);
      if (found === undefined) return refuse(null, 'tool_unknown');
      const { spec, tool } = found;
      const input = tool.input.safeParse(call.args ?? {});
      if (!input.success) return refuse(spec.name, 'arguments_invalid');
      const decision = decideCall(spec, call.grant, call.actor, namedCreatorOf(input.data));
      if (!decision.ok) return refuse(spec.name, decision.refusal);
      const subject = tool.subject?.(input.data) ?? {};
      const context: ToolContext = {
        grant: call.grant,
        actor: call.actor,
        creatorId: decision.creatorId,
        requestId: call.requestId,
      };
      if (spec.kind === 'gesture') {
        const refuseGesture = async (refusal: McpCallRefusal): Promise<McpCallResult> => {
          await record(spec.name, refusal, decision.creatorId, subject);
          return { ok: false, refusal };
        };
        const spent = await deps.spendGesture(call.grant);
        if (spent === 'burst') {
          await deps.suspend(call.grant, call.ip);
          return refuseGesture('access_suspended');
        }
        if (spent === 'limited') return refuseGesture('rate_limited');
        let answer: Awaited<ReturnType<typeof runGesture>>;
        try {
          answer = await runGesture(spec, tool, context, input.data);
        } catch (error) {
          await record(spec.name, 'error', decision.creatorId, subject);
          throw error;
        }
        if (!answer.ok) return refuseGesture(answer.refusal);
        const { result, replayed } = answer;
        await record(spec.name, 'ok', decision.creatorId, subject, { ...result, replayed });
        return { ok: true, value: { ...result } };
      }
      if (!(await deps.spendRead(call.grant))) {
        await record(spec.name, 'rate_limited', decision.creatorId, subject);
        return { ok: false, refusal: 'rate_limited' };
      }

      let value: Record<string, unknown>;
      try {
        value = tool.output.parse(await tool.run(context, input.data));
      } catch (error) {
        // The module read refused the person itself (its rule, read again in its transaction): a refusal, not a fault.
        if (error instanceof McpReadRefused) {
          await record(spec.name, error.refusal, decision.creatorId, subject);
          return { ok: false, refusal: error.refusal };
        }
        await record(spec.name, 'error', decision.creatorId, subject);
        throw error;
      }
      await record(spec.name, 'ok', decision.creatorId, subject);
      return { ok: true, value };
    },
  };
}

/** `whoami` (ADR 0026 § 5): the access itself, no capability needed. */
export const whoami: ServedTool = {
  description:
    'L’accès avec lequel tu appelles : son nom, sa créatrice (aucune pour un accès d’agence), ses capacités, son expiration, et la version du catalogue.',
  input: z.strictObject({}),
  output: McpWhoamiSchema,
  run: ({ grant }): Promise<McpWhoami> =>
    Promise.resolve({
      grantId: grant.id,
      label: grant.label,
      creatorId: grant.creatorId,
      capabilities: [...grant.capabilities],
      expiresAt: grant.expiresAt.toISOString(),
      catalogueVersion: MCP_CATALOGUE_VERSION,
    }),
};
