# 2026-12-03 — SEC-19 : le manager borné aux créatrices de sa liste, le malus aux chatteurs — review
Fait : dans les rapports de fin de shift, un manager actif n'est l'agence que pour les créatrices de sa liste (`onCreatorList`) ; ailleurs il lit et écrit les rapports de ses propres shifts, comme un membre, et ne valide rien. Un manager ne pose ni n'annule un malus sur un autre manager.
Pas fait : les relevés de paie (voir Décisions) ; la liste « Pour » de l'écran des malus.
Décisions : Charles, 27/11/2026 : managers limités à leurs créatrices, malus aux chatteurs seuls. À trancher par lui : la règle pour un relevé de paie, qui appartient à un membre et peut couvrir plusieurs créatrices.
Découvertes : l'écran des malus propose encore les managers à un manager (refus du serveur, message clair) ; SEC-18 est fusionnée, sa fiche passe à done.
Candidats à suppression : aucun.
Vérifié : intégration des rapports de fin de shift et des entrées de paie ✓, fichiers voisins (contrôle des rapports, rappels, liste des entrées, gestes sensibles) ✓ ; pnpm check au pre-push.
