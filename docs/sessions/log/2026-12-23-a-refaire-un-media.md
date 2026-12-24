# 2026-12-23 — COF-02 « À refaire » sur un seul média, côté agence — review
Fait : le bouton « À refaire » sous chaque média de « Relire les descriptions » (dépôts et scripts), qui appelle enfin `redoDropFile` ; sa phrase en ambre jusqu'au remplacement. Un dépôt ou un script dont un média est à refaire, ou dont le remplaçant arrive, ne propose plus son archive ni « Publié » : le serveur les refusait déjà. La fenêtre « À refaire » est la même pour un dépôt et pour un média (`RedoDialog`).
Après l'avis de Design : le geste du dépôt entier s'appelle « Tout refaire » ; un média à refaire sort du compte et de « Tout valider », sans « Corriger » ; les débuts de phrase suivent le média.
Pas fait : rien de la fiche.
Décisions : aucune.
Découvertes :
- La complétion de la persona est déjà affichée par l'onglet Persona, avec son propre calcul (`draftCompletion`) ; `personaSheetCompletion` la reprend dans la refonte de l'écran Créatrices.
Vérifié : voir la PR.
