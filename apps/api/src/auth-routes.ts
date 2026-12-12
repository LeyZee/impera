/**
 * The routes of sign-in and of the account (`/v1/auth/*`, `/v1/me…`): Better Auth's handler under our own checks,
 * second factor, passkeys and re-authentication. Split from `auth.ts`, which keeps Better Auth's setup and the session.
 */
import {
  AuditEntryIdSchema,
  DomainError,
  MePreferencesSchema,
  MeSchema,
  UpdateMePreferencesBodySchema,
  DashboardSessionSchema,
  newId,
  PASSKEY_ADD_WINDOW_MINUTES,
  PasskeyConfirmOptionsBodySchema,
  PasskeyGestureBodySchema,
  PasskeySchema,
  ReauthenticateBodySchema,
  ReauthenticationStateSchema,
  UnkeptBackupCodesSchema,
  SecondFactorEnableBodySchema,
  SecondFactorSetupSchema,
  SecondFactorVerifyBodySchema,
  SignInAnswerSchema,
  UserRoleSchema,
  limitKeyOf,
} from '@impera/contracts';
import { and, eq, schema, sql, type Database } from '@impera/db';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';

import {
  AUTH_RATE_LIMIT_PER_MINUTE,
  AddedPasskeySchema,
  type Auth,
  BetterAuthErrorSchema,
  REAUTHENTICATE_ACCOUNT_WINDOW,
  REAUTHENTICATE_PER_ACCOUNT,
  RECENT_LOGIN_MS,
  type RequireRole,
  SIGN_IN_ACCOUNT_WINDOW,
  SIGN_IN_ACCOUNT_WINDOW_MS,
  SIGN_IN_PER_ACCOUNT,
  SIGN_IN_PER_ACCOUNT_ADDRESS,
  SessionTokenSchema,
  SignInBodySchema,
  TWO_FACTOR_COOKIE,
  type ViewReader,
  authHeaders,
  claimCode,
  cookieOf,
  createRequireConfirmedWithin,
  currentUser,
  identityConfirmed,
  membership,
  passwordMatches,
  preferencesOf,
  recordLogin,
  releaseCode,
  savePreferences,
  sessionOf,
  signInAccountKey,
  trustedDeviceIdentifier,
  withoutToken,
} from './auth';
import {
  BackupCodesNoLongerShown,
  CodeLocked,
  CodeStepExpired,
  NoPasskey,
  PasskeyChallengeExpired,
  PasskeyRefused,
  PasswordMissing,
  ReauthenticationLimited,
  ReauthenticationRefused,
  SecondFactorAlreadyActive,
  SessionUnauthenticated,
  SignInLimited,
  SignInRefused,
  USER_NOT_VERIFIED,
  WrongCode,
  WrongPassword,
  closedFirst,
  passkeyRefusal,
  refusalOf,
  secondFactorRefusal,
} from './auth-errors';
import type { Config } from './config';
import { type Logger } from './logger';
import type { ShiftCreators } from './modules/scheduling';
import {
  alertOwnerPasskeySignIn,
  confirmationOptions,
  confirmGesture,
  credentialIdOf,
  deviceName,
  markPasskeyUsed,
  passkeyOf,
  passkeyOwnerOf,
  recordPasskeyAdded,
  takeBackPasskey,
  requireUserVerification,
} from './passkeys';
import { forgetCount } from './rate-limit-store';
import { backupCodesOf, firstStepsOf, markFirstStep, pendingSetup } from './second-factor-setup';
import { alertOwnerSignIn, recordRefusal, type RefusalAction } from './security-alerts';

