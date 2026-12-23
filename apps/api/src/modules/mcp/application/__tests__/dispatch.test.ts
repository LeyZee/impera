import {
  CreatorIdSchema,
  McpGestureResultSchema,
  McpGrantIdSchema,
  newId,
  UserIdSchema,
} from '@impera/contracts';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import type { ActorView } from '../../domain/access';
import { McpReadRefused } from '../../domain/errors';
import type { GestureAnswer, GrantRecord, McpCallRecord } from '../../domain/ports';
import { createDispatcher, whoami, type DispatcherDeps, type ServedTool } from '../dispatch';

const nora = newId(CreatorIdSchema);
const grant: GrantRecord = {
  id: newId(McpGrantIdSchema),
  userId: newId(UserIdSchema),
  creatorId: nora,
  label: 'Agent inventé',
  capabilities: ['read:status'],
  createdAt: new Date('2026-11-14T10:00:00.000Z'),
  expiresAt: new Date('2026-12-14T10:00:00.000Z'),
  lastUsedAt: null,
  revokedAt: null,
  suspendedAt: null,
};
const owner: ActorView = {
  role: 'owner',
  teamScope: 'owner',
  secondFactorEnabled: true,
  readableCreatorIds: 'all',
};

/** A tool of the catalogue that needs `read:status` and names its creator, served by a stub. */
const creatorGet: ServedTool = {
  description: 'stub',
  input: z.strictObject({ creatorId: z.string().optional() }),
  output: z.object({ creatorId: z.string().nullable() }),
  run: (context) => Promise.resolve({ creatorId: context.creatorId }),
};

/** The owner's alone (`ownerOnly` in the catalogue), served by a stub. */
const aiUsageGet: ServedTool = {
  description: 'stub',
  input: z.strictObject({}),
  output: z.object({}),
  run: () => Promise.resolve({}),
};

/** What a dispatcher that serves no gesture is given: any use of it is a fault. */
const noGesture: Pick<DispatcherDeps, 'spendGesture' | 'gestures' | 'suspend'> = {
  spendGesture: () => Promise.reject(new Error('no gesture here')),
  gestures: {
    claim: () => Promise.reject(new Error('no gesture here')),
    answer: () => Promise.reject(new Error('no gesture here')),
  },
  suspend: () => Promise.reject(new Error('no gesture here')),
};

const setup = (over: { spend?: boolean; journalFails?: boolean } = {}) => {
  const lines: McpCallRecord[] = [];
  const dispatcher = createDispatcher({
    ...noGesture,
    journal: {
      record: (entry) => {
        if (over.journalFails === true) return Promise.reject(new Error('journal down'));
        lines.push(entry);
        return Promise.resolve();
      },
    },
    spendRead: () => Promise.resolve(over.spend ?? true),
    tools: { whoami, creator_get: creatorGet, ai_usage_get: aiUsageGet },
  });
  const call = (name: string, args: unknown = {}, actor: ActorView = owner) =>
    dispatcher.call({ grant, actor, name, args, requestId: 'req-1', ip: '203.0.113.1' });
  return { dispatcher, lines, call };
};

