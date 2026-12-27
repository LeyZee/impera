import {
  DesireMarkIdSchema,
  type AgencyStyleContent,
  newId,
  type AnswerVersion,
  type DesireMarkVerdict,
  type Destination,
  type MediaDescription,
  type PlaygroundAnswer,
  type PlaygroundAvailability,
  type PlaygroundBrief,
  type PlaygroundDesire,
  type PlaygroundRefusals,
  type PlaygroundState,
  type Verdict,
} from '@impera/contracts';
import type { LlmGateway } from '@impera/llm';

import {
  bubbleDelays,
  desireSignalPoints,
  checkVoiceOutput,
  composerFields,
  languagesOf,
  isNight,
  isTimeZone,
  nextLocalTime,
  rateReport,
  REJECT_REASON_LABELS,
  REJECT_REASONS,
  destinationOf,
  RATE_TARGET,
  voiceExamples,
  type CalibrationRecord,
  type CalibrationStore,
  type PersonaForModels,
  type VoiceExample,
} from '../../agent/index';
import type { DesireMarkStore } from '../application/desire-marks';
import {
  AnswerInProgress,
  BlockedAnswer,
  DesireMarkInventedPersona,
  FanMessageNotFound,
  LlmUnavailable,
  NothingToCompare,
  NothingToRate,
  PresetNotFound,
  ScriptSalesFrozen,
  ScriptStepNotWaiting,
  TimeZoneInvalid,
  VoiceModelInvalid,
  type PlaygroundEngine,
} from '../application/engine';
import { FAN_PRESETS, findPreset } from '../domain/fan-presets';
import {
  catalogueLabel,
  cursorLabel,
  gateMissingLabel,
  guardLabel,
  kycSlotWords,
  offerRefusalLabel,
  trapLabel,
} from '../domain/labels';
import { completeMedia } from '../domain/media';

import type { Catalogue } from './catalogue';
import { isReplayVerdict, type Refusals, type ReplayPlayer } from './refusals';
import {
  createPlaygroundSession,
  type PlaygroundAvailabilityReading,
  type PlaygroundDesireReading,
  type PlaygroundSession,
  type PlaygroundTurn,
} from './session';

const HOUR_MS = 3_600_000;
const NO_REFUSALS: PlaygroundRefusals = { refusals: [], replayCostEur: 0 };

export interface EngineDeps {
  readonly gateway: LlmGateway;
  /** Her natural form (`NATURAL_FORM`, Charles 10/12/2026); absent, the form as before. */
  readonly naturalForm?: true;
  /** She answers an ordinary turn by herself (`VOICE_LEADS`, 23/12/2026); absent, off. */
  readonly voiceLeads?: true;
  /** Use the shorter prompt only when explicitly enabled. */
  readonly plainTalk?: true;
  /** The age doubt in two levels (`AGE_TWO_LEVELS`, Charles 10/12/2026); absent, off. */
  readonly ageTwoLevels?: true;
  /** The guards in two stages (`GUARD_CONFIRM`), as her real drafts read them; absent, off. */
  readonly guardConfirm?: true;
  /** The same gateway with another voice model, for a comparison; undefined for an unknown model. */
  readonly gatewayForVoice: (voiceModel: string) => LlmGateway | undefined;
  readonly persona: PersonaForModels;
  /** Her bio on her platform profile when her own version is played (ADR 0154 § 7); absent: none. */
  readonly profileBio?: string | null;
  readonly store: CalibrationStore;
  /** Every rating so far, shared by all the trainers: the rate measures the bot, not the person. */
  readonly records: CalibrationRecord[];
  /** The configured voice prompt and model: the rate shown is theirs. */
  readonly version: AnswerVersion;
  readonly sessionId: string;
  /** Dollars per euro, the daily budget's rate: costs are journaled in USD and shown in euros (ADR 0011). */
  readonly usdPerEur: number;
  /** The creator the ratings belong to with the invented persona: the only one there is. */
  readonly creatorId?: () => Promise<string | null>;
  /**
   * The creator's version played, chosen at the head of the screen (recette PRO-21): its ratings are hers, whatever
   * `creatorId` says. Absent: the invented persona.
   */
  readonly played?: NonNullable<PlaygroundState['persona']['played']>;
  /**
   * Her bank, as her drafts read it (ADR 0102 § 2): chosen by `composerFields` as for her real fans. Absent: chosen
   * from the ratings kept here, as the terminal playground does.
   */
  readonly bank?: readonly VoiceExample[];
  /** Her bank as it is now, for a refusal answered again: the corrections since the version was chosen count. */
  readonly readBank?: () => Promise<readonly VoiceExample[] | undefined>;
  /** Her refusals to replay, shared by all the trainers (ADR 0103 § 4). */
  readonly refusals: Refusals;
  /** The agency's active base style (ADR 0173), as her real drafts read it; absent or `null`: none. */
  readonly baseStyle?: AgencyStyleContent | null;
  readonly timeZone?: string;
  readonly now?: () => Date;
  /** Where the owner's marks on the desire score are kept (ADR 0103 § 6). */
  readonly desireMarks: DesireMarkStore;
  /** Her own scripts, with one of her versions played (ADR 0103 § 15); the trial scripts without. */
  readonly herScripts?: () => Promise<Catalogue>;
}

