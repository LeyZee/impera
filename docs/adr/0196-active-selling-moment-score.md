# 0196. Vente active : les portes de prudence deviennent un score de moment, les portes dures ne bougent pas

Statut : proposed (numéro provisoire, à confirmer par Bilan ; décision de Charles le 10/12/2026, carte du fil « Faire vendre Lyah activement », option « Go plan complet »)
Date : 2026-12-10
Précise : 0098 § 12 (session chaude), 0103 § 11 (porte avant le premier teaser), 0128, 0158 § 42. Ne remplace aucune ADR : l'ancien chemin reste tel quel tant que le réglage est vide.

## Contexte

En 19 jours de fans simulés (semaine 1, 03/12), Lyah n'a fait aucune offre, même à un fan à 10/10 d'envie. Lu dans le code : pour ouvrir un script, il faut qu'une dizaine de conditions soient vraies au même message (`offerDecision`, `firstSaleHold`, `scriptStartGate`, `startDecision`). Trois dépendent de mots précis du fan dans les deux dernières heures : il a sexualisé, il a dit « seul », il a dit « libre ». Une fiche que le cerveau n'a pas relue à ce message compte comme incomplète. Chaque « on ne sait pas » vaut un non, alors que la méthode dit « un seul non, on attend ».

Il y a aussi un bug : un fan qui réclame lui-même du payant passe la politique (`fanAsksForPaid`), mais la porte avant le teaser le bloque quand même s'il n'a pas dit « seul » et « libre ».

## Décision

1. **Portes dures, intactes** : âge confirmé et doute d'âge, risques qui interdisent la vente (détresse, argent, mineur…), ventes gelées, « ne plus lui écrire », « à sec », un script par soir, pause après achat, refus, délai de première vente en heures. Et un « non » qu'il a dit (occupé, quelqu'un près de lui, sur le départ, fatigué, bonne nuit : disponibilité `no`) arrête toujours.
2. **Score de moment** (`saleMoment`, glossaire) : sur 100, il pèse son désir rapporté au seuil du script, s'il a sexualisé dans la session, sa disponibilité (confirmée, à moitié s'il a dit l'un des deux, sinon rien) et la part connue de la fiche demandée avant une première vente (inconnue = moitié). Les poids sont ceux du code, comme ceux du désir, à étalonner sur les fans simulés.
3. **Le réglage** `strategies.script_launch.moment_threshold` (fiche › Stratégies › Lancement des scripts, saisi par Charles) : rempli, la vente active est allumée pour la créatrice. Le score remplace alors, au départ d'un script, le seuil de désir, le « seul et libre » dit et la fiche complète. Vide, rien ne change.
4. **Le tireur embusqué** : chaud, sexualisé, seul et libre, le script part quel que soit le score de la fiche. Il réclame du payant et rien ne dit non : il part aussi (correction du bug, derrière le même réglage).
5. Ce qui manque reste dit dans les codes connus de tous les écrans (`desire_below_threshold`, `not_sexualizing`, `availability_unconfirmed`), sans code nouveau.

## Suite (lot 2, même fil)

- Elle mène : la ligne de fiche la plus utile glissée quand le sujet s'épuise, le pont du switch vers le teaser offert.
- Mesure : score de moment et porte dure dans la trace « pourquoi pas d'offre », entonnoir par fan au banc des fans simulés (occasions, offres, achats, panier), critère d'éval dans les deux sens.

## Conséquences

- Aucune valeur de la méthode dans le dépôt : le seuil est saisi par Charles, les tests utilisent des valeurs inventées.
- Une créatrice sans le réglage garde exactement le comportement d'avant.
- Avec un seuil bas, un teaser peut partir à un fan qui n'a pas encore sexualisé : c'est voulu (elle mène), à régler sur les fans simulés avant d'allumer sur la fiche réelle.