describe('the dispatcher of the MCP server (ADR 0026 § 4 and § 8)', () => {
  it('calls a served tool confined to the access’s creator, and writes it down', async () => {
    const { call, lines } = setup();
    expect(await call('creator_get')).toEqual({ ok: true, value: { creatorId: nora } });
    expect(lines).toEqual([
      {
        userId: grant.userId,
        grantId: grant.id,
        tool: 'creator_get',
        outcome: 'ok',
        creatorId: nora,
        subject: {},
        requestId: 'req-1',
        ip: '203.0.113.1',
      },
    ]);
  });

  it('refuses, and writes down, a name not served, arguments it does not take, and what the rule refuses', async () => {
    const { call, lines } = setup();
    expect(await call('agent_status')).toEqual({ ok: false, refusal: 'tool_unknown' });
    expect(await call('draft_approve')).toEqual({ ok: false, refusal: 'tool_unknown' });
    expect(await call('creator_get', { creatorId: 1 })).toEqual({ ok: false, refusal: 'arguments_invalid' });
    expect(await call('creator_get', { creatorId: newId(CreatorIdSchema) })).toEqual({
      ok: false,
      refusal: 'creator_forbidden',
    });
    expect(await call('whoami', {}, { ...owner, secondFactorEnabled: false })).toEqual({
      ok: false,
      refusal: 'second_factor_required',
    });
    expect(lines.map((line) => [line.tool, line.outcome])).toEqual([
      [null, 'tool_unknown'],
      [null, 'tool_unknown'],
      ['creator_get', 'arguments_invalid'],
      ['creator_get', 'creator_forbidden'],
      ['whoami', 'second_factor_required'],
    ]);
  });

  it('writes down the identifiers a call touches, from its validated input, once the rule has let it through', async () => {
    const lines: McpCallRecord[] = [];
    const dispatcher = createDispatcher({
      ...noGesture,
      journal: { record: (entry) => Promise.resolve(void lines.push(entry)) },
      spendRead: () => Promise.resolve(true),
      tools: { creator_get: { ...creatorGet, subject: () => ({ fanId: 'fan-1' }) } },
    });
    const call = (args: unknown) =>
      dispatcher.call({
        grant,
        actor: owner,
        name: 'creator_get',
        args,
        requestId: 'req-1',
        ip: '203.0.113.1',
      });
    await call({});
    await call({ creatorId: newId(CreatorIdSchema) });
    expect(lines.map((line) => [line.outcome, line.subject])).toEqual([
      ['ok', { fanId: 'fan-1' }],
      ['creator_forbidden', {}],
    ]);
  });

  it('refuses a read past the access’s minute', async () => {
    const { call, lines } = setup({ spend: false });
    expect(await call('whoami')).toEqual({ ok: false, refusal: 'rate_limited' });
    expect(lines.at(-1)?.outcome).toBe('rate_limited');
  });

  it('answers a read the module refused to the person as a refusal, written down, never as an error', async () => {
    const lines: McpCallRecord[] = [];
    const refused: ServedTool = {
      ...creatorGet,
      run: () => Promise.reject(new McpReadRefused('creator_forbidden')),
    };
    const dispatcher = createDispatcher({
      ...noGesture,
      journal: {
        record: (entry) => {
          lines.push(entry);
          return Promise.resolve();
        },
      },
      spendRead: () => Promise.resolve(true),
      tools: { creator_get: refused },
    });
    expect(
      await dispatcher.call({
        grant,
        actor: owner,
        name: 'creator_get',
        args: {},
        requestId: 'req-1',
        ip: '203.0.113.1',
      }),
    ).toEqual({ ok: false, refusal: 'creator_forbidden' });
    expect(lines.map((line) => line.outcome)).toEqual(['creator_forbidden']);
  });

  it('gives nothing when the call cannot be written down', async () => {
    const { call } = setup({ journalFails: true });
    await expect(call('whoami')).rejects.toThrow('journal down');
  });

  it('lists the served tools whose capability the access holds', () => {
    const { dispatcher } = setup();
    expect(dispatcher.list(grant, owner).map((tool) => tool.name)).toEqual(['whoami', 'creator_get']);
    expect(
      dispatcher.list({ ...grant, capabilities: ['read:team'] }, owner).map((tool) => tool.name),
    ).toEqual(['whoami']);
  });

  it('lists an owner-only tool to the owner on an access of the agency, and to no one else', () => {
    const { dispatcher } = setup();
    const agency = { ...grant, creatorId: null };
    const manager: ActorView = {
      ...owner,
      role: 'operator',
      teamScope: 'agency',
      readableCreatorIds: [nora],
    };
    expect(dispatcher.list(agency, owner).map((tool) => tool.name)).toEqual([
      'whoami',
      'creator_get',
      'ai_usage_get',
    ]);
    expect(dispatcher.list(agency, manager).map((tool) => tool.name)).toEqual(['whoami', 'creator_get']);
    expect(dispatcher.list(grant, owner).map((tool) => tool.name)).toEqual(['whoami', 'creator_get']);
  });

  it('refuses an owner-only tool to a manager on an access of the agency', async () => {
    const { dispatcher, lines } = setup();
    const manager: ActorView = {
      ...owner,
      role: 'operator',
      teamScope: 'agency',
      readableCreatorIds: [nora],
    };
    expect(
      await dispatcher.call({
        grant: { ...grant, creatorId: null },
        actor: manager,
        name: 'ai_usage_get',
        args: {},
        requestId: 'req-1',
        ip: '203.0.113.1',
      }),
    ).toEqual({ ok: false, refusal: 'owner_only' });
    expect(lines.at(-1)?.outcome).toBe('owner_only');
  });
});

