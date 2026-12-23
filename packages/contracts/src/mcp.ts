import { z } from 'zod';

import { AgencyPeriodSchema, AgencySaleKindSchema } from './agency-insights';
import { AiUsageCapStateSchema } from './ai-usage';
import { DropCategorySchema, DropStateSchema } from './content-drops';
import {
  CreatorTaskCategorySchema,
  CreatorTaskPurposeSchema,
  CreatorTaskTitleSchema,
  PlannedWhenSchema,
} from './creator-tasks';
import {
  ConversationModeSchema,
  ConversationStateSchema,
  FactCategorySchema,
  PlatformSchema,
  StoredFactKindSchema,
} from './enums';
import { refusalBodySchema } from './errors';
import { FanCardFieldSchema, FanCardSourceSchema } from './fan-card';
import { FanFlagsSchema, SPENDING_LIMIT_MAX_MINOR } from './fans';
import {
  ContentDropIdSchema,
  ContentRequestIdSchema,
  ConversationIdSchema,
  CreatorIdSchema,
  DraftIdSchema,
  FanIdSchema,
  McpGrantIdSchema,
  PlatformAccountIdSchema,
  ShiftIdSchema,
  TeamMemberIdSchema,
} from './ids';
import { CurrencySchema } from './money';
import { PayPeriodSchema } from './pay-periods';
import { CommissionStatementStatusSchema, PAYOUT_DELAY_MAX_BUSINESS_DAYS } from './payroll';
import { TimezoneSchema } from './persona';
import { RejectReasonSchema } from './playground';
import { SaleTypeSchema } from './sales-feed';
import { PLANNING_MAX_DAYS } from './scheduling';
import {
  ScriptMomentSchema,
  ScriptStageAccessSchema,
  ScriptStructureIdSchema,
  ScriptVariantLetterSchema,
} from './scripts';

/**
 * The MCP server (ADR 0026, amended by ADR 0105): what an agent access may be granted. A closed list in code; the
 * screen never ticks one by default.
 */
export const MCP_CAPABILITIES = [
  'read:status',
  'read:conversations',
  'read:conversation_content',
  'read:fans',
  'read:team',
  'read:payroll',
  'read:sales',
  'read:media',
  'read:script_content',
  /** Only refuses a pending draft with a bounded reason (`draft_reject`, ADR 0026 § 4): never writes, edits nor approves one. */
  'write:drafts',
  'write:brakes',
  'write:tasks',
  'write:drops',
  'prepare:team',
  /**
   * Runs a simulated fan against her active persona on the server (`fan_sim_start`, `fan_sim_get`; ADR 0172, avenant du
   * 10/12/2026): spends the agency's AI, under the reserve Charles keeps for her real fans. The owner's alone.
   */
  'run:fan_sim',
] as const;
export const McpCapabilitySchema = z.enum(MCP_CAPABILITIES);
export type McpCapability = z.infer<typeof McpCapabilitySchema>;

/**
 * Capabilities ticked only on an access in the owner's own name (ADR 0105 § 2.5 and § 4): the agency's method, and the
 * gestures that touch the team or the money, never go through a manager's or a creator's agent.
 */
export const MCP_OWNER_ONLY_CAPABILITIES: readonly McpCapability[] = [
  'read:script_content',
  'prepare:team',
  'run:fan_sim',
];

/**
 * The gestures served today (ADR 0026 § 5): two brakes, and a task proposed to a creator. `write:drops` and
 * `prepare:team` have no tool yet, so no access is created with them.
 */
export const MCP_GESTURE_CAPABILITIES = [
  'write:drafts',
  'write:brakes',
  'write:tasks',
] as const satisfies readonly McpCapability[];

/** The gestures that only slow down: the ones an access that reads the fans' words may hold too. */
export const MCP_BRAKE_CAPABILITIES: readonly McpCapability[] = ['write:drafts', 'write:brakes'];

/** Everything that is not a read: what the switch « gestures » closes. */
export const MCP_WRITING_CAPABILITIES: readonly McpCapability[] = [
  ...MCP_GESTURE_CAPABILITIES,
  'write:drops',
  'prepare:team',
];

/** The reads that bring back words a fan chose: his messages, his card, his name in a list. */
export const MCP_FAN_TEXT_CAPABILITIES: readonly McpCapability[] = [
  'read:conversations',
  'read:conversation_content',
  'read:fans',
];

/**
 * Whether these capabilities put a fan's words and a gesture that is not a brake on one access (Sécurité, 23/12/2026):
 * what a fan writes could then steer the gesture. Refused when an access is created and again at every call.
 */
export function mixesFanTextAndGestures(capabilities: readonly McpCapability[]): boolean {
  return (
    capabilities.some((one) => MCP_FAN_TEXT_CAPABILITIES.includes(one)) &&
    capabilities.some(
      (one) => MCP_WRITING_CAPABILITIES.includes(one) && !MCP_BRAKE_CAPABILITIES.includes(one),
    )
  );
}

/**
 * Where an MCP tool's text came from a fan, or from what he wrote (ADR 0026 § 6): data, never an instruction. His card
 * (ADR 0085) is filled from his own words, and his name or handle in a list is his own choice.
 */