/** One rating, in the shape the training store keeps (shared with the terminal playground). */
export function ratingRecord(input: {
  readonly id: string;
  readonly creatorId?: string | undefined;
  readonly personaVersionId?: string | undefined;
  readonly sessionId: string;
  readonly at: Date;
  readonly version: AnswerVersion;
  readonly verdict: Verdict;
  readonly destination: Destination | undefined;
  readonly exchange: { readonly fanMessage: string; readonly bubbles: readonly string[] };
  readonly moment: CalibrationRecord['moment'];
  readonly exampleBlocked?: true;
}): CalibrationRecord {
  return {
    id: input.id,
    ...(input.creatorId !== undefined && { creatorId: input.creatorId }),
    ...(input.personaVersionId !== undefined && { personaVersionId: input.personaVersionId }),
    sessionId: input.sessionId,
    at: input.at.toISOString(),
    version: input.version,
    verdict: input.verdict,
    ...(input.destination !== undefined && { destination: input.destination }),
    ...(input.exampleBlocked === true && { exampleBlocked: true }),
    fanMessage: input.exchange.fanMessage,
    bubbles: input.exchange.bubbles,
    moment: input.moment,
  };
}

/** His score with what each signal weighed in the current counting: the screen adds nothing. */
function toDesire(reading: PlaygroundDesireReading, mark?: DesireMarkVerdict): PlaygroundDesire {
  return {
    before: reading.before,
    score: reading.score,
    band: reading.band,
    signals: reading.signals.map((signal) => ({ signal, points: desireSignalPoints(signal) })),
    weightsVersion: reading.weightsVersion,
    ...(mark !== undefined && { mark }),
    ...(reading.availability !== undefined && { availability: toAvailability(reading.availability) }),
  };
}

/** His availability and the gate, each missing condition with its label: the screen adds nothing (ADR 0103 § 14). */
function toAvailability({ record, gate, asked }: PlaygroundAvailabilityReading): PlaygroundAvailability {
  return {
    state: record.state,
    signal: record.signal,
    seen: [...record.seen],
    expiresAt: record.expiresAt,
    sexualized: record.sexualizedAt !== null,
    asked,
    gate: gate.open
      ? { open: true }
      : {
          open: false,
          missing: gate.missing.map((code) => ({ code, label: gateMissingLabel(code, record) })),
        },
  };
}

/** The brain's reading in the playground's words: what is still to discover, in French. */
function toBrief(brief: NonNullable<PlaygroundTurn['brief']>): PlaygroundBrief {
  return {
    intent: brief.intent,
    sentiment: brief.sentiment,
    risks: [...brief.risks],
    action: brief.action,
    replyBrief: brief.replyBrief,
    kycMissing: brief.kycMissing.map(kycSlotWords),
  };
}

