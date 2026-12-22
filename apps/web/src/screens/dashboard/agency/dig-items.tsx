import type { AgencyBurnedFans, AgencyInsights, AgencySteering } from '@impera/contracts';
import type { ReactNode } from 'react';

import { Comparable, Figures, Hours, Refunds, Ring, Sellers, Settled, Subscribers } from './AgencyInsights';
import { BurnedFansCard } from './BurnedFans';
import type { DigItem } from './Dig';
import { aboutEuros, ObjectivesCard, objectiveEuros, wholeEuros } from './Objectives';
import { DayCard, DependencyCard, TrafficCard } from './Steering';
import { burnedLine } from './burned';
import {
  dependencyLine,
  detailLine,
  hoursLine,
  paceOf,
  refundsLine,
  sellersLine,
  subscribersLine,
  trafficLine,
} from './owner';
import { conclusionWait, TOO_YOUNG_TO_CONCLUDE } from './period';
import { kindLead, ringSlices } from './view';

import { Icon } from '@/shell/Icon';
import type { FloatingTip } from '@/shell/figures/tip';
import type { IconName } from '@/shell/icons';

/** Each folded card's subject, from the dictionary (L06-16, L06-32). */
const ICONS = {
  sellers: 'chatter',
  traffic: 'traffic',
  fans: 'whale',
  hours: 'calendar',
  subscribers: 'newFan',
  refunds: 'refund',
  detail: 'money',
  burned: 'burned',
} as const satisfies Readonly<Record<string, IconName>>;

/** The folded cards, in the order of the maquette: who sold first, the detail of the money last. */
export function digItems({
  insights,
  steering,
  burned,
  opensTracking,
  tip,
}: {
  insights: AgencyInsights;
  steering: AgencySteering | undefined;
  burned: AgencyBurnedFans | undefined;
  opensTracking: boolean;
  tip: FloatingTip;
}): DigItem[] {
  const icon = (key: keyof typeof ICONS): ReactNode => <Icon name={ICONS[key]} />;
  const items: DigItem[] = [
    {
      key: 'sellers',
      title: 'Qui a vendu',
      icon: icon('sellers'),
      answer: sellersLine(insights),
      silent: 'qui a vendu',
      body: () => <Sellers insights={insights} tip={tip} />,
    },
  ];
  if (steering !== undefined && steering.creators.length > 0) {
    items.push(
      {
        key: 'traffic',
        title: 'Du trafic à l’argent',
        icon: icon('traffic'),
        answer: trafficLine(steering.traffic),
        silent: 'du trafic à l’argent',
        body: () => <TrafficCard traffic={steering.traffic} tip={tip} />,
      },
      {
        key: 'fans',
        title: 'Gros fans',
        icon: icon('fans'),
        answer: dependencyLine(steering.dependency),
        silent: 'les gros fans',
        body: () => <DependencyCard steering={steering} opensTracking={opensTracking} tip={tip} />,
      },
    );
  }
  items.push(
    {
      key: 'hours',
      title: 'Quand ça vend',
      icon: icon('hours'),
      // Too few sales to say when it sells (ADR 0092 § 5): the card waits, named in the quiet line (D5).
      answer: conclusionWait(insights) === null ? hoursLine(insights.hours) : null,
      // Why it waits, as `conclusionWait` says it: too few sales, or a register too young (L01-09).
      silent:
        conclusionWait(insights) === TOO_YOUNG_TO_CONCLUDE
          ? 'quand ça vend (pas encore assez de recul)'
          : 'quand ça vend (pas encore assez de ventes)',
      body: () => <Hours insights={insights} tip={tip} />,
    },
    {
      key: 'subscribers',
      title: 'Les abonnés',
      icon: icon('subscribers'),
      answer: subscribersLine(insights.subscribers),
      silent: 'les abonnés (en attente des statistiques de Reveal)',
      body: () => (
        <Comparable.Provider value>
          <Settled.Provider value>
            <Subscribers insights={insights} tip={tip} />
          </Settled.Provider>
        </Comparable.Provider>
      ),
    },
    {
      key: 'refunds',
      title: 'Les remboursements',
      icon: icon('refunds'),
      answer: refundsLine(insights),
      silent: '',
      body: () => <Refunds insights={insights} />,
    },
    {
      key: 'detail',
      title: 'Le détail de l’argent',
      icon: icon('detail'),
      answer: insights.totals.current.revenueMinor > 0 ? detailLine(insights.totals.current) : null,
      silent: '',
      body: () => (
        <Figures insights={insights} several={insights.creators.length >= 2} tip={tip} detailOnly />
      ),
    },
    {
      // The AI and the team on the same rule (ADR 0186); quiet while no rule is set or no acquired fan was followed.
      key: 'burned',
      title: 'Fans brûlés',
      icon: icon('burned'),
      answer: burnedLine(burned),
      // Only a read that answered may say « règle à saisir »: a failed or pending one names nothing (Design, #1176).
      silent:
        burned === undefined
          ? ''
          : 'les fans brûlés (règle à saisir, ou aucun fan acquis suivi sur la période)',
      body: () => (burned === undefined ? null : <BurnedFansCard burned={burned} />),
    },
  );
  // A card with nothing to say and nothing worth naming (no refund, no sale) is left out of the quiet line too.
  return items.filter((item) => item.answer !== null || item.silent !== '');
}

