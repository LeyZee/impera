import type { GuardCode, Language } from '@impera/contracts';
import type { Brief, BuyerType, CallTrace, LlmGateway, VoiceInput, VoiceScriptStep } from '@impera/llm';

import { answerViolations, followUpViolations, type AnswerChecks } from '../domain/answer-checks';
import { fitBubbles, type BubbleBudget } from '../domain/bubbles';
import { DEFAULT_EMOJI_STREAK_MAX, tidyEmojis } from '../domain/emojis';
import { DEFAULT_FORM_SETTINGS, formBubbles, type FormSettings } from '../domain/form';
import {
  checksOf,
  clearedCodes,
  codesToConfirm,
  confirmContextOf,
  withoutCleared,
} from '../domain/guard-confirm';
import { asLastWriting, isBlocked, wantsRewrite, type GuardViolation } from '../domain/guards';
import { translationOf } from '../domain/language';
import { maskOwnHandles, resolveAccountTokens } from '../domain/own-accounts';
import type { ScriptTurn } from '../domain/script-turn';
import { teaserOf } from '../domain/step-texts';
import { withHints, withoutEmojiIfDue } from '../domain/turn-briefs';
import { guardContextOf } from '../domain/turn-history';
import { blockingCodes, hisWornHint, rewriteHint, unansweredHint } from '../domain/turn-texts';
import { hisWornPhrases } from '../domain/worn';

import type { ComposedTurn, ComposerPersona, ComposeTurnInput } from './compose-types';

type VoiceResult = Awaited<ReturnType<LlmGateway['voice']>>;

/**
 * What the fan receives: her bubbles in her form (`formBubbles`, once the guards have read them), or one message when
 * she does not split hers. Only the voice's bubbles come here: a bubble the code writes (care's help) is added after.
 */
export function asSent(
  bubbles: readonly string[],
  splitMessages = true,
  form: FormSettings = DEFAULT_FORM_SETTINGS,
): readonly string[] {
  const formed = formBubbles(bubbles, form);
  return splitMessages || formed.length <= 1 ? formed : [formed.join('\n')];
}

/** A voice call names the examples of hers it received (ADR 0102 § 6); the brain's call, which writes nothing, does not. */
export function voiceTraced<T extends { readonly trace?: CallTrace }>(input: T, ids: readonly string[]): T {
  return ids.length === 0 ? input : { ...input, trace: { ...input.trace, voiceExampleIds: ids } };
}

/**
 * Her answer in French as the bubbles that leave are cut (ADR 0168 § 9): the voice's French, kept only one per bubble
 * it wrote, then fitted and joined like them. Absent when she writes in French or it does not fit.
 */
export function translationOfVoice(
  voice: VoiceResult,
  reply: Language,
  budget: BubbleBudget,
  splitMessages: boolean | undefined,
): { readonly translation?: readonly string[] } {
  if (!voice.ok) return {};
  const french = translationOf(reply, voice.value.output.bubbles, voice.value.output.translation);
  return french === null ? {} : { translation: asSent(fitBubbles(french, budget), splitMessages) };
}

/**
 * How he buys (Charles 26/11): nothing the code holds tells it reliably yet (his spend says how much, not how), so it
 * is `unknown` and the voice is told nothing. The price never moves with it.
 */
const buyerTypeOf = (): BuyerType => 'unknown';

/** The step decided, as the voice's typed block says it: kind, catalogue price, instruction, media (ADR 0098 § 5). */
export function voiceStepOf(turn: ScriptTurn | undefined): VoiceScriptStep | undefined {
  const { decision, script } = turn ?? {};
  if (script === undefined || script === null) return undefined;
  if (decision?.kind !== 'start' && decision?.kind !== 'send_step') return undefined;
  const step = script.steps[decision.step.stepIndex];
  if (step === undefined) return undefined;
  const buyerType = buyerTypeOf();
  const teaser = teaserOf(step.texts);
  return {
    kind: decision.step.kind,
    // Reveal sells in euros: the catalogue's minor units are cents.
    price:
      decision.step.priceMinor === null ? null : { amountMinor: decision.step.priceMinor, currency: 'EUR' },
    instruction: step.instruction ?? null,
    mediaSheet: step.mediaSheet ?? null,
    ...(buyerType !== 'unknown' && { buyerType }),
    // The agency's teaser, a base she adapts (ADR 0112 § 4), when she plays her texts and one is written.
    ...(teaser !== null && { baseText: { moment: 'before' as const, text: teaser } }),
  };
}

/**
 * A message after the media (ADR 0112 § 9 bis) as the voice's typed block says it: the step's kind, no price to write
 * (the offer already says it), and the agency's base text for this moment.
 */
