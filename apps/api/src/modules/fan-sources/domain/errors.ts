import { DomainError } from '@impera/contracts';

type FanSourcesFault = 'forbidden' | 'link_not_found' | 'boost_not_found' | 'too_many_boosts' | 'day_to_come';

const REFUSALS: Record<FanSourcesFault, readonly [code: string, message: string]> = {
  // The owner only, for a creator that exists.
  forbidden: ['fan_sources_forbidden', 'Tu ne peux pas lire les sources de cette créatrice'],
  link_not_found: ['tracking_link_not_found', 'Lien de suivi introuvable'],
  boost_not_found: ['fan_boost_not_found', 'Boost introuvable'],
  too_many_boosts: ['fan_boosts_full_conflict', 'Le nombre maximal de boosts notés est atteint'],
  day_to_come: ['fan_sources_day_unprocessable', 'Ce jour n’est pas encore arrivé'],
};

/** What the module refuses; the status follows the code's suffix (`api.md` § Erreurs). */
export class FanSourcesError extends DomainError {
  constructor(readonly fault: FanSourcesFault) {
    super(...REFUSALS[fault]);
  }
}