/** What her month aims at, in one line: « 1 198 € sur 3 000 €, en retard »; that none is set, otherwise. */
export function objectiveLine(insights: Pick<AgencyInsights, 'objectives'>): string | null {
  if (insights.objectives === null) return null;
  const pace = paceOf(insights.objectives);
  if (pace === null) return 'Aucun ce mois-ci';
  const at = `${wholeEuros(pace.revenueMinor)} sur ${objectiveEuros(pace.goalMinor)}`;
  return pace.projectedMinor === null
    ? `${at}, ${pace.word.toLocaleLowerCase('fr')}`
    : `${at}, ${aboutEuros(pace.projectedMinor)} à ce rythme`;
}

/**
 * The same folded analyses on one creator's own page (« Oui, une seule page », Charles, 21/12): where her money comes
 * from first, her month's objective and her day against it, then the agency's lines in her name, without a drawing at
 * their head. The fans brûlés are counted for the whole agency: they stay on its Dashboard.
 */
export function herDigItems({
  insights,
  steering,
  opensTracking,
  canEdit,
  tip,
}: {
  insights: AgencyInsights;
  steering: AgencySteering | undefined;
  opensTracking: boolean;
  /** The owner alone sets an objective. */
  canEdit: boolean;
  tip: FloatingTip;
}): DigItem[] {
  const slices = ringSlices(insights.kinds);
  const { objectives } = insights;
  const objective: DigItem[] =
    objectives === null
      ? []
      : [
          {
            key: 'objective',
            title: 'Son objectif du mois',
            answer: objectiveLine(insights),
            silent: '',
            body: () => (
              <div className="own-dig__stack">
                <ObjectivesCard insights={insights} objectives={objectives} canEdit={canEdit} />
                {steering === undefined || steering.daily.targetMinor === null ? null : (
                  <DayCard daily={steering.daily} tip={tip} />
                )}
              </div>
            ),
          },
        ];
  const shared = digItems({ insights, steering, burned: undefined, opensTracking, tip });
  const mine = (key: string, title?: string): DigItem[] =>
    shared
      .filter((item) => item.key === key)
      .map((item) => ({ ...item, icon: undefined, title: title ?? item.title }));
  return [
    {
      key: 'kinds',
      title: 'D’où vient l’argent',
      answer: kindLead(slices) ?? null,
      silent: 'd’où vient l’argent',
      body: () => (
        <div className="nv-plate ovw-card">
          <Ring
            title="D’où vient l’argent"
            slices={slices}
            tipFor="other"
            tip={tip}
            bare
            quietDeltas
            legendByAmount
          />
        </div>
      ),
    },
    ...mine('sellers'),
    ...mine('hours'),
    ...mine('traffic'),
    ...mine('fans', 'Ses gros fans'),
    ...mine('subscribers', 'Ses abonnés'),
    ...mine('refunds'),
    ...objective,
    ...mine('detail'),
  ];
}