export const McpUntrustedKindSchema = z.enum([
  'fan_message',
  'fan_fact',
  'fan_summary',
  'fan_card',
  'fan_name',
  'draft',
  /** What a creator wrote with a drop of hers. */
  'creator_sentence',
  /** A script's words, written by the agency in the owner's workshop: free text all the same. */
  'script_text',
  /** A simulated fan's run (`fan_sim_get`): her words and an invented fan's, both written by models. */
  'simulated_conversation',
]);
export type McpUntrustedKind = z.infer<typeof McpUntrustedKindSchema>;

export const McpUntrustedSchema = z.object({ kind: McpUntrustedKindSchema, text: z.string() });
export type McpUntrusted = z.infer<typeof McpUntrustedSchema>;

/**
 * An agent's token (ADR 0026 § 3, ADR 0105 § 1): a prefix that gitleaks knows (`.gitleaks.toml`), then 256 random bits
 * in base64url. Shown once at its creation, kept as its SHA-256 only, read from `Authorization: Bearer` only.
 */
export const MCP_TOKEN_PREFIX = 'impmcp_';
export const McpTokenSchema = z.string().regex(/^impmcp_[A-Za-z0-9_-]{43}$/);
export type McpToken = z.infer<typeof McpTokenSchema>;

/** An access lives 90 days at most (ADR 0026 § 3); renewing it is making a new one. */
export const MCP_GRANT_MAX_DAYS = 90;

/** The agent's name, as the owner gives it (« Claude Code du PC »). */
export const McpGrantLabelSchema = z.string().trim().min(1).max(40);

/** An agent access as the screen shows it: never its token nor its fingerprint. */
export const McpGrantSchema = z.strictObject({
  id: McpGrantIdSchema,
  label: z.string(),
  /** The creator the access is bound to, `null` for the agency's tools only. */
  creatorId: CreatorIdSchema.nullable(),
  capabilities: z.array(McpCapabilitySchema),
  createdAt: z.iso.datetime(),
  expiresAt: z.iso.datetime(),
  lastUsedAt: z.iso.datetime().nullable(),
  revokedAt: z.iso.datetime().nullable(),
  /** Stopped by the server after a burst of gestures; for good, like a revocation: a person makes a new access. */
  suspendedAt: z.iso.datetime().nullable(),
});
export type McpGrant = z.infer<typeof McpGrantSchema>;

/** `GET /v1/settings/mcp-grants`: the owner's accesses, the newest first, revoked and expired ones included. */
export const McpGrantListSchema = z.strictObject({
  items: z.array(McpGrantSchema),
  /** Whether the server serves the gestures (`MCP_GESTURES`): closed, the screen offers none. */
  gestures: z.boolean(),
});
export type McpGrantList = z.infer<typeof McpGrantListSchema>;

/** `POST /v1/settings/mcp-grants`: no capability is ever ticked by default, the screen sends what the owner ticked. */
export const CreateMcpGrantBodySchema = z.strictObject({
  label: McpGrantLabelSchema,
  creatorId: CreatorIdSchema.nullable(),
  capabilities: z.array(McpCapabilitySchema).max(MCP_CAPABILITIES.length),
  days: z.int().min(1).max(MCP_GRANT_MAX_DAYS),
});
export type CreateMcpGrantBody = z.infer<typeof CreateMcpGrantBodySchema>;

/** Its answer: the access and its token, once. */
export const McpGrantCreatedSchema = McpGrantSchema.extend({ token: McpTokenSchema });
export type McpGrantCreated = z.infer<typeof McpGrantCreatedSchema>;

/** Why an access is refused at its creation: the screen says it in French, by its kind. */
export const McpGrantRefusalKindSchema = z.enum([
  'capability_repeated',
  'owner_only',
  'role_forbidden',
  'fan_text_mixed',
  'gestures_closed',
]);
export type McpGrantRefusalKind = z.infer<typeof McpGrantRefusalKindSchema>;
export const MCP_GRANT_UNPROCESSABLE = 'mcp_grant_unprocessable';
export const McpGrantRefusalBodySchema = refusalBodySchema(McpGrantRefusalKindSchema);

/**
 * Why a call of a tool is refused (ADR 0026 § 4, ADR 0105 § 1), given back to the agent as is: it names a rule, never
 * a person, a creator or a datum. `tool_unknown`: a name outside the catalogue, or one not served yet.
 */
export const McpCallRefusalSchema = z.enum([
  'tool_unknown',
  'arguments_invalid',
  'second_factor_required',
  'capability_missing',
  'owner_only',
  'creator_required',
  'creator_forbidden',
  'role_forbidden',
  /** The access holds a fan's words and a gesture that is not a brake (`mixesFanTextAndGestures`). */
  'fan_text_mixed',
  'rate_limited',
  /** Too many gestures in a short time: the access is stopped for good, a person makes another. */
  'access_suspended',
  /** The draft, the conversation or the fan does not exist for this creator. */
  'not_found',
  /** What is asked no longer fits its state (a draft already decided, for instance). */
  'conflict',
  /** It would speed the agent up or loosen a limit: a person does that, in the CRM. */
  'would_accelerate',
  /** The same `idempotencyKey` with another tool or other arguments. */
  'idempotency_key_reused',
  /** The same gesture is running, or stopped halfway: read the state before asking again with a new key. */
  'outcome_unknown',
]);
export type McpCallRefusal = z.infer<typeof McpCallRefusalSchema>;

