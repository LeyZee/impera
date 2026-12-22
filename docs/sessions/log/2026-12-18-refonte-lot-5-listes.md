# 2026-12-18 — Refonte Nuit pro, lot 5 : les listes du propriétaire — refonte
Fait : un seul état vide partout (une icône du dictionnaire, une phrase, l'action qui le remplit) ; les dessins d'état vide (`EmptyArt`) sont retirés, le titre n'est plus en serif centré. Les choix (`.nv-chip`) deviennent des contrôles plats au rayon 6, le choisi est neutre (surface relevée, filet) au lieu d'une gélule colorée. Les feuilles CSS des listes (Messages, Créatrices, Diffusion, Équipe › Rapports, Planning, Membres, Annonces, Alertes, fiche fan) passent sur la grille de 4 pt, les graisses sur 400/500/600 et les rayons sur ceux du design system. Cliquet design:drift : 2 500 → 2 284 écarts.
Pas fait : volets de détail de Messages, étiquettes de Créatrices, ombres restantes des listes ; lots 6 à 9.
Décisions : aucune nouvelle (ADR 0179, nuit-pro.md « un seul état vide » appliqué).
Découvertes : deux composants `Empty` coexistent (`shell/Empty.tsx` et `shell/states.tsx`), à réunir dans un lot suivant.
Candidats à suppression : aucun.
Vérifié : captures Nuit et Jour, PC et téléphone, de 9 listes sur la pile de recette inventée ; suite web entière verte.
