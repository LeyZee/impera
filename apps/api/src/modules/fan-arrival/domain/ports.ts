import type { CreatorId, NewArrivalTextBody } from '@impera/contracts';

import type { Arrival } from './rate';
import type { TextVersion } from './trial';

interface ArrivalSeenFacts {
  readonly welcome: string;
  readonly welcomeDelaySeconds: number | null;
  readonly openers: readonly string[];
  readonly at: Date;
}

/** Everything the page is computed from, read in one go inside her tenant. */
export interface ArrivalFacts {
  readonly timeZone: string;
  /** When Impera first read her account; `null`, never. */
  readonly firstReadAt: Date | null;
  /** Every version of her texts, the oldest first. */
  readonly versions: readonly TextVersion[];
  /** What the platform sends by itself, as last read there; `null`, never read. */
  readonly seen: ArrivalSeenFacts | null;
  /** Who arrived since `since`, or since Impera first read her. */
  readonly arrivals: readonly Arrival[];
  /** The platform's own count of new subscribers, by its day. */
  readonly officialByDay: ReadonlyMap<string, number>;
}

/** Every version of her texts, and those she said she reread. */
export interface HerTexts {
  readonly versions: readonly TextVersion[];
  readonly read: ReadonlySet<string>;
}

export interface ArrivalStore {
  /** In her own account: only her own. */
  hers(userId: string): Promise<HerTexts>;
  /** She reread these versions; one that is not hers writes nothing. */
  reread(userId: string, ids: readonly string[]): Promise<void>;
  /** `null`, a reader whose team scope is his own alone. */
  read(creatorId: CreatorId, userId: string, since: Date): Promise<ArrivalFacts | null>;
  /** Written once: the same id again writes nothing. False, refused as `read` is. */
  add(creatorId: CreatorId, userId: string, body: NewArrivalTextBody): Promise<boolean>;
  /** Her welcome's texts said pasted, the latest first: how the poll tells her second and third messages apart. */
  welcomeTexts(creatorId: CreatorId): Promise<readonly string[]>;
}
