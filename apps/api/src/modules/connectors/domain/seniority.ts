/**
 * A fan « repris » (03/12/2026): his conversation existed before Impera first read her account, so people followed him
 * first and the oldest message Impera holds is not when they met. Read once per fan from what the platform says, never
 * from a model, and kept.
 */
export interface SeniorityReading {
  /** His seniority with her as the platform gives it: his first subscription, else his conversation's start. */
  readonly platformSince: Date | null;
  /** His conversation started before Impera's first read of her account. */
  readonly resumed: boolean;
}

interface SeniorityFacts {
  /** When his conversation started on the platform; `null`, not said. */
  readonly startedAt: Date | null;
  /** His first subscription to her; `null`, not said or not read. */
  readonly subscribedAt: Date | null;
  /** Impera's first read of her account: this very poll when it is the first. */
  readonly firstReadAt: Date;
}

/**
 * His seniority is his first subscription when the platform knows one, else his conversation's start (Bilan,
 * 03/12/2026). He is resumed when his conversation started before Impera first read her account; when the platform
 * does not date the conversation, his subscription decides. Neither said: not resumed by this reading (the other
 * signals of `conversations` still apply, read at each answer).
 */
export function seniorityReading(facts: SeniorityFacts): SeniorityReading {
  const platformSince = facts.subscribedAt ?? facts.startedAt;
  const started = facts.startedAt ?? facts.subscribedAt;
  return {
    platformSince,
    resumed: started !== null && started.getTime() < facts.firstReadAt.getTime(),
  };
}
