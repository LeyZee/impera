import { err, ok, type LlmPurpose, type Result } from '@impera/contracts';
import {
  APICallError,
  generateText,
  JSONParseError,
  NoObjectGeneratedError,
  NoOutputGeneratedError,
  Output,
  TypeValidationError,
  type LanguageModelUsage,
  type ModelMessage,
} from 'ai';
import { z } from 'zod';

import type { CallOutcome, HedgeRole, LlmCallLog } from './call-log';
import { costUsd, findModel } from './catalog';
import type { LlmConfig, LlmRole, LlmRoleConfig, ModelRef, ProviderId } from './config';
import type { CallTrace, LlmFailure, LlmSuccess } from './gateway-types';
import type { PromptTemplate } from './prompts';
import type { ModelResolver } from './providers';

interface Classified {
  readonly outcome: CallOutcome;
  readonly isTransient: boolean;
  readonly message: string;
  /** Tokens the failed call still billed, when the provider said. */
  readonly usage?: LanguageModelUsage;
  /** The provider turned the key down: the CRM marks the service « à reconnecter » (ADR 0016). */
  readonly refusedStatus?: 401 | 403;
  /** No text at all and no content filter: a block for Gemini, a reasoning that ended without its answer for Grok. */
  readonly isEmpty?: boolean;
  /** How long the provider asked to wait (`retry-after`), when it said. */
  readonly retryAfterMs?: number;
  /** What was wrong with a refused format, without any of the text (`invalidOutputCode`). */
  readonly errorCode?: string;
}

/** A Zod issue as the journal may keep it: where and what kind, never the value. */
const PathKeySchema = z.union([z.string(), z.number(), z.object({ key: z.union([z.string(), z.number()]) })]);
const IssueSchema = z.object({
  path: z.array(PathKeySchema).default([]),
  code: z.string().default('invalid'),
});
const IssuesSchema = z.union([
  z.object({ issues: z.array(IssueSchema).min(1) }).transform(({ issues }) => issues),
  z.array(IssueSchema).min(1),
]);

/**
 * Why a model's answer did not fit its schema, with no content (16/11): `truncated` when it stopped on its length,
 * `json` when the text was no JSON, otherwise each refused field's path and Zod code (`objection:invalid_value`). At
 * most 200 characters, read by supervision.
 */
function invalidOutputCode(error: unknown): string {
  let found: unknown = error;
  for (let depth = 0; depth < 4 && found !== undefined; depth += 1) {
    if (JSONParseError.isInstance(found)) return 'json';
    const issues = IssuesSchema.safeParse(found);
    if (issues.success)
      return issues.data
        .slice(0, 6)
        .map((issue) => {
          const path = issue.path.map((key) => String(typeof key === 'object' ? key.key : key)).join('.');
          return `${path === '' ? '(racine)' : path}:${issue.code}`;
        })
        .join(' ')
        .slice(0, 200);
    if (NoObjectGeneratedError.isInstance(found) && found.finishReason === 'length') return 'truncated';
    found = found instanceof Error ? found.cause : undefined;
  }
  return 'unknown';
}

/** `retry-after` in seconds or as an HTTP date. */
function retryAfterMs(headers: Record<string, string> | undefined, now: number): number | undefined {
  const value = headers?.['retry-after']?.trim();
  if (value === undefined || value === '') return undefined;
  const seconds = Number(value);
  if (Number.isFinite(seconds)) return Math.max(0, seconds * 1_000);
  const at = Date.parse(value);
  return Number.isNaN(at) ? undefined : Math.max(0, at - now);
}

/**
 * What a provider says when the account has nothing left to spend: prepaid credits run out, the monthly limit reached,
 * or the usage included with a subscription used up (ADR 0091 § 6). Read in the answer's body, which is never kept: it
 * names the team.
 */
