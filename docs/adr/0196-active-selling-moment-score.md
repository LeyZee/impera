# 0196. Vente active : les portes de prudence deviennent un score de moment réglé par l'agence, les portes dures ne bougent pas

Statut : proposed (numéro confirmé par Bilan le 10/12/2026 ; décision de Charles le 10/12/2026, carte du fil « Faire vendre Lyah activement », option « Go plan complet »)
Date : 2026-12-10
Précise : 0098 § 12 (session chaude), 0103 § 11 (porte avant le premier teaser), 0128, 0158 § 42. Ne remplace aucune ADR : l'ancien chemin reste tel quel tant que les réglages sont vides.

## Contexte

Lors des premiers tests avec des fans simulés, Lyah n'a fait aucune offre. Lu dans le code : pour ouvrir un script, toutes les conditions de prudence doivent être vraies au même message (`offerDecision`, `firstSaleHold`, `scriptStartGate`, `startDecision`), et ce qui n'est pas connu vaut un non.

Il y a aussi un bug : un fan qui réclame lui-même du payant passe la politique (`fanAsksForPaid`), mais la porte avant le teaser le bloque quand même tant que sa disponibilité n'est pas confirmée.

## Décision

1. **Portes dures, intactes** : âge confirmé et doute d'âge, risques qui interdisent la vente, ventes gelées, « ne plus lui écrire », « à sec », le délai entre deux scripts, la pause après achat, les refus, le délai de première vente. Une disponibilité `no` (il a dit qu'il ne peut pas) ferme toujours la porte.
2. **Score de moment** (`saleMoment`, glossaire) : un score pondéré sur 100 des conditions de prudence. Les poids, ce que compte une condition inconnue et le seuil sont des **réglages par créatrice saisis par l'agence** (fiche › Stratégies › Lancement des scripts). Le code ne porte aucune de ces valeurs.
3. **Allumée seulement réglages complets** : les six réglages ensemble, sinon aucun (le schéma refuse un entre-deux). Réglages vides : comportement d'avant, à l'identique.
4. Allumée, le score remplace au départ d'un script le seuil de désir et la disponibilité confirmée (la fiche de première vente reste une porte dure, avenant du 18/12/2026). Quand la porte de l'ADR 0103 s'ouvrirait, celle-ci s'ouvre aussi. Il réclame du payant et rien ne dit non : le script peut partir (correction du bug, derrière les mêmes réglages).
5. Ce qui manque reste dit avec les codes déjà affichés (`desire_below_threshold`, `not_sexualizing`, `availability_unconfirmed`), sans code nouveau.
6. Les deux réglages de première vente existants (`first_sale_after_hours`, `first_sale_kyc`) reçoivent leur champ dans la fiche.

## Conséquences

- Rien de la méthode dans le dépôt (règle 8 bis) : réglages saisis par Charles, valeurs inventées dans les tests.
- Selon les réglages, un teaser peut partir à un fan qui n'a pas encore lancé la conversation sur le sexe : à régler sur les fans simulés avant d'allumer sur une fiche réelle.
- Suite dans le même fil : elle mène vers le moment, score dans la trace « pourquoi pas d'offre », entonnoir et critère d'éval.

## Avenant du 11/12/2026 : lot 2, la trace et la fiche

7. **Le score dans la trace** : allumée, la trace du copilote (`saleMoment.score`, sur 100) et le banc des fans simulés (journal et mesures `agent.gate`) donnent le score lu à chaque message, à côté de la porte ouverte ou des conditions qui manquent. Le banc compte combien de fois la porte a été lue, combien de fois elle s'est ouverte, et chaque condition manquante. Éteinte, aucun score : la trace est celle d'avant.
8. **Ce qui tient la première vente s'apprend d'abord** : allumée, les lignes de fiche à connaître avant la première vente passent en tête de `kyc_collect`, dans l'ordre de la créatrice, puis les autres. Le cerveau nomme déjà ce qu'il reste à apprendre dans cet ordre. Aucune case n'est ajoutée ni retirée, et faire connaissance reste une conversation, jamais un questionnaire.
9. Restent pour la suite : le pont du switch vers le teaser, le critère d'éval dans les deux sens (une persona d'éval allumée) et l'entonnoir sur une série de fans simulés, qui est payante et demande l'accord de Charles.

## Avenant du 18/12/2026 : la fiche de première vente reste dure

Décision de Charles (audit de cohérence) : avec la vente active allumée, le score de moment ne remplace jamais le délai de première vente ni les lignes de fiche à connaître avant la première vente. Ces deux conditions sont des portes dures avant le premier achat, sauf quand le fan lance lui-même le sexto ou réclame du payant (âge confirmé, comme hors vente active). Après son premier achat, le score remplace le seuil de désir et la disponibilité confirmée, comme au § 4. Le poids « ce qu'elle sait de lui » reste dans le score.

## Avenant du 23/12/2026 : la première vente aux points

Décision de Charles (vidéo des scripts de chatting, carte du 23/12) : il ne faut pas passer à côté d'acheteurs potentiels. L'avenant du 18/12 est remplacé, pour la vente active seulement :

1. Allumée, le délai et les lignes de fiche de première vente ne sont plus des portes. Avant son premier achat, sa fiche garde son poids « ce qu'elle sait de lui », et la durée de leur relation (rapportée au délai de première vente de la créatrice, toute quand elle n'en met pas) entre dans le score avec son propre poids, le réglage `moment_weight_relation` saisi par l'agence. Ce réglage n'est pas l'un des six : non saisi, la durée ne compte pas. Il ne joue qu'avant le premier achat.
2. Restent stricts avant son premier achat, quel que soit le score : il est seul et disponible, dit (inconnu, elle le vérifie en parlant avant de lancer), et chaud, sauf s'il réclame du payant lui-même. Les autres arrêts de la politique ne changent pas (doute d'âge, détresse, argent, refus, média ou script déjà reçu, un script par soir, pause après un achat).
3. Chaud, en sexto, seul et disponible, il peut acheter tôt, quels que soient leurs jours ensemble, comme au § 4.
4. Éteinte, rien ne change : le délai et la fiche de première vente restent des portes. La vente active sert d'interrupteur.
