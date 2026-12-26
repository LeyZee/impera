import { ticketStart, type CreatorCustomOrder } from '@impera/contracts';
import type { JSX } from 'react';

import { OrderTitle, type Place } from './OrderHead';
import { beforeWords, isLive, shareOf, stepsOf } from './model';

import { slotSaid } from '@/ask-her/ticket/model';
import { euros } from '@/creators/custom-prices/model';
import { Icon } from '@/shell/Icon';

/** « C'est noté »: she has just said yes, and reads the steps to come, under the names the order keeps. */
export function Noted({
  order,
  zone,
  now,
  place,
  onClose,
}: {
  /** As her yes left it. */
  order: CreatorCustomOrder;
  zone: string;
  now: Date;
  place: Place;
  onClose: () => void;
}): JSX.Element {
  const steps = stepsOf(order);
  const live = isLive(order);
  const start = order.ticket === null ? null : ticketStart(order.ticket);
  const limit = order.payBy === null ? null : beforeWords(order.payBy, zone, now);
  const share = shareOf(order.priceMinor, order.shareBps);
  const said = [
    ...(order.priceMinor === null ? [] : [`Oui, à ${euros(order.priceMinor)}.`]),
    ...(share === null ? [] : [`Environ ${share} pour toi.`]),
  ].join(' ');
  const words = (name: string): string => {
    switch (name) {
      case 'Réponse':
        return said;
      case 'Paiement':
        if (limit === null) return 'Dès qu’il a payé, c’est à toi.';
        return start === null
          ? `Il paie ${limit}, sinon la commande se ferme toute seule.`
          : `On lui garde ton heure jusqu’à ${limit.replace(/^avant /u, '')}.`;
      case 'Terminée':
        return live ? 'Tu dis que c’est fait, rien d’autre.' : 'Ton équipe la lui envoie.';
      default:
        if (!live) return 'Elle arrive dans ce que tu as à faire.';
        if (start === null) return 'L’heure se fixe quand il a payé, dans tes dispos.';
        return `${sentence(slotSaid(start, zone, now))}, posée toute seule dans ta semaine.`;
    }
  };
  return (
    <div className="ah-flow at-hers" data-place={place}>
      {place === 'beside' ? null : <div className="ah-flow__top at-air" />}
      <div className="ah-flow__ask">
        <OrderTitle order={order} look="soft" place={place}>
          C’est noté
        </OrderTitle>
        <ol className="ho-next">
          {steps?.names.map((name, index) => (
            <li
              key={name}
              data-done={index < steps.at || undefined}
              aria-current={index === steps.at ? 'step' : undefined}
            >
              <span className="ho-next__mark" aria-hidden="true">
                {index < steps.at ? <Icon name="done" /> : index + 1}
              </span>
              <div>
                <b>{name}</b>
                <p>{words(name)}</p>
              </div>
            </li>
          ))}
        </ol>
      </div>
      <div className="ah-flow__foot">
        <button type="button" className="nv-btn nv-btn--soft ah-wide" onClick={onClose}>
          Voir mes commandes
        </button>
      </div>
    </div>
  );
}

const sentence = (words: string): string => `${words.charAt(0).toUpperCase()}${words.slice(1)}`;