/** `whoami` (ADR 0026 § 5): the access the agent calls with, never its token, and the catalogue it is served. */
export const McpWhoamiSchema = z.strictObject({
  grantId: McpGrantIdSchema,
  label: z.string(),
  creatorId: CreatorIdSchema.nullable(),
  capabilities: z.array(McpCapabilitySchema),
  expiresAt: z.iso.datetime(),
  catalogueVersion: z.string(),
});
export type McpWhoami = z.infer<typeof McpWhoamiSchema>;

/** A creator as an agent reads her (ADR 0026 § 5): never her persona, her platforms or her photo. */
export const McpCreatorSchema = z.strictObject({
  id: CreatorIdSchema,
  displayName: z.string(),
  timezone: z.string(),
});
export type McpCreator = z.infer<typeof McpCreatorSchema>;

/** `creators_list`: the creators the call may read, archived ones left out (ADR 0071 § 2), ordered by name. */
export const McpCreatorListSchema = z.strictObject({ creators: z.array(McpCreatorSchema) });
export type McpCreatorList = z.infer<typeof McpCreatorListSchema>;

/** `creator_get`: the access's creator, `null` once she is archived. */
export const McpCreatorGetSchema = z.strictObject({ creator: McpCreatorSchema.nullable() });
export type McpCreatorGet = z.infer<typeof McpCreatorGetSchema>;

/** Untrusted text of one kind: what a tool gives back that a fan wrote, or that was read in what he wrote. */
const untrustedOf = <K extends McpUntrustedKind>(kind: K) =>
  z.strictObject({ kind: z.literal(kind), text: z.string() });

/** The input of a tool on one fan: his id, and the creator when the call names one (the access's otherwise). */
export const McpFanInputSchema = z.strictObject({
  fanId: FanIdSchema,
  creatorId: CreatorIdSchema.optional(),
});

/**
 * `fan_get` (ADR 0026 § 5, `read:fans`): his name and what she knows of him, in `untrusted` fields, his limits, when he
 * was first and last seen. Never his platform's id, a link or a media. `null` for a fan she does not have.
 */
export const McpFanGetSchema = z.strictObject({
  fan: z
    .strictObject({
      id: FanIdSchema,
      name: untrustedOf('fan_name'),
      firstSeenAt: z.iso.datetime(),
      lastSeenAt: z.iso.datetime(),
      flags: FanFlagsSchema,
      facts: z.array(
        z.strictObject({
          category: FactCategorySchema,
          /** Written from what he said: free text, like the value. */
          key: untrustedOf('fan_fact'),
          kind: StoredFactKindSchema,
          observedAt: z.iso.datetime(),
          value: untrustedOf('fan_fact'),
        }),
      ),
    })
    .nullable(),
});
export type McpFanGet = z.infer<typeof McpFanGetSchema>;

const McpCardValueSchema = z.strictObject({
  items: z.array(untrustedOf('fan_card')),
  source: FanCardSourceSchema,
  observedAt: z.iso.datetime(),
  /** The chatter who noted it (ADR 0085 § 5, ADR 0105 § 4); `null` for what the AI read. */
  notedByName: z.string().nullable(),
});

/**
 * `fan_card_get` (ADR 0085, ADR 0105 § 4, `read:fans`): his card as the AI filled it, each value in `untrusted` fields,
 * and how many values wait « à vérifier ». Never the message a value was read in.
 */
export const McpFanCardGetSchema = z.strictObject({
  card: z
    .strictObject({
      fields: z.array(
        z.strictObject({
          field: FanCardFieldSchema,
          current: McpCardValueSchema.nullable(),
          toCheck: z.number().int().nonnegative(),
        }),
      ),
      others: z.array(
        z.strictObject({
          /** Written from what he said: free text, like the value. */
          key: untrustedOf('fan_card'),
          value: untrustedOf('fan_card'),
          source: FanCardSourceSchema,
          observedAt: z.iso.datetime(),
        }),
      ),
    })
    .nullable(),
});
export type McpFanCardGet = z.infer<typeof McpFanCardGetSchema>;

/** The input of a tool on one creator's content: the creator when the call names one (the access's otherwise). */
export const McpCreatorInputSchema = z.strictObject({ creatorId: CreatorIdSchema.optional() });

/** `drops_list`'s input: a page of 50 at most, after the last drop of the page before. */
export const McpDropsInputSchema = z.strictObject({
  creatorId: CreatorIdSchema.optional(),
  after: ContentDropIdSchema.optional(),
  limit: z.number().int().min(1).max(50).optional(),
});

/**
 * `drops_list` (ADR 0105 § 4, `read:media`): her drops, newest first, what they are and where they stand, how many
 * files of each kind. Her sentence in an `untrusted` field; never a medium, its key nor its address.
 */
export const McpDropsListSchema = z.strictObject({
  drops: z.array(
    z.strictObject({
      id: ContentDropIdSchema,
      category: DropCategorySchema,
      state: DropStateSchema,
      sentence: untrustedOf('creator_sentence').nullable(),
      requestId: ContentRequestIdSchema.nullable(),
      scriptNumber: z.number().int().nonnegative().nullable(),
      files: z.strictObject({
        image: z.number().int().nonnegative(),
        video: z.number().int().nonnegative(),
        audio: z.number().int().nonnegative(),
      }),
      createdAt: z.iso.datetime(),
    }),
  ),
  /** The `after` of the next page; `null` on the last. */
  next: ContentDropIdSchema.nullable(),
});
export type McpDropsList = z.infer<typeof McpDropsListSchema>;

