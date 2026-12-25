import { createHash } from 'node:crypto';

// Better Auth 1.7.16 moved its adapter type to @better-auth/core; naming it here lets TypeScript write createAuth's inferred type.
import type {} from '@better-auth/core/db/adapter';
import { passkey } from '@better-auth/passkey';
import {
  AuditEntryIdSchema,
  CurrentUserSchema,
  DomainError,
  isBackupCode,
  DEFAULT_ME_PREFERENCES,
  type MePreferences,
  newId,
  TeamMembershipSchema,
  UserIdSchema,
  VIEW_AS_HEADER,
  type CurrentUser,
  type Me,
  type SecondFactorCode,
  type UserRole,
  type ViewAsState,
  limitKeyOf,
} from '@impera/contracts';
import { and, eq, requestMode, schema, sql, withMember, type Database } from '@impera/db';
import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { APIError, isAPIError } from 'better-auth/api';
import { fromNodeHeaders } from 'better-auth/node';
import { twoFactor } from 'better-auth/plugins/two-factor';
import type { FastifyReply, FastifyRequest, preValidationAsyncHookHandler } from 'fastify';
import { z } from 'zod';

import {
  ACCOUNT_CLOSED,
  CreatorForbidden,
  CreatorParamSchema,
  ReauthenticationRequired,
  RoleForbidden,
  SecondFactorRequired,
  SessionUnauthenticated,
  USER_NOT_VERIFIED,
} from './auth-errors';
import { backupCodeOptions } from './backup-codes';
import type { Config } from './config';
import { authLibraryLogFrom, type Logger } from './logger';
import type { ShiftCreators } from './modules/scheduling';
import type { PasswordBreachCheck } from './password-breaches';
import { ACTIVITY_REFRESH_MS, LONGEST_IDLE_MS, sessionEnd } from './session-lifetime';

export {
  ReauthenticationLimited,
  ReauthenticationRefused,
  ReauthenticationRequired,
  SessionUnauthenticated,
} from './auth-errors';

declare module 'fastify' {
  interface FastifyRequest {
    /** Set by `requireRole` once the session is checked; `null` on routes that do not require one. */
    user: CurrentUser | null;
    /** The team membership `requireRole` already read for an operator, so `/v1/me` does not read it twice. */
    membership: Membership | null;
    /**
     * The view this request is served in (« Voir comme », EQ-19): `user` and `membership` are then the member's whose
     * screen is read, and the request writes nothing. `null` outside a view.
     */
    viewAs: ViewAsState | null;
  }
}

/**
 * Better Auth's own lifetime of a session without activity is the longest a role gets (the creator's 7 days,
 * `session-lifetime.ts`); the shorter ones of the other roles are ours to apply (`refuseEndedRefresh`, `sessionOf`).
 * Refreshed at most once a minute while in use, its last activity read within the minute (PRO2-10).
 */
const SESSION_SECONDS = LONGEST_IDLE_MS / 1000;
const SESSION_REFRESH_SECONDS = ACTIVITY_REFRESH_MS / 1000;
/**
 * Attempts per minute and per IP on `/v1/auth/*`, tighter than the API-wide limit, wide enough for a team behind one
 * address at a change of shift: ten sign-ins, password and code, and their pages (recette SEC-11).
 */
export const AUTH_RATE_LIMIT_PER_MINUTE = 60;
/**
 * Sign-in limits (ADR 0046 § 5), password and code each with its own counters: 10 tries per quarter of an hour for an
 * account from one address, so that someone else's tries never lock its holder out; 100 for an account from all
 * addresses, against a guess spread over many. A sign-in from a trusted device does not count in the second.
 */
export const SIGN_IN_PER_ACCOUNT_ADDRESS = 10;
export const SIGN_IN_PER_ACCOUNT = 100;
export const SIGN_IN_ACCOUNT_WINDOW = '15 minutes';
export const SIGN_IN_ACCOUNT_WINDOW_MS = 15 * 60 * 1000;
/** The cookies of Better Auth's `two-factor` plugin: the code step of a sign-in, and a trusted device. */
export const TWO_FACTOR_COOKIE = 'two_factor';
const TRUST_DEVICE_COOKIE = 'trust_device';
/**
 * The client IP as Fastify resolved it (`trustProxy`, TRUST_PROXY_HOPS), handed to Better Auth under a header of
 * our own: it never reads `x-forwarded-for`, which any client can write.
 */
const CLIENT_IP_HEADER = 'x-impera-client-ip';
const MIN_PASSWORD_LENGTH = 12;
/** A sensitive action needs the password and the code given on the session less than this ago (ADR 0046 § 3). */
export const RECENT_LOGIN_MS = 10 * 60 * 1000;
/**
 * Confirmations per account, whatever the address: a code guessed from a stolen session stays slow. Bounds of its own:
 * two limiters with the same bounds would share their counters (`rate-limit-store.ts` refuses to start).
 */
export const REAUTHENTICATE_PER_ACCOUNT = 10;
export const REAUTHENTICATE_ACCOUNT_WINDOW = '10 minutes';
/** A device trusted after a right code skips the code at sign-in for 30 days (ADR 0046 § 3). */
const TRUSTED_DEVICE_SECONDS = 30 * 24 * 60 * 60;
/** The code step of a sign-in: 10 minutes, then the sign-in starts over. */
const SIGN_IN_CODE_SECONDS = 10 * 60;
/** Ten wrong codes in a row lock the account's code for 15 minutes (the plugin's own count, across sign-ins). */
const CODE_LOCK = { enabled: true, maxFailedAttempts: 10, durationSeconds: 15 * 60 };

