import type { CreatorDecisionId, CreatorSummary } from '@impera/contracts';
import { useQueryClient } from '@tanstack/react-query';
import type { JSX } from 'react';

import { answerInHerPlace, dueOf, ownerDecisionsKey, useOwnerDecisions } from './owner-decisions';

import { creatorAvatarUrl } from '@/creators/CreatorFace';
import { useNow } from '@/scheduling/useNow';
import { DecisionStack } from '@/screens/today/DecisionStack';
import '@/screens/today/creator-today.css';

/**
 * « Elle n'a pas encore répondu » (INS-05, ADR 0164): on top when one ends soon, else under the day's goal, the questions that wait on her
 * creators, the one that ends first on top, answered in her place with her own card. The number first, then the pile;
 * nothing when nothing waits. « Plus tard » and « D'autres idées » stay hers: the owner only answers.
 */
export function OwnerDecisions({
  creators,
  showWho,
  at,
}: {
  /** One creator on her Dashboard, all of them on « Toutes ». */
  creators: readonly CreatorSummary[];
  /** On « Toutes »: whose question it is, on each. */
  showWho: boolean;
  /**
   * Where this one stands: on top, shown only while a question ends soon; under « Objectif du jour », shown only while
   * none does. The page places both, the card shows in one (Design, 26/11). In « À toi » (ADR 0188), opened from its
   * line: always shown, without a heading of its own, since the line says it.
   */
  at: 'top' | 'under-day' | 'inbox';
}): JSX.Element | null {
  const { decisions } = useOwnerDecisions(creators);
  const client = useQueryClient();
  const now = useNow();
  if (decisions.length === 0) return null;
  const endsSoon = decisions.some((one) => dueOf(one.decision.expiresAt, now).soon);
  if (at !== 'inbox' && endsSoon !== (at === 'top')) return null;
  const byId = new Map(decisions.map((one) => [one.decision.id, one.creator]));
  const creatorOf = (id: CreatorDecisionId): CreatorSummary | undefined => byId.get(id);
  return (
    <section className="db-decisions nv-enter" aria-labelledby="db-decisions-title">
      <header className="db-decisions__head" hidden={at === 'inbox'}>
        <h2 id="db-decisions-title" className="nv-h2">
          {decisions.length === 1
            ? '1 question sans réponse'
            : `${String(decisions.length)} questions sans réponse`}
        </h2>
        <p className="db-decisions__sub">
          {showWho ? 'Tes créatrices n’ont pas encore répondu' : 'Elle n’a pas encore répondu'}
        </p>
      </header>
      <DecisionStack
        bare={at === 'inbox'}
        decisions={decisions.map((one) => one.decision)}
        onAnswer={async (decision, key) => {
          const creator = creatorOf(decision.id);
          if (creator === undefined) throw new Error('decision without creator');
          try {
            return await answerInHerPlace(creator.id, decision.id, key);
          } finally {
            void client.invalidateQueries({ queryKey: ownerDecisionsKey(creator.id) });
          }
        }}
        {...(showWho
          ? {
              who: (decision) => {
                const creator = creatorOf(decision.id);
                return creator === undefined
                  ? undefined
                  : {
                      name: creator.displayName,
                      ...(creator.hasAvatar === true ? { avatarUrl: creatorAvatarUrl(creator.id) } : {}),
                    };
              },
            }
          : {})}
        due={(decision) => dueOf(decision.expiresAt, now)}
        notice={(decision) => (
          <p className="nv-note">Tu réponds à la place de {creatorOf(decision.id)?.displayName ?? 'elle'}.</p>
        )}
      />
    </section>
  );
}
