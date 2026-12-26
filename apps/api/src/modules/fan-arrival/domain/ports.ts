import type { CreatorId, NewArrivalTextBody } from '@impera/contracts';

import type { Arrival } from './rate';
import type { Subscriber } from './silent';
import type { TextVersion } from './trial';
import type { ReadStep, VaultFacts, VaultMediaFacts, VersionToAdd, WelcomeWrite } from './welcome';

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
  /** Her welcome's texts read at the platform or said pasted, the latest first: how the poll tells her second and third messages apart. */
  welcomeTexts(creatorId: CreatorId): Promise<readonly string[]>;
}

/** Her welcome beside what the platform sends, read in one go inside her tenant. */
export interface WelcomeFacts {
  readonly owner: boolean;
  /** Her accounts, the oldest first. */
  readonly accounts: readonly string[];
  readonly versions: readonly TextVersion[];
  /** The last reading of each account. */
  readonly reads: ReadonlyMap<string, { readonly steps: readonly ReadStep[]; readonly at: Date }>;
  /** The chains asked of the platform, the oldest first. */
  readonly writes: readonly WelcomeWrite[];
}

export interface FreeMedia {
  readonly ref: string;
  readonly kind: VaultMediaFacts['kind'];
  readonly seconds: number | null;
  readonly uploadedAt: Date;
  readonly folder: string | null;
  readonly blurhash: string | null;
}

export interface WelcomeStore {
  /** `null`, a reader whose team scope is his own alone, or who does not have her on his list. */
  facts(creatorId: CreatorId, userId: string): Promise<WelcomeFacts | null>;
  /** What the synchronised vault knows of these media. */
  vault(creatorId: CreatorId, userId: string, refs: readonly string[]): Promise<VaultFacts>;
  /** Her media that may leave for free, the newest first; `null` as for `facts`. */
  freeMedia(creatorId: CreatorId, userId: string): Promise<readonly FreeMedia[] | null>;
  saveRead(
    creatorId: CreatorId,
    userId: string,
    accountId: string,
    steps: readonly ReadStep[],
    at: Date,
  ): Promise<void>;
  /** Written before the platform is asked. False: another one is open on this account, or this one was asked already. */
  open(
    creatorId: CreatorId,
    userId: string,
    write: Pick<WelcomeWrite, 'id' | 'platformAccountId' | 'gesture' | 'before' | 'steps' | 'askedAt'>,
  ): Promise<boolean>;
  /** How it ended, once: with what her versions become, and the media that now leave for free. */
  settle(
    creatorId: CreatorId,
    userId: string,
    write: WelcomeWrite,
    outcome: NonNullable<WelcomeWrite['outcome']>,
    at: Date,
    versions: readonly VersionToAdd[],
  ): Promise<void>;
  /** The platform's chain taken as it is: nothing was written there. */
  learn(creatorId: CreatorId, userId: string, versions: readonly VersionToAdd[]): Promise<void>;
}

/** Why the platform did not answer, or refused. */
export type WelcomeFailure = 'no_access' | 'text_refused' | 'refused' | 'rate_limited' | 'unavailable';

export type WelcomeAnswerOf<T> =
  { readonly ok: true; readonly value: T } | { readonly ok: false; readonly reason: WelcomeFailure };

/** Her welcome messages at the platform of one account (implemented by `connectors`, wired at the root). */
export type WelcomeAtOf = (accountId: string) => Promise<
  | { readonly kind: 'not_linked' }
  | { readonly kind: 'no_key' }
  | {
      readonly kind: 'ready';
      readonly welcome: {
        read(): Promise<WelcomeAnswerOf<readonly ReadStep[]>>;
        replace(steps: readonly ReadStep[]): Promise<WelcomeAnswerOf<null>>;
      };
    }
>;

/** Her subscribers as last read whole, for one reader. */
export interface SubscriberFacts {
  readonly read: 'ok' | 'never' | 'stale';
  readonly subscribers: readonly Subscriber[];
}

export interface SubscriberStore {
  /** The whole list read at the platform at `at`; whoever is not in it is no longer subscribed. */
  keep(
    account: { readonly id: string; readonly creatorId: string },
    subscribers: readonly { readonly platformFanId: string; readonly subscribedAt: Date }[],
    at: Date,
  ): Promise<void>;
  missed(account: { readonly id: string; readonly creatorId: string }, at: Date): Promise<void>;
  /** `null`, a reader whose team scope is his own alone, unless `onShift`: her chatter of now. */
  read(
    creatorId: CreatorId,
    reader: { readonly userId: string; readonly onShift: boolean },
    now: Date,
  ): Promise<SubscriberFacts | null>;
}
