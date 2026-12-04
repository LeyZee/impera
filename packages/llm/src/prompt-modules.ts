import type { BrainInput, VoiceInput } from './gateway-types';

/**
 * The modules of the voice's prompt a turn reads when the prompt by phase is on (ADR 0179 § 1). Each module holds the
 * rules of one block of the brief: it is read when its block is there, never otherwise, so a rule is never left out
 * where it applies. `sale` (sell by the senses, adapt the sexting to him) is read on a sexual turn, her script running,
 * or a step of hers in the brief; on every other turn (getting to know him, flirt, care) it stays out.
 */
export function voiceModulesOf(input: VoiceInput): ReadonlySet<string> {
  const hasCurrentStep = input.currentStepSheet !== undefined && input.currentStepSheet.trim() !== '';
  const hasBoughtMedia = input.boughtMediaSheet !== undefined && input.boughtMediaSheet.trim() !== '';
  const stepInPlay = input.scriptStep !== undefined || input.waitingStep !== undefined || hasCurrentStep;
  const modules: [string, boolean][] = [
    ['objection', input.objectionReply !== undefined],
    ['script_step', input.scriptStep !== undefined],
    ['sale', input.phase === 'sexual' || stepInPlay || input.fantasy !== undefined],
    ['current_step', hasCurrentStep],
    ['fantasy', input.fantasy !== undefined],
    ['bought_media', hasBoughtMedia],
    ['waiting_step', input.waitingStep !== undefined],
  ];
  return new Set(modules.filter(([, on]) => on).map(([name]) => name));
}

/**
 * The modules of the brain's prompt a turn reads when the prompt by phase is on (ADR 0179 § 1): what to do with her
 * alerts, her scripts and a step waiting for his answer, only when there are some. Every intent and every risk stays in
 * its core: any message may be any of them.
 */
export function brainModulesOf(input: BrainInput): ReadonlySet<string> {
  const modules: [string, boolean][] = [
    ['alerts', (input.alerts ?? []).length > 0],
    ['scripts', (input.scripts ?? []).length > 0],
    ['step_reply', input.scriptStepWaiting === true],
  ];
  return new Set(modules.filter(([, on]) => on).map(([name]) => name));
}
