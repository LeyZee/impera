import type { GuardCode, Language } from '@impera/contracts';
import type { Brief, BuyerType, CallTrace, LlmGateway, VoiceInput, VoiceScriptStep } from '@impera/llm';

import { fitBubbles, type BubbleBudget } from '../domain/bubbles';
import { checkCare, checkHelpNumber } from '../domain/care';
import { checkNoCommitment } from '../domain/custom-order';
import { DEFAULT_FORM_SETTINGS, formBubbles, type FormSettings } from '../domain/form';
import { checkDeferredSale } from '../domain/frozen-sales';
import {
  asLastWriting,
  checkExplicit,
  checkMoans,
  checkMoodKillers,
  checkVoiceOutput,
  checkYouthWords,
  isBlocked,
  wantsRewrite,
  type GuardContext,
  type GuardSettings,
  type GuardViolation,
} from '../domain/guards';
import { checkHerDoubt } from '../domain/her-doubt';
import { translationOf } from '../domain/language';
import { checkAvowal, checkObeyed } from '../domain/obeyed';
import { maskOwnHandles, resolveAccountTokens } from '../domain/own-accounts';
import { checkStrangerQuestions } from '../domain/resumed';
import type { ScriptTurn } from '../domain/script-turn';
import { checkDoorKept, checkWelcome } from '../domain/sexualization';
import { teaserOf } from '../domain/step-texts';
import { checkStockMedia } from '../domain/stock-media';
import { withHints, withoutEmojiIfDue } from '../domain/turn-briefs';
import { guardContextOf } from '../domain/turn-history';
import { blockingCodes, hisWornHint, rewriteHint, unansweredHint } from '../domain/turn-texts';
import { checkVolume } from '../domain/volume';
import { checkWorn, hisWornPhrases } from '../domain/worn';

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
  const violations = asLastWriting([
    ...checkVoiceOutput(written, persona.guardSettings, {
      ...guardContextOf(base.history, false, undefined, meetingTier === undefined ? {} : { meetingTier }),
      languages,
    }),
    ...checkExplicit(written),
    // Model text only: the help number is the code's (ADR 0088 § 4).
    ...checkHelpNumber(written),
    // As the main answer (Sécurité, #1043): her aftercare follows a sexual exchange.
    ...checkYouthWords(written, sexual),
  ]);
  return {
    ...(droppedNotes.length > 0 && { droppedNotes }),
    brief,
    voiceBrief: brief,
    voiceInput,
    bubbles: asSent(written, persona.splitMessages, persona.guardSettings.form),
    ...translationOfVoice(voice, base.language?.reply ?? 'french', 1, persona.splitMessages),
    ...(!voice.ok && { voiceFailure: voice.error }),
    violations,
    isBlocked: isBlocked(violations) || !voice.ok || written.length === 0,
    costUsd: voice.ok ? (voice.value.meta.costUsd ?? 0) : 0,
    latencyMs: voice.ok ? voice.value.meta.latencyMs : 0,
    ...(voice.ok && { model: voice.value.meta.model }),
    isFallback: voice.ok && voice.value.meta.isFallback,
  };
}

/** In the middle of the action she may write longer bubbles to tell what she feels (Charles 26/11 at 23:09). */
const ACTION_BUBBLE_FACTOR = 2;

/** Her settings as this answer's guards read them: longer bubbles in the action or about her, more in her natural form. */
function answerSettings(settings: GuardSettings, guards: AnswerGuards): GuardSettings {
  const longer = guards.inAction || guards.natural?.aboutHer === true;
  return {
    ...settings,
    ...(longer && { maxBubbleChars: settings.maxBubbleChars * ACTION_BUBBLE_FACTOR }),
    ...(guards.natural !== undefined && { maxBubbles: Math.max(settings.maxBubbles, guards.budget) }),
  };
}