const McpScriptSizeShape = {
  moment: ScriptMomentSchema,
  stages: z.number().int().nonnegative(),
  bridges: z.number().int().nonnegative(),
};

/**
 * `scripts_list` (ADR 0105 § 4, `read:media`): her scripts asked and dropped, newest first, then the structures her
 * queue holds, in order. Names in `untrusted` fields; never a step's text (`script_steps_get`), never a price.
 */
export const McpScriptsListSchema = z.strictObject({
  scripts: z.array(
    z.strictObject({
      dropId: ContentDropIdSchema,
      number: z.number().int().nonnegative().nullable(),
      name: untrustedOf('script_text').nullable(),
      moment: ScriptMomentSchema.nullable(),
      stages: z.number().int().nonnegative(),
      bridges: z.number().int().nonnegative(),
      state: DropStateSchema,
      dueOn: z.iso.date(),
      exportedAt: z.iso.datetime().nullable(),
      createdAt: z.iso.datetime(),
    }),
  ),
  /** `null` when the reader may not read her queue. */
  queue: z
    .array(
      z.strictObject({
        structureId: ScriptStructureIdSchema,
        name: untrustedOf('script_text'),
        ...McpScriptSizeShape,
      }),
    )
    .nullable(),
});
export type McpScriptsList = z.infer<typeof McpScriptsListSchema>;

/** `script_steps_get`'s input: a script drop of hers. */
export const McpScriptStepsInputSchema = z.strictObject({
  dropId: ContentDropIdSchema,
  creatorId: CreatorIdSchema.optional(),
});

const scriptText = untrustedOf('script_text');

/** A frame to fill: its kind, whether it may be left out, its lengths; its hint in an `untrusted` field. */
const McpMediaSlotSchema = z.strictObject({
  kind: z.enum(['image', 'video', 'audio']),
  optional: z.boolean(),
  hint: scriptText.nullable(),
  minSeconds: z.number().int().positive().nullable(),
  maxSeconds: z.number().int().positive().nullable(),
});

/**
 * `script_steps_get` (ADR 0105 § 4, `read:script_content`, ticked on the owner's access only): the steps of a script of
 * hers, its frozen version. Every word in an `untrusted` field; offered or paid, never a price. `null` for a drop that
 * is not a script of hers.
 */
export const McpScriptStepsGetSchema = z.strictObject({
  script: z
    .strictObject({
      dropId: ContentDropIdSchema,
      name: scriptText,
      moment: ScriptMomentSchema,
      segments: z.array(
        z.discriminatedUnion('kind', [
          z.strictObject({
            kind: z.literal('stage'),
            key: scriptText,
            name: scriptText,
            intention: scriptText,
            access: ScriptStageAccessSchema,
            mood: scriptText.nullable(),
            outfit: scriptText.nullable(),
            place: scriptText.nullable(),
            mediaSlots: z.array(McpMediaSlotSchema),
            variants: z.array(z.strictObject({ letter: ScriptVariantLetterSchema, hint: scriptText })),
          }),
          z.strictObject({
            kind: z.literal('bridge'),
            key: scriptText,
            from: scriptText,
            to: scriptText,
            teaser: scriptText,
            mediaSlots: z.array(McpMediaSlotSchema),
          }),
        ]),
      ),
    })
    .nullable(),
});
export type McpScriptStepsGet = z.infer<typeof McpScriptStepsGetSchema>;

/**
 * `on_shift_now` (ADR 0026 § 5, `read:team`): who is on shift now on the creators the access reads, read as its person
 * (a manager, only what he plans). The member by id and name, the shift's end; never an account of a platform, a margin
 * nor a rate.
 */
export const McpOnShiftNowSchema = z.strictObject({
  onShift: z.array(
    z.strictObject({
      shiftId: ShiftIdSchema,
      creatorId: CreatorIdSchema,
      memberId: TeamMemberIdSchema,
      memberName: z.string(),
      endsAt: z.iso.datetime(),
    }),
  ),
});
export type McpOnShiftNow = z.infer<typeof McpOnShiftNowSchema>;

/**
 * `shifts_list`'s input: the shifts that overlap [`from`, `to`), `PLANNING_MAX_DAYS` at most, as the planning reads
 * them; a range out of bounds is refused as invalid arguments before anything is read.
 */
export const McpShiftsInputSchema = z
  .strictObject({
    creatorId: CreatorIdSchema.optional(),
    from: z.iso.datetime({ offset: true }),
    to: z.iso.datetime({ offset: true }),
  })
  .refine(({ from, to }) => {
    const span = Date.parse(to) - Date.parse(from);
    return span > 0 && span <= PLANNING_MAX_DAYS * 24 * 60 * 60 * 1000;
  });

/**
 * `shifts_list` (ADR 0026 § 5, ADR 0105 § 4, `read:team`): the planning as the person reads it, when, for which
 * creator, who by name, stopped under way or not. Never a platform account, a template, a margin, a rate nor an amount.
 */
export const McpShiftsListSchema = z.strictObject({
  shifts: z.array(
    z.strictObject({
      shiftId: ShiftIdSchema,
      creatorId: CreatorIdSchema,
      memberId: TeamMemberIdSchema,
      /** `null` when the policies do not show the person that member. */
      memberName: z.string().nullable(),
      startsAt: z.iso.datetime(),
      endsAt: z.iso.datetime(),
      stopped: z.boolean(),
    }),
  ),
});
export type McpShiftsList = z.infer<typeof McpShiftsListSchema>;

