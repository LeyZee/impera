# 2026-12-06 — L'icône Créatrices devient le buste du logo — design
Fait : dans `NavIcon`, Créatrices n'est plus une silhouette marquée d'une étoile. C'est le buste du logo d'Impera de profil, dessiné au trait 1,9 comme les autres icônes du menu, avec son chignon posé sur la tête (`nav-bun`, `nav-bust`). Son geste dans `shell.css` : la tête se relève de 7° puis revient, et le chignon suit avec un temps de retard (`nv-nav-lift-head`, `nv-nav-bun`, durée `--_play`, mouvement réduit respecté par la règle générale). L'ADR 0134 § 9 reçoit un avenant.
Pas fait : la PR transverse de l'audit des icônes (dictionnaire, doubles sens, cliquet des émojis), qui viendra dans une PR séparée.
Décisions : Charles a choisi la piste A, chignon posé sur la tête, le 06/12. Design était favorable, avec ses trois corrections appliquées (profil lisse, épaules larges, chignon fermé), et une réserve à 18 px.
Découvertes : aucune.
Candidats à suppression : `@keyframes nv-nav-spin` est retiré avec l'étoile, qu'il était seul à animer.
Vérifié : `NavIcon.test.tsx` (chaque icône du rail a une partie qui bouge), tests de `src/shell`, prettier, `design:drift`, planches Nuit et Jour à 18 et 22 px.
