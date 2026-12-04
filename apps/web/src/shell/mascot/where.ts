/**
 * Where « Visage de Lyah » is offered: only to a rail that shows the agent's pill (it holds the Dashboard), once.
 * Moi › Préférences holds it when the rail has Moi (the manager); otherwise the account's menu does (the owner, the
 * operator); never « Plus », the phone's bar has no pill. A chatter or a creator never sees the pill, so is never asked.
 */
export function showsTheMascotSwitch(
  rail: { readonly items: readonly { readonly to: string }[] },
  place: 'moi' | 'menu',
): boolean {
  const has = (to: string): boolean => rail.items.some((item) => item.to === to);
  return has('/') && (place === 'moi') === has('/moi');
}