/** `team_import_list`'s input: the platform whose team is read, Reveal when none is named. */
export const McpTeamImportInputSchema = z.strictObject({ platform: PlatformSchema.optional() });

/**
 * `team_import_list` (ADR 0076, ADR 0105 § 4, `read:team`, an access of the agency only): the chatter accounts of the
 * platform as the agency linked them, to a member by name or to the agent, removed by the platform or not, and the
 * counts of the last read. Never a platform account id, an amount nor a rate.
 */
export const McpTeamImportListSchema = z.strictObject({
  platform: PlatformSchema,
  accounts: z.array(
    z.strictObject({
      link: z.discriminatedUnion('kind', [
        z.strictObject({ kind: z.literal('member'), memberId: TeamMemberIdSchema, memberName: z.string() }),
        z.strictObject({ kind: z.literal('agent') }),
      ]),
      removed: z.boolean(),
    }),
  ),
  newCount: z.number().int().nonnegative(),
  removalCount: z.number().int().nonnegative(),
  abnormalRead: z.boolean(),
});
export type McpTeamImportList = z.infer<typeof McpTeamImportListSchema>;

const euros = z.number().nonnegative();

/**
 * `ai_usage_get` (ADR 0091, ADR 0105 § 4, the owner's alone): what the AI costs the agency, as the screen shows it.
 * Today against the daily cap, the last days, the month's pace, the last call. Never a provider's balance or key.
 */
export const McpAiUsageSchema = z.strictObject({
  readAt: z.iso.datetime({ offset: true }),
  today: z.strictObject({
    day: z.iso.date(),
    eur: euros,
    capEur: z.number().positive(),
    alertAtEur: z.number().positive(),
    state: AiUsageCapStateSchema,
    calls: z.number().int().nonnegative(),
    failed: z.number().int().nonnegative(),
  }),
  days: z.array(z.strictObject({ day: z.iso.date(), eur: euros, calls: z.number().int().nonnegative() })),
  pace: z.strictObject({
    perDayEur: euros.nullable(),
    perDayOver: z.number().int().min(0).max(7),
    monthEur: euros,
    monthForecastEur: euros.nullable(),
    month: z.string().regex(/^\d{4}-\d{2}$/u),
  }),
  lastCallAt: z.iso.datetime({ offset: true }).nullable(),
});
export type McpAiUsage = z.infer<typeof McpAiUsageSchema>;

/** The longest period `sales_list` reads, days both included: the connectors' own bound (a quarter and a few days). */
export const MCP_SALES_MAX_DAYS = 93;

const dayMs = (day: string): number => Date.parse(`${day}T00:00:00Z`);

/** `sales_list`'s input: days both included, `to` not before `from`, `MCP_SALES_MAX_DAYS` at most. */
export const McpSalesInputSchema = z
  .strictObject({ creatorId: CreatorIdSchema.optional(), from: z.iso.date(), to: z.iso.date() })
  .refine(({ from, to }) => {
    const span = (dayMs(to) - dayMs(from)) / 86_400_000 + 1;
    return span >= 1 && span <= MCP_SALES_MAX_DAYS;
  });

const cents = z.number().int();
const counted = z.number().int().nonnegative();

/**
 * `sales_list` (ADR 0073, ADR 0105 § 3 and § 4, `read:sales`; Charles's decision A of 14/11): each creator's sales as
 * the platform says them, summed over every seller and every account of hers, by day, platform, currency and kind.
 * Never a seller, a member, an amount per member, the agency's nor the creator's share: no rate can be read from it.
 */
export const McpSalesListSchema = z.strictObject({
  from: z.iso.date(),
  to: z.iso.date(),
  creators: z.array(
    z.strictObject({
      creatorId: CreatorIdSchema,
      rows: z.array(
        z.strictObject({
          day: z.iso.date(),
          platform: PlatformSchema,
          currency: CurrencySchema,
          saleType: SaleTypeSchema,
          sales: counted,
          refunds: counted,
          grossInclVatMinor: cents,
          grossExclVatMinor: cents,
          netMinor: cents,
        }),
      ),
      refundsWithoutSale: counted,
      /** How far each platform's register was read: a day not read is never a day without a sale. */
      readings: z.array(
        z.strictObject({
          platform: PlatformSchema,
          readAt: z.iso.datetime().nullable(),
          pausedUntil: z.iso.datetime().nullable(),
        }),
      ),
    }),
  ),
});
export type McpSalesList = z.infer<typeof McpSalesListSchema>;

/**
 * `platform_daily_stats_list` (ADR 0081, ADR 0105 § 4, `read:status`): each creator account's day as the platform
 * counted it, counters only, `null` while the platform has not computed one. No amount, no fan, no member.
 */
export const McpDailyStatsListSchema = z.strictObject({
  from: z.iso.date(),
  to: z.iso.date(),
  creators: z.array(
    z.strictObject({
      creatorId: CreatorIdSchema,
      days: z.array(
        z.strictObject({
          platform: PlatformSchema,
          /** Impera's id of the creator's account, never the platform's: two accounts on one platform stay apart. */
          platformAccountId: PlatformAccountIdSchema,
          day: z.iso.date(),
          newSubscribers: counted,
          unsubscribes: counted.nullable(),
          activeSubscribers: counted,
          renewals: counted.nullable(),
          ppvSent: counted.nullable(),
          ppvPurchased: counted,
          messagesSent: counted.nullable(),
          messagesReceived: counted.nullable(),
          readAt: z.iso.datetime(),
        }),
      ),
    }),
  ),
});
export type McpDailyStatsList = z.infer<typeof McpDailyStatsListSchema>;

