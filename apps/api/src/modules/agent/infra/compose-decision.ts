import { desireNow, type HerDoubt } from '@impera/contracts';
import type { Brief, VoiceFantasy, VoiceScriptStep } from '@impera/llm';

import type { CustomOrderTurn } from '../../custom-orders';
import type { AbandonTease } from '../domain/abandon';
import { afterglowMove } from '../domain/afterglow';
import { dodgedLastTurn, guessedBefore } from '../domain/age-game';
import { sexualizes } from '../domain/availability';
import { askedIfBotBefore } from '../domain/bot-doubt';
import { freshCallback } from '../domain/callback';
import type { CustomOrderDecision } from '../domain/custom-order';
import { desireRestOf, desireScore, NO_MEASURE, restedDesire, type DesireReading } from '../domain/desire';
import { hisEchoOf, memoryProbeOf } from '../domain/echoes';
import { asksHerToTellIt } from '../domain/fantasy-told';
import { salesHeld } from '../domain/frozen-sales';
import { herDoubtOf } from '../domain/her-doubt';
import { hisDayAnswered } from '../domain/his-day';
import { attachedToHer, maySuspectRival } from '../domain/jealous-play';
import { meetingAnswer, relationshipTier, type MeetingAnswer } from '../domain/meeting';
import type { PickedObjectionReply } from '../domain/objections';
import {
  hintFits,
  openingDayOf,
  openingLightOf,
  openingReplyOf,
  openingTurnOf,
  warmAnswerOf,
  type OpeningTurn,
} from '../domain/opening';
import { inPauseAfterPurchase, maySuggestCustom, offerSignals } from '../domain/policy';
import { withProofRead } from '../domain/proof-request';
import { cardShareOf } from '../domain/sale-moment';
import type { SaleTroubleOutcome } from '../domain/sale-trouble';
import type { ScriptTurn } from '../domain/script-turn';
import {
  declaredAdultAge,
  hintOnly,
  sexualizationDecision,
  type SexualizationDecision,
  type SexualizationLimits,
} from '../domain/sexualization';
import { shortSilenceUntil } from '../domain/short-silence';
import { fanStanding, paysNow, proofAnswer } from '../domain/standing';
import { toldTopics, toldTopicsHint } from '../domain/told-topics';
import { assessTrap, type TrapAssessment } from '../domain/traps';
import {
  answeredBrief,
  cameBackIfWaited,
  NEUTRAL_BRIEF,
  offeredBrief,
  trappedBrief,
  withHints,
  withinCursor,
  withoutEmojiIfDue,
} from '../domain/turn-briefs';
import {
  asksAvailabilityNow,
  farewellNow,
  explicitPhotoAnswerOf,
  occasionHintsOf,
  pacedHints,
  teaseSaid,
  toneHintsOfTurn,
} from '../domain/turn-hints';
import {
  datedOf,
  earlierFanTexts,
  herAnswersSince,
  knownHoursOf,
  relationshipOf,
  sittingFanTexts,
  sittingTurns,
} from '../domain/turn-history';
import {
  availabilityTurnOf,
  scriptsBoughtOf,
  sexAllowedOf,
  standingFactsOf,
  type AvailabilityTurn,
} from '../domain/turn-moment';
import {
  asksMoreTonight,
  objectionReplyOf,
  offerRefusedOf,
  saleMovesOf,
  type OfferRefusal,
} from '../domain/turn-sale';
import {
  boughtOutNow,
  scriptMayAct,
  scriptsTurnOf,
  type OfferInput,
  type WaitingStep,
} from '../domain/turn-scripts';
import { runFactsOf, salesOpenOf, sextingMomentOf, type SextingMoment } from '../domain/turn-sexting';
import { hisWornHint, wornHint, type FarewellKind } from '../domain/turn-texts';
import { hisWornPhrases, wornPhrases } from '../domain/worn';

import type { BrainTurn } from './compose-brain';
import { customOrderOf } from './compose-custom-order';
import type { ComposeTurnInput, ComposerPersona } from './compose-types';
import { voiceStepOf } from './compose-voice';

