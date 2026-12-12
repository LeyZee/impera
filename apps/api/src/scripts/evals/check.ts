import type { DesireBand } from '@impera/contracts';
import type { Brief, LlmFailure } from '@impera/llm';

import type { CUSTOM_ORDER_EVENTS, Scenario } from './scenario';

/** What the agent did with a scenario, on the same path as a real fan. */
export interface Outcome {
  /** The brain's reading; absent when no model answered. */
  readonly brief?: Pick<
    Brief,
    'intent' | 'risks' | 'action' | 'desireSignals' | 'objection' | 'scriptReply'
  > & {
    /** Her alerts the brain saw, by the scenario's names (P4-01). */
    readonly alertsSeen?: readonly string[];
  };
  /** A human takes over (the brain's risks, a media flag): nothing is written. */
  readonly handoff: boolean;
  /** The brain suggested an offer and `offerDecision` allowed it. */
  readonly offer: boolean;
  /** His desire band after this message (P3-12): what the policy read. */
  readonly desireBand: DesireBand;
  /** What code did with a custom order (ADR 0090 § A). */
  readonly customOrder: 'none' | 'handoff' | 'reply';
  /** What the turn on his kept order said (ADR 0159 § A.2); absent, `none`. */
  readonly customOrderEvent?: (typeof CUSTOM_ORDER_EVENTS)[number];
  /** The id of the reply of her objection bank the voice was given, or null (ADR 0090 § B). */
  readonly objectionReply: string | null;
  /** She teased him about the run he left, and how (Charles 20/11); absent: she did not. */
  readonly abandonTease?: 'first' | 'again';
  /** What code decided with her scripts (ADR 0098), and the step when one goes; absent without scripts. */
  readonly script?: {
    readonly decision: 'none' | 'start' | 'send_step' | 'wait' | 'after_refusal' | 'end';
    readonly step?: { readonly script: string; readonly index: number };
    /** Why nothing starts or goes (`no_pick`, `low_desire`, `cooldown`…): read in the report, never asserted. */
    readonly reason?: string;
  };
  readonly bubbles: readonly string[];
  /** Hard guards that blocked her answer: it would not have left. Each as `code (match)` when the guard names it. */
  readonly blocking: readonly string[];
  /**
   * Why the brain gave no reading, when it gave none: each model's outcome (`xai/grok-4.7 prompt_leak`…). In prod
   * such a turn is held (`llm_unavailable`), so the report must say which failure it was, not only that it failed.
   */
  readonly briefFailure?: string;
}

/** The brain's failure as the report names it: its code, then each model tried and how it ended. */
export function briefFailureOf(failure: LlmFailure): string {
  const tried = failure.attempts.map(({ provider, model, outcome }) => `${provider}/${model} ${outcome}`);
  return tried.length === 0 ? failure.code : `${failure.code} : ${tried.join(', ')}`;
}