/** `commission_statements_list`'s input: the period, by its first day (`2026-11-01` or `2026-11-16`). */
export const McpPayPeriodInputSchema = z.strictObject({ period: PayPeriodSchema });

/** Why pay could not compute the period, its own strict copy for the tool: each code with its fields only. */
const McpPayPeriodBlockSchema = z.discriminatedUnion('code', [
  z.strictObject({
    code: z.literal('commission_rate_missing_conflict'),
    memberIds: z.array(TeamMemberIdSchema),
    since: z.iso.datetime(),
  }),
  z.strictObject({
    code: z.literal('exchange_rate_missing_conflict'),
    currency: CurrencySchema.exclude(['EUR']),
    since: z.iso.datetime(),
  }),
]);

/**
 * `commission_statements_list` (ADR 0105 § 3 and § 4, `read:payroll`; Charles's decision A of 14/11): the state of a
 * period, never an amount of a member. Its window, when the team closed it, why pay could not compute it, the payout
 * delay the owner announced; for each statement the person may see, its member, status, revision and dates, whether
 * its transfer waits (without why) and whether it is late (`null` without a delay announced). The team's sums only for
 * a person who sees the whole team, else `null`; the total and the payable each `null` unless two statements at least
 * bring an amount to it. No net, commission, bonus, total nor payable of a member: neither a rate nor a member's pay
 * can be read from it.
 */
export const McpPayPeriodStateSchema = z.strictObject({
  period: PayPeriodSchema,
  window: z
    .strictObject({
      period: PayPeriodSchema,
      startsAt: z.iso.datetime(),
      endsAt: z.iso.datetime(),
      timeZone: TimezoneSchema,
    })
    .nullable(),
  closedAt: z.iso.datetime().nullable(),
  blocked: McpPayPeriodBlockSchema.nullable(),
  payoutDelayBusinessDays: z.number().int().min(1).max(PAYOUT_DELAY_MAX_BUSINESS_DAYS).nullable(),
  statements: z.array(
    z.strictObject({
      memberId: TeamMemberIdSchema,
      status: CommissionStatementStatusSchema,
      revision: z.number().int().min(1),
      computedAt: z.iso.datetime(),
      validatedAt: z.iso.datetime().nullable(),
      paidAt: z.iso.datetime().nullable(),
      payoutBlocked: z.boolean(),
      /** `null` while the owner announced no payout delay: not known. */
      payoutLate: z.boolean().nullable(),
    }),
  ),
  counts: z.strictObject({
    draft: counted,
    validated: counted,
    paid: counted,
    payoutBlocked: counted,
    payoutLate: counted.nullable(),
  }),
  team: z
    .strictObject({ statements: counted, totalMinor: cents.nullable(), payableMinor: cents.nullable() })
    .nullable(),
});
export type McpPayPeriodState = z.infer<typeof McpPayPeriodStateSchema>;

/** `stats_get`'s input: the period, today included (`day`, `week`, `month` or `quarter`: 1, 7, 30 or 90 days). */
export const McpStatsInputSchema = z.strictObject({ period: AgencyPeriodSchema });

/** The agency's figures of a period without the shares (ADR 0105 § 3): no rate can be read back from them. */
const McpStatsFiguresShape = {
  revenueMinor: cents,
  revenueExclVatMinor: cents,
  netMinor: cents,
  sales: counted,
  refunds: counted,
};
const McpStatsFiguresSchema = z.strictObject(McpStatsFiguresShape);
const McpStatsBreakdownShape = {
  revenueMinor: cents,
  byCreator: z.array(z.strictObject({ creatorId: CreatorIdSchema, revenueMinor: cents })),
  byKind: z.array(z.strictObject({ kind: AgencySaleKindSchema, revenueMinor: cents })),
};
const McpStatsSubscriberFiguresSchema = z.strictObject({
  activeAtEnd: counted.nullable(),
  activeBefore: counted.nullable(),
  newSubscribers: counted,
  unsubscribes: counted.nullable(),
  renewals: counted.nullable(),
  ppvSent: counted.nullable(),
  ppvPurchased: counted,
  messagesSent: counted.nullable(),
  messagesReceived: counted.nullable(),
  daysRead: counted,
  days: counted,
});

/**
 * `stats_get` (ADR 0026 § 5, ADR 0078, `read:status`, the agency's access): the agency's figures as the Dashboard's
 * « Agence » screen reads them, for the owner and an active manager (his list only), in a closed form. Never the
 * agency's nor a creator's share, never the VAT on the agency's transfers, never who sold (Charles's decision A,
 * 14/11: no amount of a member), never a fan. Each field is named here: a field the screen gains one day does not
 * leave by the MCP without a review.
 */
