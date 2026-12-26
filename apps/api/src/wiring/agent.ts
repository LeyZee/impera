import { CreatorIdSchema } from '@impera/contracts';
import { DEFAULT_LLM_CONFIG, loadPrompt } from '@impera/llm';

import type { AppLlm } from '../llm';
import {
  createAgentModule,
  guardContextOf,
  startBubbleGuard,
  startCardReader,
  startMemoryWriter,
  startDraftComposer,
  startAgeWatch,
  startFollowUpPlan,
  startKeywordWatch,
  startKycSlots,
  startPersonaLanguages,
  type ActivePersonaSource,
  type AgentModule,
} from '../modules/agent';
import type { AlertsModule } from '../modules/alerts';
import type { ConnectorsModule } from '../modules/connectors';
import type {
  AgeWatch,
  BubbleGuard,
  CardReader,
  DraftComposer,
  KeywordWatch,
  MemoryWriter,
} from '../modules/conversations';
import { scriptStepsRunWith } from '../modules/conversations';
import type { CustomOrdersModule } from '../modules/custom-orders';
import type { FansModule } from '../modules/fans';
import type { PersonaModule } from '../modules/persona';
import { createDbVoiceExampleBank } from '../modules/playground';
import type { SchedulingModule } from '../modules/scheduling';
import type { ScriptsModule } from '../modules/scripts';

import { createAgentScriptSource, createLastOfferAt, createLastPurchaseAt } from './agent-scripts';
import {
  createFanDescriber,
  createFanMediaFetch,
  createFanSight,
  createStorySight,
  sweepFanMediaLeftovers,
} from './fan-sight';
import type { Shared } from './shared';

export interface WiredAgent {
  readonly module: AgentModule;
  readonly composer: DraftComposer;
  /** Undefined beside a composer plugged by a test: it would answer his last message again. */
  readonly followUps: ReturnType<typeof startFollowUpPlan> | undefined;
  readonly guard: BubbleGuard;
  /** Her alert words read in what he wrote while the agent does not answer him, in code: no gateway. */
  readonly keywordWatch: KeywordWatch;
  /** The safety net read over his stored messages, whoever answers him, in code: no gateway. */
  readonly ageWatch: AgeWatch;
  /** His card read in his messages (ADR 0085 § 7), on the app's gateway, whoever answers him. */
  readonly cardReader: CardReader;
  /** Her memory of an evening with him (ADR 0198 § 2), on the app's gateway. */
  readonly memoryWriter: MemoryWriter;
  /** The canvas lines her active persona collects, for « À apprendre » in the Suivi (P5-01); every line without one. */
  readonly kycSlotsOf: ReturnType<typeof startKycSlots>;
  /** The languages her active persona speaks, for his language on his card (ADR 0168); none without one. */
  readonly personaLanguagesOf: ReturnType<typeof startPersonaLanguages>;
  /** The voice version the server writes with now, the one Automatique is proved on (ADR 0019): defined here only. */
  readonly activeVoice: { readonly voicePrompt: string; readonly voiceModel: string };
}

