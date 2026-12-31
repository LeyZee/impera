import { createHmac, timingSafeEqual } from 'node:crypto';

import type { DeliveryRead, DeliveryRequest } from '../../domain/sales-feed';

import { RevealDeliverySchema } from './wire';

/** Reveal's documentation: a delivery signed more than 5 minutes away from now is refused. */
const SIGNATURE_TOLERANCE_SECONDS = 5 * 60;

interface Signed {
  readonly at: number;
  readonly signatures: readonly Buffer[];
  readonly key: Buffer;
  /** What comes before the raw body in what is signed. */
  readonly prefix: string;
}

const MAX_HEADER = 1024;
const seconds = (value: string | undefined): number | null =>
  value !== undefined && /^\d{1,12}$/.test(value) ? Number(value) : null;

/**
 * Standard Webhooks (Reveal's documentation of 26/12/2026): `webhook-signature` is `v1,<base64>[ v1,<base64>…]`, each
 * `HMAC-SHA256(key, "<webhook-id>.<webhook-timestamp>.<raw body>")`, the key being the base64 behind `whsec_`.
 */
function standard(headers: DeliveryRequest['headers'], secret: string): Signed | null {
  const id = headers['webhook-id'];
  const at = seconds(headers['webhook-timestamp']);
  const header = headers['webhook-signature'];
  if (id === undefined || id.length > MAX_HEADER || at === null) return null;
  if (header === undefined || header.length > MAX_HEADER) return null;
  const signatures = header
    .split(' ')
    .filter((part) => part.startsWith('v1,'))
    .map((part) => Buffer.from(part.slice(3), 'base64'));
  const key = Buffer.from(secret.replace(/^whsec_/, ''), 'base64');
  // An empty key would sign anything.
  if (signatures.length === 0 || key.length === 0) return null;
  return { at, signatures, key, prefix: `${id}.${headers['webhook-timestamp'] ?? ''}.` };
}

/** The first documentation (02/11/2026): `X-Reveal-Signature: t=<seconds>,v1=<hex>`, over `"<t>.<raw body>"`. */
function first(headers: DeliveryRequest['headers'], secret: string): Signed | null {
  const header = headers['x-reveal-signature'];
  if (header === undefined || header.length > MAX_HEADER || secret === '') return null;
  let at: number | null = null;
  const signatures: Buffer[] = [];
  for (const part of header.split(',')) {
    const [name, value] = part.trim().split('=', 2);
    if (value === undefined) continue;
    if (name === 't') at = seconds(value) ?? at;
    if (name === 'v1' && /^[0-9a-f]{64}$/i.test(value)) signatures.push(Buffer.from(value, 'hex'));
  }
  if (at === null || signatures.length === 0) return null;
  return { at, signatures, key: Buffer.from(secret), prefix: `${String(at)}.` };
}

/**
 * Checks a delivery of Reveal's webhooks (ADR 0050 § 3), signed one way or the other: over the raw bytes as they came
 * (never a re-serialised JSON), compared in constant time, within 5 minutes of now either way. Only then is the body
 * parsed, for its delivery id and its position in the register.
 */
export function readRevealDelivery(request: DeliveryRequest): DeliveryRead {
  const signed = standard(request.headers, request.secret) ?? first(request.headers, request.secret);
  if (signed === null) return { ok: false, reason: 'unsigned' };
  if (Math.abs(request.now.getTime() / 1000 - signed.at) > SIGNATURE_TOLERANCE_SECONDS) {
    return { ok: false, reason: 'stale' };
  }
  const expected = createHmac('sha256', signed.key).update(signed.prefix).update(request.rawBody).digest();
  const holds = signed.signatures.some(
    (given) => given.length === expected.length && timingSafeEqual(given, expected),
  );
  if (!holds) return { ok: false, reason: 'bad_signature' };
  let json: unknown;
  try {
    json = JSON.parse(request.rawBody.toString('utf8'));
  } catch {
    return { ok: false, reason: 'malformed' };
  }
  const parsed = RevealDeliverySchema.safeParse(json);
  if (!parsed.success) return { ok: false, reason: 'malformed' };
  return {
    ok: true,
    deliveryId: parsed.data.id,
    event: parsed.data.event.slice(0, 64),
    position: parsed.data.data.cursor,
  };
}
