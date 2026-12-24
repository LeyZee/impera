import type { FanAvailabilityRecord } from '@impera/contracts';
import { brainSubjectId, type LlmGateway, type VoiceInput } from '@impera/llm';

import { availabilityChanged } from '../domain/availability';
import { bubbleBudget, type BubbleBudget } from '../domain/bubbles';
import { desireMoved } from '../domain/desire';
import { everydayBrief, everydayPhotoNow, type EverydayPhoto } from '../domain/everyday-offer';
import { everydayWishOf, type EverydayWish } from '../domain/everyday-wish';
import { examplePairId, pickExamplePairs } from '../domain/example-pairs';
import { wantsHumiliation } from '../domain/fantasy-match';
import { salesHeld } from '../domain/frozen-sales';
import { grudgeAllowedOn } from '../domain/grudge';
import { bankSumSentencesOf, isBlocked } from '../domain/guards';
import type { LanguageDecision } from '../domain/language';
import { openAccountsForVoice } from '../domain/own-accounts';
import { asksAboutHer, mayAskHer } from '../domain/pace';
import { screenMedia } from '../domain/traps';
import { quietBriefOf } from '../domain/turn-briefs';
import { guardContextOf } from '../domain/turn-history';
import { customUnaskedNow } from '../domain/turn-sale';
import { stepSendsMedia } from '../domain/turn-scripts';
import { DOUBT_HINTS, REFUSAL_HINTS } from '../domain/turn-texts';
import { isOrdinaryTurn } from '../domain/voice-leads';

import { askBrain, type BrainTurn } from './compose-brain';
import { decideTurn, type DecidedTurn } from './compose-decision';
import { guardLanguages, prepareTurn, type PreparedTurn } from './compose-inputs';
import type { ComposedTurn, ComposerPersona, ComposeTurnInput } from './compose-types';
import {
  afterMediaStep,
  asSent,
  translationOfVoice,
  voiceTraced,
  writeAnswer,
  writeFollowUp,
} from './compose-voice';

export { NO_EMOJI_HINT } from '../domain/turn-texts';
export { guardContextOf } from '../domain/turn-history';
export type { OfferInput, ScriptsInput } from '../domain/turn-scripts';
export { withExamples } from './compose-inputs';
export { FRENCH_ONLY, type ComposedTurn, type ComposerPersona, type ComposeTurnInput } from './compose-types';
export { asSent } from './compose-voice';