describe('a gesture through the dispatcher (ADR 0026 § 5 and § 8)', () => {
  const KEY = 'geste-0001';
  const writer: GrantRecord = { ...grant, capabilities: ['write:drafts'] };
  const done = { changed: true, before: { draft: 'pending' }, after: { draft: 'rejected' } };

  /** The ledger of `mcp_gestures`, in memory: what the base answers is proved by the integration test. */
  const setupGesture = (over: { spent?: 'ok' | 'limited' | 'burst'; run?: ServedTool['run'] } = {}) => {
    const lines: McpCallRecord[] = [];
    const kept = new Map<string, { args: string; answer: GestureAnswer | null }>();
    const suspended: string[] = [];
    let runs = 0;
    const dispatcher = createDispatcher({
      journal: { record: (entry) => Promise.resolve(void lines.push(entry)) },
      spendRead: () => Promise.reject(new Error('a gesture never spends a read')),
      spendGesture: () => Promise.resolve(over.spent ?? 'ok'),
      suspend: (one) => Promise.resolve(void suspended.push(one.id)),
      gestures: {
        claim: ({ key, args }) => {
          const found = kept.get(key);
          if (found === undefined) {
            kept.set(key, { args: JSON.stringify(args), answer: null });
            return Promise.resolve({ kind: 'new' });
          }
          if (found.args !== JSON.stringify(args)) return Promise.resolve({ kind: 'reused' });
          return Promise.resolve(
            found.answer === null ? { kind: 'unanswered' } : { kind: 'answered', answer: found.answer },
          );
        },
        answer: (_user, _grant, key, answer) => {
          kept.set(key, { args: kept.get(key)?.args ?? '', answer });
          return Promise.resolve();
        },
      },
      tools: {
        draft_reject: {
          description: 'stub',
          input: z.strictObject({ idempotencyKey: z.string(), draftId: z.string() }),
          output: McpGestureResultSchema,
          subject: (input) => ({ draftId: String(input['draftId']) }),
          run: (context, input) => {
            runs += 1;
            return over.run?.(context, input) ?? Promise.resolve(done);
          },
        },
      },
    });
    const call = (args: object = {}) =>
      dispatcher.call({
        grant: writer,
        actor: owner,
        name: 'draft_reject',
        args: { idempotencyKey: KEY, draftId: 'd1', ...args },
        requestId: 'req-1',
        ip: '203.0.113.1',
      });
    return { call, lines, suspended, runs: () => runs };
  };

  it('runs once for one key, gives the same answer again, and writes the state before and after', async () => {
    const { call, lines, runs } = setupGesture();
    expect(await call()).toEqual({ ok: true, value: done });
    expect(await call()).toEqual({ ok: true, value: done });
    expect(runs()).toBe(1);
    expect(lines.map((line) => [line.outcome, line.subject, line.gesture])).toEqual([
      ['ok', { draftId: 'd1' }, { ...done, replayed: false }],
      ['ok', { draftId: 'd1' }, { ...done, replayed: true }],
    ]);
  });

  it('refuses a key that names other arguments', async () => {
    const { call, runs } = setupGesture();
    await call();
    expect(await call({ draftId: 'd2' })).toEqual({ ok: false, refusal: 'idempotency_key_reused' });
    expect(runs()).toBe(1);
  });

  it('keeps a module’s refusal as the key’s answer', async () => {
    const { call, runs } = setupGesture({ run: () => Promise.reject(new McpReadRefused('conflict')) });
    expect(await call()).toEqual({ ok: false, refusal: 'conflict' });
    expect(await call()).toEqual({ ok: false, refusal: 'conflict' });
    expect(runs()).toBe(1);
  });

  it('never runs again a gesture cut halfway: its outcome is said unknown', async () => {
    const { call, lines, runs } = setupGesture({ run: () => Promise.reject(new Error('base coupée')) });
    await expect(call()).rejects.toThrow('base coupée');
    expect(await call()).toEqual({ ok: false, refusal: 'outcome_unknown' });
    expect(runs()).toBe(1);
    expect(lines.map((line) => line.outcome)).toEqual(['error', 'outcome_unknown']);
  });

  it('refuses past the minute without running, and suspends the access on a burst', async () => {
    const limited = setupGesture({ spent: 'limited' });
    expect(await limited.call()).toEqual({ ok: false, refusal: 'rate_limited' });
    expect([limited.runs(), limited.suspended]).toEqual([0, []]);
    const burst = setupGesture({ spent: 'burst' });
    expect(await burst.call()).toEqual({ ok: false, refusal: 'access_suspended' });
    expect([burst.runs(), burst.suspended]).toEqual([0, [writer.id]]);
    expect(burst.lines.map((line) => line.outcome)).toEqual(['access_suspended']);
  });
});
