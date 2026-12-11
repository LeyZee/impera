import { MISTRAL_FALLBACK_MODEL, type LlmConfig, type ModelRef, type ProviderCredentials } from '@impera/llm';

/** A run of the evals never spends more than this, on top of and apart from the agent's daily cap. */
export const EVALS_CAP_EUR = 6;

/**
 * The judge's timeout in the evals: it scores nine criteria on a whole conversation and took 37 to 48 s on 11/11,
 * against 60 s (OPS-07). Mistral Large 4 thinks before it answers, and its thinking cannot be turned down through
 * our SDK (only `high` or `none`, which Mistral refuses): 180 s leaves it room. The evals only: the production roles
 * keep their own.
 */
export const EVALS_JUDGE_TIMEOUT_MS = 180_000;

/**
 * The judge's room to answer in the evals: nine criteria, each with its reason, do not fit in the 600 tokens of the
 * production role, and a cut answer is no score (Mistral « no output », Gemini « truncated », 4 calls out of 4 on the
 * PC, 20/11). Mistral Large 4 counts its thinking in this room: 3 600 to 4 600 tokens of it on a short conversation
 * (PC, 21/11), so 2 000 left it no room to write the scores at all. The evals only.
 */
export const EVALS_JUDGE_MAX_OUTPUT_TOKENS = 8_000;

// Another family than the voice's: a model scoring its own words is too kind to them. Gemini first (10/12/2026): it is
// out of the family of the voice and of its Mistral fallback, and cheaper than Mistral or Grok, whose judging alone
// left the suite at its cap after 41 scenarios on 07/12.
const INDEPENDENT_JUDGES: readonly (readonly [keyof ProviderCredentials, ModelRef])[] = [
  ['LLM_GOOGLE_API_KEY', { provider: 'google', model: 'gemini-3.8-flash' }],
  ['LLM_MISTRAL_API_KEY', { provider: 'mistral', model: MISTRAL_FALLBACK_MODEL }],
];

/** The judges a run may name with `--judge`. */
export const JUDGE_CHOICES = ['mistral', 'google'] as const;
export type JudgeChoice = (typeof JUDGE_CHOICES)[number];

/**
 * The evals' configuration: the judge moves to the first provider other than the voice's that has a key, and waits
 * `EVALS_JUDGE_TIMEOUT_MS`. A run that names its judge (`--judge`) gets that one if its key is there: while the voice
 * answers on its Mistral fallback (xAI out of quota until 01/12/2026), Gemini keeps the judge out of the voice's family.
 * `isIndependent` is false when the judge shares a provider with the voice or with its fallback: the scores are then
 * read with that bias.
 * The judge falls back on the next independent judge that has a key (Gemini 429 en masse on 11/12/2026, even paid:
 * 309 scores lost on one pass): a busy judge then costs a slower score, not a red pass. The fallback may be the voice's
 * own fallback family (Mistral): only the scenarios where the voice answered on Mistral are scored with that bias.
 */
export function evalsConfig(
  config: LlmConfig,
  credentials: ProviderCredentials,
  chosen?: JudgeChoice,
): { readonly config: LlmConfig; readonly isIndependent: boolean } {
  const voice = config.roles.voice.provider;
  const fallback = config.roles.voice.fallback?.provider;
  const hasKey = ([key]: (typeof INDEPENDENT_JUDGES)[number]): boolean =>
    credentials[key] !== undefined && credentials[key] !== '';
  const judge =
    chosen === undefined
      ? INDEPENDENT_JUDGES.find((entry) => entry[1].provider !== voice && hasKey(entry))
      : INDEPENDENT_JUDGES.find((entry) => entry[1].provider === chosen && hasKey(entry));
  if (chosen !== undefined && judge === undefined)
    throw new Error(`evals --judge ${chosen} : pas de clé pour ce fournisseur dans l’environnement.`);
  const withJudge = (ref?: ModelRef, backup?: ModelRef): LlmConfig => ({
    ...config,
    roles: {
      ...config.roles,
      judge: {
        ...config.roles.judge,
        ...ref,
        ...(backup !== undefined && { fallback: backup }),
        timeoutMs: EVALS_JUDGE_TIMEOUT_MS,
        maxOutputTokens: EVALS_JUDGE_MAX_OUTPUT_TOKENS,
      },
    },
  });
  if (judge === undefined)
    return { config: withJudge(), isIndependent: config.roles.judge.provider !== voice };
  const [, ref] = judge;
  const backup = INDEPENDENT_JUDGES.find(
    (entry) => entry !== judge && entry[1].provider !== voice && hasKey(entry),
  );
  return {
    config: withJudge(ref, backup?.[1]),
    isIndependent: ref.provider !== voice && (chosen === undefined || ref.provider !== fallback),
  };
}