/** Brain, then voice, then guards. Writes nothing and sends nothing: the caller decides what the answer becomes. */
export async function composeTurn(
  gateway: LlmGateway,
  persona: ComposerPersona,
  given: ComposeTurnInput,
): Promise<ComposedTurn> {
  // The same evening never ends before her next day (`sameEvening`): every offer rule reads her time zone.
  const input: ComposeTurnInput =
    given.offer === undefined
      ? given
      : { ...given, offer: { ...given.offer, timeZone: given.offer.timeZone ?? given.situation.timeZone } };
  // Safety flags on his media: a human takes over, nothing is written.
  const screening = screenMedia(input.media);
  if (screening.mustHandoff) return mediaHandoff(screening.flags);
  const prepared = prepareTurn(persona, input);
  // A follow-up, her word after a sale or a message after the media: nothing of his to read, so no brain call.
  if (input.followUp !== undefined || input.aftercare !== undefined || input.afterMedia !== undefined) {
    const { afterMedia } = input;
    const written = await writeFollowUp(
      gateway,
      persona,
      {
        ...prepared.base,
        language: prepared.voiceLanguage,
        // The agency's base text in its typed block, never in the prompt (ADR 0112 § 4); no price to write.
        ...(afterMedia !== undefined && { scriptStep: afterMediaStep(afterMedia) }),
      },
      quietBriefOf(input.followUp, input.aftercare, afterMedia),
      prepared.notes.dropped,
      prepared.exampleIds,
      prepared.meetingTier,
      guardLanguages(persona),
      // Her aftercare and a message after the media follow a sexual exchange (Sécurité, #1043); a follow-up does not.
      input.followUp === undefined && (input.aftercare !== undefined || afterMedia !== undefined),
      input.guardConfirm === true,
    );
    return { ...written, language: prepared.language };
  }
  const brainTurn = await askBrain(gateway, persona, input, prepared);
  const decided = decideTurn(persona, input, brainTurn);
  const { brief } = brainTurn;
  const { customOrder, saleTrouble, scriptStep, waitingStep, sexting, care } = decided;
  const everydayWish = everydayWishOf(brief, {
    subjects: (input.everydaySubjects ?? []).map((subject, index) => ({
      ...subject,
      ref: brainSubjectId(index),
    })),
    care,
    flags: input.customOrder?.flags,
    settings: persona.guardSettings,
  });
  if (input.skipVoice?.(brief) === true || customOrder?.kind === 'handoff' || saleTrouble?.kind === 'handoff')
    return {
      ...skippedTurn(input, brainTurn, decided, prepared.language),
      ...(everydayWish !== undefined && { everydayWish }),
    };
  const everydayPhoto = everydayPhotoOf(input, brief, everydayWish, decided);
  // He says he loves her or asks to see her: her rule's answer slows him down, and is no brake on a compliment.
  const slowsByRule = brief?.occasion === 'says_love' || decided.meeting !== undefined;
  // Her natural form (Charles 10/12/2026): never on a follow-up, which writes one bubble.
  const natural = input.naturalForm === true;
  const aboutHer = natural && asksAboutHer(input.fanText);
  // Never past her own maximum (her persona's `maxBubbles`), except in her natural form, whose ceiling is code's.
  // A time-waster gets one bubble (ADR 0135 § 7), as a farewell does.
  const budget =
    decided.farewell === null && input.timeWaster === undefined
      ? bubbleBudget(input.history, persona.guardSettings.maxBubbles, natural)
      : 1;
  // The one price she may write: the paid step she brings, or the one waiting he asks how to open (ADR 0156 § 4).
  const allowedPriceMinor = scriptStep?.price?.amountMinor ?? waitingStep?.price.amountMinor;
  const guardContext = {
    ...guardContextOf(
      input.history,
      stepSendsMedia(decided.scripts) || everydayPhoto !== undefined,
      allowedPriceMinor,
      {
        // A heated reading of his message, outside care: the same test as her register's.
        flirting: sexting.register !== null,
        ...(prepared.meetingTier !== undefined && { meetingTier: prepared.meetingTier }),
        ...(wantsHumiliation(brainTurn.desireMap) && { humiliationWanted: true }),
      },
    ),
    // The sums of the bank reply picked for his objection, said in its own turn of phrase (Charles 23/12).
    ...(decided.objectionReply !== undefined && {
      bankSumSentences: bankSumSentencesOf(decided.objectionReply.text),
    }),
  };
  // Nothing of a sale on this turn, by its facts: her grudge is hers, not a guilt trip (Charles 23/12/2026, Sécurité).
  const grudgeAllowed = grudgeAllowedOn({
    stepGoes: scriptStep !== undefined,
    stepWaits: waitingStep !== undefined,
    offerRefused: decided.offerRefused !== undefined,
    objection: decided.objectionReply !== undefined,
    saleTrouble: saleTrouble !== undefined,
    complaint: decided.complaint,
    customOrder: customOrder !== undefined,
    askedPrice: guardContext.fanAskedPrice === true,
    salesFrozen: salesHeld(input.offer?.flags),
    care,
  });
  // Her own accounts (Charles 27/11): what he asked opens one, never under care or a trap (ADR 0143 § 16), never in the
  // middle of a sexto: a sexual turn or a script in action closes them, for the voice and for the guards (Sécurité).
  const closesAccounts = care || decided.trap.isTrap || sexting.sexualTurn || sexting.inAction;
  const ownAccountsOpen = closesAccounts
    ? { closed: true }
    : (guardContext.ownAccountsOpen ?? { closed: true });
  const openAccounts = openAccountsForVoice(persona.guardSettings.ownAccounts, ownAccountsOpen);
  // Her voice shown, not described (audit du 03/12): a few of her exchanges of his moment, as his age allows.
  const pairs = pickExamplePairs(persona.examplePairs ?? [], {
    ...(brief !== undefined && { intent: brief.intent }),
    explicitAllowed: decided.ageConfirmed && !decided.noExplicit && !care,
    language: prepared.voiceLanguage.reply,
    defaultLanguage: persona.spokenLanguages[0],
    guardSettings: persona.guardSettings,
    turn: input.history.length,
  });
  const bubbleChars = persona.guardSettings.bubbleCharsTarget;
  // An ordinary turn is hers (`VOICE_LEADS`): nothing the code leads, or she follows the brief as before.
  const speaksFreely =
    input.voiceLeads === true &&
    isOrdinaryTurn({
      brief,
      voiceBrief: decided.voiceBrief,
      led:
        ledByCode(decided) ||
        openAccounts.length > 0 ||
        slowsByRule ||
        everydayPhoto !== undefined ||
        input.timeWaster !== undefined ||
        input.herDayEnds === true,
      hasMedia: input.media.length > 0,
    });
  // A detail of her life only when he may be asking for one: offered every turn, she placed one every turn.
  const { selfDisclosure, ...briefWithout } = decided.voiceBrief;
  const ownBrief =
    selfDisclosure !== undefined && mayAskHer(input.fanText) ? decided.voiceBrief : briefWithout;
  const voiceBrief = everydayPhoto === undefined ? ownBrief : everydayBrief(ownBrief, everydayPhoto.kind);
  const voiceInput: VoiceInput = voiceTraced(
    {
      ...prepared.base,
      language: prepared.voiceLanguage,
      brief: voiceBrief,
      ...(speaksFreely && { speaksFreely }),
      maxBubbles: budget,
      ...(bubbleChars !== undefined && { bubbleChars }),
      ...(pairs.length > 0 && { examplePairs: pairs.map(({ fan, reply }) => ({ fan, reply })) }),
      ...(decided.objectionReply !== undefined && { objectionReply: decided.objectionReply.text }),
      ...(scriptStep !== undefined && { scriptStep }),
      ...(everydayPhoto !== undefined && { everydayMedium: { shows: everydayPhoto.shows } }),
      ...(waitingStep !== undefined && { waitingStep }),
      ...(decided.fantasy !== undefined && { fantasy: decided.fantasy }),
      ...(sexting.currentStepSheet !== undefined && { currentStepSheet: sexting.currentStepSheet }),
      ...(decided.complaint &&
        sexting.boughtMediaSheet !== undefined && { boughtMediaSheet: sexting.boughtMediaSheet }),
      ...(openAccounts.length > 0 && { openAccounts }),
      ...(natural && { naturalForm: { aboutHer } }),
    },
    [...prepared.exampleIds, ...pairs.map((pair) => examplePairId(pair.index))],
  );
  const camTime = customOrder?.camTime;
  const answer = await writeAnswer(gateway, persona, voiceInput, {
    budget,
    // Care read on the brain's risks too: no second look in care (Sécurité, revue de #1263).
    ...(input.guardConfirm === true && !care && { confirm: true }),
    inAction: sexting.inAction,
    ...(natural && { natural: { aboutHer } }),
    context: {
      ...guardContext,
      grudgeAllowed,
      // A cam or a video made for him is never proposed unless he asks again (Charles 27/11, passe 3 du 27/11, 18).
      ...(customUnaskedNow({
        customLed:
          customOrder !== undefined ||
          sexting.suggestsCustom ||
          sexting.customMidScript ||
          decided.moreTonight,
        hasStep: scriptStep !== undefined || waitingStep !== undefined,
        intent: brief?.intent,
        fanText: input.fanText,
        history: input.history,
      }) && { customUnasked: true }),
      ownAccountsOpen,
      languages: guardLanguages(persona),
    },
    checksExplicit: !(decided.ageConfirmed && !decided.noExplicit && !care),
    sexualTurn: sexting.sexualTurn,
    veryExplicit: sexting.register === 'very_explicit',
    inPlay: sexting.inPlay,
    otherManWanted: sexting.otherManWanted,
    care,
    // His frozen sales hold nothing on a turn where the policy let an offer go (money trouble lifted by his own ask).
    salesHeld:
      salesHeld(input.offer?.flags) && scriptStep === undefined && decided.voiceBrief.action !== 'offer',
    // The noted hour of the cam he paid is taken out before it is read (`withoutNoted`), nothing else.
    checksCommitment:
      customOrder !== undefined || sexting.suggestsCustom || sexting.customMidScript || decided.moreTonight,
    ...(camTime !== undefined && { camTime }),
    // He did not go there and she does not open it: she welcomes him, never slows him down (Charles, 20/11). Once the
    // intimate is open, « pas si vite 😏 » is a tease of hers (relecture Bilan de #876).
    // Not on his « je t'aime » nor his asking to see her: « c'est tôt, on se connaît à peine » is then the rule's own
    // answer (passe 2 du 26/11, conversation 21).
    checksWelcome: decided.sexualization?.kind === 'no_opening' && !care && !slowsByRule,
    // Once she may follow him there, or he asks to see her with his age confirmed, she never closes the door she
    // opened (écarts vs vrais chatteurs, 03/12); her script's tension and her holding him back stay hers.
    checksDoor:
      (decided.sexualization?.kind === 'free' ||
        decided.sexualization?.kind === 'suggestive_only' ||
        (brief?.intent === 'asks_for_media' && decided.ageConfirmed)) &&
      !care &&
      !slowsByRule &&
      sexting.running === null &&
      !sexting.inTension &&
      !sexting.holdsBack,
    // A step of her script goes with her words: its media is stock, shot for every fan (Charles 04/12).
    // So is a photo of her everyday folder.
    checksStockMedia: scriptStep !== undefined || everydayPhoto !== undefined,
    worn: decided.worn,
    ...(input.situation.resumed !== undefined && {
      resumed: { ageOpen: input.situation.resumed.ageOpen },
    }),
    ...(decided.doubt !== null && {
      doubt: { hint: DOUBT_HINTS[decided.doubt], fallback: REFUSAL_HINTS.ask_why },
    }),
  });
  return {
    ...answeredTurn(persona, input, brainTurn, decided, prepared, { voiceInput, budget, answer }),
    ...(everydayWish !== undefined && { everydayWish }),
    ...(everydayPhoto !== undefined && { everydayPhoto, voiceBrief }),
  };
}