export function afterMediaStep(afterMedia: NonNullable<ComposeTurnInput['afterMedia']>): VoiceScriptStep {
  return {
    kind: afterMedia.paid ? 'paid' : 'free',
    price: null,
    instruction: null,
    mediaSheet: null,
    baseText: { moment: afterMedia.trigger, text: afterMedia.baseText },
  };
}

/** Her messages since his last one, the latest last: what a follow-up must not say again. */
function unansweredOf(
  history: readonly { readonly from: 'fan' | 'creator'; readonly text: string }[],
): string[] {
  const lastHis = history.findLastIndex((turn) => turn.from === 'fan');
  return history
    .slice(lastHis + 1)
    .map((turn) => turn.text)
    .filter((text) => text.trim() !== '');
}

/**
 * A follow-up: the voice from the code's brief, then every guard, the explicit one whatever his age. No trap, cursor
 * or offer to decide: there is no new message of his.
 */
export async function writeFollowUp(
  gateway: LlmGateway,
  persona: ComposerPersona,
  base: Omit<VoiceInput, 'brief'>,
  brief: Brief,
  droppedNotes: readonly string[],
  exampleIds: readonly string[],
  meetingTier: number | undefined,
  languages: readonly Language[],
  sexual = false,
  confirm = false,
): Promise<ComposedTurn> {
  // A follow-up: nothing of his awaits, one bubble. What she already wrote him since his last message, and what she
  // keeps saying to him, told before she writes: two follow-ups in a row never say the same (fan simulé, semaine 1).
  const unanswered = unansweredOf(base.history);
  const worn = hisWornPhrases(base.history);
  const told = withHints(brief, [
    ...(unanswered.length === 0 ? [] : [unansweredHint(unanswered)]),
    ...(worn.length === 0 ? [] : [hisWornHint(worn)]),
  ]);
  const voiceInput: VoiceInput = voiceTraced(
    { ...base, brief: withoutEmojiIfDue(told, base.history, persona.guardSettings), maxBubbles: 1 },
    exampleIds,
  );
  const voice = await gateway.voice(voiceInput);
  const written = voice.ok ? fitBubbles(voice.value.output.bubbles, 1) : [];
  // A follow-up is written once: what a rewrite would have read first blocks now.
  const found = followUpViolations(
    written,
    persona.guardSettings,
    {
      ...guardContextOf(base.history, false, undefined, meetingTier === undefined ? {} : { meetingTier }),
      languages,
    },
    sexual,
  );
  // Cut by guards of meaning only: read once more before a human is called (avenant du 10/12/2026 à l'ADR 0193).
  const looked = confirm ? await secondLook(gateway, voiceInput, written, found) : notLooked(found);
  const { violations, cleared } = looked;
  return {
    ...(droppedNotes.length > 0 && { droppedNotes }),
    brief,
    voiceBrief: brief,
    voiceInput,
    bubbles: asSent(written, persona.splitMessages, persona.guardSettings.form),
    ...translationOfVoice(voice, base.language?.reply ?? 'french', 1, persona.splitMessages),
    ...(!voice.ok && { voiceFailure: voice.error }),
    violations,
    ...(cleared.length > 0 && { cleared }),
    isBlocked: isBlocked(violations) || !voice.ok || written.length === 0,
    costUsd: looked.confirmCostUsd + (voice.ok ? (voice.value.meta.costUsd ?? 0) : 0),
    latencyMs: looked.confirmLatencyMs + latencyOf(voice),
    ...(voice.ok && { model: voice.value.meta.model }),
    isFallback: voice.ok && voice.value.meta.isFallback,
  };
}

/** What the guards of an answer read besides her bubbles (`AnswerChecks`), and how many bubbles she may write. */
export interface AnswerGuards extends AnswerChecks {
  readonly budget: BubbleBudget;
  /**
   * Code gave her a doubt in the place of insisting (`herDoubtOf`): her answer is read by `checkHerDoubt`, and a
   * blocked one is written again with `fallback` (asking what did not please him) in the place of `hint` (Sécurité 04/12).
   */
  readonly doubt?: { readonly hint: string; readonly fallback: string };
  /** `GUARD_CONFIRM` on: an answer cut by guards of meaning only is read again before it is cut (`secondLook`). */
  readonly confirm?: true;
}