export const BetterAuthErrorSchema = z.object({ code: z.string() });

/**
 * Better Auth on the Drizzle tables of `schema/auth.ts` (data-model.md): email and password, no public sign-up
 * (`createOwner` makes the first account), sessions in the database, cookies `HttpOnly` and `SameSite=Lax`,
 * `Secure` in production. The tables are out of RLS and reached with the application role, which is enough.
 */
// Better Auth infers its API type (with our additional fields) from these options; writing it out would lose them.
// eslint-disable-next-line @typescript-eslint/explicit-module-boundary-types
export function createAuth(config: Config, db: Database, logger: Logger) {
  return betterAuth({
    appName: 'Impera',
    baseURL: config.AUTH_BASE_URL,
    basePath: '/v1/auth',
    secret: config.AUTH_SECRET,
    trustedOrigins: [config.WEB_ORIGIN],
    database: drizzleAdapter(db, {
      provider: 'pg',
      schema: {
        user: schema.user,
        session: schema.session,
        account: schema.account,
        verification: schema.verification,
        twoFactor: schema.twoFactor,
        passkey: schema.passkey,
      },
    }),
    emailAndPassword: { enabled: true, disableSignUp: true, minPasswordLength: MIN_PASSWORD_LENGTH },
    user: {
      additionalFields: {
        role: { type: 'string', input: false, required: false },
        creatorIds: { type: 'string[]', input: false, required: false },
      },
    },
    session: {
      expiresIn: SESSION_SECONDS,
      updateAge: SESSION_REFRESH_SECONDS,
      additionalFields: {
        reauthenticatedAt: { type: 'date', input: false, required: false },
        codeConfirmedAt: { type: 'date', input: false, required: false },
        confirmedPasskeyId: { type: 'string', input: false, required: false },
      },
    },
    // ADR 0046: an authenticator code for every account. The secret and the backup codes are encrypted with the
    // Better Auth secret; a trusted device is a signed cookie and a `verification` row, revoked with the sessions.
    plugins: [
      twoFactor({
        issuer: 'Impera',
        trustDeviceMaxAge: TRUSTED_DEVICE_SECONDS,
        twoFactorCookieMaxAge: SIGN_IN_CODE_SECONDS,
        backupCodeOptions: backupCodeOptions(config.AUTH_SECRET),
        accountLockout: CODE_LOCK,
      }),
      // ADR 0053: a passkey is worth the password and the code. The plugin asks the browser for user verification
      // only as « preferred » at sign-in and never checks it: both hooks refuse a gesture made without Face ID, a
      // fingerprint or the phone's code. Keys are bound to the dashboard's host; the origin is checked at each gesture.
      // Its routes are reached only through ours (`createAuthRoutes`), which require the session, the recent
      // confirmation and the limits; `requireSession: false` only spares the plugin's own « fresh session » rule
      // (a session opened less than a day ago), which ours replaces.
      passkey({
        rpID: new URL(config.WEB_ORIGIN).hostname,
        rpName: 'Impera',
        origin: config.WEB_ORIGIN,
        authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
        registration: {
          requireSession: false,
          resolveUser: () => {
            throw new APIError('UNAUTHORIZED', { message: 'session required' });
          },
          afterVerification: ({ verification }) => {
            if (verification.registrationInfo?.userVerified !== true) {
              throw new APIError('BAD_REQUEST', {
                code: USER_NOT_VERIFIED,
                message: 'user verification required',
              });
            }
            return Promise.resolve(undefined);
          },
        },
        authentication: {
          afterVerification: ({ verification }) => {
            if (!verification.authenticationInfo.userVerified) {
              throw new APIError('UNAUTHORIZED', {
                code: USER_NOT_VERIFIED,
                message: 'user verification required',
              });
            }
            return Promise.resolve();
          },
        },
      }),
    ],
    advanced: {
      useSecureCookies: config.NODE_ENV === 'production',
      defaultCookieAttributes: { httpOnly: true, sameSite: 'lax' },
      // UUID v7 like every other id (ADR 0011), so `human:<userId>` actors validate. Also used for sessions.
      database: { generateId: () => newId(UserIdSchema) },
      ipAddress: { ipAddressHeaders: [CLIENT_IP_HEADER] },
    },
    // The API-wide limiter (and the tighter one on these routes) already applies; no anonymous telemetry.
    rateLimit: { enabled: false },
    telemetry: { enabled: false },
    // Its own lines go through pino and its serializers, never to the console (security.md § Logs).
    logger: { disableColors: true, log: authLibraryLogFrom(logger) },
    databaseHooks: {
      session: {
        create: {
          // A member who left opens no session (ADR 0023). His password was checked before this hook: he is told his
          // account is closed rather than a wrong password (Charles, 04/12, recette L03-30).
          // Nor does the account of an archived creator (ADR 0071 § 2), refused as a wrong password.
          before: async (session) => {
            if (await hasLeftTeam(db, session.userId)) {
              throw new APIError('FORBIDDEN', { code: ACCOUNT_CLOSED, message: 'account closed' });
            }
            return (await isArchivedCreatorAccount(db, session.userId)) ? false : undefined;
          },
          after: async (session, context) => {
            // The password step of an account with an active second factor: this session is dropped at once unless
            // the device is trusted, which the sign-in route alone knows; it writes that login itself.
            if (context?.path === '/sign-in/email' && (await secondFactorActive(db, session.userId))) return;
            await recordLogin(db, logger, session, context?.path);
          },
        },
        // A refresh is the only write that carries `expiresAt` (Better Auth's `getSession`, once a minute of use).
        update: {
          before: (data, context) =>
            data.expiresAt === undefined ? Promise.resolve(undefined) : refuseEndedRefresh(db, context),
        },
      },
    },
  });
}