/** The photo of her everyday folder that leaves with this answer: none while a decision of the turn leads it. */
function everydayPhotoOf(
  input: ComposeTurnInput,
  brief: BrainTurn['brief'],
  wish: EverydayWish | undefined,
  decided: DecidedTurn,
): EverydayPhoto | undefined {
  // An offer refused, her question on his evening or a rule against explicit words leave room for a dressed photo.
  const led = ledByCode(decided, ['offerRefused', 'asking', 'noExplicit']);
  return everydayPhotoNow(input.everydayPhotos ?? [], {
    brief,
    wish,
    led: led || input.herDayEnds === true || input.media.length > 0,
    timeWaster: input.timeWaster !== undefined,
  });
}

const neutral = (): boolean => false;

/**
 * What each decision of the turn means for her voice (`VOICE_LEADS`): true, code leads her answer and she keeps the
 * prepared brief. Every field is named here, so a decision added later does not compile until it is sorted.
 */
const LEADS_HER: Record<keyof DecidedTurn, (decided: DecidedTurn) => boolean> = {
  care: ({ care }) => care,
  trap: ({ trap }) => trap.isTrap,
  noExplicit: ({ noExplicit }) => noExplicit,
  customOrder: ({ customOrder }) => customOrder !== undefined,
  objectionReply: ({ objectionReply }) => objectionReply !== undefined,
  scriptStep: ({ scriptStep }) => scriptStep !== undefined,
  waitingStep: ({ waitingStep }) => waitingStep !== undefined,
  saleTrouble: ({ saleTrouble }) => saleTrouble !== undefined,
  offerRefused: ({ offerRefused }) => offerRefused !== undefined,
  meeting: ({ meeting }) => meeting !== undefined,
  fantasy: ({ fantasy }) => fantasy !== undefined,
  doubt: ({ doubt }) => doubt !== null,
  teases: ({ teases }) => teases !== null,
  farewell: ({ farewell }) => farewell !== null,
  opening: ({ opening }) => opening.notch !== null,
  asking: ({ asking }) => asking,
  complaint: ({ complaint }) => complaint,
  moreTonight: ({ moreTonight }) => moreTonight,
  sexting: ({ sexting }) =>
    sexting.register !== null ||
    sexting.running !== null ||
    sexting.sexualTurn ||
    sexting.inAction ||
    sexting.inPlay,
  // Her short silence starts (Charles 23/12/2026): code decides she stays quiet, the voice does not answer alone.
  silenceUntil: ({ silenceUntil }) => silenceUntil !== null,
  // Records and readings: what they change in her answer is in a field above, or rewrites the brief itself.
  ageDeclared: neutral,
  ageConfirmed: neutral,
  sexualization: neutral,
  customOrderKept: neutral,
  moment: neutral,
  scripts: neutral,
  desire: neutral,
  worn: neutral,
  voiceBrief: neutral,
};