/** The written answer, as the guards read it once she wrote again if she had to. */
export interface WrittenAnswer {
  readonly voice: VoiceResult;
  readonly written: readonly string[];
  readonly violations: readonly GuardViolation[];
  /** The blocking codes of a first answer written again (IA-08); absent when it went through. */
  readonly retried?: readonly GuardCode[];
  /** What the first answer cost when it was written again: counted with the second. */
  readonly firstCostUsd: number;
  /** Her doubt was blocked and the answer written again without it: it was never said to him. */
  readonly doubtDropped?: true;
  /** The codes of meaning a second look judged not real on the answer that leaves (avenant du 10/12/2026, ADR 0193). */
  readonly cleared?: readonly GuardCode[];
  /** What the second looks cost, counted with the answer. */
  readonly confirmCostUsd: number;
  /** How long she took to write, a rewrite and the second looks included. */
  readonly latencyMs: number;
}

/**
 * Her answer from the voice, read by every guard. Past the budget, left out, never glued nor sent at once (Charles
 * 16/11 : « trois rarement »). Checked as kept: the guards read the bubbles that leave.
 */
export async function writeAnswer(
  gateway: LlmGateway,
  persona: ComposerPersona,
  voiceInput: VoiceInput,
  guards: AnswerGuards,
): Promise<WrittenAnswer> {
  const attempt = async (asked: VoiceInput) => {
    const voice = await gateway.voice(asked);
    // The voice writes her accounts as tokens; code puts her handle in, from her active version, only for an account
    // open now (Sécurité, 27/11). The guards read the answer as it leaves: a token left blocks it.
    const resolved = resolveAccountTokens(
      voice.ok ? fitBubbles(voice.value.output.bubbles, guards.budget) : [],
      persona.guardSettings.ownAccounts,
      guards.context.ownAccountsOpen,
    );
    // Her emojis put right by code: a slip of form is no reason to write her whole answer again (audit du 23/12/2026).
    const written = tidyEmojis(resolved, {
      flirting: guards.context.flirting === true,
      ...(guards.context.previousTurns !== undefined && { previousTurns: guards.context.previousTurns }),
      streakMax: persona.guardSettings.emojiStreakMax ?? DEFAULT_EMOJI_STREAK_MAX,
    });
    // Every guard of her answer, as the bench of ordinary sentences reads them (`answerViolations`).
    const found = answerViolations(written, persona.guardSettings, guards);
    // Every guard's match masked (Sécurité, 27/11): a match is journaled and read back in the rewrite hint, which
    // reaches the voice's prompt; her handle never does.
    const handles = persona.guardSettings.ownAccounts;
    const masked = found.map((violation) =>
      violation.match === undefined
        ? violation
        : { ...violation, match: maskOwnHandles(violation.match, handles) },
    );
    // Cut by guards of meaning only: a model reads it once before a rewrite is asked (avenant du 10/12/2026).
    const looked =
      guards.confirm === true ? await secondLook(gateway, asked, written, masked) : notLooked(masked);
    return { voice, written, ...looked };
  };
  const first = await attempt(voiceInput);
  // A guard blocked her answer: the voice writes it once more, told what was wrong, before a human is called (audit
  // du 16/11, M1). The second answer is read by the same guards; still blocked, a human answers. A formula she already
  // used with him is rewritten once the same way, and the second answer goes even if it still has one (passe 1).
  // Nothing left once her hollow bubbles dropped (« . »): written again the same way (passe 2, conversation 37).
  const second =
    first.voice.ok && (wantsRewrite(first.violations) || first.written.length === 0)
      ? await attempt({
          ...voiceInput,
          brief: {
            ...voiceInput.brief,
            toneHints: [
              ...withoutDoubt(voiceInput.brief.toneHints, guards.doubt),
              rewriteHint(first.violations),
            ],
          },
        })
      : undefined;
  const retried = second === undefined ? undefined : withoutWaiting(second);
  // A rewrite asked for a soft fault only (a long bubble, a worn formula, emojis) and the models failed to write it:
  // the first answer goes, as it would have after a rewrite that kept the fault (grande recette 04/12). Before, a
  // sound answer was thrown away and the fan waited for a person.
  const firstStands =
    retried !== undefined &&
    !retried.voice.ok &&
    first.written.length > 0 &&
    !isBlocked(asLastWriting(first.violations));
  const kept = firstStands ? first : (retried ?? first);
  const { voice, written } = kept;
  // Written again and still holding a refund he did not ask for: blocked (ADR 0158 § 48, avenant du 27/11). What
  // blocks only now is read once more by the second look, as a first cut would have been.
  const last = retried === undefined ? kept.violations : asLastWriting(kept.violations);
  const lastLook =
    guards.confirm === true && retried !== undefined && !isBlocked(kept.violations) && isBlocked(last)
      ? await secondLook(gateway, voiceInput, written, last)
      : notLooked(last);
  const violations = lastLook.violations;
  const cleared = [...new Set([...kept.cleared, ...lastLook.cleared])];
  const confirmCostUsd = first.confirmCostUsd + (retried?.confirmCostUsd ?? 0) + lastLook.confirmCostUsd;
  const latencyMs =
    latencyOf(first.voice) +
    first.confirmLatencyMs +
    (retried === undefined ? 0 : latencyOf(retried.voice) + retried.confirmLatencyMs) +
    lastLook.confirmLatencyMs;
  return {
    voice,
    written,
    violations,
    ...(cleared.length > 0 && { cleared }),
    confirmCostUsd,
    latencyMs,
    ...(retried !== undefined && !firstStands && { retried: blockingCodes(first.violations) }),
    firstCostUsd:
      retried !== undefined && !firstStands && first.voice.ok ? (first.voice.value.meta.costUsd ?? 0) : 0,
    ...(retried !== undefined && !firstStands && guards.doubt !== undefined && { doubtDropped: true }),
  };
}

