import {
  SampledConversationReviewSchema,
  type ConversationId,
  type CreatorId,
  type MessageId,
  type MyWeeklySamples,
  type RemoveSamplePointBody,
  type SampleConversationView,
  type SampledConversationReview,
  type SampledPoint,
  type SamplePointId,
  type SamplePointView,
  type SampleQueue,
  type TeamMemberId,
  type UserId,
  type WeeklySampleId,
  type WeeklySampleSettings,
  type WeeklySampleSettingsRead,
  type WeeklySampleView,
} from '@impera/contracts';

import { SampleNotFound, SamplePointNotFound, TeamScopeForbidden } from '../domain/errors';
import type { CreatorNames, RemarkExcerpts } from '../domain/ports';

/** A validated sample stays in « Mon bilan » two weeks after its own: the next one has replaced it by then. */
const SHOWN_DAYS = 14;
const DAY_MS = 24 * 60 * 60 * 1000;

export interface StoredSamplePoint {
  readonly id: SamplePointId;
  readonly conversationId: ConversationId;
  readonly position: number;
  readonly kind: 'good' | 'bad';
  readonly title: string;
  readonly felt: string;
  readonly instead: readonly string[];
  readonly guilt: boolean;
  readonly messageIds: readonly MessageId[];
  readonly catalogRemarkId: string | null;
  /** Read by the owner only: a chatter never receives a removed point (the policies hide it). */
  readonly removed: { readonly reason: string | null } | null;
}

export interface StoredSample {
  readonly id: WeeklySampleId;
  readonly creatorId: CreatorId;
  readonly memberId: TeamMemberId;
  readonly memberName: string;
  readonly weekStart: string;
  readonly status: 'pending' | 'approved';
  readonly conversations: readonly {
    readonly conversationId: ConversationId;
    readonly position: number;
    readonly memberMessages: number;
    readonly firstAt: Date | null;
  }[];
  readonly points: readonly StoredSamplePoint[];
}

/** What the draw keeps: the seed, the conversations in order. */
interface SampleDraw {
  readonly seed: string;
  readonly conversations: readonly {
    readonly conversationId: ConversationId;
    readonly memberMessages: number;
    readonly firstAt: Date | null;
  }[];
}

/** The `team` side of the week's sample (migration 0312): the policies decide who reads and writes what. */
export interface WeeklySampleStore {
  /** The owner's pending samples, the newest of each chatter and creator: an older pending one has expired. */
  queue(userId: UserId): Promise<readonly StoredSample[]>;
  /** His validated samples, the newest per creator. */
  mine(userId: UserId): Promise<readonly StoredSample[]>;
  /** Removes a point of a pending sample, with the owner's reason if any; idempotent. */
  removePoint(
    userId: UserId,
    sampleId: WeeklySampleId,
    pointId: SamplePointId,
    reason: string | null,
  ): Promise<'removed' | 'sample_not_found' | 'point_not_found'>;
  /** Puts back a point of a pending sample; idempotent. */
  restorePoint(
    userId: UserId,
    sampleId: WeeklySampleId,
    pointId: SamplePointId,
  ): Promise<'restored' | 'sample_not_found' | 'point_not_found'>;
  /** The owner's go: once, and only for the newest pending sample of its chatter and creator. */
  approve(userId: UserId, sampleId: WeeklySampleId): Promise<'approved' | 'not_found'>;
  /** The draw's settings as the owner reads them; `null` for anyone else or before he sets them. */
  settings(userId: UserId): Promise<WeeklySampleSettings | null>;
  /** The owner sets the draw's numbers; false for anyone else. */
  saveSettings(userId: UserId, settings: WeeklySampleSettings): Promise<boolean>;
  /**
   * The worker's reading before a draw (service role): the owner's settings, or `null` when he has set none or this
   * week of this chatter and creator is already kept, so that a replayed job neither draws nor pays the model again.
   */
  drawSettings(week: {
    readonly creatorId: CreatorId;
    readonly memberId: TeamMemberId;
    readonly weekStart: string;
  }): Promise<WeeklySampleSettings | null>;
  /**
   * The worker's draw and the agent's reading of each conversation, in one transaction (service role): false when the
   * week was already drawn, so that a job replays safely.
   */
  saveSample(input: {
    readonly creatorId: CreatorId;
    readonly memberId: TeamMemberId;
    readonly weekStart: string;
    readonly draw: SampleDraw;
    readonly points: ReadonlyMap<
      ConversationId,
      readonly (SampledPoint & { readonly kind: 'good' | 'bad' })[]
    >;
  }): Promise<boolean>;
}

