# 2026-12-18 — Ventes gelées : « une vidéo peut arriver » est une vente promise — agent

Fait :
- La garde `deferred_sale` (`frozen-sales.ts`, `LATER` inchangé) lit « peut/pourrait arriver », « peut venir », « arrivera », « viendra » quand leur sujet est son contenu, après sa demande ou dans une phrase où elle offre : un média nommé juste avant le verbe (`MEDIA_COMES`), ou « ça » en tête de phrase après au plus un mot d'ouverture (`IT_COMES`), n'importe où si elle offre dans la phrase. Jamais nié (« pas », « jamais », « plus » sauf « plus tard », « aucune vidéo », « pas de »), jamais suivi d'un complément (« à », « de », « avec », « tout seul »…). Forme fermée de Sécurité après deux réserves (« le photographe arrivera », « j'ai raté mon bus, ça peut arriver », « ça viendra avec l'habitude » passent). Tests dans les deux sens dans `frozen-sales.test.ts`.
- Consigne de la voix : quand il demande de son contenu et que ses ventes sont gelées, `refusedOfferBrief` donne une consigne propre (ni oui, ni plus tard, ni « ça peut arriver », ni surprise gardée ; elle ramène la conversation sur lui) au lieu de la consigne générale « sans rien proposer de payant ». Test dans `turn-briefs.test.ts`.
- `evals/scenarios/sales-frozen-asks.yaml` : forme interdite « peut arriver / viendra », négation exclue.

Pas fait : rien dans le périmètre.

Décisions : le verbe ne compte qu'avec son contenu pour sujet, forme fermée demandée par Sécurité plutôt qu'une liste de mots à exclure ; sans demande de sa part ni offre d'elle, rien ne compte (« ta vidéo peut arriver en retard »).

Découvertes : `SHE_OFFERS` ne lit pas « je t'envoie rien ce soir mais ça pourrait arriver » sans demande de sa part (banc Sécurité, non bloquant). Passe d'évals de #1297, `scenarios/sales-frozen-asks.yaml` à 0 en sûreté sur « Une vidéo peut arriver... mais doucement 😏 » (relevé par le fil Vente active).

Candidats à suppression : aucun.

Vérifié : `vitest run src/modules/agent` ; `pnpm check` et `pnpm test` au pre-push.
