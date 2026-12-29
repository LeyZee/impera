import type { CreatorId, PlatformAccountId } from '@impera/contracts';

import type { CountFacts } from './week';

/** What the count writes, once a quarter of an hour. */
export interface OnlineCountStore {
  /** `null`: the platform refused the key. Counted twice in the same quarter, the first count stays. */
  keepOnlineCount(
    account: { readonly creatorId: CreatorId; readonly platformAccountId: PlatformAccountId },
    quarter: Date,
    online: number | null,
  ): Promise<void>;
}

export interface FansOnlineStore extends OnlineCountStore {
  /** Her last weeks counted; `null`, not a creator this person may read. */
  read(creatorId: CreatorId, userId: string): Promise<CountFacts | null>;
}