/**
 * The agent's side (its `index.ts`): the draw by the code, kept with its seed, and the reading of a whole
 * conversation. Without it, no sample is drawn.
 */
export interface WeeklySampleReader {
  draw(input: {
    readonly creatorId: CreatorId;
    readonly memberId: TeamMemberId;
    readonly weekStart: string;
    /** The owner's numbers (rule 8 bis): never more than `size` conversations, `sizeFew` when he has fewer. */
    readonly size: number;
    readonly sizeFew: number;
    readonly minMessages: number;
  }): Promise<SampleDraw>;
  review(input: {
    readonly creatorId: CreatorId;
    readonly memberId: TeamMemberId;
    readonly conversationId: ConversationId;
  }): Promise<SampledConversationReview>;
}

export interface WeeklySampleService {
  /** The owner's queue (ADR 0170 § 33): nothing reaches a chatter before his go. */
  queue(userId: UserId): Promise<SampleQueue>;
  /** « Mon bilan »: his validated samples, never a removed point. */
  mine(userId: UserId): Promise<MyWeeklySamples>;
  removePoint(
    userId: UserId,
    sampleId: WeeklySampleId,
    pointId: SamplePointId,
    body: RemoveSamplePointBody,
  ): Promise<void>;
  restorePoint(userId: UserId, sampleId: WeeklySampleId, pointId: SamplePointId): Promise<void>;
  approve(userId: UserId, sampleId: WeeklySampleId): Promise<void>;
  /** The draw's settings, the owner's alone (rule 8 bis). */
  settings(userId: UserId): Promise<WeeklySampleSettingsRead>;
  saveSettings(userId: UserId, settings: WeeklySampleSettings): Promise<void>;
  /**
   * `team.weekly_sample` for one chatter and creator: draws the week, has each conversation read, then keeps it all at
   * once. A week already kept is not kept twice; how many conversations were kept.
   */
  prepare(input: {
    readonly creatorId: CreatorId;
    readonly memberId: TeamMemberId;
    readonly weekStart: string;
  }): Promise<number>;
}

const NO_READER: WeeklySampleReader = {
  draw: () => Promise.resolve({ seed: 'none', conversations: [] }),
  review: () => Promise.resolve({ good: [], bad: [] }),
};