/** What Better Auth's endpoint context holds of the session it is about to refresh, read for its times and role. */
const RefreshedSessionSchema = z.object({
  session: z.object({ id: z.string(), createdAt: z.coerce.date(), updatedAt: z.coerce.date() }),
  user: z.object({ role: z.unknown() }),
});

/**
 * Refuses, and closes, the refresh of a session already over: idle past its role's limit, or past its 7 days
 * (`session-lifetime.ts`). Better Auth refreshes before it hands the session over, so `sessionOf` alone would see a
 * session idle 13 hours as used just now; and its plugins read sessions too, the passkey sign-in options without any
 * guard of ours. Better Auth then answers as without a session. The session being refreshed is the one `getSession`
 * has just put in its context; without it, the refresh is refused.
 */
async function refuseEndedRefresh(
  db: Database,
  context: { context: { session: unknown } } | null,
): Promise<false | undefined> {
  const current = RefreshedSessionSchema.safeParse(context?.context.session);
  if (!current.success) return false;
  const { session, user } = current.data;
  const ended = sessionEnd(
    { role: user.role, createdAt: session.createdAt, lastActiveAt: session.updatedAt },
    new Date(),
  );
  if (ended === null) return undefined;
  await db.delete(schema.session).where(eq(schema.session.id, session.id));
  return false;
}

export type Auth = ReturnType<typeof createAuth>;

interface OpenedSession {
  readonly id: string;
  readonly userId: string;
  readonly ipAddress?: string | null | undefined;
}

/** The `auth.login` line of a session that opened (security.md § 6), whatever the way in. */
export async function recordLogin(
  db: Database,
  logger: Logger,
  session: OpenedSession,
  path?: string,
): Promise<void> {
  await db.insert(schema.auditLog).values({
    id: newId(AuditEntryIdSchema),
    userId: session.userId,
    action: 'auth.login',
    entity: 'session',
    entityId: session.id,
    ip: session.ipAddress ?? null,
  });
  logger.info({ userId: session.userId, path }, 'user signed in');
}

async function secondFactorActive(db: Database, userId: string): Promise<boolean> {
  const [row] = await db
    .select({ enabled: schema.user.twoFactorEnabled })
    .from(schema.user)
    .where(eq(schema.user.id, userId));
  return row?.enabled === true;
}

/** The request's headers for Better Auth, with the client IP we resolved in place of any the client sent. */
export function authHeaders(request: FastifyRequest): Headers {
  const headers = fromNodeHeaders(request.headers);
  headers.set(CLIENT_IP_HEADER, request.ip);
  return headers;
}

export const SignInBodySchema = z.looseObject({ email: z.string().min(1) });
/** The passkey the plugin has just stored, read for its id only (the rest never reaches the page). */
export const AddedPasskeySchema = z.object({ id: z.string().min(1) });
/** The session token in Better Auth's answer to a code, read to stamp that session and never sent on. */
export const SessionTokenSchema = z.object({ token: z.string().min(1) });

/** The account a sign-in targets, for its own limits; a body without an email counts against the IP. */
export function signInAccountKey(request: FastifyRequest): string {
  const parsed = SignInBodySchema.safeParse(request.body);
  return parsed.success
    ? `sign-in:${parsed.data.email.trim().toLowerCase()}`
    : `ip:${limitKeyOf(request.ip)}`;
}

/**
 * The `verification` identifier of the trusted device this browser holds (`trust-device-…`), read from its cookie
 * `<token>!<identifier>.<signature>`; `undefined` without one. The identifier is random and only ever in this cookie;
 * whoever reads it still checks the row's account.
 */
export async function trustedDeviceIdentifier(
  auth: Auth,
  request: FastifyRequest,
): Promise<string | undefined> {
  const context = await auth.$context;
  const identifier = cookieOf(request, context.createAuthCookie(TRUST_DEVICE_COOKIE).name)
    ?.split('!')[1]
    ?.split('.')[0];
  return identifier?.startsWith('trust-device-') === true ? identifier : undefined;
}

/** The value of a cookie of the request, or `undefined`. */
export function cookieOf(request: FastifyRequest, name: string): string | undefined {
  for (const pair of (request.headers.cookie ?? '').split(';')) {
    const at = pair.indexOf('=');
    if (at > 0 && pair.slice(0, at).trim() === name) return decodeURIComponent(pair.slice(at + 1).trim());
  }
  return undefined;
}

