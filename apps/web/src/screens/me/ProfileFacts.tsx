import type { TeamMember } from '@impera/contracts';
import type { JSX } from 'react';

import './me.css';

import { useCreators } from '@/creators/api';
import { countryName } from '@/lib/country';
import { percentText } from '@/reports/model';
import { cityOf, fullDay } from '@/scheduling/time';
import { useRates } from '@/screens/team/api';
import { rateAhead } from '@/screens/team/model';
import '@/screens/team/team.css';
import { Panel } from '@/shell/layout';

/**
 * Where a chatter or a manager recognises himself (recette 05/11, CHAT-30): his name in the team, his creators, his
 * rate in force, his country and zone, since when he is in the team. The head of his Dossier since the names of 06/12
 * (ex Moi › Profil).
 */
export function ProfileFacts({ member }: { member: TeamMember }): JSX.Element {
  // The creators of his list, by name, whatever his shifts of the hour (recette 16/11, CHT-31): the list he reads.
  const creators = useCreators();
  const names = (creators.data ?? [])
    .filter((creator) => member.creatorIds.includes(creator.id))
    .map((creator) => creator.displayName)
    .toSorted((left, right) => left.localeCompare(right, 'fr'));
  const { commission } = member;
  // A rate set ahead is his to know, as the owner reads it on his record (recette PRO2-05): any rate after the one in
  // force, the nearest.
  const ahead = rateAhead(useRates(member.id).data ?? [], commission?.effectiveFrom ?? '');

  return (
    <Panel className="nv-enter" title={member.displayName}>
      <dl className="tm-facts">
        <div>
          <dt>Rôle</dt>
          <dd>{member.teamRole === 'manager' ? 'Manager' : 'Chatteur'}</dd>
        </div>
        <div>
          <dt>Créatrices</dt>
          <dd>
            {member.creatorIds.length === 0 ? (
              <span className="tm-muted">Aucune créatrice confiée</span>
            ) : names.length === 0 ? (
              <span className="tm-muted">
                {creators.isPending
                  ? '…'
                  : member.creatorIds.length === 1
                    ? '1 créatrice'
                    : `${String(member.creatorIds.length)} créatrices`}
              </span>
            ) : (
              <span className="nv-tags">
                {names.map((name) => (
                  <span key={name} className="nv-tag nv-tag--declared">
                    {name}
                  </span>
                ))}
              </span>
            )}
          </dd>
        </div>
        <div>
          <dt>Commission</dt>
          <dd>
            {commission === null ? (
              <span className="tm-muted">Pas encore de taux</span>
            ) : (
              <>
                <span className="nv-num">{percentText(commission.rateBps)}</span>
                <span className="tm-muted"> · depuis le {fullDay(commission.effectiveFrom)}</span>
              </>
            )}
            {ahead === null ? null : (
              <span className="tm-muted">
                {' · '}
                <span className="nv-num">{percentText(ahead.rateBps)}</span> à partir du{' '}
                {fullDay(ahead.effectiveFrom)}
              </span>
            )}
          </dd>
        </div>
        <div>
          <dt>Pays</dt>
          <dd>{countryName(member.country)}</dd>
        </div>
        <div>
          <dt>Fuseau</dt>
          <dd>
            {cityOf(member.timeZone)}
            <span className="tm-muted"> · celui de ton téléphone, repris à chaque ouverture</span>
          </dd>
        </div>
        <div>
          <dt>Dans l’équipe depuis</dt>
          <dd>{fullDay(member.joinedOn)}</dd>
        </div>
      </dl>
    </Panel>
  );
}
