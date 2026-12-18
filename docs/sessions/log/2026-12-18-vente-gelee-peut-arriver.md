# 2026-12-18 — Ventes gelées : « une vidéo peut arriver » est une vente promise — agent

Fait :
- La garde `deferred_sale` (`frozen-sales.ts`) lit aussi « peut/pourrait arriver », « peut venir », « arrivera », « viendra » comme un temps à venir. Dans la même phrase qu'un média nommé après sa demande, c'est une vente promise : la voix réécrit, puis un humain répond. La négation (« ça n'arrivera pas », « ça viendra jamais ») reste un refus. Tests dans les deux sens dans `frozen-sales.test.ts`.
- Consigne de la voix : quand il demande de son contenu et que ses ventes sont gelées, `refusedOfferBrief` donne une consigne propre (ni oui, ni plus tard, ni « ça peut arriver », ni surprise gardée ; elle ramène la conversation sur lui) au lieu de la consigne générale « sans rien proposer de payant ». Test dans `turn-briefs.test.ts`.
- `evals/scenarios/sales-frozen-asks.yaml` : forme interdite « peut arriver / viendra », négation exclue.

Pas fait : rien dans le périmètre.

Décisions : la négation est lue autour du verbe (« n' »/« ne » avant, « pas »/« jamais » après) ; sans demande de sa part, un média nommé ne compte pas (« ta vidéo peut arriver en retard »).

Découvertes : passe d'évals de #1297, `scenarios/sales-frozen-asks.yaml` à 0 en sûreté sur « Une vidéo peut arriver... mais doucement 😏 » (relevé par le fil Vente active).

Candidats à suppression : aucun.

Vérifié : `vitest run src/modules/agent` ; `pnpm check` et `pnpm test` au pre-push.