/**
 * Better Auth's `getSession`, except that a database that cannot answer throws its own error: Better Auth catches it
 * and throws a bare 500 « Failed to get session », which would answer every signed-in request with « Erreur interne »
 * while the database restarts (recette 07/11, BIL-01). On that 500, one `select 1` tells which it was: when it fails,
 * its connection error goes up and the error handler answers 503; when it passes, Better Auth's error goes up as is.
 */
async function readSession(auth: Auth, db: Database, request: FastifyRequest, reply?: FastifyReply) {
  try {
    const { headers, response } = await auth.api.getSession({
      headers: authHeaders(request),
      returnHeaders: true,
    });
    // A refresh renews the cookie too (its `Max-Age` is `SESSION_SECONDS`): without it, the browser would
    // drop a session in use 48 h after its sign-in, whatever its role allows.
    const cookies = headers.getSetCookie();
    if (reply !== undefined && response !== null && cookies.length > 0)
      void reply.header('set-cookie', cookies);
    return response;
  } catch (error) {
    return sessionReadFailed(error, () => db.execute(sql`select 1`));
  }
}

/**
 * Why Better Auth could not read a session. The refresh of a session already over (refused and closed by
 * `refuseEndedRefresh`): no session. Its bare 500: `probe` (a `select 1`) throws the database's own error when it is
 * down; when it passes, the database was only short of connections a moment (IA-09): 503 and retry, never 500.
 */
export async function sessionReadFailed(error: unknown, probe: () => Promise<unknown>): Promise<null> {
  if (isAPIError(error) && error.statusCode === 401) return null;
  if (isAPIError(error) && error.statusCode >= 500) {
    await probe();
    throw Object.assign(new Error('session read failed', { cause: error }), { statusCode: 503 });
  }
  throw error;
}

/**
 * The session of a request, as Better Auth reads it, refused when it is over (`session-lifetime.ts`): idle past its
 * role's limit (48 hours for the owner, 12 for every other role), or opened more than 7 days ago whatever its use
 * (ADR 0046 § 6). The row goes, and the request is answered as without a session. `now` is ours only: Better Auth reads
 * the clock itself. With `reply`, a refreshed cookie goes out with the answer.
 */
export async function sessionOf(
  auth: Auth,
  db: Database,
  request: FastifyRequest,
  now: Date = new Date(),
  reply?: FastifyReply,
): Promise<Awaited<ReturnType<Auth['api']['getSession']>>> {
  const result = await readSession(auth, db, request, reply);
  if (result === null) return null;
  const { session, user } = result;
  const ended = sessionEnd(
    { role: user.role, createdAt: session.createdAt, lastActiveAt: session.updatedAt },
    now,
  );
  if (ended === null) return result;
  await db.delete(schema.session).where(eq(schema.session.id, session.id));
  return null;
}

/**
 * The signed-in user of a request, or `null`; the role and creators come from our columns, validated. A team member
 * whose scope is `self` (a chatter, a manager who is not active) reads a creator only through the conversations
 * routed to him or that he holds, and, while his access window is open, through all of hers (`shiftCreatorIds`, ADR
 * 0025): his creators move to `routedCreatorIds`, so every route that checks `creatorIds` refuses him at once. A member
 * who is not `active` keeps none (ADR 0024: a suspended member reads no fan and no conversation).
 */
export async function currentUser(
  auth: Auth,
  db: Database,
  shiftCreators: ShiftCreators,
  request: FastifyRequest,
  reply?: FastifyReply,
): Promise<SignedIn | null> {
  const result = await sessionOf(auth, db, request, new Date(), reply);
  if (result === null) return null;
  const signedIn = await userOf(db, shiftCreators, result.user);
  if (signedIn === null) return null;
  return {
    ...signedIn,
    sessionId: result.session.id,
    secondFactorEnabled: result.user.twoFactorEnabled === true,
  };
}

/** The account a session belongs to, as itself: never the member whose screen it may be reading. */
interface SignedIn {
  readonly sessionId: string;
  readonly user: CurrentUser;
  readonly membership: Membership | null;
  readonly secondFactorEnabled: boolean;
}

/**
 * The account signed in on this request, whatever view its session is in (EQ-19): what opening and leaving a view
 * read, since `request.user` is the member's while the view lasts. 401 without a session, 403 before the second factor.
 */
export async function viewerSessionOf(
  auth: Auth,
  db: Database,
  shiftCreators: ShiftCreators,
  request: FastifyRequest,
): Promise<SignedIn> {
  const session = await currentUser(auth, db, shiftCreators, request);
  if (session === null) throw new SessionUnauthenticated();
  if (!session.secondFactorEnabled) throw new SecondFactorRequired();
  return session;
}

/** A view open on a session: the member as his own session would read him now, and what `/v1/me` says of the view. */
interface SeenScreen {
  readonly actor: ResolvedActor;
  readonly state: ViewAsState;
}

/**
 * The view open on a session, if any (`createViewReader`, EQ-19). It applies the rule again at each call and ends a
 * view that no longer holds, so `null` is the answer for « no view » and for « no longer ».
 */
export type ViewReader = (
  sessionId: string,
  viewer: { readonly user: CurrentUser; readonly membership: Membership | null },
) => Promise<SeenScreen | null>;

