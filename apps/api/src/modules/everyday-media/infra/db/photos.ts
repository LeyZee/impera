import type {
  ConversationId,
  CreatorId,
  EverydayMedium,
  EverydaySubjectId,
  FanId,
  MediaAssetId,
  MessageId,
} from '@impera/contracts';
import { and, eq, schema, withTenant, type Database } from '@impera/db';

import { mayReceive, sendingOf, WEEK_DAYS, type EverydayReceived } from '../../domain/sending';

import { settingsIn } from './settings-store';

const { everydayMentions } = schema;
const DAY_MS = 86_400_000;

interface FolderOffer {
  readonly subjectId: EverydaySubjectId;
  readonly mediaAssetId: MediaAssetId;
  readonly kind: EverydayMedium;
  readonly shows: string;
}

interface OriginalFile {
  readonly kind: EverydayMedium;
  readonly mime: string;
  readonly bytes: number;
  withFile<T>(use: (path: string) => Promise<T>): Promise<T | null>;
}

interface PhotoAsk {
  readonly creatorId: CreatorId;
  readonly fanId: FanId;
  readonly mediaAssetId: MediaAssetId;
}

interface PhotoSent extends PhotoAsk {
  readonly conversationId: ConversationId;
  readonly messageId: MessageId | null;
  readonly sentAt: Date;
}

/** Her folder as the module that owns her drops gives it (`content-drops`), plugged by the composition root. */
export interface FolderForFans {
  forFan(ask: { readonly creatorId: CreatorId; readonly fanId: FanId; readonly since: Date }): Promise<{
    readonly offers: readonly FolderOffer[];
    readonly received: { readonly inAll: number; readonly since: number };
  }>;
  fileFor(ask: PhotoAsk): Promise<OriginalFile | null>;
  noteSent(sent: PhotoSent): Promise<void>;
}

/** What Lyah may send of her everyday folder (ADR 0203 § 9): the owner's settings decide, for each fan. */
export interface EverydayPhotosReader {
  offersFor(ask: {
    readonly creatorId: CreatorId;
    readonly fanId: FanId;
    readonly hasBought: boolean;
    readonly now: Date;
  }): Promise<readonly (FolderOffer & { readonly spokenBefore: boolean })[]>;
  /** One decided earlier, read again just before it leaves: `null` once she took it back or the owner turned it off. */
  fileFor(ask: PhotoAsk): Promise<OriginalFile | null>;
  noteSent(sent: PhotoSent): Promise<void>;
}

export function createEverydayPhotos(db: Database, folder: FolderForFans): EverydayPhotosReader {
  return {
    offersFor: async ({ creatorId, fanId, hasBought, now }) => {
      const { settings, spoken } = await withTenant(db, creatorId, async (tx) => ({
        settings: await settingsIn(tx, creatorId),
        spoken: await tx
          .select({ subjectId: everydayMentions.subjectId })
          .from(everydayMentions)
          .where(and(eq(everydayMentions.creatorId, creatorId), eq(everydayMentions.fanId, fanId))),
      }));
      if (sendingOf(settings) !== 'on') return [];
      const { offers, received } = await folder.forFan({
        creatorId,
        fanId,
        since: new Date(now.getTime() - WEEK_DAYS * DAY_MS),
      });
      const counted: EverydayReceived = { inAll: received.inAll, lastWeek: received.since };
      if (!mayReceive(settings, counted, hasBought)) return [];
      const subjects = new Set(spoken.map((row) => row.subjectId));
      return offers.map((offer) => ({ ...offer, spokenBefore: subjects.has(offer.subjectId) }));
    },
    fileFor: async (ask) => {
      const settings = await withTenant(db, ask.creatorId, (tx) => settingsIn(tx, ask.creatorId));
      return sendingOf(settings) === 'on' ? folder.fileFor(ask) : null;
    },
    noteSent: (sent) => folder.noteSent(sent),
  };
}