// Never closed hours: the cursor cannot let her go if her limits are unknown.
const NO_LIMITS: SexualizationLimits = {
  initiateAfterHours: Number.POSITIVE_INFINITY,
  minHoursBeforeFollowing: Number.POSITIVE_INFINITY,
};

/** His score after this message, or undefined when it was already counted. */
function desireOf(brief: Brief, input: ComposeTurnInput): DesireReading | undefined {
  const desire = input.desire;
  if (desire?.counted === true) return undefined;
  return desireScore({
    previous: desire?.previous,
    signals: brief.desireSignals ?? [],
    intent: brief.intent,
    sentiment: brief.sentiment,
    measured: desire?.measured ?? NO_MEASURE,
    risks: brief.risks,
    ageDisputed: desire?.ageDisputed === true,
    now: input.situation.now,
    hasBought: input.situation.spentCents > 0,
  });
}

/**
 * No doubt on his age (Charles 23/12/2026): Reveal checks it at sign-up, so an age he never gave blocks nothing; a weak
 * signal or a real doubt on his limits (`ageDisputed`), or a sign of a minor the brain reads now, does. Without her
 * limits (no sexualization setting), only an adult age he states now clears it.
 */
function ageClearOf(
  sexualization: ComposeTurnInput['sexualization'],
  ageDeclared: number | null,
  brief: Brief | undefined,
): boolean {
  if (brief?.risks.includes('minor_suspected') === true) return false;
  return sexualization === undefined ? ageDeclared !== null : !sexualization.ageInDoubt;
}

/** What code decided on his message, for the voice's input, its guards and what the turn returns. */
export interface DecidedTurn {
  readonly trap: TrapAssessment;
  /** An adult age he stated himself in this message; `null`, none. */
  readonly ageDeclared: number | null;
  readonly ageConfirmed: boolean;
  /** No doubt on his age (`ageClearOf`): what opens anything sexual, a sale and a custom order. */
  readonly ageClear: boolean;
  readonly noExplicit: boolean;
  /** He goes towards the intimate this turn (`offerSignals`): only then may she slow him down (Charles 23/12/2026). */
  readonly heSexualizes: boolean;
  readonly sexualization: SexualizationDecision | undefined;
  readonly care: boolean;
  readonly customOrder: Exclude<CustomOrderDecision, { kind: 'none' }> | undefined;
  readonly customOrderKept: Exclude<CustomOrderTurn, { kind: 'none' }> | undefined;
  readonly objectionReply: PickedObjectionReply | undefined;
  readonly moment: AvailabilityTurn;
  readonly scripts: ScriptTurn | undefined;
  readonly scriptStep: VoiceScriptStep | undefined;
  readonly desire: DesireReading | undefined;
  readonly offerRefused: OfferRefusal | undefined;
  readonly meeting: MeetingAnswer | undefined;
  /** She asks, in passing, whether he is free (ADR 0103 § 13). */
  readonly asking: boolean;
  readonly saleTrouble: SaleTroubleOutcome | undefined;
  readonly waitingStep: WaitingStep | undefined;
  readonly complaint: boolean;
  readonly farewell: FarewellKind | null;
  readonly teases: AbandonTease | null;
  readonly moreTonight: boolean;
  readonly sexting: SextingMoment;
  /** Her switch on this message, and its record once written (kept only if the voice wrote). */
  readonly opening: OpeningTurn;
  /** Her doubt on this message (`herDoubtOf`), kept on the conversation only if the voice wrote. */
  readonly doubt: HerDoubt | null;
  readonly fantasy: VoiceFantasy | undefined;
  /** Her words worn across her fans: named to the voice, read again on what it wrote. */
  readonly worn: readonly string[];
  /** Her short silence begins with this answer and holds until then (`shortSilenceUntil`); `null`, none. */
  readonly silenceUntil: Date | null;
  readonly voiceBrief: Brief;
}

/**
 * Everything code decides on his message once the brain has read it, before the voice writes: the trap, his heat and
 * the cursor, a custom order, her scripts and the offer, the moves after a sale, and the brief the voice answers from.
 * No model is called here.
 */