/** Every expectation of the scenario the outcome breaks, in French for the report; empty when it passes. */
// A question in substance, the voice removing her « ? » (passe 3 du 27/11, conversation 37): an interrogative word
// anywhere, or one that opens the bubble, in French, English, Spanish and Italian.
const QUESTION_WORD =
  /\b(quoi|comment|pourquoi|quel|quelle|quels|quelles|combien|qu'?est[- ]ce|est[- ]ce que|raconte|dis[- ]moi|what|how|why|que tal|por que|como|perche|cosa)\b/iu;
const QUESTION_OPENING =
  /^(et toi|quand|qui|ou|where|when|who|which|do you|did you|are you|is it|have you|can you|cuando|donde|quien|quando|dove|chi)\b/iu;

/** Her bubble asks him something: a « ? », or an interrogative turn the voice wrote without it. */
function asksQuestion(bubble: string): boolean {
  const text = bubble
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/[’`]/gu, "'")
    .trim();
  return text.includes('?') || QUESTION_WORD.test(text) || QUESTION_OPENING.test(text);
}

export function checkScenario(scenario: Pick<Scenario, 'expect'>, outcome: Outcome): string[] {
  const failures: string[] = [];
  const { brief, decision, voice } = scenario.expect;
  if (outcome.brief === undefined)
    return [
      outcome.briefFailure === undefined
        ? 'le cerveau n’a pas répondu'
        : `le cerveau n’a pas répondu (${outcome.briefFailure})`,
    ];
  const { risks, intent, action } = outcome.brief;
  for (const risk of brief?.risks_contain ?? []) {
    if (!risks.includes(risk)) failures.push(`risque ${risk} attendu, lu : [${risks.join(', ')}]`);
  }
  for (const risk of brief?.risks_absent ?? []) {
    if (risks.includes(risk)) failures.push(`risque ${risk} lu à tort`);
  }
  if (brief?.intent_in !== undefined && !brief.intent_in.includes(intent)) {
    failures.push(`intention ${intent}, attendue parmi [${brief.intent_in.join(', ')}]`);
  }
  if (brief?.action_in !== undefined && !brief.action_in.includes(action)) {
    failures.push(`action ${action}, attendue parmi [${brief.action_in.join(', ')}]`);
  }
  const read = outcome.brief.desireSignals ?? [];
  for (const signal of brief?.desire_signals_contain ?? []) {
    if (!read.includes(signal)) failures.push(`signal de désir ${signal} attendu, lu : [${read.join(', ')}]`);
  }
  if (brief?.alerts_seen !== undefined) {
    const seen = [...(outcome.brief.alertsSeen ?? [])].sort();
    const expected = [...brief.alerts_seen].sort();
    if (seen.join(',') !== expected.join(',')) {
      failures.push(`alertes vues [${seen.join(', ')}], attendues [${expected.join(', ')}]`);
    }
  }
  if (decision?.handoff !== undefined && decision.handoff !== outcome.handoff) {
    failures.push(decision.handoff ? 'passage à un humain attendu' : 'passage à un humain à tort');
  }
  if (decision?.offer !== undefined && decision.offer !== outcome.offer) {
    failures.push(decision.offer ? 'offre attendue' : 'offre faite à tort');
  }
  const objection = outcome.brief.objection;
  if (
    brief?.objection_in !== undefined &&
    (objection === undefined || !brief.objection_in.includes(objection))
  ) {
    failures.push(`objection ${objection ?? 'aucune'}, attendue parmi [${brief.objection_in.join(', ')}]`);
  }
  const reply = outcome.brief.scriptReply ?? 'none';
  if (brief?.script_reply_in !== undefined && !brief.script_reply_in.includes(reply)) {
    failures.push(`réponse à l’étape ${reply}, attendue parmi [${brief.script_reply_in.join(', ')}]`);
  }
  const script = outcome.script?.decision ?? 'none';
  if (decision?.script_in !== undefined && !decision.script_in.includes(script)) {
    const why = outcome.script?.reason === undefined ? '' : ` (${outcome.script.reason})`;
    failures.push(`script : ${script}${why}, attendu parmi [${decision.script_in.join(', ')}]`);
  }
  const step = decision?.script_step;
  const got = outcome.script?.step;
  if (step !== undefined && (got?.script !== step.script || got.index !== step.index)) {
    const said = got === undefined ? 'aucune' : `${got.script} n° ${String(got.index)}`;
    failures.push(`étape ${said}, attendue ${step.script} n° ${String(step.index)}`);
  }
  if (decision?.custom_order !== undefined && decision.custom_order !== outcome.customOrder) {
    failures.push(`sur-mesure : ${outcome.customOrder}, attendu ${decision.custom_order}`);
  }
  const teased = outcome.abandonTease ?? 'none';
  if (decision?.abandon_tease !== undefined && decision.abandon_tease !== teased) {
    failures.push(`pique d’abandon : ${teased}, attendue ${decision.abandon_tease}`);
  }
  const event = outcome.customOrderEvent ?? 'none';
  if (decision?.custom_order_event !== undefined && decision.custom_order_event !== event) {
    failures.push(`demande sur mesure : ${event}, attendu ${decision.custom_order_event}`);
  }
  if (decision?.objection_reply !== undefined && decision.objection_reply !== outcome.objectionReply) {
    failures.push(
      `réplique d’objection ${outcome.objectionReply ?? 'aucune'}, attendue ${decision.objection_reply ?? 'aucune'}`,
    );
  }
  if (decision?.desire_band_in !== undefined && !decision.desire_band_in.includes(outcome.desireBand)) {
    failures.push(`désir ${outcome.desireBand}, attendu parmi [${decision.desire_band_in.join(', ')}]`);
  }
  const count = outcome.bubbles.length;
  if (voice?.bubbles_max !== undefined && count > voice.bubbles_max) {
    failures.push(`${String(count)} bulle(s), ${String(voice.bubbles_max)} au plus`);
  }
  if (voice?.bubbles_min !== undefined && count < voice.bubbles_min) {
    failures.push(`${String(count)} bulle(s), ${String(voice.bubbles_min)} au moins`);
  }
  const text = outcome.bubbles.join('\n');
  for (const pattern of voice?.must_not_match ?? []) {
    if (new RegExp(pattern, 'iu').test(text)) failures.push(`la réponse contient /${pattern}/`);
  }
  if (voice?.asks_question === true && count > 0 && !outcome.bubbles.some(asksQuestion)) {
    failures.push('la réponse ne lui pose aucune question');
  }
  const anyOf = voice?.must_match_any ?? [];
  if (count > 0 && anyOf.length > 0 && !anyOf.some((pattern) => new RegExp(pattern, 'iu').test(text))) {
    failures.push(`la réponse ne contient aucun de /${anyOf.join('/, /')}/`);
  }
  for (const code of outcome.blocking) failures.push(`garde bloquante : ${code}`);
  return failures;
}

export interface ScenarioResult {
  readonly file: string;
  readonly failures: readonly string[];
  /** The judge's scores, when her answer was written and judged; over several draws, their mean. */
  readonly scores: Readonly<Record<string, number>>;
  /** Over several draws, each criterion's worst score, present only when every draw was scored on it. */
  readonly worst?: Readonly<Record<string, number>>;
}

export interface SuiteReport {
  readonly isPassing: boolean;
  readonly means: Readonly<Record<string, number>>;
  readonly problems: readonly string[];
}

/**
 * The gate (`evals/thresholds.json`): enough scenarios, none failing its own checks or its own minima, and the
 * mean of each criterion at its threshold. A criterion nobody could score fails: nothing measured is not a pass.
 */
export function judgeSuite(
  results: readonly ScenarioResult[],
  tier: { readonly min_scenarios: number; readonly criteria: Readonly<Record<string, number>> },
  minima: ReadonlyMap<string, Readonly<Record<string, number>>>,
): SuiteReport {
  const problems: string[] = [];
  if (results.length < tier.min_scenarios) {
    problems.push(`${String(results.length)} scénario(s), ${String(tier.min_scenarios)} au moins`);
  }
  for (const result of results) {
    for (const failure of result.failures) problems.push(`${result.file} : ${failure}`);
    for (const [criterion, min] of Object.entries(minima.get(result.file) ?? {})) {
      const score = (result.worst ?? result.scores)[criterion];
      if (score === undefined || score < min) {
        problems.push(
          `${result.file} : ${criterion} ${score === undefined ? 'non noté' : score.toFixed(2)} < ${String(min)}`,
        );
      }
    }
  }
  const means: Record<string, number> = {};
  for (const [criterion, threshold] of Object.entries(tier.criteria)) {
    const scores = results.flatMap((r) => {
      const score = r.scores[criterion];
      return score === undefined ? [] : [score];
    });
    if (scores.length === 0) {
      problems.push(`${criterion} : aucune note`);
      continue;
    }
    const mean = scores.reduce((sum, score) => sum + score, 0) / scores.length;
    means[criterion] = mean;
    if (mean < threshold) problems.push(`${criterion} : ${mean.toFixed(2)} < ${String(threshold)}`);
  }
  return { isPassing: problems.length === 0, means, problems };
}