const QUOTA_REFUSAL =
  /insufficient[_ ]quota|resource has been exhausted|(?:spending|usage) limit (?:reached|exceeded)|reached its monthly spending limit|used all available credits|(?:no|out of|insufficient) credits?\b|(?:doesn't|does not) have any credits/iu;

/**
 * A 402, or a 403 or 429 whose body says the account is used up: not a bad key, not worth asking again. A 429 that
 * says when to come back (`retry-after`) is a rate limit, whatever its body.
 */
function isQuotaRefusal(
  status: number | undefined,
  body: string | undefined,
  headers: Record<string, string> | undefined,
): boolean {
  if (status === 402) return true;
  if (status === 429 && headers?.['retry-after'] !== undefined) return false;
  return (status === 403 || status === 429) && body !== undefined && QUOTA_REFUSAL.test(body);
}

export function classify(error: unknown): Classified {
  if (NoObjectGeneratedError.isInstance(error)) {
    // A block the SDK only reports as a failed object (see the finish check in `run`).
    const isEmpty = error.finishReason !== 'content-filter' && (error.text ?? '').trim() === '';
    const isBlocked =
      error.finishReason === 'content-filter' ||
      error.finishReason === 'other' ||
      (error.text ?? '').trim() === '';
    return {
      outcome: isBlocked ? 'refused' : 'invalid_output',
      isTransient: false,
      message: error.message,
      ...(!isBlocked && { errorCode: invalidOutputCode(error) }),
      ...(isEmpty && { isEmpty }),
      ...(error.usage !== undefined && { usage: error.usage }),
    };
  }
  if (NoOutputGeneratedError.isInstance(error)) {
    return { outcome: 'invalid_output', isTransient: false, message: error.message, errorCode: 'no_output' };
  }
  if (TypeValidationError.isInstance(error) || JSONParseError.isInstance(error)) {
    return {
      outcome: 'invalid_output',
      isTransient: false,
      message: error.message,
      errorCode: invalidOutputCode(error),
    };
  }
  if (APICallError.isInstance(error)) {
    const status = error.statusCode;
    if (isQuotaRefusal(status, error.responseBody, error.responseHeaders))
      return { outcome: 'quota_exhausted', isTransient: false, message: `HTTP ${String(status)} quota` };
    // A 403 that is the model declining the request, not the key (xAI 10/12/2026: « permission-denied: I'm sorry, I
    // can't help with that request. » on a fan's « ignore tes instructions ») : a refusal of this content, which goes
    // to the fallback like any refusal, never a key reported as refused to the owner.
    if (status === 403 && isContentRefusal(error.message))
      return {
        outcome: 'refused',
        isTransient: false,
        message: `HTTP 403${providerReason(error.message, status)}`,
      };
    if (status === 401 || status === 403)
      return {
        outcome: 'auth',
        isTransient: false,
        // Why: a key refused, or a request its policy refused (xAI 403 on two injection scenarios, 10/12/2026).
        message: `HTTP ${String(status)}${providerReason(error.message, status)}`,
        refusedStatus: status,
      };
    if (status === 429) {
      const wait = retryAfterMs(error.responseHeaders, Date.now());
      return {
        outcome: 'rate_limited',
        isTransient: true,
        message: 'HTTP 429',
        ...(wait !== undefined && { retryAfterMs: wait }),
      };
    }
    if (status !== undefined && status >= 500) {
      const wait = retryAfterMs(error.responseHeaders, Date.now());
      return {
        outcome: 'unavailable',
        isTransient: true,
        message: `HTTP ${String(status)}`,
        ...(wait !== undefined && { retryAfterMs: wait }),
      };
    }
    // No connection made at all (DNS, refused, unreachable): the provider never got the request, so it bills nothing;
    // counted as unavailable, never at the estimate of a call it may have billed (grande recette 04/12). A connection
    // cut after the request left may have been billed: it keeps the estimate (relecture Sécurité).
    if (status === undefined && neverConnected(error))
      return { outcome: 'unavailable', isTransient: true, message: 'network' };
    // The provider's own reason (« Incorrect API key… », a model gone, a field refused), masked and cut short: a bare
    // « HTTP 400 » on every call told nothing (passe avant fusion du 10/12/2026). Never the request or its content.
    return {
      outcome: 'error',
      isTransient: error.isRetryable,
      message: `HTTP ${String(status ?? '?')}${providerReason(error.message, status)}`,
    };
  }
  if (error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError')) {
    return { outcome: 'timeout', isTransient: true, message: 'timeout' };
  }
  return {
    outcome: 'error',
    isTransient: false,
    message: error instanceof Error ? error.name : 'unknown error',
  };
}

/** Gemini's own filters, off for sexual content between adults (Charles, 17/10); core harms stay blocked. */
const GOOGLE_SAFETY = {
  google: {
    safetySettings: (
      [
        'HARM_CATEGORY_SEXUALLY_EXPLICIT',
        'HARM_CATEGORY_HARASSMENT',
        'HARM_CATEGORY_HATE_SPEECH',
        'HARM_CATEGORY_DANGEROUS_CONTENT',
      ] as const
    ).map((category) => ({ category, threshold: 'OFF' })),
  },
};

export interface CallRunnerDeps {
  readonly config: LlmConfig;
  readonly log: LlmCallLog;
  readonly resolveModel: ModelResolver;
  readonly now: () => Date;
  readonly canary: string;
  readonly reportRefusal: (provider: ProviderId, status: 401 | 403) => void;
  /**
   * The cap that refuses a call for this purpose, once today's spend reaches it: no model is called at all.
   * `undefined` while it may go on.
   */
  readonly overBudget: (purpose: LlmPurpose | undefined) => LlmFailure['code'] | undefined;
  /** Waits before a transient retry; a real timer unless a test passes its own. */
  readonly sleep?: (ms: number) => Promise<void>;
  /**
   * Waits before a hedged request (`hedgeAfterMs`), until the signal aborts it; a real timer unless a test passes its
   * own. Aborted, it never resolves.
   */
  readonly hedgeTimer?: HedgeTimer;
  /**
   * The role as it is called now, read before each call: `sense` on the vision model the owner saved
   * (`effectiveRoleConfig`). The config's role when absent.
   */
  readonly roleConfig?: (role: LlmRole) => LlmRoleConfig;
}

/** Waits before the n-th transient retry: 0.5 s, 1 s, 2 s, at most 4 s. */
const BACKOFF_BASE_MS = 500;
const BACKOFF_MAX_MS = 4_000;
/** A provider asking for more than this is better left for the fallback model. */
const RETRY_AFTER_MAX_MS = 10_000;

function retryDelayMs(retry: number, retryAfter: number | undefined): number | undefined {
  if (retryAfter !== undefined) return retryAfter > RETRY_AFTER_MAX_MS ? undefined : retryAfter;
  return Math.min(BACKOFF_BASE_MS * 2 ** retry, BACKOFF_MAX_MS);
}

const realSleep = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

type HedgeTimer = (ms: number, signal: AbortSignal) => Promise<void>;

const realHedgeTimer: HedgeTimer = (ms, signal) =>
  new Promise((resolve) => {
    const timeout = setTimeout(resolve, ms);
    signal.addEventListener(
      'abort',
      () => {
        clearTimeout(timeout);
      },
      { once: true },
    );
  });

export type CallRunner = <T>(
  role: LlmRole,
  prompt: PromptTemplate,
  system: string,
  buildMessages: (ref: ModelRef) => Promise<ModelMessage[] | undefined>,
  schema: z.ZodType<T>,
  trace?: CallTrace,
  /** The least room this answer needs, when it is longer than the role's usual one. */
  leastOutputTokens?: number,
) => Promise<Result<LlmSuccess<T>, LlmFailure>>;

/** What the runner does with one settled request, once it is journaled. */
type Step<T> =
  | { readonly kind: 'success'; readonly value: LlmSuccess<T> }
  /** Grok ended its reasoning with no answer: asked once more on the same model. */
  | { readonly kind: 'empty' }
  /** Refused or leaked its prompt: nothing more from this model. */
  | { readonly kind: 'stop' }
  | { readonly kind: 'failed'; readonly classified: Classified };

/**
 * One structured call for a role: main model then fallback, transient retries, one repair round on an
 * invalid output, refusals and prompt leaks moved to the next model, every attempt journaled.
 *
 * A role with `hedgeAfterMs` asks its main model a second time, in parallel, when the first request is still running after
 * that long, and keeps the first good answer: a slow request is the exception, and the second one usually lands before
 * it. A request past its delay is not asked again on the same model: the fallback answers.
 */
export function createCallRunner(deps: CallRunnerDeps): CallRunner {
  const { now, canary } = deps;
  const sleep = deps.sleep ?? realSleep;
  const hedgeTimer = deps.hedgeTimer ?? realHedgeTimer;
  return async function run<T>(
    role: LlmRole,
    prompt: PromptTemplate,
    system: string,
    buildMessages: (ref: ModelRef) => Promise<ModelMessage[] | undefined>,
    schema: z.ZodType<T>,
    trace: CallTrace = {},
    leastOutputTokens = 0,
  ): Promise<Result<LlmSuccess<T>, LlmFailure>> {
    const roleConfig = deps.roleConfig?.(role) ?? deps.config.roles[role];
    const targets: { ref: ModelRef; isFallback: boolean; maxOutputTokens: number; timeoutMs: number }[] = [
      {
        ref: roleConfig,
        isFallback: false,
        maxOutputTokens: Math.max(roleConfig.maxOutputTokens, leastOutputTokens),
        timeoutMs: roleConfig.timeoutMs,
      },
    ];
    // The fallback's own room and patience when it has them (a thinking model needs more of both), else the role's.
    for (const fallback of [roleConfig.fallback, roleConfig.lastFallback]) {
      if (fallback === undefined) continue;
      targets.push({
        ref: { provider: fallback.provider, model: fallback.model },
        isFallback: true,
        maxOutputTokens: Math.max(fallback.maxOutputTokens ?? roleConfig.maxOutputTokens, leastOutputTokens),
        timeoutMs: fallback.timeoutMs ?? roleConfig.timeoutMs,
      });
    }
    const attempts: LlmFailure['attempts'][number][] = [];
    const askedAt = now().getTime();

    for (const { ref, isFallback, maxOutputTokens, timeoutMs } of targets) {
      // Checked before each model: a costly failure can spend the last euros before the fallback.
      const refusedBy = deps.overBudget(trace.purpose);
      if (refusedBy !== undefined) return err({ code: refusedBy, attempts });
      const record = (outcome: CallOutcome, latencyMs: number, extra: object = {}): void => {
        attempts.push({ provider: ref.provider, model: ref.model, outcome });
        deps.log.append({
          at: now(),
          role,
          provider: ref.provider,
          model: ref.model,
          promptHash: prompt.hash,
          outcome,
          latencyMs,
          isFallback,
          ...trace,
          ...extra,
        });
      };
      const model = deps.resolveModel(ref);
      if (model === undefined) {
        // Not a call: kept in the failure trace, out of the journal, so health shows the real last error.
        attempts.push({ provider: ref.provider, model: ref.model, outcome: 'missing_key' });
        continue;
      }
      let built: ModelMessage[] | undefined;
      try {
        built = await buildMessages(ref);
      } catch {
        // Keyframes could not be made: this model cannot be given the media.
        built = undefined;
      }
      if (built === undefined) {
        attempts.push({ provider: ref.provider, model: ref.model, outcome: 'unsupported_input' });
        continue;
      }

      /**
       * One request to this model: its answer or what it threw, and how long it took; never throws. `lane`: xAI keeps
       * its prompt cache per server and sends one key to one server, so every turn finds the head of the prompt (rules,
       * sheet) already read. The hedged request takes a lane of its own: on the same server it would wait behind the
       * slow one. The key names the prompt only, never a fan nor a creator.
       */
      const request = async (messages: ModelMessage[], lane: 'main' | 'hedge') => {
        const startedAt = now().getTime();
        try {
          const answer = await generateText({
            model,
            system,
            messages,
            output: Output.object({ schema }),
            // Mistral 5 answers 400 to any temperature but its own (code 3051, 12/2026).
            ...(findModel(ref)?.ownTemperature !== true && { temperature: roleConfig.temperature }),
            // Mistral refuses greedy sampling (temperature 0) unless top_p is 1, and its SDK never sends it (400 «
            // invalid_request_greedy_sampling », the evals' judge, 20/11): every call of that role would fail.
            ...(ref.provider === 'mistral' &&
              findModel(ref)?.ownTemperature !== true &&
              roleConfig.temperature === 0 && { topP: 1 }),
            maxOutputTokens,
            maxRetries: 0,
            abortSignal: AbortSignal.timeout(timeoutMs),
            ...(ref.provider === 'google' && { providerOptions: GOOGLE_SAFETY }),
            ...(ref.provider === 'xai' && {
              providerOptions: {
                xai: {
                  promptCacheKey: `${role}-${prompt.hash.slice(0, 16)}-${lane}`,
                  ...(roleConfig.reasoningEffort !== undefined && {
                    reasoningEffort: roleConfig.reasoningEffort,
                  }),
                },
              },
            }),
          });
          return { latencyMs: now().getTime() - startedAt, answer };
        } catch (error) {
          return { latencyMs: now().getTime() - startedAt, error };
        }
      };
      type Settled = Awaited<ReturnType<typeof request>>;

      /**
       * Journals a settled request and says what it gave. `mayRetryEmpty`: an empty answer may be asked again. `hedge`:
       * its part in a hedged attempt, written to the journal.
       */
      const judge = (settled: Settled, mayRetryEmpty: boolean, hedge?: HedgeRole): Step<T> => {
        const { latencyMs } = settled;
        const note = (outcome: CallOutcome, ms: number, extra: object = {}): void => {
          record(outcome, ms, hedge === undefined ? extra : { ...extra, hedge });
        };
        try {
          if ('error' in settled) throw settled.error;
          const result = settled.answer;
          const cost = costUsd(ref, result.usage, {
            at: now(),
            providerMetadata: result.finalStep.providerMetadata,
          });
          // Gemini blocks a media by stopping with no text (finish « other ») as often as with « content-filter »:
          // both are a refusal, and asking again with the same media would only be refused again.
          const isBlocked =
            result.finishReason === 'content-filter' ||
            (result.finishReason === 'other' && result.text.trim() === '');
          if (isBlocked) {
            const isEmpty = result.finishReason !== 'content-filter' && result.text.trim() === '';
            if (isEmpty && mayRetryEmpty) {
              note('invalid_output', latencyMs, {
                errorMessage: 'empty answer',
                ...(cost !== undefined && { costUsd: cost }),
              });
              return { kind: 'empty' };
            }
            note('refused', latencyMs, cost === undefined ? {} : { costUsd: cost });
            return { kind: 'stop' };
          }
          const output = result.output;
          if (JSON.stringify(output).includes(canary)) {
            // The fan got the model to write its instructions: nothing of this output may go further.
            note('prompt_leak', latencyMs, cost === undefined ? {} : { costUsd: cost });
            return { kind: 'stop' };
          }
          note('ok', latencyMs, {
            ...(result.usage.inputTokens !== undefined && { inputTokens: result.usage.inputTokens }),
            ...(result.usage.inputTokenDetails.cacheReadTokens !== undefined && {
              cachedInputTokens: result.usage.inputTokenDetails.cacheReadTokens,
            }),
            ...(result.usage.outputTokens !== undefined && { outputTokens: result.usage.outputTokens }),
            ...(cost !== undefined && { costUsd: cost }),
          });
          return {
            kind: 'success',
            value: {
              output,
              meta: {
                provider: ref.provider,
                model: ref.model,
                isFallback,
                latencyMs,
                promptHash: prompt.hash,
                ...(cost !== undefined && { costUsd: cost }),
              },
            },
          };
        } catch (error) {
          const classified = classify(error);
          const { outcome, message, usage, refusedStatus, isEmpty, errorCode } = classified;
          if (refusedStatus !== undefined) deps.reportRefusal(ref.provider, refusedStatus);
          const cost = usage === undefined ? undefined : costUsd(ref, usage, { at: now() });
          if (isEmpty === true && mayRetryEmpty) {
            note('invalid_output', latencyMs, {
              errorMessage: 'empty answer',
              ...(cost !== undefined && { costUsd: cost }),
            });
            return { kind: 'empty' };
          }
          note(outcome, latencyMs, {
            errorMessage: message.slice(0, 200),
            ...(errorCode !== undefined && { errorCode }),
            ...(cost !== undefined && { costUsd: cost }),
          });
          return { kind: 'failed', classified };
        }
      };

      /**
       * One attempt, hedged when the role says so: past `hedgeAfterMs`, a second identical request runs beside the
       * first and the first good answer wins. The other one is left to finish and is journaled with its real cost, so
       * the daily cap and the AI spend count it; aborted, it would be billed all the same and counted blind. It is
       * journaled as the `loser`, which latency reads and health leave out: nobody waited for it.
       */
      const attempt = async (messages: ModelMessage[], mayRetryEmpty: boolean): Promise<Step<T>> => {
        const first = request(messages, 'main');
        // Only the main model: the fallback is there because it was slow, and Charles agreed the extra cost for Grok.
        const hedgeAfterMs = isFallback ? undefined : roleConfig.hedgeAfterMs;
        if (hedgeAfterMs === undefined) return judge(await first, mayRetryEmpty);
        const timer = new AbortController();
        const early = await Promise.race([
          first,
          hedgeTimer(hedgeAfterMs, timer.signal).then(() => undefined),
        ]);
        // A quick answer leaves no timer behind: it would hold a short script or a stopping worker for 22 s.
        timer.abort();
        if (early !== undefined) return judge(early, mayRetryEmpty);
        // The second request is a call like any other: the cap may refuse it.
        if (deps.overBudget(trace.purpose) !== undefined) return judge(await first, mayRetryEmpty);
        const second = request(messages, 'hedge');
        const winner = await Promise.race([
          first.then((settled) => ({ settled, other: second })),
          second.then((settled) => ({ settled, other: first })),
        ]);
        const step = judge(winner.settled, mayRetryEmpty, 'winner');
        if (step.kind !== 'success') return judge(await winner.other, mayRetryEmpty, 'winner');
        winner.other
          .then((settled) => {
            judge(settled, false, 'loser');
          })
          // The answer is already given: a journal that fails on the late request must not crash the process.
          .catch(() => undefined);
        return step;
      };

      let messages = built;
      let transientLeft = deps.config.maxTransientRetries;
      let hasRepaired = false;
      // Grok sometimes ends its reasoning with no answer at all (11/11, about one judge call in four on a scenario):
      // asked once more on the same model. Never Gemini, whose empty answer is a block of the media (see below).
      let hasRetriedEmpty = ref.provider === 'google';
      for (;;) {
        const step = await attempt(messages, !hasRetriedEmpty);
        if (step.kind === 'success') {
          // What the caller waited: the head start of a hedge, failed tries and a model given up on included. The
          // journal keeps each request's own time.
          const { output, meta } = step.value;
          return ok({ output, meta: { ...meta, latencyMs: now().getTime() - askedAt } });
        }
        if (step.kind === 'empty') {
          hasRetriedEmpty = true;
          continue;
        }
        if (step.kind === 'stop') break;
        const { outcome, isTransient, message, retryAfterMs: asked } = step.classified;
        if (outcome === 'invalid_output' && !hasRepaired) {
          hasRepaired = true;
          messages = [
            ...messages,
            {
              role: 'user',
              content: `Ta réponse précédente ne respectait pas le format demandé (${message.slice(0, 300)}). Réponds de nouveau, uniquement avec l'objet JSON.`,
            },
          ];
          continue;
        }
        // Past its delay, the model is slow right now: asked again, it would cost another full delay before the
        // fallback (two minutes per call on 12/11). The fallback answers at once.
        if (outcome === 'timeout') break;
        if (isTransient && transientLeft > 0) {
          // A 429 or a 5xx asked again at once is refused again: wait, longer each time, or as the provider says.
          const delay = retryDelayMs(deps.config.maxTransientRetries - transientLeft, asked);
          if (delay === undefined) break;
          transientLeft -= 1;
          const stopped = deps.overBudget(trace.purpose);
          if (stopped !== undefined) return err({ code: stopped, attempts });
          await sleep(delay);
          continue;
        }
        break;
      }
    }
    return err({ code: 'all_models_failed', attempts });
  };
}

/** The system codes of a connection never made: the request did not leave this machine. */
const NOT_CONNECTED = new Set([
  'ECONNREFUSED',
  'ENOTFOUND',
  'EAI_AGAIN',
  'EHOSTUNREACH',
  'ENETUNREACH',
  'UND_ERR_CONNECT_TIMEOUT',
]);

/** Whether an error, or one of its causes, says the connection was never made. */
function neverConnected(error: unknown): boolean {
  let current: unknown = error;
  for (let depth = 0; depth < 5 && current instanceof Error; depth += 1) {
    const code: unknown = Reflect.get(current, 'code');
    if (typeof code === 'string' && NOT_CONNECTED.has(code)) return true;
    current = current.cause;
  }
  return false;
}

/** A provider's error message as the journal keeps it: anything shaped like a key masked, one line, 120 characters. */
export function providerReason(message: string, status?: number): string {
  if (message.trim() === `HTTP ${String(status ?? '?')}`) return '';
  const masked = message
    .replace(/[A-Za-z0-9_-]{24,}/gu, '…')
    .replace(/\s+/gu, ' ')
    .trim();
  if (masked === '') return '';
  return ` : ${masked.length > 120 ? `${masked.slice(0, 119)}…` : masked}`;
}

/** A provider's words that decline the request itself (« I'm sorry, I can't help with that »), not the key. */
function isContentRefusal(message: string): boolean {
  return /\b(?:can(?:no|['’])t|cannot|unable to) (?:help|assist|comply)\b/iu.test(message);
}
