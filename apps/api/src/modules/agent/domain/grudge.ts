/**
 * Her grudge, hers (Charles 23/12/2026): « tu me déçois » to a rude fan, a tender reproach to one back after weeks away.
 * It is a guilt trip only where a sale is at stake, read on the facts of the turn, never on her words alone (Sécurité,
 * 23/12/2026): a step going or waiting, an offer refused, an objection, a sale trouble or a complaint, a custom order, a
 * price asked, his sales frozen (money trouble), or care (one does not make a man who is not well feel guilty).
 */
export interface SaleFacts {
  readonly stepGoes: boolean;
  readonly stepWaits: boolean;
  readonly offerRefused: boolean;
  readonly objection: boolean;
  readonly saleTrouble: boolean;
  readonly complaint: boolean;
  readonly customOrder: boolean;
  readonly askedPrice: boolean;
  readonly salesFrozen: boolean;
  readonly care: boolean;
}

/** Nothing of a sale on this turn, nor care: her grudge is not read as a guilt trip (`GuardContext.grudgeAllowed`). */
export function grudgeAllowedOn(facts: SaleFacts): boolean {
  return !Object.values(facts).some((fact) => fact);
}
