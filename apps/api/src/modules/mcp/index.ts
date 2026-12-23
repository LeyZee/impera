/** Public entry point of the `mcp` module (ADR 0026, amended by ADR 0105). Other files import this one only. */
import type { Database } from '@impera/db';
import type { preValidationAsyncHookHandler } from 'fastify';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';

import { contentTools } from './application/content-tools';
import { conversationTools } from './application/conversation-tools';
import { createDispatcher, whoami } from './application/dispatch';
import { fanSimTools } from './application/fan-sim-tools';
import { gestureTools } from './application/gesture-tools';
import { createGrants } from './application/grants';
import { payrollTools } from './application/payroll-tools';
import { creatorTools, fanTools } from './application/read-tools';
import { salesTools } from './application/sales-tools';
import { statusTools } from './application/status-tools';
import { teamTools } from './application/team-tools';
import type { ActorView } from './domain/access';
import type {
  AiUsageReader,
  ContentReads,
  ConversationReader,
  CreatorReader,
  FanReader,
  FanSimRunnerPort,
  GesturePort,
  GrantRecord,
  PayrollReader,
  StatsReader,
  SalesReader,
  ShiftReader,
  TeamImportReader,
} from './domain/ports';
import { createDrizzleGestureLedger } from './infra/db/gesture-ledger';
import { createDrizzleGrantStore } from './infra/db/grant-store';
import { createDrizzleJournal } from './infra/db/journal';
import { createMcpRoutes } from './infra/http/routes';
import { createMcpTransport } from './infra/http/transport';
import { hashOfToken, mintToken } from './infra/token';

export interface McpModule {
  readonly name: 'mcp';
  /** `routes({ guard, recentLogin })`, mounted under `/v1`: `/settings/mcp-grants`. */
  routes(options: {
    readonly guard: preValidationAsyncHookHandler;
    readonly recentLogin: preValidationAsyncHookHandler;
  }): FastifyPluginAsyncZod;
  /**
   * `transport()`, mounted under `/v1`: `POST /mcp`, the MCP server itself (ADR 0026 § 2), its own door (a token,
   * never the CRM's session), its own rule of `Origin`.
   */
  transport(): FastifyPluginAsyncZod;
  /** The live access a token names, its last use stamped; `null` otherwise. */
  grantOfToken(token: string): Promise<GrantRecord | null>;
}

export type { ActorView } from './domain/access';
/** @public What the wiring throws when another module's read refuses the person: a refusal, never an internal error. */
export { McpReadRefused } from './domain/errors';
export type { FanSimRunnerPort, GesturePort } from './domain/ports';

export interface McpDeps {
  /** Application role: the owner's accesses under his policies. */
  readonly db: Database;
  /** Service role (ADR 0087): reads the access of a token, writes nothing. */
  readonly adminDb: Database;
  /**
   * The person an access acts for, read at every call by the same function as a session (`resolveActor`, ADR 0026
   * § 4): the module computes no right of its own. `null` for an account gone, a member who left.
   */
  readonly actorOf: (userId: string) => Promise<ActorView | null>;
  /** The persona module's directory (`persona.creators`), for `creators_list` and `creator_get`. */
  readonly creators: CreatorReader;
  /** The fans module's reads (`getFan`, `activeFacts`, `flags`, `card`), for `fan_get` and `fan_card_get`. */
  readonly fans: FanReader;
  /** Her drops and scripts (`content-drops`, `scripts`), for `drops_list`, `scripts_list` and `script_steps_get`. */
  readonly content: ContentReads;
  /** The planning (`scheduling.reads.shifts`, `reads.onShiftNow`), for `shifts_list` and `on_shift_now`. */
  readonly shifts: ShiftReader;
  /** The team imported from a platform (`connectors.reads.teamImport`), for `team_import_list`. */
  readonly teamImport: TeamImportReader;
  /** A creator's sales (`connectors.reads.sales`), for `sales_list`: never a share, summed over sellers here. */
  readonly sales: SalesReader;
  /** A pay period's state (`payroll.reads.periodState`), for `commission_statements_list`: never an amount of a member. */
  readonly payroll: PayrollReader;
  /** The AI spend (`ai-usage`), for `ai_usage_get`, the owner's alone. */
  readonly aiUsage: AiUsageReader;
  /** The agency's figures (`supervision.reads.agencyInsights`), for `stats_get`: never a share nor a seller. */
  readonly stats: StatsReader;
  /** The simulated fans on the server (`playground.fanSim`), for `fan_sim_*`; `null` where there is no playground. */
  readonly fanSim: FanSimRunnerPort | null;
  /** The conversations' reads (`conversations.reads`), for `conversations_list` and `drafts_pending`. */
  readonly conversations: ConversationReader;
  /** The gestures, each its module's own command; `null` while the switch `MCP_GESTURES` is off: none is served. */
  readonly gestures: GesturePort | null;
}

export function createMcpModule(deps: McpDeps): McpModule {
  const store = createDrizzleGrantStore(deps.db, deps.adminDb);
  const grants = createGrants({
    store,
    mint: mintToken,
    hashOf: hashOfToken,
    now: () => new Date(),
    gesturesOpen: deps.gestures !== null,
  });
  const journal = createDrizzleJournal(deps.db);
  const gestures = createDrizzleGestureLedger(deps.db);
  return {
    name: 'mcp',
    routes: (options) => createMcpRoutes(grants, options),
    transport: () =>
      createMcpTransport({
        grantOfToken: (token) => grants.grantOfToken(token),
        actorOf: deps.actorOf,
        dispatcher: (spend) =>
          createDispatcher({
            journal,
            ...spend,
            gestures,
            suspend: async (grant, ip) => {
              if (grant.creatorId === null) throw new Error('a gesture of an access without a creator');
              await store.suspend({ userId: grant.userId, ip }, grant.id, grant.creatorId);
            },
            tools: {
              whoami,
              ...creatorTools(deps.creators),
              ...fanTools(deps.fans),
              ...contentTools(deps.content),
              ...teamTools(deps.shifts, deps.teamImport),
              ...statusTools(deps.aiUsage, deps.stats),
              ...salesTools(deps.sales, deps.creators),
              ...payrollTools(deps.payroll),
              ...fanSimTools(deps.fanSim),
              ...conversationTools(deps.conversations),
              ...(deps.gestures === null ? {} : gestureTools(deps.gestures)),
            },
          }),
        allowedOrigins: [],
      }),
    grantOfToken: (token) => grants.grantOfToken(token),
  };
}