function toAnswer(turn: PlaygroundTurn, usdPerEur: number): PlaygroundAnswer {
  return {
    bubbles: [...turn.bubbles],
    // The same typing time as the real send, so the trainer sees each bubble arrive as the fan would.
    ...(turn.bubbles.length > 0 && { delaysMs: [...bubbleDelays(turn.bubbles)] }),
    isBlocked: turn.isBlocked,
    violations: turn.violations.map((v) => ({
      code: v.code,
      label: guardLabel(v.code),
      severity: v.severity,
      ...(v.match !== undefined && { match: v.match }),
    })),
    ...(turn.handoff !== undefined && { handoff: [...turn.handoff] }),
    ...(turn.trap !== undefined && {
      trap: {
        signals: turn.trap.signals.map((s) => ({
          kind: s.kind,
          source: s.source,
          label: trapLabel(s.kind, s.source),
        })),
      },
    }),
    ...(turn.brief !== undefined && { brief: toBrief(turn.brief) }),
    ...(turn.desire !== undefined && { desire: toDesire(turn.desire) }),
    ...(turn.cursor !== undefined && {
      cursor: { kind: turn.cursor.kind, label: cursorLabel(turn.cursor.kind, turn.cursor.reason) },
    }),
    ...(turn.offerRefused !== undefined && {
      offerRefused: { code: turn.offerRefused, label: offerRefusalLabel(turn.offerRefused) },
    }),
    ...(turn.hold !== undefined && { hold: { kind: turn.hold.kind, detail: [...turn.hold.detail] } }),
    ...(turn.model !== undefined && { model: turn.model }),
    latencyMs: turn.latencyMs,
    costEur: turn.costUsd / usdPerEur,
    isFallback: turn.isFallback,
    ...((turn.voiceFailure ?? turn.briefFailure) !== undefined && {
      failure: turn.voiceFailure ?? turn.briefFailure ?? '',
    }),
  };
}

