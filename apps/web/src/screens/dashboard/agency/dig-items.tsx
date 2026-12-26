import type { AgencyBurnedFans, AgencyInsights, AgencySteering } from '@impera/contracts';

import { Comparable, Figures, Hours, Sellers, Settled, Subscribers } from './AgencyInsights';
import { BurnedFansCard } from './BurnedFans';
import type { DigItem } from './Dig';
import { HourBars } from './HourBars';
import { aboutEuros, ObjectivesCard, objectiveEuros, wholeEuros } from './Objectives';
import { Refunds } from './Refunds';
import { DayCard, DependencyCard, TrafficCard } from './Steering';
import { refundsLine, refundsTile } from './arrivals';
import { burnedLine, burnedTile } from './burned';
import {
  dependencyLine,
  detailLine,
  hoursLine,
  paceOf,
  sellersLine,
  sellerTile,
  subscribersLine,
  subscribersTile,
  trafficLine,
  trafficTile,
  dependencyTile,
} from './owner';
import { conclusionWait } from './period';
import { bestSlot, frNumber, slotLabel } from './view';

import type { FloatingTip } from '@/shell/figures/tip';

/** A tile's figure and words, left out when there is nothing to say. */
const tiled = (tile: { value: string; words: string } | null): Pick<DigItem, 'tile'> =>
  tile === null ? {} : { tile };

/** « 21 h à 0 h », over the day drawn hour by hour. */
export function hoursTile(hours: AgencyInsights['hours']): Pick<DigItem, 'tile'> {
  const slot = bestSlot(hours);
  if (slot === null) return {};
  return {
    tile: {
      value: slotLabel(slot.from).replace('\u00a0–\u00a0', ' à '),
      words: <HourBars hours={hours} best={slot.from} />,
    },
  };
}

/** The analyses, in the order of the maquette (24/12): who sold, when, to whom; the detail of the money last. */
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
  const items: DigItem[] = [
    {
      key: 'sellers',
      title: 'Qui a vendu',
      answer: sellersLine(insights),
      ...tiled(sellerTile(insights)),
      body: () => <Sellers insights={insights} tip={tip} />,
    },
    {
      key: 'hours',
      title: 'Quand ça vend',
      // Too few sales to say when it sells (ADR 0092 § 5): the card waits (D5).
      answer: conclusionWait(insights) === null ? hoursLine(insights.hours) : null,
      ...hoursTile(insights.hours),
      body: () => <Hours insights={insights} tip={tip} />,
    },
  ];
  if (steering !== undefined && steering.creators.length > 0) {
    items.push(
      {
        key: 'fans',
        title: 'Gros fans',
        answer: dependencyLine(steering.dependency),
        ...tiled(dependencyTile(steering.dependency)),
        body: () => <DependencyCard steering={steering} opensTracking={opensTracking} tip={tip} />,
      },
      {
        key: 'traffic',
        title: 'Du trafic à l’argent',
        answer: trafficLine(steering.traffic),
        ...tiled(trafficTile(steering.traffic)),
        body: () => <TrafficCard traffic={steering.traffic} tip={tip} />,
      },
    );
  }
  items.push(
    {
      key: 'subscribers',
      title: 'Les abonnés',
      answer: subscribersLine(insights.subscribers),
      ...tiled(subscribersTile(insights.subscribers)),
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
      title: 'Remboursements',
      answer: refundsLine(insights),
      ...tiled(refundsTile(insights)),
      body: () => <Refunds insights={insights} />,
    },
    {
      // The AI and the team on the same rule (ADR 0186); absent while no rule is set or no acquired fan was followed.
      key: 'burned',
      title: 'Fans brûlés',
      answer: burnedLine(burned),
      ...tiled(burnedTile(burned)),
      body: () => (burned === undefined ? null : <BurnedFansCard burned={burned} />),
    },
    {
      key: 'detail',
      title: 'Le détail de l’argent',
      answer: insights.totals.current.revenueMinor > 0 ? detailLine(insights.totals.current) : null,
      ...tiled({
        value: wholeEuros(insights.totals.current.netMinor),
        words: `net, sur ${frNumber(insights.totals.current.sales)} ${insights.totals.current.sales > 1 ? 'ventes' : 'vente'}`,
      }),
      body: () => (
        <Figures insights={insights} several={insights.creators.length >= 2} tip={tip} detailOnly />
      ),
    },
  );
  return items;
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

/** The same on a tile: how far she is, then the two amounts. */
export function objectiveTile(objectives: NonNullable<AgencyInsights['objectives']>): {
  readonly value: string;
  readonly words: string;
} {
  const pace = paceOf(objectives);
  return pace === null
    ? { value: 'Aucun', words: 'fixé ce mois-ci' }
    : {
        value: `${frNumber(Math.round((pace.revenueMinor / pace.goalMinor) * 100))} %`,
        words: `${wholeEuros(pace.revenueMinor)} sur ${objectiveEuros(pace.goalMinor)}`,
      };
}

/**
 * The same analyses on one creator's own page (« Oui, une seule page », Charles, 21/12): the agency's tiles in her
 * name, her month's objective and her day against it. Where her money comes from and goes is drawn above them; the
 * fans brûlés are counted for the whole agency and stay on its Dashboard. When she sells has a page of its own, with her
 * fans online (« Ses fans en ligne », 26/12).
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
  const { objectives } = insights;
  const objective: DigItem[] =
    objectives === null
      ? []
      : [
          {
            key: 'objective',
            title: 'Son objectif du mois',
            answer: objectiveLine(insights),
            ...tiled(objectiveTile(objectives)),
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
    shared.filter((item) => item.key === key).map((item) => ({ ...item, title: title ?? item.title }));
  return [
    ...mine('sellers'),
    ...mine('traffic'),
    ...mine('fans', 'Ses gros fans'),
    ...mine('subscribers', 'Ses abonnés'),
    ...mine('refunds'),
    ...objective,
    ...mine('detail'),
  ];
}
