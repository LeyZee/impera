import type { CommissionStatement } from '@impera/contracts';
import { Link } from '@tanstack/react-router';
import type { JSX } from 'react';

import type { PayMember, PayNames } from './data';

import { besidesLine, moneyStages } from '@/payroll/model';
import { amountText } from '@/reports/model';
import { platformName } from '@/scheduling/model';
import { Icon } from '@/shell/Icon';
import { Meter } from '@/shell/figures/figures';

/**
 * A member's statement at a glance, beside the list on a wide screen: what he sold down to what he earns, one bar a
 * step on the same scale, then what else his amount holds. The whole of it, line by line, opens in `StatementDialog`.
 */
export function StatementGlance({
  statement,
  member,
  names,
  owner,
  papers,
  onOpen,
}: {
  statement: CommissionStatement;
  member: PayMember;
  names: PayNames;
  /** Only the owner opens a member's file. */
  owner: boolean;
  /** What his file still lacks before a transfer, for the owner. */
  papers: number;
  onOpen: () => void;
}): JSX.Element {
  const platforms = new Set(
    statement.lines.flatMap((line) => {
      const account = names.account(line.platformAccountId);
      return account === null ? [] : [platformName(account.platform)];
    }),
  );
  const [platform] = platforms;
  const stages = moneyStages(statement, platforms.size === 1 ? (platform ?? null) : null);
  const besides = besidesLine(statement);
  const top = Math.max(1, ...stages.map((stage) => stage.minor));
  return (
    <section className="nv-plate py-glance nv-swap" aria-label={`Le relevé de ${member.name}`}>
      <header className="py-glance__head">
        <h2 className="nv-h3">{member.name}</h2>
        <button type="button" className="nv-btn nv-btn--soft nv-btn--sm" onClick={onOpen}>
          Ouvrir le relevé
        </button>
      </header>
      {stages.length === 0 ? (
        <p className="py-quiet">Aucune vente comptée sur cette quinzaine.</p>
      ) : (
        <ol className="py-glance__path">
          {stages.map((stage) => (
            <li key={stage.label} data-last={stage.last ? 'true' : undefined}>
              <span className="py-glance__label">{stage.label}</span>
              <span className="py-glance__amount nv-num">{amountText(stage.minor, 'EUR')}</span>
              <Meter
                percent={(Math.max(0, stage.minor) / top) * 100}
                {...(stage.last ? {} : { colour: 'var(--nv-ink-faint)' })}
              />
            </li>
          ))}
        </ol>
      )}
      {besides === null ? null : <p className="py-quiet nv-num">Avec : {besides}</p>}
      <nav className="tm-doors py-glance__doors" aria-label={`Le travail de ${member.name}`}>
        <Link to="/equipe/rapports" search={{ membre: statement.memberId }} className="tm-door">
          Ses rapports
          <Icon name="next" />
        </Link>
        {owner ? (
          <Link
            to="/equipe/membres/$memberId/dossier"
            params={{ memberId: statement.memberId }}
            className="tm-door"
          >
            <span>
              Son dossier
              {papers === 0 ? null : <span className="py-papers">{papersText(papers)}</span>}
            </span>
            <Icon name="next" />
          </Link>
        ) : null}
      </nav>
    </section>
  );
}

/** « 2 papiers manquent »: what stands between a statement and its transfer. */
export const papersText = (count: number): string =>
  count === 1 ? '1 papier manque' : `${String(count)} papiers manquent`;
