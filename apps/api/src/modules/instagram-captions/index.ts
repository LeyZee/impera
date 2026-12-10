/** Public entry point of the `instagram-captions` module (INS-05 lot b, ADR 0164 § 9). Other modules import this file only. */
import { CHARM_EVERY_BOUNDS, type DecisionAnswer } from '@impera/contracts';
import type { Database } from '@impera/db';
import type { LlmGateway } from '@impera/llm';

import { otherCaptions, type OtherCaptionsAsk } from './application/other-ideas';
import { proposeCaptions, type ProposeOutcome } from './application/propose';
import type { CaptionAsking, CaptionPersona, DescribedReel, MechanicsChoice } from './domain/ports';
import { createMechanicsMemory } from './infra/db/mechanics';
import { enqueueCaptions } from './infra/db/queue';
import { createGatewayCaptionWriter } from './infra/gateway-writer';

/** The day's AI budget spent: asked again each hour, so it resumes once the day turns. */
const BUDGET_DELAY_MS = 60 * 60_000;

export interface InstagramCaptionsDeps {
  /** Application role: the job's queue, in her creator. */
  readonly db: Database;
  readonly gateway: Pick<LlmGateway, 'proposeCaptions'>;
  /** `content-drops`: the live drops that hold a medium, described. */
  readonly drops: (creatorId: string, mediaAssetId: string) => Promise<readonly DescribedReel[]>;
  /** `content-drops`: one live drop, described; `null` when it is gone. */
  readonly reel: (creatorId: string, dropId: string) => Promise<DescribedReel | null>;
  /** Her active persona for a public text; `null` without one. */
  readonly persona: (creatorId: string) => Promise<CaptionPersona | null>;
  /** Her past captions that did well; empty until her account is read. */
  readonly examples: (creatorId: string) => Promise<readonly string[]>;
  /** The door of `creator-decisions`. */
  readonly asking: CaptionAsking;
  /** Tests only: another clock than the server's. */
  readonly clock?: () => Date;
  /** Tests only: a fixed randomness for the rotation of the mechanics (ADR 0190 § 2). */
  readonly random?: () => number;
}

export interface InstagramCaptionsModule {
  readonly name: 'instagram-captions';
  /** A medium of hers was described: its captions are asked for, once per medium waiting. Replayable. */
  described(creatorId: string, mediaAssetId: string, correlationId: string): Promise<void>;
  /**
   * « D'autres idées » on a caption card: other captions for the same Reel, `unavailable` when none can be proposed
   * for now. Called by `creator-decisions`, which read her right and counts her requests.
   */
  otherIdeas(ask: OtherCaptionsAsk): Promise<DecisionAnswer[] | 'unavailable'>;
  readonly jobs: {
    /** `instagram_captions.propose`: what happened, for the log. */
    propose(creatorId: string, mediaAssetId: string, correlationId: string): Promise<ProposeOutcome>;
  };
}

export function createInstagramCaptionsModule(deps: InstagramCaptionsDeps): InstagramCaptionsModule {
  const clock = deps.clock ?? (() => new Date());
  const writer = createGatewayCaptionWriter(deps.gateway);
  const mechanics: MechanicsChoice = {
    memory: createMechanicsMemory(deps.db),
    charmEvery: CHARM_EVERY_BOUNDS.default,
    random: deps.random ?? Math.random,
  };
  return {
    name: 'instagram-captions',
    described: (creatorId, mediaAssetId, correlationId) =>
      enqueueCaptions(deps.db, { creatorId, mediaAssetId, correlationId }, null),
    otherIdeas: (ask) =>
      otherCaptions(
        { reel: deps.reel, persona: deps.persona, examples: deps.examples, writer, mechanics },
        ask,
      ),
    jobs: {
      propose: async (creatorId, mediaAssetId, correlationId) => {
        const now = clock();
        const outcome = await proposeCaptions(
          {
            drops: deps.drops,
            persona: deps.persona,
            examples: deps.examples,
            writer,
            asking: deps.asking,
            mechanics,
          },
          creatorId,
          mediaAssetId,
          now,
        );
        if (outcome === 'budget')
          await enqueueCaptions(
            deps.db,
            { creatorId, mediaAssetId, correlationId },
            new Date(now.getTime() + BUDGET_DELAY_MS),
          );
        return outcome;
      },
    },
  };
}
