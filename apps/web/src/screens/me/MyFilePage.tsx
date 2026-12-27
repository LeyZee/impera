import type { Me } from '@impera/contracts';
import type { JSX } from 'react';

import { FileBoard } from './FileBoard';
import { MeNav, meReaderOf } from './MeNav';
import { ProfileFacts } from './ProfileFacts';

import { MyPayoutCard } from '@/payroll/PayoutCard';
import { useOwnPayout } from '@/payroll/payout';
import { Loading, Unreachable } from '@/screens/pay/parts';
import { useMembers } from '@/screens/team/api';
import { Page, PageHeader, Panel } from '@/shell/layout';

/**
 * Moi › Dossier (EQ-06 lot 8b, a chatter's and a manager's), what is missing said first, then what the agency needs to pay him and to issue his
 * invoices in his name: where he is paid, his identity, his contract and mandate, and the documents of his regime. He fills, accepts and files; the owner
 * checks.
 */
export function MyFilePage({ user }: { user: Me }): JSX.Element {
  const members = useMembers();
  const me = members.data?.find((member) => member.userId === user.id) ?? null;
  const payout = useOwnPayout(me?.id ?? '', me !== null);

  return (
    <Page width="narrow">
      <PageHeader eyebrow="Moi" title="Dossier" tabs={<MeNav {...meReaderOf(user)} />} />
      <div className="py-board">
        {me !== null ? (
          <>
            <FileBoard
              memberId={me.id}
              name={me.displayName}
              reader={{ self: true, checks: false }}
              payout={{
                missing: payout.data === undefined ? null : payout.data.details === null,
                card: <MyPayoutCard memberId={me.id} zone={me.timeZone} />,
              }}
            />
            {/* Who he is in the team, ex Moi › Profil (names of 06/12): to read, nothing to do there. */}
            <ProfileFacts member={me} />
          </>
        ) : members.data !== undefined ? (
          <Panel className="nv-enter">
            <p className="tm-warn">Ta fiche d’équipe est introuvable : le propriétaire peut la vérifier.</p>
          </Panel>
        ) : members.isError ? (
          <Panel className="nv-enter">
            <Unreachable
              what="ta fiche"
              onRetry={() => {
                void members.refetch();
              }}
            />
          </Panel>
        ) : (
          <Panel className="nv-enter">
            <Loading rows={4} />
          </Panel>
        )}
      </div>
    </Page>
  );
}