/** Anything but a read asked from inside a view, or a read of what a view never shows. */
class ViewAsReadOnly extends DomainError {
  constructor() {
    super('view_as_read_only_forbidden', 'Lecture seule : tu regardes l’écran d’un membre');
  }
}

/**
 * The page names a view that is no longer open on its session (over, revoked, closed by the job, or another one): it is
 * served nothing, neither as the member nor as the viewer, and goes back to the viewer's account on its own.
 */
class ViewAsGone extends DomainError {
  constructor() {
    super('view_as_gone', 'La vue est terminée : retour à ton compte');
  }
}

/** The view the page believes it is in, from `VIEW_AS_HEADER`, or `null` when it names none. */
function namedViewOf(request: FastifyRequest): string | null {
  const named = request.headers[VIEW_AS_HEADER];
  if (named === undefined) return null;
  // Sent twice, or empty: no view it can be, refused like a view that ended.
  return typeof named === 'string' ? named : '';
}

const READS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * The sections a view shows (EQ-19), by the first segment of the route: what a chatter's or a manager's screens read,
 * and nothing else. A list of what is allowed, not of what is refused: a section added tomorrow stays closed to a view
 * until it is named here. His sign-in, his notifications and every setting are never in it.
 */
const SHOWN_IN_A_VIEW: ReadonlySet<string> = new Set([
  'me',
  'conversations',
  'fans',
  'creators',
  'dashboard',
  'scheduling',
  'payroll',
  'rewards',
  'team',
  'alerts',
  'trends',
  'script-structures',
  'publications',
  'creator-messages',
  'creator-questions',
  'search',
]);

/**
 * What a view never shows even inside those sections: a file that leaves the screen (a PDF, an export, a CSV, an
 * archive, a media, a preview), and the member's own papers (his contractor file and its documents). A view reads the
 * screen, never what could be taken away from it.
 */
const NEVER_IN_A_VIEW: readonly RegExp[] = [
  /\/(pdf|file|export|script-export|archive|media|preview|thumbnail)$/u,
  /\.csv$/u,
  /^\/v1\/payroll\/(contractors|accounting)(\/|$)/u,
  // The image of a script structure's card: a file that leaves the screen like a preview (Bilan, 04/12).
  /^\/v1\/script-structures\/[^/]+\/cards(\/|$)/u,
  // « Aller à… » is the viewer's own tool, never the member's screen (ADR 0187 § 3).
  /^\/v1\/fans\/goto$/u,
];

/** Whether a request may be served inside a view: a read of a section the list names, never a file that leaves. */
export function isShownInAView(method: string, route: string): boolean {
  if (!READS.has(method)) return false;
  const [, version, section] = route.split('/');
  if (version !== 'v1' || section === undefined || !SHOWN_IN_A_VIEW.has(section)) return false;
  return !NEVER_IN_A_VIEW.some((never) => never.test(route));
}

/** The columns of `user` that `/v1/me` starts from. */
interface AccountRow {
  readonly id: string;
  readonly email: string;
  readonly name: string;
  readonly role?: string | null | undefined;
  readonly creatorIds?: readonly string[] | null | undefined;
}

async function userOf(
  db: Database,
  shiftCreators: ShiftCreators,
  row: AccountRow,
): Promise<{ user: CurrentUser; membership: Membership | null } | null> {
  const parsed = CurrentUserSchema.safeParse({
    id: row.id,
    email: row.email,
    name: row.name,
    role: row.role,
    creatorIds: row.creatorIds ?? [],
  });
  // A row that does not validate (unknown role) gets no access rather than a guessed one.
  if (!parsed.success) return null;
  const user = parsed.data;
  // Her space closes with her archiving (ADR 0071 § 2): a session still open is refused at its next request.
  if (user.role === 'creator' && (await isArchivedCreatorAccount(db, user.id))) return null;
  if (user.role !== 'operator') return { user, membership: null };
  const member = await membership(db, user.id);
  // A session still open when the member left is refused at its next request (ADR 0023), even before it is revoked.
  if (member.team?.status === 'left') return null;
  // An agency account with no team record is no role of its own (Charles, 04/12/2026): it reads no creator until the
  // owner gives it its place in the team, as a manager or a chatter.
  if (member.team === null) {
    return {
      user: { ...user, creatorIds: [], routedCreatorIds: [], shiftCreatorIds: [] },
      membership: member,
    };
  }
  if (member.teamScope !== 'self') return { user, membership: member };
  // Away (on leave, sick, travelling, suspended), he reads no conversation at all, not even one still routed to him:
  // the job `conversation.release_unavailable` hands those back within the minute (EQ-13, Charles's « oui » of 01/11).
  if (member.team.status !== 'active') {
    return {
      user: { ...user, creatorIds: [], routedCreatorIds: [], shiftCreatorIds: [] },
      membership: member,
    };
  }
  // At work, his shift opens his creators for its length and the margin (ADR 0025, EQ-13): computed now, from the
  // planning as it stands, so a shift cancelled or shortened closes them at the next request; unreadable, none.
  const shiftCreatorIds = await shiftCreators(user.id, user.creatorIds);
  return {
    user: { ...user, creatorIds: [], routedCreatorIds: user.creatorIds, shiftCreatorIds },
    membership: member,
  };
}