/** The P3-05 session behind the API: same brain, voice and guards as production, and nothing is ever sent. */
export function createPlaygroundEngine(deps: EngineDeps): PlaygroundEngine {
  /** Her persona read as her real drafts read it, with the examples of her bank given here. */
  const fieldsWith = (bank: readonly VoiceExample[] | undefined) =>
    // `composerFields` (audit du 27/11): the base style's texts and form, her jealousy, her bank's examples, chosen by
    // the same function.
    composerFields(deps.persona, bank ?? [], deps.profileBio ?? null, deps.baseStyle ?? null);
  const { guardSettings } = fieldsWith(deps.bank).persona;
  const newSession = (bank: readonly VoiceExample[] | undefined): PlaygroundSession => {
    const fields = fieldsWith(bank);
    const her = fields.persona;
    return createPlaygroundSession({
      ...her,
      gateway: deps.gateway,
      alertKeywords: fields.alertKeywords,
      languages: languagesOf(deps.persona),
      // Her examples only when her own version is played: never the invented persona's, never another creator's.
      voiceExamples:
        deps.played === undefined
          ? []
          : bank !== undefined
            ? (her.voiceExamples ?? [])
            : voiceExamples(deps.records, {
                creatorId: deps.played.creatorId,
                personaVersionId: deps.played.versionId,
                guardSettings,
              }),
      offerLimits: deps.persona.offerLimits,
      ...(deps.naturalForm === true && { naturalForm: true }),
      ...(deps.voiceLeads === true && { voiceLeads: true }),
      ...(deps.plainTalk === true && { plainTalk: true }),
      ...(deps.ageTwoLevels === true && { ageTwoLevels: true }),
      ...(deps.guardConfirm === true && { guardConfirm: true }),
      sexualizationLimits: deps.persona.sexualizationLimits,
      followUps: deps.persona.followUps,
      objectionReplies: deps.persona.objectionReplies,
      ...(deps.timeZone !== undefined && { timeZone: deps.timeZone }),
      ...(deps.now !== undefined && { now: deps.now }),
      ...(deps.herScripts !== undefined && { herScripts: deps.herScripts }),
    });
  };
  const session = newSession(deps.bank);
  let presetId: string | null = null;
  let isRated = true;
  let sessionCostUsd = 0;
  let ratings = 0;
  let isBusy = false;
  // The owner's mark on his score after each of his messages, by message number (from 1), in this conversation.
  const marks = new Map<number, DesireMarkVerdict>();

  /** Nothing changes the conversation while an answer or a rating is under way. */
  const idle = (): void => {
    if (isBusy) throw new AnswerInProgress();
  };
  const exclusive = async <T>(work: () => Promise<T>): Promise<T> => {
    idle();
    isBusy = true;
    try {
      return await work();
    } finally {
      isBusy = false;
    }
  };

  /**
   * The ratings of who is played, never the two mixed (audit du 25/12): an invented persona well rated says nothing of
   * her, and a rating of hers would pull the invented one.
   */
  const isOfHer = (record: CalibrationRecord): boolean =>
    deps.played === undefined
      ? record.personaVersionId === undefined
      : record.personaVersionId !== undefined && record.creatorId === deps.played.creatorId;

  /** The invented persona's refusals are not kept (ADR 0103 § 7): nothing of hers to replay. */
  const player: ReplayPlayer | null =
    deps.played === undefined
      ? null
      : {
          creatorId: deps.played.creatorId,
          personaVersionId: deps.played.versionId,
          version: deps.version,
          guardSettings,
          play: async (moment) => {
            // A conversation of its own: the one on screen does not move.
            const replayed = newSession(await (deps.readBank?.() ?? Promise.resolve(deps.bank)));
            const his = replayed.resume(moment);
            if (his === undefined) return undefined;
            const turn = await replayed.handleFanMessage(his.text, his.media);
            sessionCostUsd += turn.costUsd;
            return turn;
          },
        };

  const rate = () => {
    const report = rateReport(
      // A replay never moves the rate: it would climb on the same messages (Design, 25/12/2026).
      deps.records.filter((r) => isOfHer(r) && !isReplayVerdict(r)),
      deps.version,
    );
    return {
      rate: report.current.rate ?? null,
      rated: report.current.rated,
      validated: report.current.validated,
      target: RATE_TARGET,
      trendPoints: report.trendPoints ?? null,
      previousVersion: report.previousVersion ?? null,
    };
  };

  const isVoiceReachable = (): boolean => {
    const voice = deps.gateway.health().roles.find((r) => r.role === 'voice');
    return voice !== undefined && (voice.hasKey || voice.fallback?.hasKey === true);
  };

  const state = (): PlaygroundState => {
    const { situation, lastExchange } = session;
    let fanNumber = 0;
    const reading = isBusy ? session.reading : undefined;
    return {
      ...(reading !== undefined && { reading: toBrief(reading) }),
      ...(isBusy && { isWriting: true }),
      persona: { name: deps.persona.creatorName, played: deps.played ?? null },
      presets: FAN_PRESETS.map((p) => ({ id: p.id, label: p.label, tests: p.tests, opening: p.opening })),
      presetId,
      desireThresholds: {
        open: deps.persona.sexualizationLimits.minDesireToOpen,
        script: deps.persona.offerLimits.minDesire,
      },
      situation: {
        now: situation.now.toISOString(),
        timeZone: situation.timeZone,
        relationshipStartedAt: situation.relationshipStartedAt.toISOString(),
        spentCents: situation.spentCents,
        isNight: isNight(situation),
      },
      fanNotes: [...session.fanNotes],
      history: session.history.map((turn, index) => {
        // His n-th message carries the score it left; hers carry none.
        const n = turn.from === 'fan' ? (fanNumber += 1) : 0;
        const reading = n === 0 ? undefined : session.desireTrail[n - 1];
        return {
          index,
          from: turn.from,
          text: turn.text,
          ...(turn.media !== undefined && {
            media: turn.media.map((m, at) => {
              const step = session.trialStepOf(turn);
              const shown = session.stepMediaOf(turn)?.[at];
              return {
                description: m.description,
                isLocked: m.isLocked ?? false,
                ...(step !== undefined && { scriptStep: step }),
                ...(shown !== undefined && { scriptMedia: shown }),
              };
            }),
          }),
          ...(reading !== undefined && { desire: toDesire(reading, marks.get(n)) }),
        };
      }),
      rate: rate(),
      version: deps.version,
      rejectReasons: REJECT_REASONS.map((id) => ({ id, label: REJECT_REASON_LABELS[id] })),
      sessionCostEur: sessionCostUsd / deps.usdPerEur,
      voice: { reachable: isVoiceReachable() },
      pending: lastExchange !== undefined && !isRated ? toAnswer(lastExchange.turn, deps.usdPerEur) : null,
      scripts: {
        source: session.catalogue.source,
        unavailable:
          session.catalogue.unavailable === null
            ? null
            : { code: session.catalogue.unavailable, label: catalogueLabel(session.catalogue.unavailable) },
        run: scriptRunView(session.scriptRun),
        fictiveSpentCents: session.fictiveSpentCents,
        salesFrozen: session.salesFrozen,
      },
    };
  };

  /** A voice model must be reachable, main or fallback; the key itself is never read here. */
  const assertAvailable = (): void => {
    if (!isVoiceReachable()) throw new LlmUnavailable();
  };

  const sendDescribed = async (
    text: string,
    media: readonly MediaDescription[],
  ): Promise<PlaygroundAnswer> => {
    assertAvailable();
    const turn = await session.handleFanMessage(text, media);
    isRated = false;
    sessionCostUsd += turn.costUsd;
    return toAnswer(turn, deps.usdPerEur);
  };

  const restart = (): void => {
    session.reset();
    marks.clear();
    presetId = null;
    isRated = true;
  };

  return {
    state,

    applyPreset(id) {
      idle();
      const preset = findPreset(id);
      if (preset === undefined) throw new PresetNotFound();
      restart();
      presetId = preset.id;
      session.setFanNotes(preset.fanNotes);
      session.setSituation({
        relationshipStartedAt: new Date(
          session.situation.now.getTime() - preset.relationshipAgeHours * HOUR_MS,
        ),
        spentCents: preset.spentCents,
      });
      session.confirmAge(preset.declaredAge === null ? null : session.situation.relationshipStartedAt);
      return state();
    },

    reset() {
      idle();
      restart();
      return state();
    },

    send: (text, media) => exclusive(() => sendDescribed(text, media.map(completeMedia))),

    rate: (verdict, mayFileExamples = true) =>
      exclusive(async () => {
        const exchange = session.lastExchange;
        if (exchange === undefined || isRated) throw new NothingToRate();
        // The guards stopped it, or a model failed: there is nothing to validate as it stands. A handoff, care or a
        // wait decided by the risk policy is itself the answer: the trainer says it was right (AGE-01).
        const decided = exchange.turn.handoff !== undefined || exchange.turn.hold !== undefined;
        if (verdict.kind === 'validated' && exchange.turn.isBlocked && !decided) throw new BlockedAnswer();
        // A manager's correction is a note, never a voice example: her bank is the owner's (Charles, 20/11).
        const destination = mayFileExamples ? destinationOf(verdict) : undefined;
        // A correction that trips a hard guard stays a correction, out of her bank, and the screen says why (§ 4).
        const blockedBy =
          verdict.kind === 'corrected' && destination === 'voice_example'
            ? checkVoiceOutput([verdict.text], guardSettings).filter((v) => v.severity === 'blocking')
            : [];
        ratings += 1;
        const record = ratingRecord({
          id: `${deps.sessionId}-${String(ratings)}`,
          creatorId: deps.played?.creatorId ?? (await deps.creatorId?.()) ?? undefined,
          personaVersionId: deps.played?.versionId,
          sessionId: deps.sessionId,
          at: (deps.now ?? (() => new Date()))(),
          // The model that wrote it: an answer of the fallback counts for the fallback, not for Grok.
          version: {
            voicePrompt: deps.version.voicePrompt,
            voiceModel: exchange.turn.model ?? deps.version.voiceModel,
          },
          verdict,
          destination,
          exchange: { fanMessage: exchange.fanMessage, bubbles: exchange.turn.bubbles },
          moment: exchange.moment,
          ...(blockedBy.length > 0 && { exampleBlocked: true }),
        });
        await deps.store.append(record);
        deps.records.push(record);
        isRated = true;
        if (verdict.kind === 'corrected') session.replaceLastAnswer(verdict.text);
        return {
          rate: rate(),
          destination: destination ?? null,
          ...(blockedBy.length > 0 && {
            exampleBlockedBy: blockedBy.map((v) => ({
              code: v.code,
              label: guardLabel(v.code),
              severity: v.severity,
              ...(v.match !== undefined && { match: v.match }),
            })),
          }),
        };
      }),

    branch: (fanMessageNumber) =>
      exclusive(async () => {
        // Checked before the history is cut: without a voice model the conversation stays as it was.
        assertAvailable();
        const replay = session.branchAt(fanMessageNumber);
        if (replay === undefined) throw new FanMessageNotFound();
        // His messages from this one on are written again: their marks went with them.
        for (const n of [...marks.keys()]) if (n >= fanMessageNumber) marks.delete(n);
        await sendDescribed(replay.text, replay.media);
        return state();
      }),

    compare: (voiceModel) =>
      exclusive(async () => {
        const other = deps.gatewayForVoice(voiceModel);
        if (other === undefined) throw new VoiceModelInvalid();
        const comparison = await session.compareVoice(other);
        if (comparison === undefined) throw new NothingToCompare();
        sessionCostUsd += comparison.costUsd;
        return {
          bubbles: [...comparison.bubbles],
          violations: comparison.violations.map((v) => ({
            code: v.code,
            label: guardLabel(v.code),
            severity: v.severity,
            ...(v.match !== undefined && { match: v.match }),
          })),
          isBlocked: comparison.isBlocked,
          ...(comparison.model !== undefined && { model: comparison.model }),
          costEur: comparison.costUsd / deps.usdPerEur,
          ...(comparison.failure !== undefined && { failure: comparison.failure }),
        };
      }),

    patchSituation(patch) {
      idle();
      if (patch.timeZone !== undefined) {
        if (!isTimeZone(patch.timeZone)) throw new TimeZoneInvalid();
        session.setSituation({ timeZone: patch.timeZone });
      }
      if (patch.spentCents !== undefined) session.setSituation({ spentCents: patch.spentCents });
      if (patch.relationshipAgeHours !== undefined) {
        session.setSituation({
          relationshipStartedAt: new Date(
            session.situation.now.getTime() - patch.relationshipAgeHours * HOUR_MS,
          ),
        });
      }
      if (patch.localTime !== undefined) {
        const [hour = 0, minute = 0] = patch.localTime.split(':').map(Number);
        const { now, timeZone } = session.situation;
        session.advance(nextLocalTime(now, timeZone, hour, minute).getTime() - now.getTime());
      }
      return state();
    },

    advance(hours) {
      idle();
      session.advance(hours * HOUR_MS);
      return state();
    },

    setNotes(notes) {
      idle();
      session.setFanNotes(notes);
      return state();
    },

    refusals: () => (player === null ? Promise.resolve(NO_REFUSALS) : deps.refusals.view(player)),

    async replayRefusals(ids, trainer) {
      if (player === null) return NO_REFUSALS;
      assertAvailable();
      return deps.refusals.replay(player, ids, trainer);
    },

    async judgeRefusal(id, verdict, trainer) {
      if (player === null) throw new NothingToRate();
      return deps.refusals.judge(player, id, verdict, trainer);
    },

    async undoRefusal(id, trainer) {
      if (player === null) throw new NothingToRate();
      return deps.refusals.undo(player, id, trainer);
    },

    markDesire: (fanMessageNumber, mark, userId) =>
      exclusive(async () => {
        if (deps.played === undefined) throw new DesireMarkInventedPersona();
        const reading = session.desireTrail[fanMessageNumber - 1];
        const fanMessage = session.history.filter((t) => t.from === 'fan')[fanMessageNumber - 1]?.text;
        if (reading === undefined || fanMessage === undefined) throw new FanMessageNotFound();
        await deps.desireMarks.add({
          id: newId(DesireMarkIdSchema),
          creatorId: deps.played.creatorId,
          fanMessageNumber,
          fanMessage,
          verdict: mark.verdict,
          note: mark.note ?? null,
          reading: { before: reading.before, score: reading.score, signals: reading.signals },
          weightsVersion: reading.weightsVersion,
          markedBy: userId,
          markedAt: (deps.now ?? (() => new Date()))(),
        });
        marks.set(fanMessageNumber, mark.verdict);
        return state();
      }),

    sendCreatorMedia(media, isLocked) {
      idle();
      session.sendCreatorMedia(completeMedia(media), isLocked);
      return state();
    },

    buyScriptStep() {
      idle();
      const bought = session.buyStep();
      if (bought === 'nothing_waiting') throw new ScriptStepNotWaiting();
      if (bought === 'sales_frozen') throw new ScriptSalesFrozen();
      return state();
    },

    refuseScriptStep() {
      idle();
      if (session.refuseStep() === 'nothing_waiting') throw new ScriptStepNotWaiting();
      return state();
    },

    readScripts() {
      return session.readCatalogue();
    },
  };
}

/** The trial script for the screen: each step of it, sent or not yet, and what it became. */
function scriptRunView(played: PlaygroundSession['scriptRun']): PlaygroundState['scripts']['run'] {
  if (played === null) return null;
  const { run, script, name, source } = played;
  return {
    scriptRef: script.scriptRef,
    name,
    source,
    description: script.description,
    moment: script.moment,
    status: run.status,
    steps: script.steps.map((step, index) => ({
      kind: step.kind,
      priceCents: step.priceMinor,
      outcome: run.steps.find((sent) => sent.stepIndex === index)?.outcome ?? null,
    })),
  };
}