export function wireAgent(
  shared: Shared,
  deps: {
    readonly llm: AppLlm;
    readonly activePersona: ActivePersonaSource;
    readonly persona: PersonaModule;
    readonly fans: FansModule;
    readonly alerts: AlertsModule;
    readonly scheduling: SchedulingModule;
    /** Her native scripts as the agency mirrored and validated them (ADR 0098, ADR 0099). */
    readonly scripts: ScriptsModule;
    /** His script history and last priced offer, read on the platform at each message (ADR 0018 § 5). */
    readonly connectors: ConnectorsModule;
    /** Her grid of custom prices (ADR 0159 § C), read by the turn on his custom order. */
    readonly customOrders: CustomOrdersModule;
    /** Tests plug a composer with fixed bubbles here; the agent's composer otherwise, on the app's gateway. */
    readonly composer?: DraftComposer;
  },
): WiredAgent {
  const { logger } = shared;
  const { activePersona, persona, alerts, scheduling } = deps;
  // Her alerts that are on, and the system's on for her (P4-01).
  const alertsOf = async (creatorId: string) => {
    const id = CreatorIdSchema.parse(creatorId);
    const [custom, systemOn] = await Promise.all([alerts.store.activeFor(id), alerts.store.systemOn(id)]);
    return { custom, systemOn };
  };
  // Her scripts on the platform and his history there (ADR 0098): without them she sells nothing.
  const scriptReads = {
    scripts: deps.scripts.forJobs,
    reads: deps.connectors.platformReads,
    fans: deps.fans,
    // What her runs sent him, for a script of ours deleted at Reveal since (ADR 0161 § 13).
    stepsRun: (creatorId: string, fanId: string) => scriptStepsRunWith(shared.db, creatorId, fanId),
    // Her switch of the agency's texts (ADR 0112 § 9 bis), the owner's: off, her scripts play as before them.
    scriptTextsOn: async (creatorId: string) =>
      (await persona.creators.scriptTexts(CreatorIdSchema.parse(creatorId)))?.enabled === true,
  };
  // Each draft is written with her active persona version, read at each message; without one, a human answers
  // (`persona_inactive`). No file is read on this path: the fictional demo never writes to real fans unless an owner
  // activates it as her version (ADR 0010, 0022).
  const composer =
    deps.composer ??
    startDraftComposer({
      gateway: deps.llm.gateway,
      activePersona,
      // The agency's base style, read at each draft beside her persona (ADR 0173).
      baseStyleOf: () => persona.agencyStyle.activeUnscoped(),
      fans: deps.fans,
      onDroppedNotes: (event) => {
        logger.warn(event, 'fan notes shaped like an order kept out of the prompt');
      },
      // His declared age could not be saved: the next answer stays careful, the miss is counted here (P3-09).
      onLimitsNotSaved: (event) => {
        logger.warn(event, 'fan limit not saved');
      },
      alertsOf,
      // A doubt on who she is goes to a chatter on shift now, without the margin (P4-01).
      chatterOnShift: async (creatorId, at) =>
        (await scheduling.onShift(CreatorIdSchema.parse(creatorId), at)).length > 0,
      // Her clock is the creator's (`creators.timezone`); Paris when the row cannot be read.
      scripts: createAgentScriptSource(scriptReads),
      lastOfferAt: createLastOfferAt(scriptReads),
      lastPurchaseAt: createLastPurchaseAt(scriptReads),
      gridOf: (creatorId) => deps.customOrders.gridOf(CreatorIdSchema.parse(creatorId)),
      ageTwoLevels: shared.config.AGE_TWO_LEVELS === 'on',
      // Her bio on her platform profile, as the poll last read it (ADR 0154): beside her persona, it wins where they differ.
      profileBioOf: (creatorId) => deps.connectors.profileBioOf(CreatorIdSchema.parse(creatorId)),
      timeZoneOf: async (creatorId) => {
        const [creator] = await persona.creators.list([CreatorIdSchema.parse(creatorId)]);
        return creator?.timezone ?? DEFAULT_LLM_CONFIG.dailyBudget.timeZone;
      },
      // Her bank of examples, the playground's corrections, read as the playground reads them (ADR 0102 § 2).
      voiceExamplesOf: createDbVoiceExampleBank(shared.db),
      onExamplesUnread: (event) => {
        logger.warn(event, 'voice examples unread: she wrote from her sheet alone');
      },
      // Her natural form, off by default (Charles 10/12/2026): compared in the playground before her real fans.
      naturalForm: shared.config.NATURAL_FORM === 'on',
      // She answers an ordinary turn by herself, off by default (essai du 23/12/2026): compared blind before her fans.
      voiceLeads: shared.config.VOICE_LEADS === 'on',
      // The guards in two stages, off by default (Charles 10/12/2026): measured before her real fans.
      guardConfirm: shared.config.GUARD_CONFIRM === 'on',
      // His photos and videos seen before she answers (ADR 0199), behind her switch, off by default: off, his media
      // goes to a human as before.
      sight: createFanSight({
        sightOn: async (creatorId) =>
          (await persona.creators.fanMediaSight(CreatorIdSchema.parse(creatorId)))?.enabled === true,
        fetchMedia: createFanMediaFetch({ files: deps.connectors.fanMediaFiles, logger }),
        describer: createFanDescriber(deps.llm.gateway),
      }),
      // The story he answers, seen by a vision model: off by default (ADR 0213 § 20).
      ...(shared.config.REVEAL_STORY_SIGHT === 'on' && {
        storySight: createStorySight({
          pictures: deps.connectors.storyPictures,
          describer: createFanDescriber(deps.llm.gateway),
        }),
      }),
    });
  // His files a process left on disk when it died mid-read (ADR 0199 § 2): removed at start-up, counted only.
  sweepFanMediaLeftovers(new Date())
    .then((removed) => {
      if (removed > 0) logger.info({ removed }, 'fan media folders left on disk removed');
    })
    .catch(() => {
      logger.warn({}, 'fan media folders left on disk not swept');
    });
  // Her follow-up delays only beside the agent's own composer, the one that writes what `conversation.follow_up`
  // asks for (P3-10).
  const followUps = deps.composer !== undefined ? undefined : startFollowUpPlan({ activePersona });
  // Every approval passes the hard guards again (revue 09, G5), her active persona's limits included, read before
  // each approval (recette 28/10, G4). Without an active version nothing is approved: fail closed.
  const agentGuard = startBubbleGuard({ activePersona });
  // Read against what she already sent him (P3-13); a draft carries a media only through the step of her script.
  const guard: BubbleGuard = {
    forCreator: async (creatorId) => {
      const hers = await agentGuard.forCreator(creatorId);
      return hers === null
        ? null
        : {
            check: (bubbles, { history, care, hasMedia, cleared }) =>
              hers.check(
                bubbles,
                // Under care, none of her accounts leaves (ADR 0143 § 16).
                {
                  ...guardContextOf(history, hasMedia === true),
                  ...(care === true && { ownAccountsOpen: { closed: true } }),
                },
                care === true,
                cleared,
              ),
          };
    },
  };
  return {
    module: createAgentModule(),
    composer,
    followUps,
    guard,
    keywordWatch: startKeywordWatch({ activePersona, alertsOf }),
    ageWatch: startAgeWatch({ fans: deps.fans }),
    cardReader: startCardReader({
      gateway: deps.llm.gateway,
      onDroppedNotes: (event) => {
        logger.warn(event, 'fan card lines shaped like an order kept out of the read');
      },
    }),
    memoryWriter: startMemoryWriter({
      gateway: deps.llm.gateway,
      onDroppedNotes: (event) => {
        logger.warn(event, 'memory lines shaped like an order kept out of the memory');
      },
    }),
    kycSlotsOf: startKycSlots({ activePersona }),
    personaLanguagesOf: startPersonaLanguages({ activePersona }),
    activeVoice: {
      voicePrompt: loadPrompt('voice').header.version,
      voiceModel: DEFAULT_LLM_CONFIG.roles.voice.model,
    },
  };
}