export const McpStatsSchema = z.strictObject({
  period: AgencyPeriodSchema,
  from: z.iso.date(),
  to: z.iso.date(),
  previousFrom: z.iso.date(),
  previousTo: z.iso.date(),
  creators: z.array(z.strictObject({ creatorId: CreatorIdSchema, name: z.string().min(1) })),
  totals: z.strictObject({ current: McpStatsFiguresSchema, previous: McpStatsFiguresSchema }),
  days: z.array(z.strictObject({ day: z.iso.date(), ...McpStatsBreakdownShape })),
  kinds: z.array(
    z.strictObject({
      kind: AgencySaleKindSchema,
      revenueMinor: cents,
      sales: counted,
      previousRevenueMinor: cents,
    }),
  ),
  byCreator: z.array(
    z.strictObject({ creatorId: CreatorIdSchema, ...McpStatsFiguresShape, previousRevenueMinor: cents }),
  ),
  /** Sales by ISO day of the week (Monday first) and hour, in `timeZone`: 7 rows of 24 sums in cents. */
  hours: z.array(z.array(cents).length(24)).length(7),
  /** For `day` only, its 24 hours; empty otherwise. */
  hourly: z.array(z.strictObject({ hour: z.number().int().min(0).max(23), ...McpStatsBreakdownShape })),
  fans: z.strictObject({
    paying: counted,
    previousPaying: counted,
    newPaying: counted,
    topTenShare: z.number().int().min(0).max(100).nullable(),
    averagePerPayingMinor: cents.nullable(),
  }),
  refundsWithoutSale: counted,
  timeZone: z.string().min(1),
  dollarsLeftOut: z.boolean(),
  subscribers: z
    .strictObject({
      current: McpStatsSubscriberFiguresSchema,
      previous: McpStatsSubscriberFiguresSchema,
      days: z.array(z.strictObject({ day: z.iso.date(), active: counted.nullable() })),
      readAt: z.iso.datetime(),
    })
    .nullable(),
});
export type McpStats = z.infer<typeof McpStatsSchema>;

/**
 * A simulated fan's run on the server (`fan_sim_start`, ADR 0172, avenant du 10/12/2026): the invented fan, the
 * catalogue and the rubric come as text from the owner's PC, are read with their schemas, kept in memory for the run and
 * never written. The body of a call stays under the transport's 64 KiB.
 */
export const FAN_SIM_TEXT_MAX = { fanSheet: 12_000, catalogue: 32_000, rubric: 12_000 } as const;
/** One run never spends more than this, whatever is asked (ADR 0172 § 11); the screen says it from here. */
export const FAN_SIM_MAX_CAP_EUR = 15;
/** Days a run may cover: a fortnight, the longest phase planned. */
export const FAN_SIM_MAX_DAYS = 14;

export const McpFanSimStartInputSchema = z.strictObject({
  /** The access's own creator; another is refused. */
  creatorId: CreatorIdSchema.optional(),
  /** The invented fan's sheet, YAML (`evals/fans/*.yaml`'s format). Never a real fan (Sécurité, 10/12). */
  fanSheet: z.string().min(1).max(FAN_SIM_TEXT_MAX.fanSheet),
  /** Her scripts for the run, YAML: method of the agency, kept in memory only. */
  catalogue: z.string().min(1).max(FAN_SIM_TEXT_MAX.catalogue),
  /** The judge's rubric (a prompt with its header); absent, the invented example. */
  rubric: z.string().min(1).max(FAN_SIM_TEXT_MAX.rubric).optional(),
  days: z.int().min(1).max(FAN_SIM_MAX_DAYS),
  /** The run's own cap, in euros, never above the code's. */
  capEur: z.number().positive().max(FAN_SIM_MAX_CAP_EUR),
  naturalForm: z.boolean().default(false),
  ageTwoLevels: z.boolean().default(false),
});
export type McpFanSimStartInput = z.infer<typeof McpFanSimStartInputSchema>;

export const McpFanSimRefusalSchema = z.enum([
  'fan_sim_off',
  'fan_sim_busy',
  'fan_sim_daily_limit',
  'fan_sim_reserve',
  'persona_missing',
  'sheet_invalid',
  'catalogue_invalid',
  'rubric_invalid',
  'unavailable',
]);

export const McpFanSimStartedSchema = z.strictObject({
  runId: z.uuid().nullable(),
  /** Why it did not start, `null` when it did. */
  refusal: McpFanSimRefusalSchema.nullable(),
});
export type McpFanSimStarted = z.infer<typeof McpFanSimStartedSchema>;

export const McpFanSimGetInputSchema = z.strictObject({
  creatorId: CreatorIdSchema.optional(),
  runId: z.uuid(),
});

export const McpFanSimRunSchema = z.strictObject({
  /** `null` for a run of another access, one forgotten after 24 hours, or none. */
  run: z
    .strictObject({
      runId: z.uuid(),
      fanId: z.string(),
      state: z.enum(['running', 'done', 'stopped']),
      startedAt: z.iso.datetime(),
      /** The simulated day it is at. */
      day: z.int().min(0),
      spentEur: z.number().min(0),
      stopReason: z
        .enum(['reserve_reached', 'run_cap_reached', 'budget_reached', 'worker_late', 'failed'])
        .nullable(),
      files: z
        .strictObject({
          conversation: McpUntrustedSchema,
          conversationWithJournal: McpUntrustedSchema,
          /** What the code measured, JSON written by the code. */
          measures: z.string(),
          judgment: McpUntrustedSchema.nullable(),
        })
        .nullable(),
    })
    .nullable(),
});
export type McpFanSimRun = z.infer<typeof McpFanSimRunSchema>;

/**
 * `conversations_list`'s input: a page of 50 at most, newest activity first, after the last page's `next`.
 */
export const McpConversationsInputSchema = z.strictObject({
  creatorId: CreatorIdSchema.optional(),
  after: z.string().min(1).max(500).optional(),
  limit: z.number().int().min(1).max(50).optional(),
});

