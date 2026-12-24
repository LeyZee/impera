import { newId, ShiftIdSchema, type ConversationId, type CreatorId } from '@impera/contracts';
import { eq, schema, sql } from '@impera/db';
import type { Browser } from 'playwright-core';

import { createOwner } from '../../auth';
import { createLogger } from '../../logger';
import { FakeConnector } from '../../modules/connectors';
import { startWorker, type WorkerHandle } from '../../worker-runner';

import { openBrowser } from './browser';
import { fixedComposer } from './composer';
import { testConfig } from './config';
import { serveDashboard, type DashboardSite } from './dashboard-site';
import { startPayrollTeam, type PayrollTeam } from './payroll-team';
import { activateDemoPersona } from './persona';
import { signIn } from './sign-in';

const HOUR = 3_600_000;
const MINUTE = 60_000;
const NO_LOG = { info: (): undefined => undefined, warn: (): undefined => undefined };

/** The four roles of the agency, each with the cookie of a session of theirs. */
export type Role = 'owner' | 'manager' | 'chatter' | 'creator';

export interface DashboardWorld {
  readonly team: PayrollTeam;
  readonly platform: FakeConnector;
  readonly browser: Browser;
  readonly cookies: Readonly<Record<Role, string>>;
  /** A fan writes to Anna and Lyah drafts (`FIXED_BUBBLES`): the draft waits for a person. */
  fanWrites(name: string, text: string): Promise<ConversationId>;
  close(): Promise<void>;
}

/**
 * The whole CRM as a person meets it: the pages built for production in a real browser, the real API on a port, its
 * worker, a real database, and an agency at work: Anna, her persona active, a manager, a chatter on his shift with a
 * report to file, fans who wrote. Only the platform and the models are fake. Everyone is invented (ADR 0010).
 */
export async function startDashboardWorld(superuserUrl: string): Promise<DashboardWorld> {
  const platform = new FakeConnector();
  const team = await startPayrollTeam(
    superuserUrl,
    { composer: fixedComposer, connectorRegistry: { reveal: () => platform } },
    {
      // A run opens in a minute what four people open in a day, all from one address.
      RATE_LIMIT_PER_MINUTE: '100000',
      // Notifications and Telegram are off without it, as they never are in production.
      CREDENTIALS_ENCRYPTION_KEYS: `v1:${Buffer.alloc(32, 9).toString('base64')}`,
    },
  );
  const { app, test } = team;
  const db = test.admin.db;
  let worker: WorkerHandle | undefined;
  let site: DashboardSite | undefined;
  let browser: Browser | undefined;
  const close = async (): Promise<void> => {
    await browser?.close();
    await site?.close();
    await worker?.stop();
    await team.close();
  };
  try {
    await activateDemoPersona(app, team.anna);
    await db.execute(
      sql`update platform_accounts set session_state = 'valid', connector_config = '{"writes": true}'
          where id = ${team.annas}`,
    );
    const { cookie: manager } = await team.addMember('mona@example.test', 'Mona', 'manager');
    const { member: theo, cookie: chatter } = await team.addMember('theo@example.test', 'Théo');
    const minute = Math.floor(Date.now() / MINUTE) * MINUTE;
    // The shift running now, and the one before, whose report he has not filed yet.
    await db.insert(schema.shifts).values(
      [
        { from: -HOUR, to: 4 * HOUR },
        { from: -6 * HOUR, to: -2 * HOUR },
      ].map(({ from, to }) => ({
        id: newId(ShiftIdSchema),
        creatorId: team.anna,
        platformAccountId: team.annas,
        memberId: theo.id,
        startsAt: new Date(minute + from),
        endsAt: new Date(minute + to),
        createdBy: team.ownerId,
        updatedBy: team.ownerId,
      })),
    );
    const creator = await signInAs(team, 'anna@example.test', team.anna);
    // Their welcome was seen and their codes kept: the screens under test are the ones they open every day.
    await db.update(schema.user).set({ backupCodesKeptAt: new Date(), welcomedAt: new Date() });

    const apiUrl = await team.server.listen({ host: '127.0.0.1', port: 0 });
    const logger = createLogger(testConfig());
    worker = await startWorker(app, { logger, concurrency: 5, release: 'e2e', cronJobs: [] });
    site = await serveDashboard(apiUrl);
    browser = await openBrowser(site.port);

    const fanWrites = async (name: string, text: string): Promise<ConversationId> => {
      const refs = { conversationId: `c-${name}`, fanId: `f-${name}`, fanDisplayName: name };
      const { conversationId } = await app.modules.conversations.ingestMessage({
        creatorId: team.anna,
        platformAccountId: team.annas,
        platformConversationId: refs.conversationId,
        platformFanId: refs.fanId,
        fanDisplayName: name,
        // Written on the platform first: a reply only leaves in a conversation it knows.
        message: platform.enqueueInbound({ ...refs, text }),
        correlationId: 'e2e',
      });
      await app.modules.conversations.jobs.respond(
        { creatorId: team.anna, conversationId, correlationId: 'e2e' },
        NO_LOG,
      );
      return conversationId;
    };
    await fanWrites('Julien', 'Salut toi');
    await fanWrites('Marc', 'Tu fais quoi ce soir ?');

    return {
      team,
      platform,
      browser,
      cookies: { owner: team.owner, manager, chatter, creator },
      fanWrites,
      close,
    };
  } catch (error) {
    await close();
    throw error;
  }
}

/** A creator's own account (ADR 0042), signed in. */
async function signInAs(team: PayrollTeam, email: string, creatorId: CreatorId): Promise<string> {
  const password = 'correct horse battery';
  const { userId } = await createOwner(team.app.auth, team.app.db.db, { email, name: 'Anna', password });
  await team.test.admin.db
    .update(schema.user)
    .set({ role: 'creator', creatorIds: [creatorId] })
    .where(eq(schema.user.id, userId));
  return signIn(team.server, email, password);
}