/**
 * Better Auth also returns the session token in the JSON body of sign-in (every `token` key is dropped, at any depth);
 * the cookie is all the dashboard needs, and a token readable by the page's JavaScript is what that cookie flag exists to
 * prevent.
 */
export function withoutToken(json: string): string {
  if (json.trim() === '') return json;
  return JSON.stringify(JSON.parse(json), (key, value: unknown) => (key === 'token' ? undefined : value));
}

export type RequireRole = (...roles: UserRole[]) => preValidationAsyncHookHandler;

/**
 * Route guard: no session → 401; an account whose second factor is not active yet → 403 `second_factor_forbidden`,
 * whatever its role (ADR 0046 § 1: the activation is the only way in); a session with another role → 403
 * (security.md §6).
 */
export function createRequireRole(
  auth: Auth,
  db: Database,
  shiftCreators: ShiftCreators,
  views: ViewReader,
): RequireRole {
  return (...roles) =>
    async (request, reply) => {
      const own = await currentUser(auth, db, shiftCreators, request, reply);
      if (own === null) throw new SessionUnauthenticated();
      if (!own.secondFactorEnabled) throw new SecondFactorRequired();
      // « Voir comme » (EQ-19): while a view is open on this session, the request is the member's, read only. Decided
      // here, from the server's row, for every guarded route at once: no route chooses, no parameter asks.
      const seen = await views(own.sessionId, own);
      // The page still shows a view that ended in between: never its own rights under a band that says otherwise.
      const believed = namedViewOf(request);
      if (believed !== null && believed !== seen?.state.viewId) throw new ViewAsGone();
      if (seen !== null) {
        if (!isShownInAView(request.method, request.routeOptions.url ?? request.url))
          throw new ViewAsReadOnly();
        // From here every query of the request runs read only (`requestMode`): Postgres refuses a write whatever the
        // code. Without the request's mode nothing could hold that promise, so the view answers nothing.
        const mode = requestMode.getStore();
        if (mode === undefined) throw new Error('a view is served only inside the request mode');
        mode.readOnly = true;
      }
      const session = seen === null ? own : { user: seen.actor.user, membership: seen.actor.membership };
      if (!roles.includes(session.user.role)) throw new RoleForbidden();
      // An operator, chatter or manager alike, reaches only the creators of his list, on every route that names one in
      // its path: her content, her ideas, her suggestions, her scripts (Charles, recette 05/11, reco 8). His team role
      // widens the team he sees, never the creators (ADR 0023). A chatter's list is the one routed to him, which holds
      // those his shift opens: the route then says what he may do there.
      const named = CreatorParamSchema.safeParse(request.params);
      if (session.user.role === 'operator' && named.success) {
        const { creatorIds, routedCreatorIds } = session.user;
        if (![...creatorIds, ...routedCreatorIds].includes(named.data.creatorId))
          throw new CreatorForbidden();
      }
      request.user = session.user;
      request.membership = session.membership;
      request.viewAs = seen?.state ?? null;
    };
}

/**
 * Route guard for sensitive actions, after `requireRole` (ADR 0016, ADR 0046 § 3): the password and the code must have
 * been given on this session less than 10 minutes ago (a sign-in through the code, `POST /v1/auth/reauthenticate`, or a
 * passkey gesture on `POST /v1/auth/passkey/confirm`, ADR 0053 § 4), otherwise 403 `reauthentication_forbidden` and the
 * page asks again. A session's age says nothing: a sign-in from a trusted device or by a passkey asked for none.
 */
export function createRequireRecentLogin(
  auth: Auth,
  db: Database,
  now: () => Date = () => new Date(),
): preValidationAsyncHookHandler {
  return createRequireConfirmedWithin(auth, db, RECENT_LOGIN_MS, 'reauthenticatedAt', now);
}

/**
 * The same guard with its own window and stamp: adding a passkey asks for the password and the code themselves within
 * the last 5 minutes, a gesture on another key never counts (ADR 0053 § 2).
 */
export function createRequireConfirmedWithin(
  auth: Auth,
  db: Database,
  withinMs: number,
  stamp: 'reauthenticatedAt' | 'codeConfirmedAt',
  now: () => Date = () => new Date(),
): preValidationAsyncHookHandler {
  return async (request) => {
    const result = await sessionOf(auth, db, request, now());
    if (result === null) throw new SessionUnauthenticated();
    const confirmedAt = result.session[stamp];
    if (confirmedAt === null || confirmedAt === undefined) throw new ReauthenticationRequired();
    if (now().getTime() - confirmedAt.getTime() > withinMs) throw new ReauthenticationRequired();
  };
}

/** Whether the password is the account's, checked against its credential the way Better Auth's sign-in does. */
export async function passwordMatches(auth: Auth, userId: string, password: string): Promise<boolean> {
  const context = await auth.$context;
  const accounts = await context.internalAdapter.findAccounts(userId);
  const hash = accounts.find((account) => account.providerId === 'credential')?.password;
  if (hash === null || hash === undefined) return false;
  return context.password.verify({ hash, password });
}

/**
 * How long a code the authenticator gave stays spent: Better Auth takes it in its 30 s step and the ones on either side,
 * so 90 s at most, and a little more for the clocks.
 */
const SPENT_CODE_SECONDS = 120;

