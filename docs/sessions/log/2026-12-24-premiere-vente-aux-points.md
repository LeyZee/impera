# 2026-12-24 — La première vente aux points

**Fait** : en vente active, la première vente ne passe plus par deux portes (délai de relation et fiche de première vente). Sa fiche garde le poids « ce qu'elle sait de lui » et la durée de leur relation entre dans le score de moment avec son propre poids, un réglage optionnel « Poids du temps passé ensemble » (aide : « Compte seulement avant son premier achat ») (fiche › Stratégies, `moment_weight_relation`) ; non saisi, la durée ne compte pas. Avant son premier achat, seul et disponible dits, et chaud sauf s'il réclame du payant, restent exigés quel que soit le score. Vente active éteinte : rien ne change, les deux portes tiennent. Avenant à l'ADR 0196 et glossaire mis à jour.
**Pas fait** : les goûts ne pèsent pas encore plus lourd que le prénom ou le métier dans la fiche ; toutes les lignes de fiche comptent pareil.
**Décisions** : la vente active sert d'interrupteur (règle « nouveau comportement derrière un réglage éteint »). Remarque de Sécurité : un partage moitié-moitié écrit en dur était un poids de la méthode dans un dépôt public ; la relation a donc son propre réglage, un champ de plus dans le bloc existant de la vente active (pas un nouvel écran), hors des six réglages obligatoires.
**Découvertes** : des commentaires du code portent encore des numéros de la méthode ; Sécurité fait le tour du dépôt.
**Candidats à suppression** : aucun.
**Vérifié** : sale-moment.test.ts 16 tests ; agent + conversations + scripts verts ; tsc propre.
