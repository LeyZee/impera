# 2026-12-04 — Refonte Nuit pro, lot 0b (briques communes) — done
Fait : jetons `--nv-radius-control` (6) et `--nv-radius-card` (10) ; briques `<EditorBar>` (barre d'éditeur collante : retour, titre modifiable, état, actions) et `<Empty>` (état vide unique), classes `nv-editorbar` et `nv-empty-state` (`nv-empty` étant déjà l'ancien état vide) ; vitrine `/vitrine` en développement seulement ; `design:drift` compte aussi les barres colorées à gauche et les contrôles natifs nus (38).
Pas fait : la migration des écrans vers ces briques (lots 1 à 6) ; la brique Avatar et les jetons d'identité (fil Visage, PR à part).
Décisions : aucune nouvelle (ADR 0179).
Découvertes : le préfixe `vt-` est déjà pris par Ventes (garde-fou des classes partagées) ; la feuille du bas au téléphone existe déjà dans `Dialog` (sous 700 px), L04-23 se règle en passant la feuille de dépôt par `Dialog`.
Candidats à suppression : aucun.
Vérifié : tests du script (8) et des briques (4 + 3) ✓, design:drift --check ✓, typecheck ✓.
