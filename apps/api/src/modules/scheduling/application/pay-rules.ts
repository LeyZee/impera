import type {
  AccountPayRules,
  AccountPayRulesList,
  ChatterWorkSample,
  CreateAccountPayRulesBodySchema,
  UserId,
  VatSample,
} from '@impera/contracts';
import type { z } from 'zod';

import type { Actor, CreatorDirectory, PayRulesStore } from '../domain/ports';

import { toPayRulesDto, toPlanningAccount } from './dto';

/**
 * The pay rules of each platform account (EQ-03, contract `pay-rules.ts`): where pay reads its amounts, in which
 * currency, and what it takes off. Read by the owner and an active manager, added by the owner, never changed.
 */
export interface PayRulesService {
  list(actor: UserId): Promise<AccountPayRulesList>;
  /** `created` is false when the same rules were already recorded (the route answers 200). */
  create(
    actor: Actor,
    body: z.output<typeof CreateAccountPayRulesBodySchema>,
  ): Promise<{ rules: AccountPayRules; created: boolean }>;
  /** The owner's sample of the read VAT (L01-16): read by the agency like its neighbours, set by the owner. */
  vatSample(actor: UserId): Promise<VatSample>;
  saveVatSample(actor: Actor, sample: VatSample): Promise<VatSample>;
  /** The owner's minimum under which a chatter's figure is not compared (ADR 0092, avenant du 24/12/2026). */
  chatterWorkSample(actor: UserId): Promise<ChatterWorkSample>;
  saveChatterWorkSample(actor: Actor, sample: ChatterWorkSample): Promise<ChatterWorkSample>;
}

export function createPayRulesService(
  store: PayRulesStore,
  creators: CreatorDirectory,
  now: () => Date = () => new Date(),
): PayRulesService {
  return {
    list: async (actor) => {
      const known = await creators.list();
      const read = await store.list(
        actor,
        known.map((creator) => creator.id),
        now(),
      );
      const creatorNames = new Map(known.map((creator) => [creator.id, creator]));
      return {
        currentPeriod: read.currentPeriod,
        accounts: read.accounts
          .map(({ account, rules, checkedPeriod, observedVatBps, fortnightSales }) => ({
            account: toPlanningAccount(account, creatorNames),
            rules: rules.map(toPayRulesDto),
            checkedPeriod,
            observedVatBps,
            fortnightSales,
          }))
          .toSorted(
            (a, b) =>
              a.account.creatorName.localeCompare(b.account.creatorName, 'fr') ||
              a.account.handle.localeCompare(b.account.handle, 'fr') ||
              a.account.id.localeCompare(b.account.id),
          ),
        vatMinSales: read.vatMinSales,
      };
    },

    vatSample: (actor) => store.vatSample(actor),

    saveVatSample: (actor, sample) => store.saveVatSample(actor, sample),

    chatterWorkSample: (actor) => store.chatterWorkSample(actor),

    saveChatterWorkSample: (actor, sample) => store.saveChatterWorkSample(actor, sample),

    create: async (actor, body) => {
      const { rules, created } = await store.create(actor, body, now());
      return { rules: toPayRulesDto(rules), created };
    },
  };
}
