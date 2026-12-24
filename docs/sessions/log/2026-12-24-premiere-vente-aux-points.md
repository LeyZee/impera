# 2026-12-24 — La première vente aux points

**Fait** : en vente active, la première vente ne passe plus par deux portes (délai de relation et fiche de première vente). Leur relation et sa fiche comptent chacune pour moitié dans « ce qu'elle sait de lui », dans le score de moment. Avant son premier achat, seul et disponible dits, et chaud sauf s'il réclame du payant, restent exigés quel que soit le score. Vente active éteinte : rien ne change, les deux portes tiennent. Avenant à l'ADR 0196 et glossaire mis à jour.
**Pas fait** : les goûts ne pèsent pas encore plus lourd que le prénom ou le métier dans la fiche ; toutes les lignes de fiche comptent pareil. Le poids de la relation n'est pas un réglage à part (il partage celui de la fiche) : pas de nouvel écran sans maquette.
**Décisions** : la vente active sert d'interrupteur (règle « nouveau comportement derrière un réglage éteint »). Pas de nouveau poids dans les réglages : la relation partage le poids « ce qu'elle sait de lui ».
**Découvertes** : des commentaires du code portent encore des numéros de la méthode ; Sécurité fait le tour du dépôt.
**Candidats à suppression** : aucun.
**Vérifié** : sale-moment.test.ts 16 tests ; agent + conversations + scripts verts ; tsc propre.