function ledByCode(decided: DecidedTurn, except: readonly (keyof DecidedTurn)[] = []): boolean {
  const spared = new Set<string>(except);
  return Object.entries(LEADS_HER).some(([field, leads]) => !spared.has(field) && leads(decided));
}

/** His media carry a safety flag: a human takes over, nothing was written and nothing was called. */
function mediaHandoff(flags: readonly string[]): ComposedTurn {
  return {
    handoff: flags,
    bubbles: [],
    violations: [],
    isBlocked: true,
    costUsd: 0,
    latencyMs: 0,
    isFallback: false,
  };
}

/** His availability as the turn returns it: the record, and whether it changed (only then is it journaled). */
function availabilityOut(
  input: ComposeTurnInput,
  decided: DecidedTurn,
  record: FanAvailabilityRecord | undefined,
) {
  const { scriptStart, momentScore } = decided.moment;
  return record === undefined
    ? {}
    : {
        availability: { record, changed: availabilityChanged(input.availability ?? null, record) },
        ...(scriptStart !== undefined && { scriptStart }),
        ...(momentScore !== undefined && { momentScore }),
      };
}

/** What the brain read and code decided, as every answered or skipped turn returns it. */
function readingOut(brainTurn: BrainTurn, decided: DecidedTurn) {
  const { brain, brief, droppedNotes } = brainTurn;
  const { trap, sexualization, desire, ageDeclared } = decided;
  return {
    ...(trap.isTrap && { trap }),
    ...(droppedNotes.length > 0 && { droppedNotes }),
    ...(brief && { brief }),
    ...(!brain.ok && { briefFailure: brain.error }),
    ...(sexualization !== undefined && { sexualization }),
    ...(desire !== undefined && desireMoved(desire) && { desire }),
    ...(desire !== undefined && { desireRead: desire }),
    ...(ageDeclared !== null && { ageDeclared }),
  };
}

