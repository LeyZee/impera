import type { CreatorId, FanId } from '@impera/contracts';

import type { FansService } from './fans';

/** The writes his client note on the platform follows (ADR 0117 § 5): his facts, and the flags of his age. */
type Told =
  | 'proposeFacts'
  | 'proposeRead'
  | 'editCard'
  | 'retractOther'
  | 'setFlag'
  | 'clearFlag'
  | 'confirmDeclaredAge'
  | 'decideAgeLift';

/**
 * The service whose writes of facts, and of the flags of his age (the Âge line waits while it is disputed), each tell
 * `onFactsChanged` once they went through. Telling too often is harmless: the job only fills empty lines.
 */
export function told(
  service: FansService,
  onFactsChanged: (creatorId: CreatorId, fanId: FanId) => Promise<void>,
): FansService {
  async function then<R>(creatorId: CreatorId, fanId: FanId, result: Promise<R>): Promise<R> {
    const done = await result;
    await onFactsChanged(creatorId, fanId);
    return done;
  }
  const wrapped: Pick<FansService, Told> = {
    proposeFacts: (c, f, ...rest) => then(c, f, service.proposeFacts(c, f, ...rest)),
    proposeRead: (c, f, ...rest) => then(c, f, service.proposeRead(c, f, ...rest)),
    editCard: (c, f, ...rest) => then(c, f, service.editCard(c, f, ...rest)),
    retractOther: (c, f, ...rest) => then(c, f, service.retractOther(c, f, ...rest)),
    setFlag: (c, f, ...rest) => then(c, f, service.setFlag(c, f, ...rest)),
    clearFlag: (c, f, ...rest) => then(c, f, service.clearFlag(c, f, ...rest)),
    confirmDeclaredAge: (c, f, ...rest) => then(c, f, service.confirmDeclaredAge(c, f, ...rest)),
    decideAgeLift: (c, f, ...rest) => then(c, f, service.decideAgeLift(c, f, ...rest)),
  };
  return { ...service, ...wrapped };
}