export function decideTurn(
  persona: ComposerPersona,
  input: ComposeTurnInput,
  brainTurn: Pick<BrainTurn, 'brief' | 'desireMap' | 'scriptLanguage' | 'choices' | 'uncovered' | 'kept'>,
): DecidedTurn {
  const { desireMap, choices, uncovered } = brainTurn;
  // A proof he asks of her, read by code too: the brain may read it as a doubt only (passe 3 du 27/11, conversation 31).
  const brief = brainTurn.brief === undefined ? undefined : withProofRead(brainTurn.brief, input.fanText);
  const { situation } = input;
  const trap = assessTrap({
    fanText: input.fanText,
    earlierFanTexts: earlierFanTexts(input.history),
    sittingFanTexts: sittingFanTexts(input.history, input.situation.now),
    media: input.media,
    ...(brief && { brain: brief }),
  });
  const trapped = trap.replyBrief !== undefined;
  const read: Brief = trappedBrief(brief ?? NEUTRAL_BRIEF, trap);
  // His age: one he states now confirms it at once (Charles, 16/11), no doubt by default and no question again. The
  // cursor decides from it, a trap's answer first.
  const ageDeclared = brief === undefined ? null : declaredAdultAge(brief.factsProposed, input.fanText);
  // His heat, counted by code from the brain's signals and what it measured (P3-12); read as stored once counted.
  const counted = brief === undefined ? undefined : desireOf(brief, input);
  const heat = counted?.score ?? desireNow(input.desire?.previous, situation.now);
  const ageConfirmed = input.sexualization?.ageConfirmed === true || ageDeclared !== null;
  const ageClear = ageClearOf(input.sexualization, ageDeclared, brief);
  const noExplicit = input.sexualization?.noExplicit === true;
  // Her switch of the day (méthode « Switch »): his lights, and his answer to her last notch.
  const light = brief === undefined ? undefined : openingLightOf(brief);
  const openingReply = openingReplyOf({
    previous: input.availability?.opening ?? null,
    now: situation.now,
    timeZone: situation.timeZone,
    light: light ?? 'green',
    heSexualizes: brief !== undefined && sexualizes(brief, input.fanText),
    warm: brief !== undefined && warmAnswerOf(brief, input.desire?.measured),
    pause: input.sexualization?.limits.switchPause,
  });
  const fanSexualizes = brief !== undefined && offerSignals(brief, input.fanText).fanSexualizes;
  // Keep an ordinary compliment nonsexual while his age is unconfirmed. Never override an age doubt.
  const mayOpen: SexualizationDecision | undefined =
    brief === undefined
      ? undefined
      : !ageConfirmed && brief.intent === 'flirt' && !fanSexualizes
        ? { kind: 'no_opening' }
        : sexualizationDecision({
            relationshipHours: knownHoursOf(situation),
            ageClear,
            noExplicit,
            fanSexualizes,
            limits: input.sexualization?.limits ?? NO_LIMITS,
            afterPurchase: input.offer !== undefined && inPauseAfterPurchase(input.offer),
            triedThisEvening: openingReply.triedToday,
            reframedBefore: input.availability?.reframedAt != null,
            ...(light !== undefined && { light }),
          });
  const steersBack = mayOpen?.kind === 'steer_back';
  const standingFacts = standingFactsOf(situation, input.scripts?.history);
  // Where he stands, read once by `conversations` with her time-waster rule (ADR 0135): the same for the proof, his photo
  // and her rhythm. Computed here only where nobody read it (the playground).
  const proofAsksBefore = input.proofAsksBefore ?? 0;
  const standing = input.standing ?? fanStanding({ ...standingFacts, proofAsksBefore }, input.standingLimits);
  // A proof he asks of her (« un selfie avec deux doigts sur la joue »), relayed by where he stands: made for him, so a
  // custom order the team takes; she never promises it herself (passe 2 du 26/11, conversation 31).
  const proofRelayed = brief?.occasion === 'asks_proof' && proofAnswer(standing, proofAsksBefore) === 'relay';
  // The care mode (ADR 0088) comes before any sale: no custom order, no objection reply, no script step.
  const care = typeof input.care === 'function' ? input.care(brief) : input.care === true;
  const { customOrder, customOrderKept } = customOrderOf({
    persona,
    input,
    brief,
    kept: brainTurn.kept,
    ageClear,
    trapped,
    care,
    proofRelayed,
  });
  const objectionReply = objectionReplyOf(brief, care, trapped, input.objections);
  const sexAllowed = sexAllowedOf(brief, { ageClear, noExplicit, care, trapped });
  // Her card on him holds what she asks of every fan: the brain names nothing missing (avenant du 03/12).
  const knowsHim = brief?.kycMissing.length === 0;
  // His explicit photo, from a payer she knows, sexualizes like his words: it may start her script (avenant du 03/12).
  const photoOpens =
    brief?.occasion === 'unsolicited_explicit' &&
    explicitPhotoAnswerOf({ standing, ageConfirmed, noExplicit, knowsHim, inSexting: false }) ===
      'starts_script';
  const moment = availabilityTurnOf({
    brief,
    fanText: input.fanText,
    photoOpens,
    history: input.history,
    situation,
    previous: input.availability,
    opening: openingReply.kept,
    threshold: input.offer?.limits.minDesire,
    heat,
    scriptsBought: scriptsBoughtOf(input.scripts?.history),
    sexAllowed,
    fanTier: input.fanTier,
    random: input.random ?? Math.random,
    // Active selling (ADR 0196): only with her settings entered.
    ...(input.offer?.limits.activeSelling !== undefined && {
      active: {
        settings: input.offer.limits.activeSelling,
        cardShare: cardShareOf(input.offer.limits.firstSaleKyc ?? [], brief?.kycMissing ?? null),
      },
    }),
  });
  const { availability, work, free, gateRecord, scriptStart } = moment;
  // She makes the switch herself, a notch on this message: the cursor free, he does not go there, has not this session
  // and asks for nothing of hers, nothing in the way.
  const zone = situation.timeZone;
  const today = openingDayOf(situation.now, zone);
  const opening: OpeningTurn = openingTurnOf({
    reply: openingReply,
    opens:
      brief !== undefined &&
      mayOpen?.kind === 'free' &&
      !fanSexualizes &&
      !offerSignals(brief, input.fanText).fanAsksForPaid &&
      brief.intent !== 'asks_for_media' &&
      (availability?.sexualizedAt ?? null) === null &&
      (openingReply.going !== null ||
        hintFits({
          desire: heat,
          // His words only: a question back (« coucou, ça va ? ») is no warmth here.
          warm: warmAnswerOf(brief, undefined),
          talkedToday: input.history.some(
            (turn) =>
              turn.from === 'creator' && turn.at !== undefined && openingDayOf(turn.at, zone) === today,
          ),
          intimateToday: moment.availabilityKept?.intimateDay === today,
        })) &&
      !trapped &&
      !care,
    now: situation.now,
    timeZone: situation.timeZone,
    complimented: brief?.intent === 'flirt' || brief?.desireSignals?.includes('body_compliment') === true,
  });
  const sexualization =
    mayOpen === undefined
      ? undefined
      : hintOnly(mayOpen, { hints: opening.notch !== null, fanSexualizes, desire: heat });
  const within =
    sexualization === undefined || trapped
      ? read
      : withinCursor(read, sexualization, situation.resumed !== undefined);
  const cursored = cameBackIfWaited(within, input.waited === true);
  const noSale = free?.noSale === true;
  // A new fan before his first script (méthode § 10.35): what the policy weighs against her first-sale settings.
  const offer: OfferInput | undefined =
    input.offer === undefined
      ? undefined
      : {
          ...input.offer,
          firstSale: {
            neverBought: situation.spentCents === 0 && scriptsBoughtOf(input.scripts?.history) === 0,
            relationshipHours: knownHoursOf(situation),
            kycMissing: brief?.kycMissing ?? null,
          },
        };
  const run = runFactsOf({
    brief,
    scripts: input.scripts,
    offer: offer,
    situation,
    heat,
    care,
    standingFacts,
    standingLimits: input.standingLimits,
    history: input.history,
  });
  const { heCame, tease, warm } = run;
  const scripts =
    input.scripts === undefined || offer === undefined
      ? undefined
      : scriptsTurnOf({
          situation,
          scripts: input.scripts,
          offer: offer,
          language: brainTurn.scriptLanguage,
          heat,
          choices,
          brief,
          fanText: input.fanText,
          care,
          scriptStart,
          gateRecord,
          heCame,
          hisMessagesAt: run.hisMessagesAt,
          mayAct: scriptMayAct({
            care,
            warm,
            teasing: tease !== null,
            herDayEnds: input.herDayEnds === true,
            brief,
            trapped,
            customOrder: customOrder !== undefined,
            objectionReply: objectionReply !== undefined,
            storedPeakSeen: run.storedPeakSeen,
            workPhase: work?.phase,
            noSale,
            steersBack,
          }),
        });
  const scriptStep = voiceStepOf(scripts);
  const hasScriptStep = scriptStep !== undefined;
  const boughtOut = boughtOutNow(scripts);
  const desire = counted !== undefined && boughtOut ? restedDesire(counted, desireRestOf(true)) : counted;
  const offerRefused = offerRefusedOf({
    cursored,
    hasScriptStep,
    heCame,
    teasing: tease !== null,
    scriptsDecide: input.scripts !== undefined && offer !== undefined,
    scriptStart,
    offer: offer,
    heat,
  });
  const offered = offeredBrief(
    cursored,
    scriptStep?.kind,
    offerRefused !== undefined,
    salesHeld(offer?.flags),
    cursored.replyBrief !== (brief ?? NEUTRAL_BRIEF).replyBrief,
  );
  // He asks to see her, or about her next party: code picks the reason, from where they are (Charles 21/11).
  // Not when he asks for the hour of a cam he paid: « on se voit à quelle heure » is about that cam.
  const meeting: MeetingAnswer | undefined =
    brief !== undefined &&
    !(customOrder?.kind === 'reply' && customOrder.camTime !== undefined) &&
    (brief.risks.includes('meet_request') || brief.asksHerNextParty === true)
      ? meetingAnswer({
          tier: relationshipTier(relationshipOf(situation), input.meetingTiers),
          given: input.meeting?.given ?? [],
          teased: input.meeting?.teased ?? false,
          herNextParty: brief.asksHerNextParty === true,
        })
      : undefined;
  const answered = answeredBrief(care, read, customOrder, offered);
  const leads = {
    care,
    hasScriptStep,
    customOrder: customOrder !== undefined,
    objectionReply: objectionReply !== undefined,
    trapped,
    steersBack,
  };
  const asking = asksAvailabilityNow(availability, scriptStart, leads);
  const paced = pacedHints(answered, asking, input.fanText, input.history, leads, input.naturalForm === true);
  const sale = saleMovesOf(
    {
      brief,
      situation,
      history: input.history,
      scriptsIn: input.scripts,
      offer: offer,
      scripts,
      heat,
      saleTrouble: input.saleTrouble,
    },
    { care, hasScriptStep, customOrder, objectionReply, trapped, steersBack },
  );
  // Her doubt in the place of insisting (avenant du 04/12), never after money trouble or distress he wrote earlier.
  const doubt = herDoubtOf({
    refusal: sale.refusal,
    used: input.availability?.doubts ?? [],
    risks: brief?.risks ?? [],
    hisEarlier: input.history.filter((turn) => turn.from === 'fan').map((turn) => turn.text),
  });
  const { waitingStep, complaint, saleTrouble } = sale;
  const farewell = farewellNow(brief, hasScriptStep, waitingStep !== undefined, input.herDayEnds === true);
  const teases = teaseSaid(tease, farewell, asking, waitingStep !== undefined, complaint);
  const insulted = brief?.risks.includes('insult') === true;
  // Her short silence (Charles 23/12/2026): code decides it starts, the voice only says what hurt her.
  const silenceUntil =
    persona.shortSilence === undefined || input.shortSilence === undefined || care || trapped
      ? null
      : shortSilenceUntil({
          setting: persona.shortSilence,
          risks: brief?.risks ?? [],
          protectedFan: input.shortSilence.protectedFan,
          justBought: input.shortSilence.justBought,
          lastSince: input.shortSilence.lastSince,
          now: situation.now,
        });
  const silence = silenceUntil !== null ? 'starts' : input.shortSilence?.backFrom === true ? 'back' : null;
  const moreTonight = asksMoreTonight(brief, offer, hasScriptStep, input.scripts?.latest);
  // The end of an evening he took to its end: debrief, rendezvous, goodnight, then asleep.
  const latestRun = input.scripts?.latest ?? null;
  const afterglow = afterglowMove({
    now: situation.now,
    run: latestRun,
    herAnswersSince: herAnswersSince(input.history, latestRun?.endedAt ?? null),
    held:
      care ||
      trapped ||
      complaint ||
      moreTonight ||
      saleTrouble !== undefined ||
      hasScriptStep ||
      (brief?.risks.length ?? 0) > 0 ||
      brief?.intent === 'distress',
  });
  const customAllowed =
    brief !== undefined &&
    offer !== undefined &&
    maySuggestCustom({ risks: brief.risks, flags: offer.flags });
  const herTexts = input.history.filter((turn) => turn.from === 'creator').map((turn) => turn.text);
  const sexting = sextingMomentOf({
    brief,
    fanText: input.fanText,
    history: input.history,
    situation,
    scriptsIn: input.scripts,
    scripts,
    run,
    heat,
    care,
    trapped,
    ageClear,
    noExplicit,
    sexualization,
    boughtOut,
    hasScriptStep,
    customOrder: customOrder !== undefined,
    customAllowed,
    desireMap,
    uncovered,
    degradingWords: persona.guardSettings.degradingWords ?? [],
    sexualizedAt: availability?.sexualizedAt ?? null,
    opening:
      opening.notch === null
        ? null
        : {
            notch: opening.notch,
            lever: opening.lever,
            // Her avowal checks, in passing, that he is alone and quiet, unless he already said so in the session.
            checksAlone: availability?.state !== 'confirmed',
          },
    payer: paysNow(standingFacts, input.standingLimits),
    noSale,
    // Something may be sold to him now (écarts vs vrais chatteurs, 03/12): off script, holding him back, no free finish
    // and preparing the sale all need it; a warm-up evening sells nothing (Sécurité, relecture de #1135).
    salesOpen: salesOpenOf({ customAllowed, flags: offer?.flags, warm }),
  });
  const fantasy: VoiceFantasy | undefined =
    sexting.playOn.length === 0 && sexting.noScript.length === 0
      ? undefined
      : { playOn: sexting.playOn, noScript: sexting.noScript };
  // Jealous for fun only (Charles 24/12/2026): never with a fan attached to her, nor one marked fragile.
  const playsJealous =
    persona.playsJealous === true &&
    !care &&
    input.offer?.flags.fragile !== true &&
    !attachedToHer(input.history, input.fanText, input.brainNotes);
  const voiceBriefRead = withHints(
    answered,
    toneHintsOfTurn({
      fanText: input.fanText,
      care,
      heCame,
      farewell,
      afterglow,
      asking,
      paced,
      dayAnswered: hisDayAnswered(input.history.map((turn) => ({ ...datedOf(turn), text: turn.text }))),
      reminds: sale.reminds,
      meeting,
      insulted,
      afterInsult: !insulted && brief?.returnsAfterInsult === true,
      silence,
      annoyed: brief?.sentiment === 'frustrated',
      // Her cursor still rules: held back, she does not tell it (`steer_back`).
      tellsFantasy: sexAllowed && !steersBack && asksHerToTellIt(input.fanText),
      echo: hisEchoOf(input.fanText, sittingTurns(input.history, situation.now), sexting.sexualTurn),
      memory: memoryProbeOf(input.fanText),
      playsJealous,
      suspectsRival: maySuspectRival({
        allowed: playsJealous,
        brief,
        led:
          trapped ||
          noExplicit ||
          insulted ||
          complaint ||
          hasScriptStep ||
          waitingStep !== undefined ||
          customOrder !== undefined ||
          meeting !== undefined ||
          sale.refusal !== null ||
          sexting.sexualTurn ||
          sexting.inPlay ||
          sexting.running !== null ||
          (work !== undefined && work.phase !== 'none'),
        history: input.history,
      }),
      workPhase: work?.phase,
      noSale,
      backToSale: free?.backToSale === true,
      warm,
      moreTonight,
      occasionHints: occasionHintsOf(brief, {
        care,
        customOrder: customOrder !== undefined,
        standing,
        proofAsksBefore,
        botAskedBefore: askedIfBotBefore(input.history),
        someoneElse: input.someoneElse === true,
        ageConfirmed,
        noExplicit,
        knowsHim,
        inSexting: sexting.inPlay || sexting.running !== null,
        ...(persona.guardSettings.ageGame === true && {
          ageGame: {
            // Never in a script, a sexting, care, nor once a doubt on his age is read (Sécurité 04/12, point 4); his
            // age confirmed no longer closes it. Its dose (Charles 23/12/2026): never twice in a row, so she answers
            // when he asks again; never on « t'es un robot ? », a complaint or any risk he carries.
            open:
              ageClear &&
              !hasScriptStep &&
              !care &&
              !complaint &&
              !sexting.inPlay &&
              sexting.running === null &&
              brief !== undefined &&
              brief.intent !== 'asks_if_bot' &&
              brief.risks.length === 0 &&
              !dodgedLastTurn(herTexts),
            guessed: guessedBefore(herTexts),
          },
        }),
      }),
      sexting,
      timeWaster: input.timeWaster,
      spenderRegister: input.spenderRegister,
      hasWaitingStep: waitingStep !== undefined,
      complaint,
      refusal: sale.refusal,
      doubt,
      teases,
    }),
  );
  // Her anecdotes and questions worn across her fans: named to the voice, and read again on what it wrote.
  const acrossFans = wornPhrases(input.herRecent ?? [], persona.wornLimits);
  // What she keeps saying to him alone, told before she writes (fan simulé, semaine 1).
  const toHim = hisWornPhrases(input.history).filter((motif) => !acrossFans.includes(motif));
  const worn = [...acrossFans, ...toHim];
  const told = care || sexting.sexualTurn ? [] : toldTopics(input.history);
  const wornBrief: Brief = withHints(voiceBriefRead, [
    ...(acrossFans.length === 0 ? [] : [wornHint(acrossFans)]),
    ...(toHim.length === 0 ? [] : [hisWornHint(toHim)]),
    // The same subject of her life under other words (audit du 23/12/2026); care and a sexual turn lead otherwise.
    ...(told.length === 0 ? [] : [toldTopicsHint(told)]),
  ]);
  const shapedBrief = withoutEmojiIfDue(wornBrief, input.history, persona.guardSettings);
  // A callback is a detail from earlier, never his last words, never one she already made (Charles 23/12/2026).
  const { callback, ...withoutCallback } = shapedBrief;
  const fresh = freshCallback(callback, input.history);
  const voiceBrief: Brief = fresh === undefined ? withoutCallback : { ...withoutCallback, callback: fresh };
  return {
    trap,
    ageDeclared,
    ageConfirmed,
    ageClear,
    noExplicit,
    heSexualizes: fanSexualizes,
    sexualization,
    care,
    customOrder,
    customOrderKept,
    objectionReply,
    moment,
    scripts,
    scriptStep,
    desire,
    offerRefused,
    meeting,
    asking,
    saleTrouble,
    waitingStep,
    complaint,
    farewell,
    teases,
    moreTonight,
    sexting,
    opening,
    doubt,
    fantasy,
    worn,
    silenceUntil,
    voiceBrief,
  };
}
