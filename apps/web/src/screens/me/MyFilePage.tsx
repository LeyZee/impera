import type { Me } from '@impera/contracts';
import type { JSX } from 'react';

import { FileBoard } from './FileBoard';
import { MeNav, meReaderOf } from './MeNav';
import { ProfileFacts } from './ProfileFacts';

import { MyPayoutCard } from '@/payroll/PayoutCard';
import { Loading, Unreachable } from '@/screens/pay/parts';
import { useMembers } from '@/screens/team/api';
import { Page, PageHeader, Panel } from '@/shell/layout';

/**
 * Moi › Dossier (EQ-06 lot 8b, a chatter's and a manager's), headed by who he is in the team (ex Moi › Profil): what the agency needs to issue his invoices in his name,
 * his identity, his contract and mandate, and the documents of his regime. He fills, accepts and files; the owner
 * checks.
 */
export function MyFilePage({ user }: { user: Me }): JSX.Element {
  const members = useMembers();
  const me = members.data?.find((member) => member.userId === user.id) ?? null;

  return (
    <Page width="narrow">
      <PageHeader
        eyebrow="Moi"
        title="Dossier"
        lead="Qui tu es dans l’équipe, puis ce qu’il faut pour que l’agence te paie et émette tes factures en ton nom."
        tabs={<MeNav {...meReaderOf(user)} />}
      />
      <div className="py-board">
        {me !== null ? (
          <>
            {/* Who he is in the team first, ex Moi › Profil (names of 06/12). */}
            <ProfileFacts member={me} />
            <MyPayoutCard memberId={me.id} zone={me.timeZone} />
            <FileBoard memberId={me.id} name={me.displayName} reader={{ self: true, checks: false }} />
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