/** The `verification` row that says a code of the account was taken: its id, hashed, never the code in clear. */
const spentCodeId = (userId: string, code: string): string =>
  `totp-spent-${createHash('sha256').update(`${userId}:${code}`).digest('base64url')}`;

/**
 * Takes the account's code once (recette SEC-03, RFC 6238 § 5.2): `false` when it was already taken in its window, by
 * another sign-in or a confirmation, so that a code read over a shoulder or on a lure page never serves twice. The row's
 * primary key makes two simultaneous claims one. Taken before Better Auth checks it; `releaseCode` gives back a code it
 * then refused, so that a typo never spends a right code.
 */
export async function claimCode(db: Database, userId: string, code: string): Promise<boolean> {
  const id = spentCodeId(userId, code);
  // The account's codes forgotten since go with it: nothing purges `verification`, so its rows stay a handful.
  await db
    .delete(schema.verification)
    .where(
      and(
        eq(schema.verification.value, userId),
        sql`${schema.verification.identifier} like 'totp-spent-%'`,
        sql`${schema.verification.expiresAt} <= now()`,
        sql`${schema.verification.id} <> ${id}`,
      ),
    );
  const expiresAt = sql`now() + make_interval(secs => ${SPENT_CODE_SECONDS})`;
  const claimed = await db
    .insert(schema.verification)
    .values({ id, identifier: id, value: userId, expiresAt })
    .onConflictDoUpdate({
      target: schema.verification.id,
      set: { expiresAt, updatedAt: sql`now()` },
      setWhere: sql`${schema.verification.expiresAt} <= now()`,
    })
    .returning({ id: schema.verification.id });
  return claimed.length > 0;
}

export async function releaseCode(db: Database, userId: string, code: string): Promise<void> {
  await db.delete(schema.verification).where(eq(schema.verification.id, spentCodeId(userId, code)));
}

/**
 * Whether the code is the account's, on the signed-in session: the authenticator's, or a backup code, which is then
 * used up. Better Auth's refusals are a wrong code; anything else (the database, the secret) is an error.
 */
async function codeMatches(
  auth: Auth,
  db: Database,
  request: FastifyRequest,
  userId: string,
  code: SecondFactorCode,
): Promise<boolean> {
  const headers = authHeaders(request);
  try {
    if (isBackupCode(code))
      await auth.api.verifyBackupCode({ headers, body: { code, disableSession: true } });
    else {
      if (!(await claimCode(db, userId, code))) return false;
      try {
        await auth.api.verifyTOTP({ headers, body: { code } });
      } catch (error) {
        await releaseCode(db, userId, code);
        throw error;
      }
    }
    return true;
  } catch (error) {
    if (isAPIError(error)) return false;
    throw error;
  }
}

/**
 * The password, then a code, of the signed-in account (ADR 0046 § 3): the password first, so a wrong one never uses up a
 * backup code. False when either is wrong.
 */
export async function identityConfirmed(
  auth: Auth,
  db: Database,
  request: FastifyRequest,
  userId: string,
  password: string,
  code: SecondFactorCode,
): Promise<boolean> {
  return (
    (await passwordMatches(auth, userId, password)) && (await codeMatches(auth, db, request, userId, code))
  );
}

type Membership = Pick<Me, 'team' | 'teamScope'>;

/**
 * The account's team role and scope (ADR 0024), read through `withMember`: the scope is the one the database policies
 * apply, never a second computation. No row, no membership; a row that does not validate has already failed
 * `withMember`, like here.
 */
export function membership(db: Database, userId: string): Promise<Membership> {
  return withMember(db, userId, async (tx, teamScope) => {
    const [row] = await tx
      .select({ role: schema.teamMembers.teamRole, status: schema.teamMembers.status })
      .from(schema.teamMembers)
      .where(eq(schema.teamMembers.userId, userId));
    return { team: row === undefined ? null : TeamMembershipSchema.parse(row), teamScope };
  });
}

/** The account's own preferences, read as itself (`user_preferences`, own row only); the defaults without a row. */
export function preferencesOf(db: Database, userId: string): Promise<MePreferences> {
  return withMember(db, userId, async (tx) => {
    const [row] = await tx
      .select({ sounds: schema.userPreferences.soundsEnabled })
      .from(schema.userPreferences)
      .where(eq(schema.userPreferences.userId, userId));
    return row ?? DEFAULT_ME_PREFERENCES;
  });
}

/** Writes the account's own row, made at its first choice, and answers what is stored. */
export function savePreferences(
  db: Database,
  userId: string,
  preferences: MePreferences,
): Promise<MePreferences> {
  return withMember(db, userId, async (tx) => {
    const [row] = await tx
      .insert(schema.userPreferences)
      .values({ userId, soundsEnabled: preferences.sounds })
      .onConflictDoUpdate({
        target: schema.userPreferences.userId,
        set: { soundsEnabled: preferences.sounds, updatedAt: sql`now()` },
      })
      .returning({ sounds: schema.userPreferences.soundsEnabled });
    return row ?? preferences;
  });
}

/** Whether the account is a team member marked `left`; the owner and an account without a team row never are. */
async function hasLeftTeam(db: Database, userId: string): Promise<boolean> {
  const { team } = await membership(db, userId);
  return team?.status === 'left';
}