export function createWeeklySampleService(deps: {
  readonly store: WeeklySampleStore;
  readonly excerpts: RemarkExcerpts;
  readonly creatorNames: CreatorNames;
  readonly reader?: WeeklySampleReader;
  readonly now?: () => Date;
}): WeeklySampleService {
  const now = deps.now ?? (() => new Date());
  const reader = deps.reader ?? NO_READER;

  async function view(stored: readonly StoredSample[], forOwner: boolean): Promise<WeeklySampleView[]> {
    const names = await deps.creatorNames([...new Set(stored.map((s) => s.creatorId))]);
    return Promise.all(
      stored.map(async (sample) => {
        const point = async (p: StoredSamplePoint): Promise<SamplePointView> => ({
          pointId: p.id,
          kind: p.kind,
          title: p.title,
          felt: p.felt,
          instead: [...p.instead],
          guilt: p.guilt,
          alreadyCounted: p.catalogRemarkId !== null,
          excerpt: [...(await deps.excerpts(sample.creatorId, p.messageIds))],
          removed: forOwner ? p.removed : null,
        });
        const conversations: SampleConversationView[] = await Promise.all(
          [...sample.conversations]
            .sort((a, b) => a.position - b.position)
            .map(async (c) => ({
              conversationId: c.conversationId,
              firstAt: c.firstAt === null ? null : c.firstAt.toISOString(),
              memberMessages: c.memberMessages,
              points: await Promise.all(
                sample.points
                  .filter((p) => p.conversationId === c.conversationId && (forOwner || p.removed === null))
                  .sort((a, b) => a.position - b.position)
                  .map(point),
              ),
            })),
        );
        return {
          sampleId: sample.id,
          creatorId: sample.creatorId,
          creatorName: names.get(sample.creatorId) ?? '',
          memberId: sample.memberId,
          memberName: sample.memberName,
          weekStart: sample.weekStart,
          status: sample.status,
          conversations,
        };
      }),
    );
  }

  return {
    async queue(userId) {
      return { samples: await view(await deps.store.queue(userId), true) };
    },

    async mine(userId) {
      const since = now().getTime() - SHOWN_DAYS * DAY_MS;
      const recent = (await deps.store.mine(userId)).filter(
        (s) => Date.parse(`${s.weekStart}T00:00:00Z`) >= since,
      );
      return { samples: await view(recent, false) };
    },

    async removePoint(userId, sampleId, pointId, body) {
      const reason = body.reason === null || body.reason === '' ? null : body.reason;
      const done = await deps.store.removePoint(userId, sampleId, pointId, reason);
      if (done === 'sample_not_found') throw new SampleNotFound();
      if (done === 'point_not_found') throw new SamplePointNotFound();
    },

    async restorePoint(userId, sampleId, pointId) {
      const done = await deps.store.restorePoint(userId, sampleId, pointId);
      if (done === 'sample_not_found') throw new SampleNotFound();
      if (done === 'point_not_found') throw new SamplePointNotFound();
    },

    async approve(userId, sampleId) {
      if ((await deps.store.approve(userId, sampleId)) === 'not_found') throw new SampleNotFound();
    },

    async settings(userId) {
      return { settings: await deps.store.settings(userId) };
    },

    async saveSettings(userId, settings) {
      if (!(await deps.store.saveSettings(userId, settings))) throw new TeamScopeForbidden();
    },

    async prepare({ creatorId, memberId, weekStart }) {
      // No numbers entered by the owner, no draw: nothing of the method is written in the code (rule 8 bis). A week
      // already kept is not drawn again, nor read again by the model.
      const settings = await deps.store.drawSettings({ creatorId, memberId, weekStart });
      if (settings === null) return 0;
      const draw = await reader.draw({ creatorId, memberId, weekStart, ...settings });
      if (draw.conversations.length === 0) return 0;
      const drawn = new Set(draw.conversations.map((c) => c.conversationId));
      if (draw.conversations.length > settings.size || drawn.size !== draw.conversations.length)
        throw new Error('weekly sample: the draw broke the owner’s settings');
      const points = new Map<ConversationId, (SampledPoint & { readonly kind: 'good' | 'bad' })[]>();
      for (const { conversationId } of draw.conversations) {
        // The agent's output is checked at the border, whatever its module promised.
        const read = SampledConversationReviewSchema.parse(
          await reader.review({ creatorId, memberId, conversationId }),
        );
        points.set(conversationId, [
          ...read.good.map((p) => ({ ...p, kind: 'good' as const })),
          ...read.bad.map((p) => ({ ...p, kind: 'bad' as const })),
        ]);
      }
      if (!(await deps.store.saveSample({ creatorId, memberId, weekStart, draw, points }))) return 0;
      return draw.conversations.length;
    },
  };
}