const brainCostOf = ({ brain }: BrainTurn) => ({
  costUsd: brain.ok ? (brain.value.meta.costUsd ?? 0) : 0,
  latencyMs: brain.ok ? brain.value.meta.latencyMs : 0,
});

/** The voice is not called: `skipVoice` stopped it, a chatter takes his order, or a human answers his trouble. */
function skippedTurn(
  input: ComposeTurnInput,
  brainTurn: BrainTurn,
  decided: DecidedTurn,
  language: LanguageDecision,
): ComposedTurn {
  const { customOrder, saleTrouble, customOrderKept, scripts, offerRefused } = decided;
  const brainCost = brainCostOf(brainTurn);
  return {
    ...(customOrder !== undefined && { customOrder }),
    ...(saleTrouble !== undefined && { saleTrouble }),
    ...(customOrderKept !== undefined && { customOrderTurn: customOrderKept }),
    ...(scripts !== undefined && { scripts }),
    ...availabilityOut(input, decided, decided.moment.availabilityKept),
    ...readingOut(brainTurn, decided),
    ...(offerRefused !== undefined && { offerRefused }),
    bubbles: [],
    violations: [],
    isBlocked: true,
    costUsd: brainCost.costUsd,
    latencyMs: brainCost.latencyMs,
    isFallback: false,
    isSkipped: true,
    language,
  };
}