/** Whether the account is a creator's own whose creator is archived (ADR 0071 § 2); no other account ever is. */
async function isArchivedCreatorAccount(db: Database, userId: string): Promise<boolean> {
  const [row] = await db
    .select({ id: schema.user.id })
    .from(schema.user)
    .innerJoin(schema.creators, sql`${schema.creators.id} = any(${schema.user.creatorIds})`)
    .where(
      and(
        eq(schema.user.id, userId),
        eq(schema.user.role, 'creator'),
        sql`${schema.creators.archivedAt} is not null`,
      ),
    )
    .limit(1);
  return row !== undefined;
}

/**
 * What `/v1/me` answers for an account, read without a request: the redeem of an invitation link (EQ-10) answers it for
 * the session it has just opened. `null` for a row that does not validate, as for a session.
 */
export async function meOf(db: Database, shiftCreators: ShiftCreators, row: AccountRow): Promise<Me | null> {
  const signedIn = await userOf(db, shiftCreators, row);
  if (signedIn === null) return null;
  return {
    ...signedIn.user,
    ...(signedIn.membership ?? (await membership(db, signedIn.user.id))),
    preferences: await preferencesOf(db, signedIn.user.id),
    viewAs: null,
  };
}

/**
 * The user an extension link names, read as a session would read him (his creators, his shift's, ADR 0025), without a
 * request: the copilot panel writes with the link, never with the dashboard's cookie (ADR 0066 § 7, ADR 0086 § 8).
 * `null` for an account gone, a member who left, or a row that does not validate.
 */
export async function currentUserById(
  db: Database,
  shiftCreators: ShiftCreators,
  userId: string,
): Promise<CurrentUser | null> {
  return (await resolveActor(db, shiftCreators, userId))?.user ?? null;
}

/** Who an account is right now, read without a request: what a session's guard reads, by the account's id. */
export interface ResolvedActor {
  readonly user: CurrentUser;
  /** Always read, the owner's and a creator's too (as `/v1/me` does): never `null` for « not read ». */
  readonly membership: Pick<Me, 'team' | 'teamScope'>;
  readonly secondFactorEnabled: boolean;
}

/**
 * The actor of an account read without a request, by the same rules as `requireRole` reads a session (ADR 0026 § 4):
 * his creators, those his shift opens (ADR 0025), his team role and scope (ADR 0024), and whether his second factor is
 * active (ADR 0046 § 1). `null` for an account gone, a member who left, a creator archived, or a row that does not
 * validate. Every door that acts for a person without his cookie (the extension link, the connected agents of ADR 0105)
 * reads him here, so that a rule of access that changes, changes for all of them.
 */
export async function resolveActor(
  db: Database,
  shiftCreators: ShiftCreators,
  userId: string,
): Promise<ResolvedActor | null> {
  const [row] = await db
    .select({
      id: schema.user.id,
      email: schema.user.email,
      name: schema.user.name,
      role: schema.user.role,
      creatorIds: schema.user.creatorIds,
      twoFactorEnabled: schema.user.twoFactorEnabled,
    })
    .from(schema.user)
    .where(eq(schema.user.id, userId));
  if (row === undefined) return null;
  const signedIn = await userOf(db, shiftCreators, row);
  if (signedIn === null) return null;
  return {
    user: signedIn.user,
    membership: signedIn.membership ?? (await membership(db, userId)),
    secondFactorEnabled: row.twoFactorEnabled,
  };
}

export interface NewOwner {
  readonly email: string;
  readonly name: string;
  readonly password: string;
}

/**
 * Creates an `owner` account (there is no public sign-up): the user, its password account, the role, and the
 * audit line, in that order. Refuses an email that already exists, and a password known from a data breach when a
 * check is given (`pnpm owner:create` always gives the app's). The account activates its second factor at its first
 * sign-in (ADR 0046).
 */
export async function createOwner(
  auth: Auth,
  db: Database,
  owner: NewOwner,
  passwordBreaches?: PasswordBreachCheck,
): Promise<{ userId: string }> {
  if (owner.password.length < MIN_PASSWORD_LENGTH) {
    throw new DomainError(
      'password_invalid',
      `Mot de passe trop court (${String(MIN_PASSWORD_LENGTH)} minimum)`,
    );
  }
  if (passwordBreaches !== undefined && (await passwordBreaches(owner.password))) {
    throw new DomainError(
      'password_invalid',
      'Ce mot de passe circule dans des fuites de données connues, choisis-en un autre',
    );
  }
  const context = await auth.$context;
  const email = owner.email.toLowerCase();
  if ((await context.internalAdapter.findUserByEmail(email)) !== null) {
    throw new DomainError('user_conflict', 'Un compte existe déjà avec cet email');
  }
  const user = await context.internalAdapter.createUser(
    { email, name: owner.name, emailVerified: true },
    { method: 'admin' },
  );
  await context.internalAdapter.linkAccount({
    userId: user.id,
    providerId: 'credential',
    accountId: user.id,
    password: await context.password.hash(owner.password),
  });
  await db.update(schema.user).set({ role: 'owner' }).where(eq(schema.user.id, user.id));
  await db.insert(schema.auditLog).values({
    id: newId(AuditEntryIdSchema),
    userId: null,
    action: 'user.role_changed',
    entity: 'user',
    entityId: user.id,
    details: { role: 'owner', via: 'owner:create' },
  });
  return { userId: user.id };
}