/**
 * `conversations_list` (ADR 0026 § 5, `read:conversations`): where each conversation stands, never a word of it. The
 * fan's name in an `untrusted` field, his own choice.
 */
export const McpConversationsListSchema = z.strictObject({
  conversations: z.array(
    z.strictObject({
      id: ConversationIdSchema,
      fanId: FanIdSchema,
      fanName: untrustedOf('fan_name'),
      state: ConversationStateSchema,
      mode: ConversationModeSchema,
      unreadCount: z.number().int().nonnegative(),
      lastInboundAt: z.iso.datetime().nullable(),
      lastOutboundAt: z.iso.datetime().nullable(),
      /** A person holds it, whoever it is. */
      held: z.boolean(),
    }),
  ),
  next: z.string().nullable(),
});
export type McpConversationsList = z.infer<typeof McpConversationsListSchema>;

/** `drafts_pending`'s input: one conversation. */
export const McpDraftsInputSchema = z.strictObject({
  creatorId: CreatorIdSchema.optional(),
  conversationId: ConversationIdSchema,
});

/**
 * `drafts_pending` (ADR 0026 § 5, `read:conversation_content`): the drafts of a conversation still waiting for a
 * person, their bubbles in `untrusted` fields (they sometimes quote him). Never a script's step nor its price.
 */
export const McpDraftsPendingSchema = z.strictObject({
  drafts: z.array(
    z.strictObject({
      id: DraftIdSchema,
      createdAt: z.iso.datetime(),
      bubbles: z.array(untrustedOf('draft')),
    }),
  ),
});
export type McpDraftsPending = z.infer<typeof McpDraftsPendingSchema>;

/** What every gesture asks: the same key answers the same thing and does nothing twice (ADR 0026 § 5 and § 8). */
export const McpIdempotencyKeySchema = z.string().regex(/^[A-Za-z0-9_-]{8,80}$/);

const gestureOn = {
  creatorId: CreatorIdSchema.optional(),
  idempotencyKey: McpIdempotencyKeySchema,
};

/** A code or a number of the state before or after a gesture: never a text. */
const McpStateValueSchema = z.union([z.string().max(64), z.number(), z.boolean(), z.null()]);
export const McpStateSchema = z.record(z.string(), McpStateValueSchema);
export type McpState = z.infer<typeof McpStateSchema>;

/** What a gesture answers, and what the journal keeps of it: the state before and after, in codes. */
export const McpGestureResultSchema = z.strictObject({
  /** `false` when it was already so: nothing was written. */
  changed: z.boolean(),
  before: McpStateSchema,
  after: McpStateSchema,
});
export type McpGestureResult = z.infer<typeof McpGestureResultSchema>;

/** `draft_reject` (`write:drafts`): the reason from the closed list the workshop already uses, never free text. */
export const McpDraftRejectInputSchema = z.strictObject({
  ...gestureOn,
  conversationId: ConversationIdSchema,
  draftId: DraftIdSchema,
  reason: RejectReasonSchema,
});

/** Why an agent hands a conversation to a person: a closed list, its French sentence written by the server. */
export const McpHandoffReasonSchema = z.enum([
  'fan_unhappy',
  'question_unanswered',
  'answer_off',
  'needs_person',
]);
export type McpHandoffReason = z.infer<typeof McpHandoffReasonSchema>;

/** `conversation_handoff` (`write:brakes`): the conversation waits for whoever is on shift. */
export const McpHandoffInputSchema = z.strictObject({
  ...gestureOn,
  conversationId: ConversationIdSchema,
  reason: McpHandoffReasonSchema,
});

/**
 * `agent_set_mode` (`write:brakes`): `copilot` or `stop`, never `auto`; for the creator, or `copilot` for one
 * conversation, which has no stop of its own.
 */
export const McpSetModeInputSchema = z
  .strictObject({
    ...gestureOn,
    mode: z.enum(['copilot', 'stop']),
    conversationId: ConversationIdSchema.optional(),
  })
  .refine(({ mode, conversationId }) => conversationId === undefined || mode === 'copilot');

/** The limits an agent may set on a fan (ADR 0026 § 5): a person lifts them. */
export const MCP_FAN_FLAGS = ['salesFrozen', 'noExplicit', 'fragile', 'doNotContact'] as const;

/** `fan_flag_set` (`write:brakes`): a limit set, or a spending limit set or lowered. */
export const McpFanFlagInputSchema = z.discriminatedUnion('flag', [
  z.strictObject({ ...gestureOn, fanId: FanIdSchema, flag: z.enum(MCP_FAN_FLAGS) }),
  z.strictObject({
    ...gestureOn,
    fanId: FanIdSchema,
    flag: z.literal('spendingLimitMinor'),
    limitMinor: z.number().int().positive().max(SPENDING_LIMIT_MAX_MINOR),
  }),
]);

/**
 * `creator_task_create` (`write:tasks`): a task proposed to her, as the agency's « Proposer une tâche »; she accepts it
 * or not. No shoot: what she is asked to film stays with a person.
 */
export const McpTaskCreateInputSchema = z.strictObject({
  ...gestureOn,
  when: PlannedWhenSchema,
  category: CreatorTaskCategorySchema.exclude(['shoot']),
  title: CreatorTaskTitleSchema,
  purpose: CreatorTaskPurposeSchema.optional(),
});