/** Mounts Better Auth's own handler under `/v1/auth/*` and adds `GET /v1/me`. */
export function createAuthRoutes(
  auth: Auth,
  db: Database,
  adminDb: Database,
  config: Config,
  requireRole: RequireRole,
  logger: Logger,
  shiftCreators: ShiftCreators,
  views: ViewReader,
): FastifyPluginAsyncZod {
  return (app) => {
    app.decorateRequest('user', null);
    app.decorateRequest('membership', null);
    app.decorateRequest('viewAs', null);

    // Both fail closed (security.md): if the counters cannot be read, a refusal (503) beats a burst of passwords.
    const perIp = {
      rateLimit: { max: AUTH_RATE_LIMIT_PER_MINUTE, timeWindow: '1 minute', skipOnError: false },
    };
    // Their own counters: the per-IP limiter has already run on this request, `rateLimit()` would stand down. Each
    // request names the account it counts against (`limitKeys`): the e-mail of a sign-in, the account of a code step.
    const limitKeys = new WeakMap<FastifyRequest, string>();
    const accountKeyOf = (request: FastifyRequest) =>
      limitKeys.get(request) ?? `ip:${limitKeyOf(request.ip)}`;
    const perAccountAddress = app.createRateLimit({
      max: SIGN_IN_PER_ACCOUNT_ADDRESS,
      timeWindow: SIGN_IN_ACCOUNT_WINDOW,
      keyGenerator: (request) => `${accountKeyOf(request)}@${limitKeyOf(request.ip)}`,
      skipOnError: false,
    });
    const perAccount = app.createRateLimit({
      max: SIGN_IN_PER_ACCOUNT,
      timeWindow: SIGN_IN_ACCOUNT_WINDOW,
      keyGenerator: accountKeyOf,
      skipOnError: false,
    });
    /**
     * A sign-in step that succeeded gives back the tries of its account from this address (recette SEC-11): ten good
     * sign-ins in a quarter of an hour (phone, computer, extension) never lock the holder there. The cap of the account
     * from all addresses is never forgotten: a holder who signs in must not reopen the count of someone guessing from
     * many addresses. A failure to forget is only logged: the count then stays as it was.
     */
    const forgive = async (request: FastifyRequest) => {
      try {
        await forgetCount(
          db,
          { max: SIGN_IN_PER_ACCOUNT_ADDRESS, timeWindowMs: SIGN_IN_ACCOUNT_WINDOW_MS },
          `${accountKeyOf(request)}@${limitKeyOf(request.ip)}`,
        );
      } catch (error) {
        logger.warn({ err: error }, 'sign-in tries not forgotten');
      }
    };
    /** Counts one try against both limits, the account's own unless `trusted`; whether one is spent. */
    const exceeded = async (request: FastifyRequest, reply: FastifyReply, key: string, trusted: boolean) => {
      limitKeys.set(request, key);
      for (const limit of trusted ? [perAccountAddress] : [perAccountAddress, perAccount]) {
        const attempt = await limit(request);
        if (!attempt.isAllowed && attempt.isExceeded) {
          void reply.header('retry-after', attempt.ttlInSeconds);
          return true;
        }
      }
      return false;
    };

    /**
     * Whether the browser holds a trusted device of the account this e-mail names (ADR 0046 § 5): its cookie names a
     * `trust-device-…` row of that account, unexpired. Only spares the limit for all addresses; Better Auth still
     * checks the cookie's signature before it skips the code.
     */
    const trustedDeviceOf = async (request: FastifyRequest): Promise<boolean> => {
      const asked = SignInBodySchema.safeParse(request.body);
      if (!asked.success) return false;
      const identifier = await trustedDeviceIdentifier(auth, request);
      if (identifier === undefined) return false;
      const [row] = await db
        .select({ id: schema.verification.id })
        .from(schema.verification)
        .innerJoin(schema.user, eq(schema.user.id, schema.verification.value))
        .where(
          and(
            eq(schema.verification.identifier, identifier),
            sql`lower(${schema.user.email}) = ${asked.data.email.trim().toLowerCase()}`,
            sql`${schema.verification.expiresAt} > now()`,
          ),
        )
        .limit(1);
      return row !== undefined;
    };

    /**
     * The account of a code step: the signed-in one (activation), or the one the sign-in's `two_factor` cookie names;
     * null when neither is known.
     */
    const codeAccountOf = async (
      request: FastifyRequest,
      signedIn: string | null,
    ): Promise<string | null> => {
      if (signedIn !== null) return signedIn;
      const context = await auth.$context;
      // `<identifier>.<signature>`: the row the plugin wrote for this sign-in, worth nothing once used or expired.
      const identifier = cookieOf(request, context.createAuthCookie(TWO_FACTOR_COOKIE).name)?.split('.')[0];
      if (identifier === undefined || identifier === '') return null;
      const [row] = await db
        .select({ userId: schema.verification.value })
        .from(schema.verification)
        .where(eq(schema.verification.identifier, identifier))
        .limit(1);
      return row?.userId ?? null;
    };
    const codeAccountKey = (request: FastifyRequest, account: string | null): string =>
      account === null ? `ip:${limitKeyOf(request.ip)}` : `code:${account}`;

    /**
     * A refusal counted for the security alerts (ADR 0046 § 8): never a condition of the answer, which stays the
     * refusal it was if the line cannot be written.
     */
    const refused = async (request: FastifyRequest, userId: string | null, action: RefusalAction) => {
      if (userId === null) return;
      try {
        await recordRefusal(adminDb, { userId, action, ip: request.ip });
      } catch (error) {
        request.log.warn({ err: error }, 'auth: a refusal could not be recorded');
      }
    };
    /** The same for a sign-in the owner just made: a lost alert never fails the sign-in. */
    const told = async (request: FastifyRequest, userId: string) => {
      try {
        await alertOwnerSignIn(adminDb, userId, request.ip);
      } catch (error) {
        request.log.warn({ err: error }, 'auth: a sign-in alert could not be written');
      }
    };
    /**
     * A sign-in by a passkey: its last use is written, and the owner hears of a key never used before (ADR 0053 § 7).
     * Never a condition of the sign-in, which has already opened.
     */
    const usedForSignIn = async (request: FastifyRequest, credentialId: string) => {
      try {
        const first = await markPasskeyUsed(adminDb, credentialId);
        if (first !== null) await alertOwnerPasskeySignIn(adminDb, first, request.ip);
      } catch (error) {
        request.log.warn({ err: error }, 'auth: a passkey sign-in could not be recorded');
      }
    };
    const forward = async (
      request: FastifyRequest,
      reply: FastifyReply,
      options: {
        readonly onUnauthorized: () => DomainError;
        /** Names a refusal by Better Auth's own error code first (the routes of the second factor). */
        readonly refusal?: (code: string | undefined) => DomainError | undefined;
        /** Run on success with Better Auth's JSON body, before the reply leaves. */
        readonly onSuccess?: (json: unknown) => Promise<void>;
        /** Run on a refusal with its status and Better Auth's error code, before it is thrown. */
        readonly onRefused?: (status: number, code: string | undefined) => Promise<void>;
        /** The body Better Auth receives in place of the request's (ours, completed by the server). */
        readonly body?: unknown;
        /** What the page receives in place of Better Auth's JSON body, after `onSuccess`. */
        readonly answer?: (json: unknown) => Promise<unknown>;
      },
    ) => {
      const sent = options.body ?? request.body;
      const body = sent === undefined || sent === null ? undefined : JSON.stringify(sent);
      const response = await auth.handler(
        new Request(new URL(request.url, config.AUTH_BASE_URL), {
          method: request.method,
          headers: authHeaders(request),
          ...(body === undefined ? {} : { body }),
        }),
      );
      if (response.status >= 400) {
        const answer = BetterAuthErrorSchema.safeParse(await response.json().catch(() => null));
        const code = answer.success ? answer.data.code : undefined;
        await options.onRefused?.(response.status, code);
        throw options.refusal?.(code) ?? refusalOf(response.status, options.onUnauthorized);
      }
      reply.code(response.status);
      response.headers.forEach((value, key) => {
        if (!['set-cookie', 'content-length', 'content-encoding', 'transfer-encoding'].includes(key)) {
          reply.header(key, value);
        }
      });
      const cookies = response.headers.getSetCookie();
      if (cookies.length > 0) reply.header('set-cookie', cookies);
      if (response.body === null) return reply.send(null);
      const text = await response.text();
      const isJson = response.headers.get('content-type')?.includes('json') === true;
      if (isJson && options.onSuccess !== undefined) await options.onSuccess(JSON.parse(text));
      if (isJson && options.answer !== undefined) return reply.send(await options.answer(JSON.parse(text)));
      return reply.send(isJson ? withoutToken(text) : text);
    };

    /**
     * A sign-in from a browser that already holds a session of the same account (the password confirmed again before
     * a sensitive action, ADR 0016) closes that session: its cookie is replaced, it would otherwise stay open, unused,
     * until it expires. Another account's session is left to its own sign-out. A cleanup, never a condition of the
     * sign-in: if reading or closing the old session fails, it is logged and the sign-in still answers 200 with its
     * cookie, so that the new session is never left in the base without its cookie.
     */
    const closeReplacedSession = async (request: FastifyRequest) => {
      const previous = await auth.api
        .getSession({ headers: authHeaders(request) })
        .catch((error: unknown) => {
          request.log.warn({ err: error }, 'sign-in: the session being replaced could not be read');
          return null;
        });
      const asked = SignInBodySchema.safeParse(request.body);
      return async (json: unknown) => {
        if (previous === null) return;
        const signedIn = SignInAnswerSchema.safeParse(json);
        if (!signedIn.success) return;
        // A sign-in waiting for its code has already dropped the old cookie; the same account's session goes too.
        const sameAccount =
          'user' in signedIn.data
            ? signedIn.data.user.id === previous.user.id
            : asked.success && asked.data.email.trim().toLowerCase() === previous.user.email.toLowerCase();
        if (!sameAccount) return;
        try {
          const context = await auth.$context;
          await context.internalAdapter.deleteSession(previous.session.token);
        } catch (error) {
          request.log.warn({ err: error }, 'sign-in: the replaced session could not be closed');
        }
      };
    };

    // Sign-in has three limits: per IP like the rest of `/auth`, then per account from this address and per account
    // from all addresses (after the body is read).
    app.route({
      method: 'POST',
      url: '/auth/sign-in/email',
      config: perIp,
      preValidation: async (request, reply) => {
        if (await exceeded(request, reply, signInAccountKey(request), await trustedDeviceOf(request))) {
          throw new SignInLimited();
        }
      },
      // Better Auth's 401s (unknown e-mail, wrong password, a member who left) all become one French refusal.
      handler: async (request, reply) => {
        const closeReplaced = await closeReplacedSession(request);
        return forward(request, reply, {
          onUnauthorized: () => new SignInRefused(),
          refusal: closedFirst(() => undefined),
          onSuccess: async (json) => {
            await forgive(request);
            await closeReplaced(json);
            await recordPasswordLogin(request, json);
          },
          // A wrong password for an account that exists; an unknown e-mail is nobody's to warn.
          onRefused: async (status) => {
            if (status === 401) await refused(request, await accountOfEmail(request), 'auth.sign_in_refused');
          },
        });
      },
    });
    // Sign-in with a passkey (ADR 0053 § 1): one gesture opens the session, no password, no code. The options carry
    // no account (the key says whose it is), and ask for user verification, which the plugin's hook then requires.
    app.get('/auth/passkey/generate-authenticate-options', { config: perIp }, (request, reply) =>
      forward(request, reply, {
        onUnauthorized: () => new SessionUnauthenticated(),
        answer: (json) => Promise.resolve(requireUserVerification(json)),
      }),
    );
    // Same limits as a password (ADR 0053 § 6): per address, then per account once the key names one; only refusals
    // the server checked count toward the alert, a cancelled Face ID never reaches it.
    app.route({
      method: 'POST',
      url: '/auth/passkey/verify-authentication',
      config: perIp,
      schema: { body: PasskeyGestureBodySchema },
      preValidation: async (request, reply) => {
        const account = await passkeyOwnerOf(db, credentialIdOf(request.body));
        if (
          await exceeded(
            request,
            reply,
            account === null ? `ip:${limitKeyOf(request.ip)}` : `passkey:${account}`,
            false,
          )
        ) {
          throw new SignInLimited();
        }
      },
      handler: async (request, reply) => {
        const credentialId = request.body.response.id;
        const closeReplaced = await closeReplacedSession(request);
        return forward(request, reply, {
          onUnauthorized: () => new PasskeyRefused(),
          refusal: closedFirst(passkeyRefusal),
          onRefused: async (_status, code) => {
            if (code === 'AUTHENTICATION_FAILED' || code === USER_NOT_VERIFIED) {
              await refused(request, await passkeyOwnerOf(db, credentialId), 'auth.passkey_refused');
            }
          },
          onSuccess: async (json) => {
            await forgive(request);
            await closeReplaced(json);
            await usedForSignIn(request, credentialId);
          },
        });
      },
    });

    // Only what the dashboard calls: the rest of Better Auth (get-session and list-sessions with their tokens,
    // update-user renaming an account) stays unreachable and answers 404 like any unknown route. Signing out without
    // a session succeeds: there is nothing to close.
    app.post('/auth/sign-out', { config: perIp }, (request, reply) =>
      forward(request, reply, { onUnauthorized: () => new SessionUnauthenticated() }),
    );

    /**
     * Stamps the session a code has just opened (ADR 0046 § 3): the password and the code were both given, so a
     * sensitive action needs no confirmation for 10 minutes. Better Auth's answer carries the new session's token,
     * which never reaches the page (`withoutToken`).
     */
    const stampSignIn = (request: FastifyRequest) => async (json: unknown) => {
      await forgive(request);
      const opened = SessionTokenSchema.safeParse(json);
      if (!opened.success) return;
      const [session] = await db
        .update(schema.session)
        .set({ reauthenticatedAt: sql`now()`, codeConfirmedAt: sql`now()`, confirmedPasskeyId: null })
        .where(eq(schema.session.token, opened.data.token))
        .returning({ userId: schema.session.userId });
      // A code was asked: no trusted device spared it, which the owner hears of (ADR 0046 § 8).
      if (session !== undefined) await told(request, session.userId);
    };

    /** The account a sign-in's e-mail names, null if none. */
    const accountOfEmail = async (request: FastifyRequest): Promise<string | null> => {
      const asked = SignInBodySchema.safeParse(request.body);
      if (!asked.success) return null;
      const [row] = await db
        .select({ id: schema.user.id })
        .from(schema.user)
        .where(sql`lower(${schema.user.email}) = ${asked.data.email.trim().toLowerCase()}`)
        .limit(1);
      return row?.id ?? null;
    };

    /**
     * A session the password opened. With an active second factor, its device was trusted, so no code was asked (ADR
     * 0046 § 3): the database hook leaves this login to here, the only place that sees it kept. Without one (not set
     * up yet), nothing spared the device: the owner hears of it (§ 8).
     */
    const recordPasswordLogin = async (request: FastifyRequest, json: unknown) => {
      const opened = SessionTokenSchema.safeParse(json);
      if (!opened.success) return;
      const [session] = await db
        .select({
          id: schema.session.id,
          userId: schema.session.userId,
          ipAddress: schema.session.ipAddress,
          secondFactor: schema.user.twoFactorEnabled,
        })
        .from(schema.session)
        .innerJoin(schema.user, eq(schema.user.id, schema.session.userId))
        .where(eq(schema.session.token, opened.data.token));
      if (session === undefined) return;
      if (session.secondFactor) await recordLogin(db, logger, session, '/sign-in/email');
      else await told(request, session.userId);
    };

    const audit = (request: FastifyRequest, userId: string, action: string) =>
      db.insert(schema.auditLog).values({
        id: newId(AuditEntryIdSchema),
        userId,
        action,
        entity: 'user',
        entityId: userId,
        ip: request.ip,
      });

    // The activation (ADR 0046 § 1), for a signed-in account whose second factor is not active yet: the password once
    // more, then a secret and ten backup codes. Asking again before the first code gives the same ones back, so the
    // key already added to the authenticator app keeps working after a reload. The password may be left out while the
    // session has just proven it: such a session was opened by the password itself (a sign-in or a link), no key can
    // open one before the code is active.
    app.post(
      '/auth/two-factor/enable',
      {
        config: perIp,
        // Signed in before the body is read: an anonymous call gets 401, never the list of fields (recette SEC-17).
        preValidation: async (request) => {
          if ((await currentUser(auth, db, shiftCreators, request)) === null)
            throw new SessionUnauthenticated();
        },
        schema: { body: SecondFactorEnableBodySchema, response: { 200: SecondFactorSetupSchema } },
      },
      async (request) => {
        const current = await sessionOf(auth, db, request);
        if (current === null) throw new SessionUnauthenticated();
        if (current.user.twoFactorEnabled === true) throw new SecondFactorAlreadyActive();
        const { password } = request.body;
        if (password === undefined) {
          const openedAt = current.session.createdAt.getTime();
          if (Date.now() - openedAt > RECENT_LOGIN_MS) throw new PasswordMissing();
        } else if (!(await passwordMatches(auth, current.user.id, password))) {
          await refused(request, current.user.id, 'auth.reauthentication_refused');
          throw new WrongPassword();
        }
        const setup = await pendingSetup(db, config.AUTH_SECRET, current.user);
        if (setup === null) throw new SecondFactorAlreadyActive();
        return setup;
      },
    );

    // The code: at sign-in (no session yet, the `two_factor` cookie of the sign-in), or to finish the activation (the
    // session of an account not yet active). Never on an active account's session: that would answer whether a code is
    // right without the password and without Better Auth's lock, which only counts at sign-in.
    app.post(
      '/auth/two-factor/verify-totp',
      { config: perIp, schema: { body: SecondFactorVerifyBodySchema } },
      async (request, reply) => {
        const session = await currentUser(auth, db, shiftCreators, request);
        if (session?.secondFactorEnabled === true) throw new SecondFactorAlreadyActive();
        const account = await codeAccountOf(request, session?.user.id ?? null);
        if (await exceeded(request, reply, codeAccountKey(request, account), false)) {
          throw new CodeLocked();
        }
        // A code already taken in its window is refused as a wrong one (recette SEC-03).
        const { code } = request.body;
        if (account !== null && !(await claimCode(db, account, code))) {
          await refused(request, account, 'auth.code_refused');
          throw new WrongCode();
        }
        const startedAt = new Date();
        return forward(request, reply, {
          onUnauthorized: () => new CodeStepExpired(),
          refusal: closedFirst(secondFactorRefusal),
          onRefused: async (_status, refusal) => {
            if (account !== null) await releaseCode(db, account, code);
            if (refusal === 'INVALID_CODE') await refused(request, account, 'auth.code_refused');
          },
          onSuccess:
            session === null
              ? stampSignIn(request)
              : async () => {
                  // The password and a first code were both just given: the session the plugin opens in place of
                  // this one counts as confirmed, so a sensitive action right after does not ask again. Its answer
                  // names the session it replaced, so the new one is found as the account's session opened since.
                  await db
                    .update(schema.session)
                    .set({
                      reauthenticatedAt: sql`now()`,
                      codeConfirmedAt: sql`now()`,
                      confirmedPasskeyId: null,
                    })
                    .where(
                      and(
                        eq(schema.session.userId, session.user.id),
                        sql`${schema.session.createdAt} >= ${startedAt}`,
                      ),
                    );
                  await audit(request, session.user.id, 'auth.second_factor_enabled');
                },
        });
      },
    );

    // A backup code, at sign-in only: it is used up.
    app.post(
      '/auth/two-factor/verify-backup-code',
      { config: perIp, schema: { body: SecondFactorVerifyBodySchema } },
      async (request, reply) => {
        if ((await currentUser(auth, db, shiftCreators, request)) !== null)
          throw new SecondFactorAlreadyActive();
        const account = await codeAccountOf(request, null);
        if (await exceeded(request, reply, codeAccountKey(request, account), false)) throw new CodeLocked();
        return forward(request, reply, {
          onUnauthorized: () => new CodeStepExpired(),
          refusal: closedFirst(secondFactorRefusal),
          onRefused: async (_status, code) => {
            if (code === 'INVALID_BACKUP_CODE') await refused(request, account, 'auth.code_refused');
          },
          onSuccess: stampSignIn(request),
        });
      },
    );

    // The confirmation before a sensitive action (ADR 0046 § 3): the password, then a code, on this session. The
    // password is checked first, so a wrong one never uses up a backup code. Its own limit per account.
    const perAccountConfirmation = app.createRateLimit({
      max: REAUTHENTICATE_PER_ACCOUNT,
      timeWindow: REAUTHENTICATE_ACCOUNT_WINDOW,
      keyGenerator: (request) => `reauthenticate:${request.user?.id ?? limitKeyOf(request.ip)}`,
      skipOnError: false,
    });
    app.post(
      '/auth/reauthenticate',
      {
        config: perIp,
        preValidation: [
          requireRole(...UserRoleSchema.options),
          async (request, reply) => {
            const attempt = await perAccountConfirmation(request);
            if (attempt.isAllowed || !attempt.isExceeded) return;
            void reply.header('retry-after', attempt.ttlInSeconds);
            throw new ReauthenticationLimited();
          },
        ],
        schema: { body: ReauthenticateBodySchema },
      },
      async (request, reply) => {
        if (request.user === null) throw new SessionUnauthenticated();
        const { password, code } = request.body;
        if (!(await identityConfirmed(auth, db, request, request.user.id, password, code))) {
          await refused(request, request.user.id, 'auth.reauthentication_refused');
          throw new ReauthenticationRefused();
        }
        const result = await sessionOf(auth, db, request);
        if (result === null) throw new SessionUnauthenticated();
        await db
          .update(schema.session)
          .set({ reauthenticatedAt: sql`now()`, codeConfirmedAt: sql`now()`, confirmedPasskeyId: null })
          .where(eq(schema.session.id, result.session.id));
        await audit(request, request.user.id, 'auth.reauthenticated');
        return reply.code(204).send();
      },
    );

    // Until when this session's confirmation holds (recette navigation PARC-02): read only, so the page asks at the click
    // rather than after a countdown. Nothing secret: the instant the session was confirmed, on this session only.
    app.get(
      '/auth/reauthenticate',
      { preValidation: [requireRole(...UserRoleSchema.options)] },
      async (request) => {
        const result = await sessionOf(auth, db, request);
        if (result === null) throw new SessionUnauthenticated();
        const confirmedAt = result.session.reauthenticatedAt;
        const until =
          confirmedAt === null || confirmedAt === undefined ? null : confirmedAt.getTime() + RECENT_LOGIN_MS;
        return ReauthenticationStateSchema.parse({
          confirmedUntil: until === null || until <= Date.now() ? null : new Date(until).toISOString(),
        });
      },
    );

    // A sensitive action confirmed by a gesture (ADR 0053 § 4): a fresh challenge for this session, a key of this
    // account, user verification; it stamps the session like the password and the code. The same limit per account.
    const relying = { rpID: new URL(config.WEB_ORIGIN).hostname, origin: config.WEB_ORIGIN };
    const anyRole = requireRole(...UserRoleSchema.options);
    const signedInSession = async (request: FastifyRequest) => {
      if (request.user === null) throw new SessionUnauthenticated();
      const current = await sessionOf(auth, db, request);
      if (current === null) throw new SessionUnauthenticated();
      return { userId: request.user.id, sessionId: current.session.id };
    };
    // `excluding` names the key being removed: a gesture on another key, or the password and the code (ADR 0053 § 5).
    app.post(
      '/auth/passkey/confirm-options',
      { config: perIp, preValidation: anyRole, schema: { body: PasskeyConfirmOptionsBodySchema } },
      async (request) => {
        const options = await confirmationOptions(db, relying, {
          ...(await signedInSession(request)),
          excluding: request.body?.excluding ?? null,
        });
        if (options === null) throw new NoPasskey();
        return options;
      },
    );
    app.post(
      '/auth/passkey/confirm',
      {
        config: perIp,
        preValidation: [
          anyRole,
          async (request, reply) => {
            const attempt = await perAccountConfirmation(request);
            if (attempt.isAllowed || !attempt.isExceeded) return;
            void reply.header('retry-after', attempt.ttlInSeconds);
            throw new ReauthenticationLimited();
          },
        ],
        schema: { body: PasskeyGestureBodySchema },
      },
      async (request, reply) => {
        const target = await signedInSession(request);
        const checked = await confirmGesture(db, relying, { ...target, response: request.body.response });
        if (checked.outcome !== 'confirmed') {
          if (checked.outcome === 'expired') throw new PasskeyChallengeExpired();
          await refused(request, target.userId, 'auth.reauthentication_refused');
          throw new PasskeyRefused();
        }
        await db
          .update(schema.session)
          .set({ reauthenticatedAt: sql`now()`, confirmedPasskeyId: checked.passkeyId })
          .where(eq(schema.session.id, target.sessionId));
        await db.insert(schema.auditLog).values({
          id: newId(AuditEntryIdSchema),
          userId: target.userId,
          action: 'auth.reauthenticated',
          entity: 'user',
          entityId: target.userId,
          details: { via: 'passkey' },
          ip: request.ip,
        });
        return reply.code(204).send();
      },
    );

    // Adding a passkey (ADR 0053 § 2): only on a session whose password and code were confirmed within 5 minutes,
    // never by a trusted device, and always to the session's own account (the plugin reads it from the session). The
    // key is named by the device it was added from, read here, never by the page.
    const addingWindow = createRequireConfirmedWithin(
      auth,
      db,
      PASSKEY_ADD_WINDOW_MINUTES * 60_000,
      'codeConfirmedAt',
    );
    app.get(
      '/auth/passkey/generate-register-options',
      { config: perIp, preValidation: [anyRole, addingWindow] },
      (request, reply) => forward(request, reply, { onUnauthorized: () => new SessionUnauthenticated() }),
    );
    app.post(
      '/auth/passkey/verify-registration',
      { config: perIp, preValidation: [anyRole, addingWindow], schema: { body: PasskeyGestureBodySchema } },
      async (request, reply) => {
        const { userId } = await signedInSession(request);
        let added: string | null = null;
        return forward(request, reply, {
          body: { response: request.body.response, name: deviceName(request.headers['user-agent']) },
          onUnauthorized: () => new SessionUnauthenticated(),
          refusal: closedFirst(passkeyRefusal),
          onSuccess: async (json) => {
            const passkeyId = AddedPasskeySchema.parse(json).id;
            try {
              await recordPasskeyAdded(adminDb, { userId, passkeyId, ip: request.ip });
            } catch (failure) {
              // No audit line, no alert: no key either (the page answers 500 and may try again).
              await takeBackPasskey(db, passkeyId);
              throw failure;
            }
            added = passkeyId;
          },
          answer: async () => {
            const view = added === null ? null : await passkeyOf(db, userId, added);
            return PasskeySchema.parse(view);
          },
        });
      },
    );

    app.get(
      '/me',
      {
        preValidation: requireRole(...UserRoleSchema.options),
        schema: { response: { 200: MeSchema } },
      },
      async (request) => {
        if (request.user === null) throw new SessionUnauthenticated();
        return {
          ...request.user,
          ...(request.membership ?? (await membership(db, request.user.id))),
          preferences: await preferencesOf(db, request.user.id),
          viewAs: request.viewAs,
        };
      },
    );
    // The account's own preferences (ADR 0104, ADR 0107): every role writes its own row, and no other.
    app.put(
      '/me/preferences',
      {
        preValidation: requireRole(...UserRoleSchema.options),
        schema: { body: UpdateMePreferencesBodySchema, response: { 200: MePreferencesSchema } },
      },
      async (request) => {
        if (request.user === null) throw new SessionUnauthenticated();
        return savePreferences(db, request.user.id, request.body);
      },
    );
    // The first steps of an account (its backup codes said kept, its welcome seen), said done by the account itself:
    // kept on the account, so a reload or another device does not skip them, nor ask twice.
    app.post(
      '/me/first-steps/:step',
      {
        config: perIp,
        preValidation: requireRole(...UserRoleSchema.options),
        schema: { params: z.object({ step: z.enum(['codes-kept', 'welcomed']) }) },
      },
      async (request, reply) => {
        if (request.user === null) throw new SessionUnauthenticated();
        await markFirstStep(
          db,
          request.user.id,
          request.params.step === 'welcomed' ? 'welcomed' : 'codesKept',
        );
        return reply.code(204).send();
      },
    );
    // The backup codes once more, for the screen a reload closed before they were said kept: only until they are, and
    // only on the session that has just given the password and the code (the activation's own, for 10 minutes).
    // Afterwards they are never read again: new ones are made in Sécurité.
    app.post(
      '/me/first-steps/backup-codes',
      {
        config: perIp,
        preValidation: requireRole(...UserRoleSchema.options),
        schema: { response: { 200: UnkeptBackupCodesSchema } },
      },
      async (request) => {
        if (request.user === null) throw new SessionUnauthenticated();
        const current = await sessionOf(auth, db, request);
        if (current === null) throw new SessionUnauthenticated();
        const confirmedAt = current.session.codeConfirmedAt;
        if (confirmedAt === null || confirmedAt === undefined) throw new BackupCodesNoLongerShown();
        const shownUntil = confirmedAt.getTime() + RECENT_LOGIN_MS;
        if (Date.now() > shownUntil || (await firstStepsOf(db, request.user.id)).codesKept)
          throw new BackupCodesNoLongerShown();
        const backupCodes = await backupCodesOf(db, config.AUTH_SECRET, request.user.id);
        if (backupCodes === null) throw new BackupCodesNoLongerShown();
        await audit(request, request.user.id, 'auth.backup_codes_shown_again');
        return { backupCodes, shownUntil: new Date(shownUntil).toISOString() };
      },
    );
    // The dashboard's first read (recette 05/11, SEC-13): 200 with or without a session, so that every public page
    // does not log « 401 » in the console. It opens nothing: the guarded routes still refuse on their own.
    app.get('/session', { schema: { response: { 200: DashboardSessionSchema } } }, async (request, reply) => {
      const own = await currentUser(auth, db, shiftCreators, request, reply);
      if (own === null) return { state: 'signed_out' as const };
      if (!own.secondFactorEnabled) return { state: 'second_factor_required' as const };
      // In a view (EQ-19) the dashboard starts as the member's: the same `Me` his own session would read.
      const seen = await views(own.sessionId, own);
      const session = seen === null ? own : { user: seen.actor.user, membership: seen.actor.membership };
      const me = {
        ...session.user,
        ...(session.membership ?? (await membership(db, session.user.id))),
        preferences: await preferencesOf(db, session.user.id),
        viewAs: seen?.state ?? null,
      };
      return { state: 'signed_in' as const, me, firstSteps: await firstStepsOf(db, session.user.id) };
    });
    return Promise.resolve();
  };
}