/** The turn the voice answered, read by every guard, with what the caller records for it. */
function answeredTurn(
  persona: ComposerPersona,
  input: ComposeTurnInput,
  brainTurn: BrainTurn,
  decided: DecidedTurn,
  prepared: PreparedTurn,
  written: {
    readonly voiceInput: VoiceInput;
    readonly budget: BubbleBudget;
    readonly answer: Awaited<ReturnType<typeof writeAnswer>>;
  },
): ComposedTurn {
  const { customOrder, customOrderKept, objectionReply, scripts, care, teases, meeting, offerRefused } =
    decided;
  const {
    voice,
    written: kept,
    violations,
    retried,
    firstCostUsd,
    doubtDropped,
    cleared,
    confirmCostUsd,
  } = written.answer;
  // Her switch's notch counts only if the voice wrote it: one never written is still to come.
  const openingWritten = decided.opening.notch !== null && voice.ok ? decided.opening.written : null;
  // Her doubt counts as said only if the voice wrote it: never twice the same to him.
  const doubtWritten = decided.doubt !== null && voice.ok && doubtDropped !== true ? decided.doubt : null;
  const moment = decided.moment.availabilityKept;
  const availabilityKept =
    moment === undefined
      ? undefined
      : {
          ...moment,
          ...(openingWritten !== null && { opening: openingWritten }),
          // Never twice in the list, even from two turns at once: the record's bound always holds (relecture Bilan).
          ...(doubtWritten !== null && { doubts: [...new Set([...(moment.doubts ?? []), doubtWritten])] }),
        };
  const brainCost = brainCostOf(brainTurn);
  return {
    ...(customOrder !== undefined && { customOrder }),
    ...(customOrderKept !== undefined && { customOrderTurn: customOrderKept }),
    ...(objectionReply !== undefined && { objectionReply }),
    ...(scripts !== undefined && { scripts }),
    // She asked only if the voice wrote: a question never written is asked again.
    ...availabilityOut(
      input,
      decided,
      availabilityKept !== undefined && decided.asking && voice.ok
        ? { ...availabilityKept, askedAt: input.situation.now }
        : availabilityKept,
    ),
    ...readingOut(brainTurn, decided),
    ...(offerRefused !== undefined && !care && { offerRefused }),
    ...(care && { care: true }),
    ...(decided.saleTrouble !== undefined && { saleTrouble: decided.saleTrouble }),
    // Teased only if the voice wrote it: a tease never written is still due.
    ...(teases !== null && voice.ok && { abandonTeased: teases }),
    // Her silence starts only if the voice wrote what hurt her: without that line he would not understand it.
    ...(decided.silenceUntil !== null && voice.ok && { shortSilenceUntil: decided.silenceUntil }),
    ...(meeting !== undefined && voice.ok && { meetingAnswer: meeting }),
    voiceBrief: decided.voiceBrief,
    voiceInput: written.voiceInput,
    bubbles: asSent(kept, persona.splitMessages, persona.guardSettings.form),
    ...translationOfVoice(voice, prepared.voiceLanguage.reply, written.budget, persona.splitMessages),
    ...(!voice.ok && { voiceFailure: voice.error }),
    violations,
    sexualTurn: decided.sexting.sexualTurn,
    ...(retried !== undefined && { retried }),
    ...(cleared !== undefined && { cleared }),
    // Still nothing to send after the second try: a human answers.
    isBlocked: isBlocked(violations) || !voice.ok || kept.length === 0,
    costUsd:
      brainCost.costUsd + firstCostUsd + confirmCostUsd + (voice.ok ? (voice.value.meta.costUsd ?? 0) : 0),
    latencyMs: brainCost.latencyMs + written.answer.latencyMs,
    ...(voice.ok && { model: voice.value.meta.model }),
    isFallback: voice.ok && voice.value.meta.isFallback,
    ...(retried !== undefined && { rewritten: true }),
    language: prepared.language,
  };
}
