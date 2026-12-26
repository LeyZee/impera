import type { ConnectorAccount } from './ports';
import type { SalesFeedResult } from './sales-feed';

/** Someone subscribed to her now, as the platform lists him (ADR 0214): who he is and since when, nothing else is kept. */
export interface PlatformSubscriber {
  readonly platformFanId: string;
  readonly subscribedAt: Date;
}

export interface PlatformSubscribersPort {
  /** One page of those subscribed now; `next`: where the rest starts, `null` at the end. */
  page(after: string | null): Promise<
    SalesFeedResult<{
      readonly subscribers: readonly PlatformSubscriber[];
      readonly next: string | null;
    }>
  >;
}

/** One key, one model of the platform. */
export type PlatformSubscribersOf = (platformModelId: string) => PlatformSubscribersPort;

/** Where they are kept (`fan-arrival`, wired at the root). */
export interface SubscriberStore {
  /** The whole list read at `at`: whoever is not in it is no longer subscribed. */
  keep(
    account: Pick<ConnectorAccount, 'id' | 'creatorId'>,
    subscribers: readonly PlatformSubscriber[],
    at: Date,
  ): Promise<void>;
  /** Not read whole at `at`: the last whole list stands. */
  missed(account: Pick<ConnectorAccount, 'id' | 'creatorId'>, at: Date): Promise<void>;
}
