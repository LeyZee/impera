# 2026-12-06 — Au téléphone, toucher un champ ne zoome plus la page — téléphone
Fait : sur un écran tactile, chaque champ (saisie, zone de texte, liste, contenteditable) s'affiche en 16 px au moins. Safari sur iPhone zoome toute la page au focus d'un champ plus petit et y reste. 24 champs en 15 px (et la recherche de Membres en 14 px) le déclenchaient : fiche › Persona, Compte, Lyah, recherche de fans, Entraîner, Notifications. Règle unique dans `components.css`, sous `@media (pointer: coarse)` ; le PC ne change pas.
Pas fait : la suite du lot téléphone (zones de toucher restantes, verre liquide au téléphone, après maquette).
Décisions : aucune.
Découvertes : voir /mnt/project-files/recette/2026-12-06/audit-ux-parcours/CONSTAT.md.
Candidats à suppression : aucun.
Vérifié : passe automatique sur 44 écrans × 2 tailles d'iPhone (Chromium émulé) : 0 champ sous 16 px après, 24 avant.
