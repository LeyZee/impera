import { DomainError, UserIdSchema, type CreatorId } from '@impera/contracts';

import { resolveActor } from '../auth';
import type { AiUsageModule } from '../modules/ai-usage';
import type { ConnectorsModule } from '../modules/connectors';
import type { ContentDropsModule } from '../modules/content-drops';
import type { ConversationsModule } from '../modules/conversations';
import type { CreatorTasksModule } from '../modules/creator-tasks';
import type { FansModule } from '../modules/fans';
import {
  createMcpModule,
  McpReadRefused,
  type ActorView,
  type FanSimRunnerPort,
  type McpModule,
} from '../modules/mcp';
import type { PayrollModule } from '../modules/payroll';
import type { PersonaModule } from '../modules/persona';
import type { SchedulingModule, ShiftCreators } from '../modules/scheduling';
import type { ScriptsModule } from '../modules/scripts';
import type { SupervisionModule } from '../modules/supervision';

import { gesturePort } from './mcp-gestures';
import type { Routes, Shared } from './shared';

export interface WiredMcp {
  readonly module: McpModule;
  readonly routes: readonly Routes[];
}

/**
 * The person an access acts for, as `resolveActor` reads a session (ADR 0026 § 4): the creators he reads now are all
 * for the owner, his own for a creator, his for an active manager, those his shift opens for a member in `self`
 * (ADR 0025), never more.
 */
async function actorOf(
  shared: Shared,
  shiftCreators: ShiftCreators,
  userId: string,
): Promise<ActorView | null> {
  const resolved = await resolveActor(shared.db, shiftCreators, userId);
  if (resolved === null) return null;
  const { user, membership, secondFactorEnabled } = resolved;
  const readableCreatorIds =
    user.role === 'owner'
      ? 'all'
      : user.role === 'operator' && membership.teamScope === 'self'
        ? user.shiftCreatorIds
        : user.creatorIds;
  return { role: user.role, teamScope: membership.teamScope, secondFactorEnabled, readableCreatorIds };
}

/**
 * A connectors' or pay's read that refused the person in its own transaction becomes a refusal of the call
 * (`McpReadRefused`), written down as such; anything else stays an error.
 */
export async function refusedAsMcp<T>(read: () => Promise<T>): Promise<T> {
  try {
    return await read();
  } catch (error) {
    if (error instanceof DomainError && error.code === 'connector_reads_forbidden')
      throw new McpReadRefused('creator_forbidden');
    if (
      error instanceof DomainError &&
      (error.code === 'sales_feed_team_forbidden' || error.code === 'role_forbidden')
    )
      throw new McpReadRefused('role_forbidden');
    throw error;
  }
}

/** The conversations' reader for a call `decideCall` already confined to this creator, with the person's rights of now. */
const confinedTo = (userId: string, creatorId: CreatorId) => ({
  userId: UserIdSchema.parse(userId),
  wholeCreators: [creatorId],
  shiftCreators: [],
  routedCreators: [],
});

/** The MCP server (ADR 0026, 0105): the owner's agent accesses, and `POST /v1/mcp`; its gestures behind `MCP_GESTURES`. */
export function wireMcp(
  shared: Shared,
  shiftCreators: ShiftCreators,
  persona: Pick<PersonaModule, 'creators'>,
  fans: Pick<FansModule, 'getFan' | 'activeFacts' | 'flags' | 'card' | 'brakeFlag'>,
  content: {
    readonly drops: Pick<ContentDropsModule, 'reads'>;
    readonly scripts: Pick<ScriptsModule, 'reads'>;
  },
  scheduling: Pick<SchedulingModule, 'reads'>,
  aiUsage: Pick<AiUsageModule, 'read'>,
  connectors: Pick<ConnectorsModule, 'reads'>,
  payroll: Pick<PayrollModule, 'reads'>,
  supervision: Pick<SupervisionModule, 'reads'>,
  /** The playground's simulated fans (`playground.fanSim`); `null` without a playground (ADR 0172, 10/12/2026). */
  fanSim: FanSimRunnerPort | null,
  conversations: Pick<ConversationsModule, 'reads' | 'rejectDraft' | 'handOff' | 'setMode' | 'setAgentMode'>,
  creatorTasks: Pick<CreatorTasksModule, 'suggestByAgent'>,
): WiredMcp {
  const module = createMcpModule({
    db: shared.db,
    adminDb: shared.adminDb,
    actorOf: (userId) => actorOf(shared, shiftCreators, userId),
    // Only what the tools read: never a write of either module.
    creators: { unarchived: (ids) => persona.creators.unarchived(ids) },
    fans: {
      getFan: (creatorId, fanId) => fans.getFan(creatorId, fanId),
      activeFacts: (creatorId, fanId) => fans.activeFacts(creatorId, fanId),
      flags: (creatorId, fanId) => fans.flags(creatorId, fanId),
      card: (creatorId, fanId) => fans.card(creatorId, fanId),
    },
    content: {
      drops: (creatorId, reader, page) => content.drops.reads.drops(creatorId, reader, page),
      scripts: (creatorId, reader) => content.drops.reads.scripts(creatorId, reader),
      scriptSteps: (creatorId, reader, dropId) => content.drops.reads.scriptSteps(creatorId, reader, dropId),
      queue: (creatorId, reader) => content.scripts.reads.queue(creatorId, reader),
    },
    shifts: {
      shifts: (reader, creators, range) =>
        scheduling.reads.shifts(
          { userId: UserIdSchema.parse(reader.userId), role: reader.role },
          creators,
          range,
        ),
      onShiftNow: (reader, creators, at) =>
        scheduling.reads.onShiftNow(
          { userId: UserIdSchema.parse(reader.userId), role: reader.role },
          creators,
          at,
        ),
    },
    aiUsage: { read: () => aiUsage.read() },
    stats: {
      agencyInsights: (reader, period, creatorId) =>
        supervision.reads.agencyInsights(reader, period, creatorId),
    },
    teamImport: {
      teamImport: (userId, platform) => refusedAsMcp(() => connectors.reads.teamImport(userId, platform)),
    },
    sales: {
      sales: (userId, creatorIds, range) =>
        refusedAsMcp(() => connectors.reads.sales(userId, creatorIds, range)),
      dailyStats: (userId, creatorIds, range) =>
        refusedAsMcp(() => connectors.reads.dailyStats(userId, creatorIds, range)),
    },
    payroll: {
      periodState: (reader, period) => refusedAsMcp(() => payroll.reads.periodState(reader, period)),
    },
    fanSim,
    conversations: {
      list: async (reader, creatorId, page) => {
        const { items, nextCursor } = await conversations.reads.list(
          confinedTo(reader.userId, creatorId),
          creatorId,
          { limit: page.limit, ...(page.after !== null && { cursor: page.after }) },
        );
        return { items, next: nextCursor };
      },
      openDrafts: async (reader, creatorId, conversationId) =>
        (
          await conversations.reads.get(
            confinedTo(reader.userId, creatorId),
            creatorId,
            conversationId,
            // Read whole, nothing is traced by the module: the call's own line in the journal is the trace.
            { ip: '' },
          )
        ).openDrafts,
    },
    gestures:
      shared.config.MCP_GESTURES === 'on'
        ? gesturePort({ conversations, fans, creatorTasks, now: () => new Date() })
        : null,
  });
  return {
    module,
    routes: [
      module.routes({ guard: shared.requireRole('owner'), recentLogin: shared.recentLogin }),
      module.transport(),
    ],
  };
}