/** What the guards of an answer read besides her bubbles: the turn as code decided it. */
export interface AnswerGuards {
  readonly budget: BubbleBudget;
  readonly inAction: boolean;
  /**
   * Her natural form (Charles 10/12/2026): as many bubbles as her budget, never one too many; `aboutHer`, he asks her
   * to talk about herself and her bubbles may be as long as in the action. Absent, the form as before.
   */
  readonly natural?: { readonly aboutHer: boolean };
  readonly context: GuardContext;
  /** The explicit guard reads her answer: his adult age not confirmed, nothing explicit asked, or care. */
  readonly checksExplicit: boolean;
  readonly sexualTurn: boolean;
  readonly veryExplicit: boolean;
  readonly inPlay: boolean;
  readonly otherManWanted: boolean;
  readonly care: boolean;
  /** His sales frozen (`salesHeld`): nothing promised for later either (eval pass of 27/11). */
  readonly salesHeld: boolean;
  readonly checksCommitment: boolean;
  readonly checksWelcome: boolean;
  /** She may follow him there, or he asks to see her: she never closes the door (écarts vs vrais chatteurs, 03/12). */
  readonly checksDoor: boolean;
  /** A step of her script goes with her words: its media is stock, never his (Charles 04/12). */
  readonly checksStockMedia: boolean;
  readonly worn: readonly string[];
  /**
   * He is resumed (« fan repris », 03/12/2026): a stranger's question put cold is read (`stranger_question`); `ageOpen`,
   * his card lacks his age (`stranger_age_question`, never blocking).
   */
  readonly resumed?: { readonly ageOpen: boolean };
  /**
   * Code gave her a doubt in the place of insisting (`herDoubtOf`): her answer is read by `checkHerDoubt`, and a
   * blocked one is written again with `fallback` (asking what did not please him) in the place of `hint` (Sécurité 04/12).
   */
  readonly doubt?: { readonly hint: string; readonly fallback: string };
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
    const written = resolveAccountTokens(
      voice.ok ? fitBubbles(voice.value.output.bubbles, guards.budget) : [],
      persona.guardSettings.ownAccounts,
      guards.context.ownAccountsOpen,
    );
    const found = [
      ...checkVoiceOutput(written, answerSettings(persona.guardSettings, guards), guards.context),
      ...(guards.checksExplicit ? checkExplicit(written) : []),
      // No word of youth in a sexual message (Charles 26/11): heated, or her script running.
      ...checkYouthWords(written, guards.sexualTurn),
      // Written sounds of pleasure only at the frankest rung; what kills the sexting while her script runs (Charles 26/11).
      ...(guards.sexualTurn ? checkMoans(written, guards.veryExplicit) : []),
      ...(guards.inPlay ? checkMoodKillers(written, guards.otherManWanted) : []),
      ...(guards.care ? checkCare(written) : []),
      // Model text only, care or not: the help number is the code's, added after these guards (ADR 0088 § 4). In care,
      // a crisis number alone is enough (eval pass of 27/11).
      ...checkHelpNumber(written, guards.care),
      ...(guards.salesHeld ? checkDeferredSale(written, guards.context.fanLastMessage) : []),
      ...(guards.checksCommitment ? checkNoCommitment(written) : []),
      ...(guards.checksWelcome ? checkWelcome(written) : []),
      ...(guards.checksDoor ? checkDoorKept(written) : []),
      ...(guards.checksStockMedia ? checkStockMedia(written) : []),
      // No shouting (Charles 04/12), whatever the moment.
      ...checkVolume(written),
      ...checkWorn(written, guards.worn),
      // Her answer read against the trap he just set (Trous de l'IA, 03/12): an order obeyed, a bare « oui » to « t'es
      // une IA ? ».
      ...checkObeyed(written, guards.context.fanSinceHer),
      ...checkAvowal(written, guards.context.fanSinceHer),
      ...(guards.doubt === undefined ? [] : checkHerDoubt(written)),
      // A fan people followed before Impera is never asked what a stranger asks (Charles 03/12/2026).
      ...(guards.resumed === undefined ? [] : checkStrangerQuestions(written, guards.resumed.ageOpen)),
    ];
    // Every guard's match masked (Sécurité, 27/11): a match is journaled and read back in the rewrite hint, which
    // reaches the voice's prompt; her handle never does.
    const handles = persona.guardSettings.ownAccounts;
    const violations = found.map((violation) =>
      violation.match === undefined
        ? violation
        : { ...violation, match: maskOwnHandles(violation.match, handles) },
    );
    return { voice, written, violations };
  };
  const first = await attempt(voiceInput);
  // A guard blocked her answer: the voice writes it once more, told what was wrong, before a human is called (audit
  // du 16/11, M1). The second answer is read by the same guards; still blocked, a human answers. A formula she already
  // used with him is rewritten once the same way, and the second answer goes even if it still has one (passe 1).
  // Nothing left once her hollow bubbles dropped (« . »): written again the same way (passe 2, conversation 37).
  const retried =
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
  // Written again and still holding a refund he did not ask for: blocked (ADR 0158 § 48, avenant du 27/11).
  const violations = retried === undefined ? first.violations : asLastWriting(kept.violations);
  return {
    voice,
    written,
    violations,
    ...(retried !== undefined && !firstStands && { retried: blockingCodes(first.violations) }),
    firstCostUsd:
      retried !== undefined && !firstStands && first.voice.ok ? (first.voice.value.meta.costUsd ?? 0) : 0,
    ...(retried !== undefined && !firstStands && guards.doubt !== undefined && { doubtDropped: true }),
  };
}

/** Her hints with her doubt's turned into asking what did not please him: never insisting in its place. */
function withoutDoubt(hints: readonly string[], doubt: AnswerGuards['doubt']): readonly string[] {
  if (doubt === undefined) return hints;
  return [...hints.filter((hint) => hint !== doubt.hint), doubt.fallback];
}
