/**
 * What the HTTP layer and the jobs need to know about an error that came from Postgres, wherever the driver or
 * Drizzle wrapped it (`DrizzleQueryError` keeps the driver's error in `cause`). Recette of 05/11, MOT-01 and
 * MOT-05 to MOT-07.
 */

const MAX_CAUSES = 5;

// Postgres SQLSTATE classes and codes that mean « the database cannot answer right now », not « the request is
// wrong »: connection exceptions (08), admin or crash shutdown (57P01 to 57P03), too many connections (53300).
const UNAVAILABLE_SQLSTATES = new Set(['57P01', '57P02', '57P03', '53300']);
const UNAVAILABLE_NODE_CODES = new Set(['ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT', 'EPIPE', 'ENOTFOUND']);
// node-postgres says these in words only.
const UNAVAILABLE_MESSAGES = [
  'timeout exceeded when trying to connect',
  'Connection terminated',
  'Client has encountered a connection error',
];

function causes(error: unknown): unknown[] {
  const chain: unknown[] = [];
  let current: unknown = error;
  while (current !== undefined && current !== null && chain.length < MAX_CAUSES) {
    chain.push(current);
    current = current instanceof Error ? current.cause : undefined;
  }
  return chain;
}

function codeOf(error: unknown): string | undefined {
  if (typeof error !== 'object' || error === null || !('code' in error)) return undefined;
  return typeof error.code === 'string' ? error.code : undefined;
}

/** The SQLSTATE of the first Postgres error in the chain, if any. */
export function postgresCode(error: unknown): string | undefined {
  for (const link of causes(error)) {
    const code = codeOf(link);
    if (code !== undefined && /^[0-9A-Z]{5}$/u.test(code)) return code;
  }
  return undefined;
}

// Node's fetch (undici) wraps a refused or reset connection in `TypeError: fetch failed`: that is a provider out
// there (xAI, Telegram, Reveal), not the database, and must not read as « database unavailable » (relecture #538).
function isOutboundFetch(chain: readonly unknown[]): boolean {
  return chain.some((link) => link instanceof TypeError && link.message === 'fetch failed');
}

/** The database is down, restarting or out of connections: 503 and retry, never 500. */
export function isDatabaseUnavailable(error: unknown): boolean {
  const chain = causes(error);
  if (isOutboundFetch(chain)) return false;
  return chain.some((link) => {
    const code = codeOf(link);
    if (code !== undefined && (code.startsWith('08') || UNAVAILABLE_SQLSTATES.has(code))) return true;
    if (code !== undefined && UNAVAILABLE_NODE_CODES.has(code)) return true;
    return link instanceof Error && UNAVAILABLE_MESSAGES.some((message) => link.message.includes(message));
  });
}

/**
 * A write Postgres refused because the request is served read only (« Voir comme », EQ-19: SQLSTATE 25006,
 * `read_only_sql_transaction`). The refusal is the rule working, not a fault of the server.
 */
export function isReadOnlyRefusal(error: unknown): boolean {
  return postgresCode(error) === '25006';
}

function detailOf(error: unknown): string {
  for (const link of causes(error)) {
    if (typeof link === 'object' && link !== null && 'detail' in link && typeof link.detail === 'string') {
      return link.detail;
    }
  }
  return '';
}

/**
 * A foreign key pointed at a row that does not exist: an id the client sent is unknown. Only on insert or update
 * (« is not present in table »): a delete refused because rows still point at it (« is still referenced ») is not a
 * missing reference and stays a server error until its route says otherwise (relecture #538).
 */
export function isMissingReference(error: unknown): boolean {
  return postgresCode(error) === '23503' && detailOf(error).includes('is not present in table');
}

/**
 * U+0000, which Postgres refuses in any text value (`invalid byte sequence for encoding "UTF8": 0x00`). It carries
 * no meaning in a message or a name, so the API drops it from what it is given (CLAUDE.md rule 4: a fan's message is
 * data and must never stop the engine).
 */
// eslint-disable-next-line no-control-regex -- the control character is the point
const NUL = /\u0000/gu;

export function withoutNul(text: string): string {
  return text.includes('\u0000') ? text.replace(NUL, '') : text;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null) return false;
  const proto: unknown = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

/**
 * How deep a request's JSON may nest. No contract of the API goes past a handful of levels; a body nested thousands
 * deep is forged, and walking it recursively would overflow the stack (recette 07/11, BIL-03).
 */
const JSON_DEPTH_MAX = 64;

/** Whether `value` nests deeper than `max` arrays or objects, measured without recursion. */
export function isNestedDeeperThan(value: unknown, max: number = JSON_DEPTH_MAX): boolean {
  const pending: (readonly [unknown, number])[] = [[value, 0]];
  for (let next = pending.pop(); next !== undefined; next = pending.pop()) {
    const [current, depth] = next;
    if (!Array.isArray(current) && !isPlainObject(current)) continue;
    if (depth >= max) return true;
    for (const inner of Object.values(current)) pending.push([inner, depth + 1]);
  }
  return false;
}

/**
 * A copy of a JSON value with U+0000 dropped from every string, keys included. Anything that is not JSON (a Buffer
 * of a signed webhook or an upload, a stream) is returned untouched: its bytes are the point (relecture #538).
 */
export function jsonWithoutNul(value: unknown): unknown {
  if (typeof value === 'string') return withoutNul(value);
  if (Array.isArray(value)) return value.map(jsonWithoutNul);
  if (isPlainObject(value)) {
    return Object.fromEntries(
      Object.entries(value).map(([key, inner]) => [withoutNul(key), jsonWithoutNul(inner)]),
    );
  }
  return value;
}

const MESSAGE_MAX = 300;

function isShortLine(message: string): boolean {
  return message.length <= MESSAGE_MAX && !message.includes('\n');
}

function shortLine(message: string): string {
  const line = message.replace(/\s*\n\s*/gu, ' ');
  return line.length <= MESSAGE_MAX ? line : `${line.slice(0, MESSAGE_MAX - 1)}…`;
}

/**
 * An error safe to hand to the job runner and to the logs: U+0000 dropped from its message (Graphile stores the
 * message in a text column and would fail on it, killing the process, MOT-01), no SQL parameters (Drizzle
 * copies them into its message, MOT-10), and any other message on one line of at most 300 characters.
 */
export function storableError(error: unknown): Error {
  if (!(error instanceof Error)) return new Error(withoutNul(String(error)));
  const code = postgresCode(error);
  // Drizzle writes « Failed query: <sql>\nparams: <values> »: the query helps, the values are someone's data. Cut
  // whatever the cause, a connection reset in the middle of a query included (relecture #585).
  const hasParams = error.message.includes('\nparams:');
  const isQuery = code !== undefined || hasParams;
  if (!isQuery && !error.message.includes('\u0000') && isShortLine(error.message)) return error;
  const query = withoutNul(error.message.split('\nparams:')[0] ?? '');
  // Any other message is bounded to one short line: a library may quote what it was given (`JSON.parse` quotes the
  // start of the text), and this message is kept in `last_error` and the logs (relecture des données gardées, 06/11).
  const message = !isQuery ? shortLine(query) : code === undefined ? query : `${query} [SQLSTATE ${code}]`;
  const safe = new Error(message);
  safe.name = error.name;
  const frames = (error.stack ?? '').split('\n').filter((line) => line.startsWith('    at '));
  safe.stack = [`${error.name}: ${message}`, ...frames].join('\n');
  return safe;
}