/**
 * Written again and still making him wait (« attends 2 min »): that bubble alone goes when she wrote another one,
 * instead of calling a human for it (Charles, 25/12/2026). Its other bubbles were read already; anything else blocks.
 */
function withoutWaiting<T extends Pick<WrittenAnswer, 'written' | 'violations'>>(answer: T): T {
  const blocking = answer.violations.filter((violation) => violation.severity === 'blocking');
  if (blocking.length === 0 || blocking.some(({ code }) => code !== 'waiting_bubble')) return answer;
  const waits = new Set(blocking.map(({ bubbleIndex }) => bubbleIndex));
  const written = answer.written.filter((_, index) => !waits.has(index));
  if (written.length === 0) return answer;
  const removedBefore = (index: number) =>
    [...waits].filter((one) => one !== undefined && one < index).length;
  const violations = answer.violations
    .filter(({ bubbleIndex }) => bubbleIndex === undefined || !waits.has(bubbleIndex))
    .map((violation) =>
      violation.bubbleIndex === undefined
        ? violation
        : { ...violation, bubbleIndex: violation.bubbleIndex - removedBefore(violation.bubbleIndex) },
    );
  return { ...answer, written, violations };
}

/** Her violations once a second look has (or has not) read them. */
interface Looked {
  readonly violations: readonly GuardViolation[];
  readonly cleared: readonly GuardCode[];
  readonly confirmCostUsd: number;
  readonly confirmLatencyMs: number;
}

/** How long she took to write, 0 when no model answered. */
function latencyOf(voice: VoiceResult): number {
  return voice.ok ? voice.value.meta.latencyMs : 0;
}

function notLooked(violations: readonly GuardViolation[]): Looked {
  return { violations, cleared: [], confirmCostUsd: 0, confirmLatencyMs: 0 };
}

/**
 * The second look (avenant du 10/12/2026 à l'ADR 0193, Charles 10/12 : « la regex repère, une IA confirme avant de
 * couper »). Asked only when every blocking guard is one of meaning: a hard line, or a style guard, cuts as before and
 * no model reads it. The model judges each code; a code it judges not real goes, every other stays. A failed call, a
 * missing verdict, a code without its line: nothing goes (fail closed).
 */
async function secondLook(
  gateway: LlmGateway,
  voiceInput: VoiceInput,
  written: readonly string[],
  violations: readonly GuardViolation[],
): Promise<Looked> {
  const codes = codesToConfirm(violations);
  if (codes === null || written.length === 0) return notLooked(violations);
  const checks = checksOf(codes);
  // A code the model could not be asked about keeps the draft cut: asking the others would be paid for nothing.
  if (checks.length < codes.length) return notLooked(violations);
  const confirmed = await gateway.confirmGuards({
    bubbles: written,
    ...confirmContextOf(voiceInput.history),
    checks,
    ...(voiceInput.trace !== undefined && { trace: voiceInput.trace }),
  });
  if (!confirmed.ok) return notLooked(violations);
  const cleared = clearedCodes(codes, confirmed.value.output);
  return {
    violations: withoutCleared(violations, cleared),
    cleared,
    confirmCostUsd: confirmed.value.meta.costUsd ?? 0,
    confirmLatencyMs: confirmed.value.meta.latencyMs,
  };
}

/** Her hints with her doubt's turned into asking what did not please him: never insisting in its place. */
function withoutDoubt(hints: readonly string[], doubt: AnswerGuards['doubt']): readonly string[] {
  if (doubt === undefined) return hints;
  return [...hints.filter((hint) => hint !== doubt.hint), doubt.fallback];
}
